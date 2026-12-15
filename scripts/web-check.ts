// Проверка в настоящем браузере: подмена сервера через ?api= не отправляет запросы на чужой адрес.
// Нужен puppeteer-core и Chrome: PUPPETEER=/путь/к/puppeteer-core bun scripts/web-check.ts
const puppeteer = (await import(process.env.PUPPETEER || "/workspace/xorus/smoke/node_modules/puppeteer-core")).default;
const BASE = process.env.SITE || "https://dsssssz.github.io/xorus/"; const EVIL = "https://evil.example";
let fails = 0; const ok = (c: any, m: string) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fails++; };
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu"], headless: true });
const p = await b.newPage(); await p.setRequestInterception(true);
const hosts = new Set<string>(); p.on("request", (r: any) => { try { hosts.add(new URL(r.url()).host); } catch {} r.continue(); });
for (const q of ["?api=" + EVIL, "?api=" + encodeURIComponent(EVIL + "/x"), "?api=http://localhost:8787"]) {
  hosts.clear(); await p.goto(BASE + q + "#/", { waitUntil: "networkidle0" });
  await p.type("input.input", "someone"); await p.type('input[type=password]', "secret-password"); await p.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 1500));
  ok(![...hosts].some((h) => h.includes("evil.example") || h.includes("localhost")), "запросы не ушли на чужой адрес при " + q.slice(0, 30));
  ok([...hosts].some((h) => h === "xorus-api.pitlane-taksimaga.workers.dev"), "вход идёт на настоящий сервер при " + q.slice(0, 30));
}
await b.close(); console.log(fails ? "ПРОВАЛЕНО: " + fails : "ВСЁ ЗЕЛЁНОЕ"); process.exit(fails ? 1 : 0);
