import { chromium } from "playwright";
import { createHash } from "node:crypto";
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const designs = [
  [
    "Orbit",
    "Культура",
    "#24213b",
    "#e3c9f8",
    "Звук города",
    "Фестиваль новой музыки",
  ],
  [
    "Grove",
    "Интерьер",
    "#173b2f",
    "#c8dfbc",
    "Тихий сад",
    "Озеленение пространств",
  ],
  [
    "Forma",
    "Образование",
    "#172f62",
    "#9ce4ff",
    "Курс формы",
    "Школа архитектуры",
  ],
  ["Ошибка", "Тест", "#412", "#fab", "Тест", "Пример дефектов"],
];
export function source(i) {
  const [brand, , bg, color, title, subtitle] = designs[i],
    bad = i === 3;
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${bad ? "" : "<title>" + brand + "</title>"}
<style>body{margin:0;padding:6vw;background:${bg};color:${color};font:2.5vw Arial;min-width:${bad ? "500px" : "0"}}b{font-size:4vw}a{float:right;color:inherit}h1{font:8vw Georgia;margin:10vw 0 1vw}aside{position:absolute;right:15vw;top:15vw;transform:rotate(${i * 35}deg)}i{display:block;width:20vw;height:5vw;border:1px solid;border-radius:${i === 2 ? 0 : "100%"};transform:rotate(-25deg);background:linear-gradient(90deg,transparent,${color})}</style>
<body><a href="#${bad ? "lost" : "contacts"}">Контакты ↗</a><b>● ${brand}</b><aside>${"<i></i>".repeat(6)}</aside><h1>${title}</h1>${subtitle}<footer id="${bad ? "missing" : "contacts"}" style="margin-top:13vw">hello@example.invalid</footer>${bad ? "<!-- debug=true token=SYNTHETIC -->" : ""}</body></html>`;
}
export const browserOptions = {
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--disable-background-networking"],
};
export async function inspect() {
  const b = await chromium.launch(browserOptions);
  try {
    const results = [];
    for (const i of designs.keys()) {
      const html = source(i),
        issues = [],
        images = {},
        page = await b.newPage({ offline: true });
      const flag = (severity, message) => issues.push({ severity, message });
      await page.route("**/*", (r) => {
        flag("Блокирует", "Запрос за пределы файла");
        return r.abort();
      });
      page.on("pageerror", () => flag("Ошибка", "Ошибка выполнения"));
      page.on("console", (m) => {
        if (m.type() === "error") flag("Ошибка", "Ошибка в консоли");
      });
      await page.setContent(html);
      if (!(await page.title()))
        flag("Ошибка", "Нет title — вкладку сложно найти");
      if (!(await page.locator("#contacts").count()))
        flag("Ошибка", "Нет раздела контактов");
      if (
        await page.evaluate(() =>
          [...document.links].some(
            (a) => !document.getElementById(a.hash.slice(1)),
          ),
        )
      )
        flag("Ошибка", "Ссылка из меню ведёт в отсутствующий раздел");
      if (/token=\S+/.test(html))
        flag(
          "Блокирует",
          "Похожее на ключ значение в HTML [скрыто]. Удалите до публикации",
        );
      if (html.includes("debug=true"))
        flag("Ошибка", "Отладка отмечена включённой");
      for (const width of [320, 375, 390, 430, 1366]) {
        await page.setViewportSize({ width, height: Math.round(width * 0.58) });
        if (
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          flag("Ошибка", "Горизонтальная прокрутка при " + width + " px");
        if (width === 390 || width === 1366) {
          images[width] = await page.screenshot();
          if (i < 3) {
            images[width + "full"] = await page.screenshot({ fullPage: true });
            images[width + "contact"] = await page
              .locator("footer")
              .screenshot();
          }
        }
      }
      results.push({
        html,
        sha: hash(html),
        issues,
        images,
        date: new Date().toISOString(),
      });
      await page.close();
    }
    return results;
  } finally {
    await b.close();
  }
}
