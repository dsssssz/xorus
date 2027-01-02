import { operate } from "./operator.js";
import { members } from "./accounts.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "pilot-e2e-"));
import { chromium } from "playwright";
import { browserOptions, hash, source } from "./fixtures.js";
import { explain } from "./standard.js";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3819";
const child = Bun.spawn([process.execPath, "server.js"], {
  env: { ...process.env, PORT: "3819", TEST_MEMORY: "1", PILOT_DIR: dir },
  stdout: "pipe",
  stderr: "inherit",
});
let browser,
  dismissExit = false,
  expectFailure = false;
try {
  const urls = {},
    tokens = {};
  for await (const chunk of child.stdout) {
    if (new TextDecoder().decode(chunk).includes("ready")) break;
  }
  for (const [role] of members) urls[role] = operate(dir, "issue", role);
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
      if (dismissExit && d.message().startsWith("Выйти")) {
        dismissExit = false;
        return d.dismiss();
      }
      if (expectFailure && d.message().startsWith("Действие недоступно")) {
        expectFailure = false;
        return d.dismiss();
      }
      if (d.type() === "confirm") return d.accept();
      errors.push(d.message());
      d.dismiss();
    });
    await page.goto(urls[role]);
    if (role === "pilot1") {
      await page.check("form input[type=checkbox]");
      await click(page, "Создать профиль");
    }
    await page.waitForSelector("nav button", { state: "attached" });
    tokens[role] = await page.evaluate(() => sessionStorage.token);
    return page;
  }
  const [b, s, r, a] = await Promise.all(
    ["buyer", "seller", "reviewer", "admin"].map(open),
  );
  const wait = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
  async function comparisonShots(p, n) {
    if (!process.env.UI_SHOTS) return;
    const initial = p.viewportSize();
    const coords = await p.evaluate(() => [
      scrollY,
      document.querySelector("main").scrollTop,
    ]);
    for (const width of [375, 390, 1366]) {
      await p.setViewportSize({ width, height: 812 });
      await p.evaluate(() => {
        scrollTo(0, 0);
        document.querySelector("main").scrollTop = 0;
      });
      if (n === "passport")
        await p
          .locator(".passport")
          .first()
          .evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.waitForTimeout(260);
      await p.screenshot({
        path: process.env.UI_SHOTS + "/" + n + "-" + width + ".png",
      });
    }
    await p.setViewportSize(initial);
    await p.evaluate(([w, y]) => {
      scrollTo(0, w);
      document.querySelector("main").scrollTop = y;
    }, coords);
  }
  const shot = async (p, n) => {
    if (["buy", "dialog", "package-library", "package-failed"].includes(n))
      await comparisonShots(p, n === "package-failed" ? "passport" : n);
    await p.evaluate(() => document.fonts.ready);
    const original = p.viewportSize();
    const height = await p.evaluate(() => {
      const main = document.querySelector("main");
      return Math.max(
        document.documentElement.scrollHeight,
        innerHeight + main.scrollHeight - main.clientHeight,
      );
    });
    if (height > original.height)
      await p.setViewportSize({ ...original, height });
    await p.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector("main").scrollTop = 0;
    });
    await p.screenshot({ path: "screens/" + n + ".png", fullPage: true });
    await p.setViewportSize(original);
  };
  async function click(p, name) {
    if (name === "Обновить") await p.locator("#demo summary").click();
    const el = p.getByRole("button", { name, exact: true }).first();
    await el.click();
  }
  async function show(p, name) {
    await p.reload();
    await p
      .locator("article")
      .filter({ hasText: name })
      .first()
      .getByRole("button", { name: "Подробнее" })
      .click();
    await wait(p, "Поставка v");
  }
  async function api(role, action, id = 4, p = {}, status = 200) {
    const res = await fetch(origin + "/api", {
      method: "POST",
      headers: {
        Origin: origin,
        Authorization: tokens[role],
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
  const field = b.getByRole("searchbox", { name: "Найти сайт", exact: true });
  const hint = b.locator(".hint");
  await b.setViewportSize({ width: 375, height: 812 });
  assert.equal(await hint.getAttribute("aria-hidden"), "true");
  await field.focus();
  await b.evaluate(() => {
    window.observedHints = [];
    window.searchEvents = 0;
    window.initialCard = document.querySelector(".lot");
    document
      .querySelector(".query input")
      .addEventListener("input", () => window.searchEvents++);
    new MutationObserver(() =>
      window.observedHints.push(document.querySelector(".hint")?.textContent),
    ).observe(document.querySelector(".hint"), { childList: true });
  });
  await field.blur();
  await b.waitForFunction(
    () => document.querySelector(".hint").textContent === "Найти Forma",
  );
  await b.screenshot({ path: "screens/search-hint.png" });
  assert.equal(await field.inputValue(), "");
  assert(
    await b.evaluate(() => {
      const i = observedHints.indexOf("Найти сайт");
      return (
        i >= 0 &&
        observedHints[i + 1] === "Найти сай" &&
        observedHints.includes("Найти F") &&
        searchEvents === 0 &&
        initialCard === document.querySelector(".lot")
      );
    }),
  );
  await field.focus();
  await b.waitForTimeout(180);
  assert.equal(await hint.textContent(), "");
  await field.pressSequentially("Gro");
  await field.press("ArrowLeft");
  await b.waitForTimeout(250);
  assert.equal(await field.evaluate((el) => el.selectionStart), 2);
  await field.blur();
  await b.waitForTimeout(250);
  assert.equal(await field.inputValue(), "Gro");
  assert.equal(await hint.textContent(), "");
  assert.deepEqual(await b.locator(".lot b").allTextContents(), ["Grove"]);
  await field.fill("");
  await field.dispatchEvent("compositionstart");
  await field.blur();
  await b.waitForTimeout(200);
  assert.equal(await hint.textContent(), "");
  await field.dispatchEvent("compositionend");
  await b.waitForFunction(
    () => document.querySelector(".hint").textContent.length > 1,
  );
  await b.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await b.waitForTimeout(200);
  assert.equal(await hint.textContent(), "");
  await b.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await b.waitForFunction(
    () => document.querySelector(".hint").textContent.length > 1,
  );
  await b.emulateMedia({ reducedMotion: "reduce" });
  await b.waitForTimeout(200);
  assert.equal(await hint.textContent(), "");
  assert.equal(await field.getAttribute("placeholder"), "Найти сайт");
  console.log(
    "PASS type/delete, exact accessible label, no input or grid writes, focus, caret, blur, synthetic IME and visibility, reduced motion",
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
    assert(
      await b.evaluate(() => {
        const nav = document.querySelector("nav"),
          main = document.querySelector("main");
        return (
          (innerWidth >= 650 ||
            main.getBoundingClientRect().bottom <=
              nav.getBoundingClientRect().top) &&
          main.scrollWidth <= main.clientWidth &&
          [...nav.querySelectorAll("button")].every(
            (b) => b.offsetHeight >= 44 && b.offsetWidth >= 44,
          ) &&
          !main.innerText.includes("·") &&
          !main.innerText.includes("Studio Demo") &&
          (innerWidth >= 650 ||
            document.querySelector(".query").offsetWidth > innerWidth * 0.67)
        );
      }),
    );
    if (width < 650)
      assert(
        await b.evaluate(() => {
          const main = document.querySelector("main");
          main.scrollTop = main.scrollHeight;
          const bottom = document
            .querySelector("nav")
            .getBoundingClientRect().top;
          const clear = [
            ...document.querySelectorAll("article:last-child .marks button"),
          ].every((el) => el.getBoundingClientRect().bottom <= bottom);
          main.scrollTop = 0;
          return clear;
        }),
      );
    const measures = await b.evaluate(() => {
      const targets = [
        ...document.querySelectorAll(
          "header button:not([hidden]),header summary,nav button,#categories button,.marks button,#filter,[type=search]",
        ),
      ].filter(
        (el) =>
          el.getClientRects().length &&
          (!el.closest("details") || el.tagName === "SUMMARY"),
      );
      const min = Math.min(
        ...targets.map((el) => Math.min(el.offsetWidth, el.offsetHeight)),
      );
      return {
        columns: getComputedStyle(
          document.querySelector(".grid"),
        ).gridTemplateColumns.split(" ").length,
        min,
        loaded: [...document.fonts].some(
          (f) => f.family === "Onest" && f.status === "loaded",
        ),
      };
    });
    console.log("UI", width, JSON.stringify(measures));
    assert(
      measures.loaded &&
        measures.min >= 44 &&
        measures.columns === (width < 650 ? 2 : 3),
    );
    const ray = b.locator(".marks [data-a=ray]").first();
    await ray.press("Enter");
    const panel = b.locator("#ray");
    await panel.waitFor();
    assert.match(await panel.innerText(), /5\/6/);
    assert(
      await panel.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && el.getAnimations().length === 0,
      ),
    );
    const slider = panel.getByRole("slider");
    await slider.press("End");
    assert.equal(await slider.inputValue(), "100");
    await slider.press("Home");
    assert.equal(await slider.inputValue(), "0");
    await slider.press("End");
    if (width === 390) {
      await slider.press("Home");
      for (let n = 0; n < 6; n++) await slider.press("PageUp");
      assert.equal(await slider.inputValue(), "60");
      await b.screenshot({ path: "screens/ray.png" });
    }
    await b.keyboard.press("Escape");
    assert(await ray.evaluate((el) => el === document.activeElement));
    await b.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector("main").scrollTop = 0;
    });
    await shot(b, "catalog-" + width);
  }
  console.log(
    "PASS mobile dock active area, last row clearance, wide search, hidden empty seller profile",
  );
  await b.emulateMedia({ reducedMotion: "no-preference" });
  await b.setViewportSize({ width: 375, height: 500 });
  await b.evaluate(() => (document.querySelector("main").scrollTop = 9999));
  await b.waitForTimeout(250);
  assert.equal(await hint.textContent(), "");
  await b.evaluate(() => (document.querySelector("main").scrollTop = 0));
  await b.waitForFunction(
    () => document.querySelector(".hint").textContent.length > 0,
  );
  await b.setViewportSize({ width: 1366, height: 812 });
  console.log("PASS offscreen hint pause and resume");
  const previousSize = b.viewportSize();
  await b.setViewportSize({ width: 375, height: 812 });
  const demo = b.locator("#demo summary");
  const frame = async (n) => {
    if (process.env.UI_SHOTS)
      await b.screenshot({
        path: process.env.UI_SHOTS + "/frames/" + n + ".png",
      });
  };
  let lists = 0;
  const countLists = (req) => {
    if (req.postData()?.includes('"action":"list"')) lists++;
  };
  b.on("request", countLists);
  await b.locator("nav [aria-current]").click();
  await b.waitForTimeout(200);
  b.off("request", countLists);
  assert.equal(lists, 0);
  await demo.focus();
  await frame("menu1");
  await b.keyboard.press("Enter");
  await frame("menu2");
  await b.waitForTimeout(240);
  await frame("menu3");
  await b.keyboard.press("ArrowDown");
  assert.equal(await b.evaluate(() => document.activeElement.id), "mode");
  await b.keyboard.press("Escape");
  assert(
    await demo.evaluate(
      (e) => e === document.activeElement && !e.parentElement.open,
    ),
  );
  await demo.click();
  dismissExit = true;
  await b.locator("#logout").click();
  assert(!dismissExit);
  await b.locator("h1").click({ position: { x: 5, y: 10 } });
  assert(!(await b.locator("#demo").evaluate((e) => e.open)));
  await b.locator("#filter").click();
  await b.waitForTimeout(250);
  await frame("more1");
  await b.locator("#more summary").press("Enter");
  await b.waitForTimeout(45);
  await frame("more2");
  await b.waitForTimeout(260);
  assert(await b.locator("#apply").isVisible());
  await frame("more3");
  await b.locator("#more summary").press("Enter");
  await b.waitForTimeout(250);
  await b.keyboard.press("Escape");
  for (const width of widths) {
    await b.setViewportSize({ width, height: 812 });
    assert(
      await b.evaluate(() => {
        const title = document.querySelector(".lot b"),
          text = title.textContent;
        document.documentElement.style.fontSize = "200%";
        title.textContent =
          "Длинное русское название студии архитектурного проектирования";
        const ok = [
          document.documentElement,
          ...document.querySelectorAll("main,nav,.lot"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1);
        title.textContent = text;
        document.documentElement.style.fontSize = "";
        return ok;
      }),
      "text zoom " + width,
    );
  }
  await b.setViewportSize(previousSize);
  console.log(
    "PASS active tab no list, menu arrows/Escape, cancelled exit, outside click, accordion, five catalogue widths 200% root text",
  );
  if (process.env.UI_SHOTS) {
    await comparisonShots(b, "catalog");
    await b.locator("#demo summary").click();
    await comparisonShots(b, "menu");
    await b.locator("#demo summary").click();
    await b.locator("#filter").click();
    await comparisonShots(b, "filters");
    await b.keyboard.press("Escape");
  }
  const trigger = b.locator("#filter"),
    dialog = b.locator("#filters");
  const favorite = b.locator("[data-a=fav]").first(),
    comparison = b.locator("[data-a=compare]").first();
  const snap = async (name) => {
    await b.waitForTimeout(300);
    await b.screenshot({ path: "screens/" + name + ".png" });
  };
  const names = () => b.locator(".lot b").allTextContents();
  assert.equal(await trigger.getAttribute("aria-label"), "Фильтры");
  await trigger.focus();
  await b.keyboard.press("Enter");
  await snap("filter-desktop");
  assert(await dialog.isVisible());
  await b.keyboard.press("Escape");
  assert(await trigger.evaluate((el) => el === document.activeElement));
  for (const width of widths.slice(0, 4)) {
    await b.setViewportSize({ width, height: 812 });
    await trigger.click();
    await b.waitForTimeout(270);
    assert(
      await dialog.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth &&
          d.getBoundingClientRect().bottom <= innerHeight + 1,
      ),
    );
    await b.locator('[data-niche="Интерьер"]').click();
    assert.deepEqual(await names(), ["Grove"]);
    assert.equal(await trigger.innerText(), "1");
    assert(!(await dialog.isVisible()));
    if (width === 375) {
      await b.waitForFunction(
        () => document.querySelector(".hint").textContent === "Найти Grove",
      );
      await snap("filter-selected");
      await trigger.click();
      await snap("filter-open");
    } else await trigger.click();
    await b.locator("#resetFilters").click();
    assert.equal(await trigger.innerText(), "");
    assert.deepEqual(await names(), ["Forma", "Grove", "Orbit"]);
  }
  await b.setViewportSize({ width: 375, height: 812 });
  await trigger.click();
  await b.locator('[data-order="2"]').click();
  assert.deepEqual(await names(), ["Grove", "Orbit", "Forma"]);
  await trigger.click();
  await b.locator('[data-order="1"]').click();
  assert.deepEqual(await names(), ["Forma", "Orbit", "Grove"]);
  await b.fill("[type=search]", "or");
  assert.deepEqual(await names(), ["Forma", "Orbit"]);
  await trigger.click();
  await b.locator("#resetFilters").click();
  await b.locator('[data-category="Интерьер"]').press("Enter");
  assert.equal(await trigger.innerText(), "1");
  assert.deepEqual(await names(), ["Grove"]);
  await b.locator('[data-category=""]').click();
  assert.equal(await trigger.innerText(), "");
  await field.fill("нет-такого-сайта");
  assert.equal(await b.locator(".lot").count(), 0);
  await click(b, "Очистить фильтры");
  assert.equal(await field.inputValue(), "");
  await b.locator("#rayHelp").click();
  await wait(b, "Как читать паспорт");
  await b.locator("#ray .panelHead button").click();
  await favorite.focus();
  await b.waitForTimeout(50);
  assert(await favorite.evaluate((el) => el === document.activeElement));
  await b.keyboard.press("Space");
  await comparison.click();
  await b.evaluate(() => {
    scrollTo(0, 0);
    document.querySelector("main").scrollTop = 0;
  });
  await snap("selected");
  assert.equal(
    await favorite.locator("path").evaluate((el) => getComputedStyle(el).fill),
    "rgb(210, 58, 73)",
  );
  console.log(
    "PASS Onest, X-Ray keyboard bounds, focus return, reduced motion, empty reset and red heart",
  );
  for (const btn of [favorite, comparison]) {
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
    assert(
      await btn.evaluate((el) => {
        el.click();
        el.click();
        el.click();
        return (
          el.getAttribute("aria-pressed") === "false" &&
          el.clientHeight >= 44 &&
          el.clientWidth >= 44
        );
      }),
    );
  }
  await b.emulateMedia({ reducedMotion: "reduce" });
  await favorite.click();
  await comparison.click();
  await trigger.click();
  assert.equal(await b.evaluate(() => document.getAnimations().length), 0);
  await b.keyboard.press("Escape");
  await favorite.click();
  await comparison.click();
  await b.emulateMedia({ reducedMotion: "no-preference" });
  await b.evaluate(() => {
    scrollTo(0, 0);
    document.querySelector("main").scrollTop = 0;
  });
  console.log(
    "PASS responsive sheet, keyboard and focus, Escape, sorting, search, filter and reset, rapid taps, reduced motion",
  );
  await b.setViewportSize({ width: 375, height: 812 });
  for (const color of ["#704562", "#276356", "#635b32", "#564b80", "#303136"]) {
    await b.evaluate(
      (c) =>
        document
          .querySelectorAll("html")
          .forEach((el) => el.style.setProperty("--accent", c)),
      color,
    );
    await b.waitForTimeout(220);
    await b.screenshot({ path: "screens/" + color.slice(1) + ".png" });
  }
  await b.locator("[data-a=fav]").first().click();
  await b.locator("nav").getByText("Избранное").click();
  await b.locator("h1").getByText("Избранное").waitFor();
  assert.equal(await b.locator("nav [aria-current]").innerText(), "Избранное");
  assert.equal(await b.locator("article").count(), 1);
  await click(b, "Сайты");
  await b.locator("article").nth(1).waitFor();
  for (const i of [0, 1])
    await b.locator("article").nth(i).locator("[data-a=compare]").click();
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
    await r.locator(".meta > summary").first().click();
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
  await s.locator(".passport .failed").first().waitFor();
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
  await b.reload();
  await trigger.click();
  await b.locator("#more summary").click();
  await b.fill("[data-facet=min]", "11000");
  await b.fill("[data-facet=max]", "13000");
  await b.selectOption("[data-facet=delivery]", "Исходник со стилями");
  await b.selectOption("[data-facet=license]", "Один проект");
  await b.selectOption("[data-facet=stack]", "HTML и CSS");
  await b.selectOption("[data-facet=verified]", "Проверено в объёме профиля");
  await b.locator("#apply").scrollIntoViewIfNeeded();
  await snap("facets");
  await click(b, "Применить");
  assert.deepEqual(await names(), ["XORUS Demo"]);
  await trigger.click();
  await b.fill("[data-facet=max]", "11001");
  await click(b, "Применить");
  await wait(b, "Пока пусто");
  await click(b, "Очистить фильтры");
  assert.equal((await names()).length, 4);
  console.log(
    "PASS combined budget, scope, license, stack, verification and empty-state reset",
  );
  await show(b, "XORUS Demo");
  const third = await open("third");
  await third.locator("#demo summary").click();
  await click(third, "Мои продажи");
  await wait(third, "Мои сайты");
  assert.equal(
    (await api("third", "list", 4, { mode: "seller" })).me.uid,
    "third",
  );
  assert.equal(await get("third", 5), undefined);
  let childRequests = 0;
  b.on("request", (req) => {
    if (
      !req.isNavigationRequest() &&
      req.frame() !== b.mainFrame() &&
      /^https?:/.test(req.url())
    )
      childRequests++;
  });
  for (const width of [320, 375, 390, 430, 1366]) {
    await b.setViewportSize({ width, height: 812 });
    await click(b, "Тест-драйв");
    const frame = b.frameLocator("#drive iframe");
    await frame.locator("img").waitFor();
    assert(
      await frame.locator("body").evaluate(() => {
        try {
          void sessionStorage.length;
          return false;
        } catch {
          return self.origin === "null";
        }
      }),
    );
    assert.equal(await frame.locator("script,form,a").count(), 0);
    if (width === 375) await b.screenshot({ path: "screens/drive.png" });
    await click(b, "Компьютер");
    await frame.locator('img[alt*="1366"]').waitFor();
    if (width === 1366)
      await b.screenshot({ path: "screens/drive-desktop.png" });
    const old = await frame.locator("img").getAttribute("src");
    await click(b, "Контакты");
    await b.waitForTimeout(180);
    assert(old !== (await frame.locator("img").getAttribute("src")));
    await b.keyboard.press("Escape");
    await b.locator("#drive").waitFor({ state: "detached" });
    await wait(b, "Поставка v2");
  }
  await b.setViewportSize({ width: 375, height: 812 });
  assert.equal(childRequests, 0);
  console.log(
    "PASS five test-drive widths, sandbox opaque origin, switching and contact navigation, Escape, no HTTP from frame",
  );
  assert.notEqual(b.context(), s.context());
  await s.locator("#inbox").click();
  await wait(s, "Последние 250");
  const before = await s.locator("#inbox").textContent();
  let polls = 0;
  s.on("request", (req) => {
    if (req.postData()?.includes('"action":"mail"')) polls++;
  });
  await s.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const paused = polls;
  await click(b, "Написать продавцу");
  const noteBytes = Buffer.from("Тестовый список");
  await b.setInputFiles("#noteFile", {
    name: "list.txt",
    mimeType: "text/plain",
    buffer: noteBytes,
  });
  await b.fill("textarea", "Есть ли инструкция для <index.html>?");
  await click(b, "Отправить");
  await wait(b, "Есть ли инструкция");

  await s.waitForTimeout(2300);
  assert.equal(polls, paused);
  assert.equal(await s.locator("[data-mid]").count(), 0);
  await s.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await s.locator("[data-mid]").first().waitFor();
  assert.notEqual(await s.locator("#inbox").textContent(), before);
  await shot(s, "mail");
  await click(s, "Отметить прочитанными");
  await s.locator("[data-mid]").first().click();
  await wait(s, "Есть ли инструкция");
  const noteDownload = s.waitForEvent("download");
  await click(s, "Скачать list.txt");
  assert.equal(
    hash(await Bun.file(await (await noteDownload).path()).bytes()),
    hash(noteBytes),
  );
  await shot(s, "note");
  await b.locator(".bubble small").filter({ hasText: "Прочитано" }).waitFor();
  await b.fill("textarea", "Мой черновик");
  await b.locator("textarea").evaluate((el) => el.setSelectionRange(2, 5));
  await s.fill("textarea", "Да, в карточке есть инструкция по размещению.");
  await click(s, "Отправить");
  await wait(s, "Да, в карточке");
  await wait(b, "Да, в карточке");
  assert.deepEqual(
    await b
      .locator("textarea")
      .evaluate((el) => [
        el.value,
        el.selectionStart,
        el.selectionEnd,
        el === document.activeElement,
      ]),
    ["Мой черновик", 2, 5, true],
  );
  await shot(b, "live");
  await shot(s, "dialog");
  const msg = {
    message: "Спасибо за ответ",
    version: 2,
    peer: "seller",
    nonce: crypto.randomUUID(),
  };
  const pair = await Promise.all([
    api("buyer", "message", 4, msg),
    api("buyer", "message", 4, msg),
  ]);
  assert.equal(pair[0].mid, pair[1].mid);
  await wait(s, "Спасибо за ответ");
  assert.equal(
    await s.locator(".bubble").filter({ hasText: "Спасибо за ответ" }).count(),
    1,
  );
  console.log(
    "PASS live inbox and unread counter, hidden pause, receipt, draft and selection, duplicate-free conversation",
  );
  for (const who of ["third", "admin", "reviewer"]) {
    assert(
      !(await api(who, "list")).mail.some(
        (m) => m.item === 4 && m.peer !== "system",
      ),
    );
    await api(who, "message", 4, { ...msg, peer: "buyer" }, 403);
  }
  assert(
    (await api("buyer", "list")).mail.some(
      (m) => m.seen && m.body.includes("<index.html>"),
    ),
  );
  await click(b, "← Назад");
  await wait(b, "Поставка v");
  console.log(
    "PASS member mode, conversation delivery and receipt, nonce replay, private messages excluded from staff and third party",
  );
  await shot(b, "buy");
  await b.check("#agree");
  await click(b, "Купить (тест)");
  await wait(b, "Резерв");
  assert.equal(await get("third"), undefined);
  await api("third", "message", 4, msg, 403);
  await deny("third", "send", 7);
  await deny("third", "ticket", 7);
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
  await a.fill("#reason", "Повторить передачу файла");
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
  await wait(b, "Покупатель — Скачать HTML");
  for (const c of await b.locator("input[type=checkbox]").all())
    await c.check();
  await shot(b, "accept");
  await click(b, "Принять сайт");
  await wait(b, "Оставить отзыв");
  await click(b, "Сделки");
  await click(b, "Мои покупки (1)");
  await wait(b, "Скачать версию");
  await shot(b, "library");
  async function downloadFromLibrary(label) {
    const pending = b.waitForEvent("download");
    await click(b, label);
    return (await pending).path();
  }
  const proofBtn = b.locator('[data-a="proof"]').first();
  const bounds = await proofBtn.boundingBox();
  const failOnce = async (route) => {
    if (route.request().postDataJSON()?.action !== "proof")
      return route.fallback();
    await b.waitForTimeout(400);
    await route.fulfill({ status: 503, body: "{}" });
  };
  await b.route(origin + "/api", failOnce);
  expectFailure = true;
  await proofBtn.click();
  assert(await proofBtn.isDisabled());
  assert.equal((await proofBtn.boundingBox()).width, bounds.width);
  await b.waitForSelector('[data-a="proof"][aria-busy=false]');
  await b.unroute(origin + "/api", failOnce);
  assert(!expectFailure && (await proofBtn.isEnabled()));
  console.log("PASS document 503, fixed busy width and retry enabled");
  const doc = await downloadFromLibrary("Документ JSON"),
    artifact = await downloadFromLibrary("Скачать версию");
  const proof = await Bun.file(doc).json();
  assert.equal(hash(await Bun.file(artifact).bytes()), hash(source(0)));
  const verified = Bun.spawnSync([
    process.execPath,
    "receipt.js",
    doc,
    artifact,
    join(dir, proof.manifest.issuer + ".pub"),
  ]);
  assert.equal(verified.exitCode, 0);
  await click(b, "Диалог");
  await wait(b, "Спасибо за ответ");
  await click(b, "← Назад");
  await click(b, "Сделка и поддержка");
  await wait(b, "Оставить отзыв");
  console.log(
    "PASS mobile purchase library, downloads, offline Ed25519 CLI, prior chat and deal",
  );
  await b.fill("#text", "Нужны правки");
  await click(b, "Оставить отзыв");
  await wait(b, "Демо-отзыв №");
  await deny("buyer", "rate", 14);
  await deny("seller", "rate", 14);
  await show(s, "XORUS Demo");
  await click(s, "Пожаловаться");
  await wait(s, "На рассмотрении");
  await show(a, "XORUS Demo");
  await click(a, "Проверено, оставить отзыв");
  await wait(a, "Пока пусто");
  await click(b, "Сайты");
  await b.locator(".profile summary").first().click();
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
  const html = await Bun.file("example.html").text();
  const blob = (content) => ({
    name: "sample.html",
    type: "text/html",
    bytes: Buffer.from(content).toString("base64"),
  });
  const create = {
    name: "Тест",
    price: 50,
    external: false,
    license: "Один проект",
    rights: true,
    design: 4,
    key: crypto.randomUUID(),
  };
  for (const file of [
    blob("x".repeat(32769)),
    blob(html.replace("</main>", "<script>void 0</script></main>")),
    blob(html.replace("#about", "https://example.invalid/")),
    { ...blob(html), bytes: "/w==" },
    { ...blob(html), name: "x.zip" },
  ])
    await api("seller", "create", 6, { ...create, file }, 403);
  await api(
    "seller",
    "create",
    6,
    { ...create, rights: false, file: blob(html) },
    403,
  );
  await click(s, "Продать");
  await s.fill("[name=name]", "Бюро");
  await s.fill("[name=price]", "7500");
  await s.selectOption("[name=design]", "4");
  await s.setInputFiles("#file", "example.html");
  await s.check("[name=rights]");
  await shot(s, "intake");
  await click(s, "Создать черновик");
  await wait(s, "Карантин");
  await click(s, "Запросить проверку");
  await wait(s, "В проверке");
  await deny("seller", "review", 1, 6);
  await api("reviewer", "review", 6, { rev: 1, checked: false }, 403);
  await show(r, "Бюро");
  await r.selectOption("#outcome", "failed");
  await r
    .locator(".passport summary")
    .filter({ hasText: "Пройдено" })
    .first()
    .click();
  await wait(r, "section × 1");
  await r.fill("#note", "В структуре нет списка ul для групп");
  await r.check("input[type=checkbox]");
  await shot(r, "manual");
  await click(r, "Подписать отчёт");
  await wait(r, "Пока пусто");
  await deny("admin", "publish", 2, 6);
  await deny("reviewer", "review", 1, 6);
  assert.equal((await get("seller", 6)).reports[0].complete, false);
  await show(s, "Бюро");
  await s.locator(".passport .failed").first().waitFor();
  await wait(s, "В структуре нет списка");
  await shot(s, "private");
  const revised = html.replace(
    "<p>Синтетический пример</p>",
    "<ul><li>Группа А</li><li>Группа Б</li></ul>",
  );
  await s.setInputFiles("#file", {
    name: "v2.html",
    mimeType: "text/html",
    buffer: Buffer.from(revised),
  });
  await s.check("#consent");
  await click(s, "Заменить исходник");
  await wait(s, "Проверка устарела");
  await click(s, "Запросить проверку");
  await wait(s, "В проверке");
  await show(r, "Бюро");
  await r.selectOption("#outcome", "na");
  await r.fill("#note", "В документе отсутствуют поля и формы");
  await r.check("input[type=checkbox]");
  await click(r, "Подписать отчёт");
  await wait(r, "Пока пусто");
  await show(a, "Бюро");
  await click(a, "Опубликовать");
  await wait(a, "Пока пусто");
  const uploaded = (await get("seller", 6)).reports;
  assert.equal(uploaded[0].sha, hash(html));
  assert.equal(uploaded[1].sha, hash(revised));
  assert.equal(uploaded[1].complete, true);
  assert.equal(
    uploaded[1].controls.find((c) => c.id === "R1").result,
    "not tested",
  );
  const publicView = await get("buyer", 6);
  assert(
    !publicView.reports &&
      !publicView.upload.key &&
      !JSON.stringify(publicView).includes("Группа А"),
  );
  await deny("buyer", "ticket", 6, 6);
  await show(b, "Бюро");
  assert.equal(await b.locator("article img").count(), 0);
  await wait(b, "Тест-драйв недоступен");
  await api("buyer", "drive", 6, { rev: 6 }, 403);
  await b.check("#agree");
  await click(b, "Купить (тест)");
  await wait(b, "Резерв");
  await show(s, "Бюро");
  await click(s, "Передать файл");
  await wait(s, "На приёмке");
  await deny("reviewer", "ticket", 8, 6);
  await click(b, "Обновить");
  await wait(b, "Скачать HTML");
  const received = b.waitForEvent("download");
  await click(b, "Скачать HTML");
  assert.equal(
    hash(await Bun.file(await (await received).path()).bytes()),
    hash(revised),
  );
  await wait(b, "Покупатель — Скачать HTML");
  console.log(
    "PASS static intake, quarantine, consent, manual rejection, new SHA, N/A, private byte delivery",
  );
  await b.fill("#reason", "Как повторить скачивание файла?");
  await click(b, "Обратиться в поддержку");
  await wait(b, "Заявка №6");
  await show(a, "Бюро");
  await a.fill("#reason", "Запросите правки для повторной передачи");
  await click(a, "Ответить на заявку");
  await wait(a, "Пока пусто");
  await click(b, "Обновить");
  await wait(b, "Есть ответ");
  await shot(b, "support");
  console.log("PASS support question, admin answer and status");
  urls.pilot1 = operate(dir, "enroll", "pilot1");
  const guest = await open("pilot1");
  await s.reload();
  await click(s, "Продать");
  await s.fill("[name=name]", "Ирис сайт");
  await s.selectOption("[name=recipient]", "pilot1");
  await s.fill("[name=price]", "8000");
  await s.check("[name=rights]");
  await shot(s, "direct-draft");
  await click(s, "Создать черновик");
  await review("Ирис сайт");
  await show(a, "Ирис сайт");
  await click(a, "Опубликовать");
  await wait(a, "Пока пусто");
  await guest.reload();
  await wait(guest, "Готовые сайты");
  assert.equal(await guest.getByText("Ирис сайт").count(), 0);
  await click(guest, "Сделки");
  await wait(guest, "Открыть условия");
  await shot(guest, "invitation");
  await click(guest, "Открыть условия");
  await wait(guest, "Ирис сайт");
  await shot(guest, "direct");
  await guest.check("#agree");
  await click(guest, "Купить (тест)");
  await wait(guest, "Резерв");
  await show(s, "Ирис сайт");
  await click(s, "Передать файл");
  await wait(s, "На приёмке");
  await click(guest, "Обновить");
  await click(guest, "Скачать HTML");
  await wait(guest, "Принять сайт");
  for (const c of await guest.locator("article input[type=checkbox]").all())
    await c.check();
  await click(guest, "Принять сайт");
  await wait(guest, "Оставить отзыв");
  await click(guest, "Сделки");
  await click(guest, "Мои покупки (1)");
  await wait(guest, "Скачать версию");
  await shot(guest, "direct-library");
  console.log(
    "PASS enrolled buyer, private invitation outside search, accepted version in library",
  );
  const setTitle = "Мастерская страниц";
  const sources = await Promise.all(
    ["index.html", "about.html"].map(async (name) => ({
      name,
      mimeType: "text/html",
      buffer: Buffer.from(await Bun.file("samples/static/" + name).bytes()),
    })),
  );
  const badSet = [
    sources[0],
    {
      ...sources[1],
      buffer: Buffer.from(
        sources[1].buffer.toString().replace('id="team"', 'id="old"'),
      ),
    },
  ];
  await click(s, "Продать");
  await s.fill("[name=name]", setTitle);
  await s.fill("[name=price]", "11500");
  await s.selectOption("[name=design]", "4");
  await s.setInputFiles("#file", badSet);
  await s.check("[name=rights]");
  await shot(s, "package-intake");
  await click(s, "Создать черновик");
  await wait(s, "Карантин");
  async function reviewSet() {
    await click(s, "Запросить проверку");
    await wait(s, "В проверке");
    await show(r, setTitle);
    assert.equal(await r.locator("article img,iframe").count(), 0);
    await r.check("article input[type=checkbox]");
    await click(r, "Подписать отчёт");
    await wait(r, "Пока пусто");
    await show(s, setTitle);
  }
  await reviewSet();
  const oldSet = (await get("seller", 8)).reports[0];
  assert(
    !oldSet.complete &&
      oldSet.controls.some((c) => c.id === "F3" && c.result === "failed"),
  );
  assert.equal(await get("buyer", 8), undefined);
  await deny("admin", "publish", 2, 8);
  await s.locator(".passport .failed").first().waitFor();
  await shot(s, "package-failed");
  await s.setInputFiles("#file", sources);
  await s.check("#consent");
  await click(s, "Заменить исходник");
  await wait(s, "Проверка устарела");
  await reviewSet();
  const newSet = (await get("seller", 8)).reports[1];
  assert(
    newSet.complete &&
      newSet.sha !== oldSet.sha &&
      newSet.manifestSha !== oldSet.manifestSha,
  );
  assert.equal(
    newSet.manifest.files[0].sha256,
    oldSet.manifest.files[0].sha256,
  );
  assert.notEqual(
    newSet.manifest.files[1].sha256,
    oldSet.manifest.files[1].sha256,
  );
  await show(a, setTitle);
  await click(a, "Опубликовать");
  await wait(a, "Пока пусто");
  await show(b, setTitle);
  await wait(b, "Тест-драйв недоступен");
  assert.equal(await b.locator("article img,iframe").count(), 0);
  await b.locator("article [data-a=ray]").click();
  assert.equal(await b.locator("#ray img,#ray iframe,#ray input").count(), 0);
  await b.keyboard.press("Escape");
  const summary = await get("buyer", 8);
  assert(
    !summary.reports &&
      !JSON.stringify(summary).includes("Учебная команда") &&
      !JSON.stringify(summary).includes(sources[1].buffer.toString("base64")),
  );
  await api("buyer", "drive", 8, { rev: summary.rev }, 403);
  await api("buyer", "copyTicket", 8, { rev: summary.rev }, 403);
  await b.locator(".package > summary").click();
  await shot(b, "package-terms");
  await b.check("#agree");
  await click(b, "Купить (тест)");
  await wait(b, "Резерв");
  await show(s, setTitle);
  await click(s, "Передать файл");
  await wait(s, "На приёмке");
  await click(b, "Обновить");
  const firstSet = await downloadFromLibrary("Скачать пакет");
  assert.equal(hash(await Bun.file(firstSet).bytes()), newSet.sha);
  await wait(b, "Принять сайт");
  for (const c of await b.locator("article input[type=checkbox]").all())
    await c.check();
  await click(b, "Принять сайт");
  await wait(b, "Оставить отзыв");
  await click(b, "Сделки");
  await click(b, "Мои покупки (2)");
  const purchased = b.locator("article").filter({ hasText: setTitle });
  await purchased.locator(".package > summary").click();
  for (const width of widths) {
    await b.setViewportSize({ width, height: 812 });
    assert(
      await b.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("main").scrollWidth <= innerWidth,
      ),
    );
  }
  await b.setViewportSize({ width: 375, height: 812 });
  await shot(b, "package-library");
  const digest = purchased.locator(".hash").first();
  await digest.locator("summary").click();
  assert.match(await digest.locator("code").textContent(), /^[a-f0-9]{64}$/);
  await digest.locator("button").click();
  await b.locator(".notice").waitFor();
  await digest.locator("summary").click();
  for (const f of sources) {
    const individual = await downloadFromLibrary("Скачать " + f.name);
    assert.equal(hash(await Bun.file(individual).bytes()), hash(f.buffer));
  }
  const manifestDoc = await downloadFromLibrary("Документ JSON");
  const entire = await downloadFromLibrary("Скачать комплект");
  const envelope = await Bun.file(manifestDoc).json();
  assert.equal(envelope.manifest.listing, 8);
  assert.equal(
    Bun.spawnSync([
      process.execPath,
      "receipt.js",
      manifestDoc,
      entire,
      join(dir, envelope.manifest.issuer + ".pub"),
    ]).exitCode,
    0,
  );
  console.log(
    "PASS Chromium package quarantine, broken anchor, one page replaced, stale report, signed bundle and two exact individual downloads at five library widths",
  );
  await third.locator("#demo summary").click();
  await click(third, "Выйти");
  await wait(third, "Откройте одноразовую");
  await api("third", "list", 4, {}, 403);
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
        uploaded,
        packageVersions: [oldSet, newSet],
        code: Bun.spawnSync(["git", "rev-parse", "HEAD"])
          .stdout.toString()
          .trim(),
        externalRequests: errors.length,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
