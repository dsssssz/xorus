import { chromium } from "playwright";
import { browserOptions, hash, source } from "./fixtures.js";
import { explain } from "./standard.js";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3819";
const child = Bun.spawn([process.execPath, "server.js"], {
  env: { ...process.env, PORT: "3819", TEST_MEMORY: "1" },
  stdout: "pipe",
  stderr: "inherit",
});
let browser;
try {
  const urls = {};
  let log = "";
  for await (const chunk of child.stdout) {
    log += new TextDecoder().decode(chunk);
    if (log.trim().split("\n").length === 4) break;
  }
  for (const line of log.trim().split("\n")) {
    const [role, url] = line.split(" ");
    urls[role] = url;
  }
  browser = await chromium.launch(browserOptions);
  const errors = [];
  async function open(role) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    page.setDefaultTimeout(10000);
    await page.route("**/*", (r) => {
      if (new URL(r.request().url()).origin === origin) return r.continue();
      errors.push("external");
      return r.abort();
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => {
      errors.push(d.message());
      d.dismiss();
    });
    await page.goto(urls[role]);
    await page.waitForSelector("nav button");
    return page;
  }
  const [b, s, r, a] = await Promise.all(
    ["buyer", "seller", "reviewer", "admin"].map(open),
  );
  const wait = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
  const shot = async (p, n) => {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "screens/" + n + ".png", fullPage: true });
  };
  async function click(p, name) {
    const el = p.getByRole("button", { name, exact: true }).first();
    await el.click();
  }
  async function show(p, name) {
    await p.reload();
    await p
      .locator("article")
      .filter({ hasText: name })
      .first()
      .getByText("Подробнее")
      .click();
    await wait(p, "Мобильный вид");
  }
  async function api(role, action, id = 4, p = {}, status = 200) {
    const res = await fetch(origin + "/api", {
      method: "POST",
      headers: {
        Origin: origin,
        Authorization: urls[role].split("#")[1],
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, id, ...p }),
    });
    assert.equal(res.status, status, role + " " + action);
    if (status === 200) return res.json();
  }
  const get = async (role, id = 4) =>
    (await api(role, "list")).items.find((x) => x.id === id);
  const deny = (role, action, rev, id = 4) =>
    api(
      role,
      action,
      id,
      { rev, checked: true, score: 4, text: "Повтор" },
      403,
    );
  const widths = [320, 375, 390, 430, 1366];
  for (const width of widths) {
    await b.setViewportSize({ width, height: 812 });
    await b.evaluate(() => document.fonts.ready);
    assert(
      await b.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("nav").getBoundingClientRect().left >= 0,
      ),
      String(width),
    );
    if (width === 375 || width === 1366) await shot(b, "catalog-" + width);
  }
  await b.setViewportSize({ width: 375, height: 812 });
  for (const color of ["#704562", "#276356", "#635b32", "#564b80", "#303136"]) {
    await b.evaluate(
      (c) =>
        document
          .querySelectorAll("button.primary")
          .forEach((el) => (el.style.backgroundColor = c)),
      color,
    );
    await b.waitForTimeout(220);
    await b.screenshot({ path: "screens/" + color.slice(1) + ".png" });
  }
  await click(b, "♡");
  await b.locator("nav").getByText("♥").click();
  await b.locator("h1").getByText("♥").waitFor();
  assert.equal(await b.locator("article").count(), 1);
  await click(b, "Сайты");
  await b.locator("article").nth(1).waitFor();
  for (const i of [0, 1])
    await b.locator("article").nth(i).getByText("Сравнить").click();
  await b.locator("nav").getByText("Сравнить").click();
  await b.locator("h1").getByText("Сравнить").waitFor();
  assert.equal(await b.locator("article").count(), 2);
  console.log("PASS catalogue widths, favourites, comparison");
  async function draft(tab, name, i) {
    await click(s, tab);
    await s.fill("[name=name]", name);
    await s.selectOption("[name=design]", String(i));
    if (tab === "Продать") await s.fill("[name=price]", "12000");
    await s.check("[name=rights]");
    if (i === 3) await shot(s, "draft");
    await click(s, "Создать черновик");
    await wait(s, "Запросить проверку");
  }
  async function review(name) {
    await click(s, "Запросить проверку");
    await wait(s, "В проверке");
    await show(r, name);
    await click(r, "Мобильный вид");
    await r.locator("details").last().locator("summary").click();
    await r.check("input[type=checkbox]");
    await click(r, "Подписать отчёт");
    await wait(r, "Пока пусто");
    await show(s, name);
  }
  await draft("Продать", "XORUS Demo", 3);
  await deny("buyer", "reserve", 0);
  await review("XORUS Demo");
  const bad = (await get("seller")).reports[0];
  assert.equal(bad.issues.length, 9);
  assert(!JSON.stringify(bad).includes("SYNTHETIC"));
  assert.equal(await get("buyer"), undefined);
  await deny("admin", "publish", 2);
  const control = bad.controls.find((c) => c.result === "failed");
  assert.equal(await explain(control), null);
  assert.equal(
    await explain(control, { explain: ({ id }) => "Проверьте " + id }),
    "Проверьте F1",
  );
  await s.locator("summary").first().click();
  await shot(s, "issues");
  await s.selectOption("#design", "0");
  await click(s, "Заменить исходник");
  await wait(s, "Проверка устарела");
  await shot(s, "stale");
  await review("XORUS Demo");
  const good = (await get("seller")).reports[1];
  assert.notEqual(bad.sha, good.sha);
  assert.equal(good.issues.length, 0);
  await show(a, "XORUS Demo");
  await click(a, "Опубликовать");
  await wait(a, "Пока пусто");
  assert(!(await get("buyer")).reports);
  console.log(
    "PASS bad artifact, redaction, blocked publication, stale SHA, retest, private evidence",
  );
  await show(b, "XORUS Demo");
  await shot(b, "buy");
  await click(b, "Купить · тест");
  await wait(b, "Резерв");
  await deny("buyer", "reserve", 6);
  await deny("buyer", "rate", 7);
  await show(s, "XORUS Demo");
  await click(s, "Передать файл");
  await wait(s, "На приёмке");
  const first = await api("buyer", "ticket");
  await api("buyer", "ticket");
  await api("buyer", "download", 4, first, 403);
  await deny("seller", "ticket", 8);
  await deny("buyer", "accept", 8);
  await b.reload();
  await click(b, "Сделки");
  await click(b, "Подробнее");
  await click(b, "Открыть спор");
  await wait(b, "Спор");
  await show(a, "XORUS Demo");
  await click(a, "Вернуть на правки");
  await wait(a, "Пока пусто");
  await show(s, "XORUS Demo");
  await click(s, "Передать файл");
  await wait(s, "На приёмке");
  await click(b, "Обновить");
  await wait(b, "Скачать HTML");
  const download = b.waitForEvent("download");
  await click(b, "Скачать HTML");
  assert.equal(
    hash(await Bun.file(await (await download).path()).text()),
    hash(source(0)),
  );
  await wait(b, "Покупатель · Скачать HTML");
  for (const c of await b.locator("input[type=checkbox]").all())
    await c.check();
  await shot(b, "accept");
  await click(b, "Принять сайт");
  await wait(b, "Оставить отзыв");
  await b.fill("#text", "Нужны правки");
  await click(b, "Оставить отзыв");
  await wait(b, "Демо-отзыв №");
  await deny("buyer", "rate", 14);
  await deny("seller", "rate", 14);
  await show(s, "XORUS Demo");
  await click(s, "Пожаловаться");
  await wait(s, "На рассмотрении");
  await show(a, "XORUS Demo");
  await click(a, "Проверено · оставить отзыв");
  await wait(a, "Пока пусто");
  await click(b, "Сайты");
  await b.locator("summary").click();
  await wait(b, "Нужны правки");
  await shot(b, "profile");
  console.log(
    "PASS reservation, dispute, byte hash, acceptance, negative feedback retained, duplicate denied",
  );
  await draft("Verified", "Внешний демо", 1);
  await click(s, "Запросить проверку");
  await wait(s, "В проверке");
  await deny("seller", "review", 1, 5);
  await show(r, "Внешний демо");
  await r.check("input[type=checkbox]");
  await click(r, "Подписать отчёт");
  await wait(r, "Пока пусто");
  assert.equal((await get("seller", 5)).state, "checked");
  assert.equal(await get("buyer", 5), undefined);
  assert.deepEqual(errors, []);
  const contrast =
    1.05 /
    (0.05 +
      [48, 49, 54].reduce(
        (a, c, i) =>
          a + [0.2126, 0.7152, 0.0722][i] * ((c / 255 + 0.055) / 1.055) ** 2.4,
        0,
      ));
  assert(contrast > 4.5);
  console.log(
    "PASS standalone, self-review denied, zero external requests or JS errors, contrast",
    contrast.toFixed(2),
  );
  await Bun.write(
    "evidence.json",
    JSON.stringify(
      {
        date: new Date(),
        chromium: browser.version(),
        bun: Bun.version,
        widths,
        contrast,
        bad,
        good,
        externalRequests: errors.length,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  child.kill();
}
