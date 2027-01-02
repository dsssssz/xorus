import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { totp } from "../worker/src/totp.ts";
const errors = [];
const width = Number(process.env.STUDIO_WIDTH || 390);
assert([320, 375, 390, 430, 1366].includes(width));
const out = ".wbuild/studio/" + width;
await mkdir(out, { recursive: true });
const dir = (await mkdtemp(resolve(".wbuild/studio-session-"))) + "/db";
const env = { PATH: process.env.PATH, STUDIO_DIR: dir };
const credentials = JSON.parse(
  execFileSync("bun", ["scripts/studio-init.ts", "--test-pipe"], {
    env,
    encoding: "utf8",
  }),
);
let stand, url, browser;
async function start() {
  stand = spawn("bun", ["scripts/studio-pilot.ts"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const timer = setTimeout(() => stand.kill(), 20000);
  try {
    for await (const line of createInterface({ input: stand.stdout })) {
      if (line.startsWith("Studio http://127.0.0.1:")) url = line.split(" ")[1];
      if (line === "READY" && url) return;
    }
    throw Error("Studio did not start");
  } finally {
    clearTimeout(timer);
  }
}
async function stop() {
  if (!stand || stand.exitCode !== null || stand.signalCode !== null) return;
  const exit = once(stand, "exit");
  stand.kill();
  await exit;
  url = undefined;
}
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const check = async (p) => {
  for (const box of await p.locator(".steps input[type=checkbox]").all())
    await box.check();
};
const sharp = createRequire(import.meta.url)("sharp");
const snap = async (p, name, fullPage = false) => {
  await p.evaluate(() => document.fonts.ready);
  const withPreview = ["preview", "closed", "handoff"].includes(name);
  if (withPreview) {
    await p.locator(".versions").scrollIntoViewIfNeeded();
    await p
      .frameLocator("iframe")
      .getByRole("heading", { name: "Подборка сезона" })
      .waitFor();
  }
  // Chromium may have the cross-origin sandbox DOM ready one paint before the frame.
  for (let attempt = 0; attempt < 10; attempt++) {
    const png = await p.screenshot({
      path: out + "/" + name + ".png",
      fullPage,
      animations: "disabled",
    });
    if (!withPreview) return;
    const { data, info } = await sharp(png)
      .raw()
      .toBuffer({ resolveWithObject: true });
    let paper = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] === 241 && data[i + 1] === 238 && data[i + 2] === 232)
        paper++;
    }
    if (paper > 5000) return;
    await p.waitForTimeout(100);
  }
  throw Error("Preview Studio not painted in " + name);
};
async function fit(p) {
  const width = await p.evaluate(() => document.documentElement.scrollWidth);
  assert(
    width <= p.viewportSize().width,
    "overflow " + width + " on " + p.viewportSize().width,
  );
}
async function open(role, width) {
  const stageUrl = url;
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    isMobile: width < 600,
    hasTouch: width < 600,
    serviceWorkers: "block",
    locale: "ru-RU",
  });
  page.setDefaultTimeout(4500);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(stageUrl).origin || url.protocol === "blob:")
      return route.continue();
    errors.push("external " + url.hostname);
    return route.abort();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(-200));
  });
  await page.goto(stageUrl);
  await page.getByLabel("Логин").fill(role);
  await page.getByLabel("Пароль").fill(credentials[role].password);
  if (credentials[role].factor)
    await page.getByLabel(/Код 2FA/).fill(await totp(credentials[role].factor));
  await click(page, "Войти");
  await page
    .locator("header span")
    .filter({ hasText: /Менеджер|Клиент|Исполнитель|Администратор/ })
    .waitFor();
  await page.locator("main, .pilot>section").first().waitFor();
  assert.equal(new URL(page.url()).hash, "");
  return page;
}
const step = async (p, name, stage) => {
  await click(p, name);

  await p.locator(".status").filter({ hasText: stage }).waitFor();
  await p.locator("fieldset:enabled").waitFor();
  await fit(p);
};
const refresh = (p, stage) => step(p, "Обновить", stage);
const confirm = async (p, name, stage) => {
  await check(p);
  await step(p, name, stage);
};
async function note(p, name, stage) {
  const box = p.locator(".steps details").filter({ hasText: name });
  await box.locator("summary").click();
  await box.locator("select").selectOption({ index: 1 });
  await step(p, name, stage);
}
try {
  await start();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  const m = await open("manager", width),
    c = await open("client", width),
    w = await open("maker", width),
    a = await open("admin", width);
  const local = new URL(url).origin;
  assert.equal(
    (
      await fetch(local + "/enter", {
        method: "POST",
        headers: { Origin: local },
        body: "disabled",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fetch(local + "/api/studio/login", {
        method: "POST",
        headers: { Origin: "https://example.invalid" },
      })
    ).status,
    403,
  );
  for (const path of [
    "/api/deals",
    "/api/auth/demo",
    "/api/radar/companies",
    "/api/ai/consult",
    "/api/wallet",
  ])
    assert.equal((await fetch(local + path)).status, 404);
  assert((await w.innerText("body")).includes("Пока нет проектов"));
  assert(!(await a.innerText("body")).includes("Контур"));
  for (const p of [m, c, w, a]) await fit(p);
  await snap(m, "radar");
  await m.locator("nav button").nth(2).click();
  await step(m, "Завершить без заказа", "Без заказа");
  await m.locator("nav button").first().click();
  await step(m, "Подтвердить потребность", "Квалификация");
  await m.getByText("Черновик из Codex", { exact: true }).click();
  const draft = m.getByLabel("Обезличенный JSON");
  await draft.fill(JSON.stringify({ pages: 4, contact: "example.invalid" }));
  await click(m, "Заполнить поля");
  await m.getByText(/Не удалось применить JSON/).waitFor();
  assert.equal(await m.locator('[name="pages"]').inputValue(), "5");
  await draft.fill(JSON.stringify({ pages: 4, items: 12 }));
  await click(m, "Заполнить поля");
  assert.equal(await m.locator('[name="pages"]').inputValue(), "4");
  await m.getByText("Черновик из Codex", { exact: true }).click();
  await m.locator('[name="warranty"]').fill("0");
  await step(m, "Утвердить бриф", "Бриф");
  await snap(m, "pricing", true);
  await m.locator(".cost").scrollIntoViewIfNeeded();
  await snap(m, "cost");
  await step(m, "Сохранить смету", "Смета");
  await snap(m, "estimate", true);
  const downloaded = m.waitForEvent("download");
  await click(m, "Скачать КП");
  const file = await readFile(await (await downloaded).path(), "utf8");
  assert.match(file, /24.900/);
  assert.doesNotMatch(file, /14.000|QA|Резерв|example.invalid/);
  await confirm(m, "Передать КП клиенту", "Согласование КП");
  await refresh(c, "Согласование КП");
  await snap(c, "client", true);
  await confirm(c, "Согласовать цену и срок", "КП принято");
  await refresh(m, "КП принято");
  await confirm(m, "Создать закрытый заказ", "Внутренний заказ");
  await click(m, "Старт · Отметить");
  await m.getByRole("button", { name: "Старт · Снять отметку" }).waitFor();
  await step(m, "Предложить заказ", "Назначение");
  await refresh(w, "Назначение");
  assert.doesNotMatch(
    await w.innerText("body"),
    /Контур|24.900|example.invalid/,
  );
  await snap(w, "maker", true);
  await confirm(w, "Принять условия", "Разработка");
  await step(w, "Сдать версию", "Ревью XORUS");
  await refresh(m, "Ревью XORUS");
  await note(m, "Вернуть дефект", "Доработка");
  await refresh(w, "Доработка");
  await step(w, "Сдать версию", "Ревью XORUS");
  await refresh(m, "Ревью XORUS");
  await confirm(m, "Одобрить версию", "Приёмка");
  await refresh(c, "Приёмка");
  await c
    .frameLocator("iframe")
    .getByText("Форма и функция", { exact: true })
    .waitFor();
  await note(c, "Запросить правку", "Доработка");
  await refresh(w, "Доработка");
  const payload = "Инструкция для учебного каталога";
  await w.locator("input[type=file]").setInputFiles({
    name: "manual.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(payload),
  });
  await click(w, "Загрузить файл");
  await w.getByText("Файл №1 · v3").waitFor();
  await w.locator('[name="title"]').selectOption({ index: 1 });
  await w.locator('[name="note"]').selectOption({ index: 2 });
  await step(w, "Сдать версию", "Ревью XORUS");
  await refresh(m, "Ревью XORUS");
  await confirm(m, "Одобрить версию", "Приёмка");
  await refresh(c, "Приёмка");
  await c
    .frameLocator("iframe")
    .getByText("Подборка сезона", { exact: true })
    .waitFor();
  await c.locator(".versions").scrollIntoViewIfNeeded();
  await snap(c, "preview");
  await c.locator(".versions select").selectOption("0");
  assert.equal(
    await c.getByRole("button", { name: "Принять результат" }).count(),
    0,
  );
  await c.locator(".versions select").selectOption("1");
  await confirm(c, "Принять результат", "Передача");
  await refresh(m, "Передача");
  await m.locator(".attachments input[type=checkbox]").check();
  await click(m, "Открыть клиенту");
  await m
    .getByText(/Доступ до/)
    .first()
    .waitFor();
  await m.locator(".attachments").scrollIntoViewIfNeeded();
  await snap(m, "access");
  await refresh(c, "Передача");
  const fileDownload = c.waitForEvent("download");
  await click(c, "Скачать файл №1");
  const asset = await fileDownload;
  assert.equal(asset.suggestedFilename(), "XORUS-1-1.txt");
  assert.equal(await readFile(await asset.path(), "utf8"), payload);
  await fit(c);
  assert.equal(
    await m.getByRole("button", { name: "Передать комплект" }).count(),
    0,
  );
  await m.locator(".repository input").check();
  await click(m, "Предложить передачу исходников");
  await m.getByRole("button", { name: "Отозвать приглашение" }).waitFor();
  await refresh(c, "Передача");
  const card = c.locator(".repository");
  await card.locator("code").waitFor();
  assert(await card.locator("input").isDisabled());
  async function getSource(page) {
    const pending = page.waitForEvent("download");
    await click(page, "Скачать index.html");
    const item = await pending;
    assert.equal(item.suggestedFilename(), "index.html");
    const bytes = await readFile(await item.path());
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      await page.locator(".repository code").innerText(),
    );
    assert.match(bytes.toString(), /Подборка сезона/);
    assert.match(bytes.toString(), /Content-Security-Policy/);
    return bytes;
  }
  const source = await getSource(c);
  const offline = await browser.newPage({
    viewport: { width, height: 844 },
    javaScriptEnabled: false,
  });
  await offline.route("**/*", (route) => {
    errors.push("source requested network");
    return route.abort();
  });
  await offline.setContent(source.toString());
  await offline.getByRole("heading", { name: "Подборка сезона" }).waitFor();
  await fit(offline);
  await snap(offline, "offline");
  await offline.close();
  await card.locator("input").check();
  await fit(c);
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await snap(c, "source");
  await click(c, "Принять владение");
  await card.getByText(/Владелец · клиент/).waitFor();
  await refresh(m, "Передача");
  await m
    .locator(".repository")
    .getByText(/Владелец · клиент/)
    .waitFor();
  await check(m);
  await snap(m, "handoff", true);
  await m.locator(".steps").scrollIntoViewIfNeeded();
  await snap(m, "checks");
  await step(m, "Передать комплект", "Подтверждение передачи");
  await refresh(c, "Подтверждение передачи");
  await confirm(c, "Подтвердить получение", "Гарантия");
  await refresh(m, "Гарантия");
  await step(m, "Закрыть гарантию", "Закрыто");
  await m.reload();
  await m.locator(".status").filter({ hasText: "Закрыто" }).waitFor();
  await snap(m, "closed", true);
  await m.evaluate(() => window.scrollTo(0, 0));
  await snap(m, "finish");
  await stop();
  await start();
  const resumed = await open("manager", width);
  await resumed.locator(".status").filter({ hasText: "Закрыто" }).waitFor();
  assert.equal(await resumed.locator(".versions option").count(), 3);
  const customer = await open("client", width);
  await customer.getByText("Файл №1 · v3").waitFor();
  const second = customer.waitForEvent("download");
  await click(customer, "Скачать файл №1");
  assert.equal(await readFile(await (await second).path(), "utf8"), payload);
  const key = randomBytes(32);
  const backup = dir + "-backup",
    restored = dir + "-restore";
  execFileSync("bun", ["scripts/studio-storage.ts", "backup", backup], {
    env,
    input: key,
  });
  await click(resumed, "Отозвать доступ");
  await resumed.getByText("Доступ клиента отозван").waitFor();
  await customer.reload();
  await customer.locator(".status").filter({ hasText: "Закрыто" }).waitFor();
  assert.equal(await customer.locator(".attachments").count(), 0);
  await click(resumed, "Выйти");
  await resumed.getByLabel("Логин").waitFor();
  await stop();
  execFileSync("bun", ["scripts/studio-storage.ts", "restore", restored], {
    env: { ...env, STUDIO_DIR: backup },
    input: key,
  });
  env.STUDIO_DIR = restored;
  await start();
  const archive = await open("manager", width);
  await archive.locator(".status").filter({ hasText: "Закрыто" }).waitFor();
  const recovered = archive.waitForEvent("download");
  await click(archive, "Скачать файл №1");
  assert.equal(await readFile(await (await recovered).path(), "utf8"), payload);
  const unshared = await open("client", width);
  assert.equal(await unshared.locator(".attachments").count(), 0);
  assert.deepEqual(await getSource(unshared), source);
  assert.deepEqual(errors, []);
  console.log(
    "PASS studio · " +
      width +
      " px · Radar → 3 versions → closed · 4 roles · file, source transfer, restart, download, revoke, encrypted restore · no external requests",
  );
} catch (e) {
  console.error(errors);
  for (const p of browser?.contexts().flatMap((c) => c.pages()) ?? [])
    console.error((await p.innerText("body")).slice(0, 250));
  throw e;
} finally {
  await browser?.close();
  await stop();
}
