import {checkRelease} from "./check-release";
// Сборка и выкладка API на Cloudflare Workers через REST API (без wrangler).
// Нужны переменные окружения CLOUDFLARE_API_TOKEN и CF_ACCOUNT_ID. Секреты кладутся отдельно (put-secrets).
let acc = process.env.CF_ACCOUNT_ID?.trim();
const tok = process.env.CLOUDFLARE_API_TOKEN;
if (!tok || /\s/.test(tok)) throw new Error("Проверь секрет CLOUDFLARE_API_TOKEN");
const updateOnly = process.env.XORUS_UPDATE_ONLY === "1";
const studio = process.env.XORUS_STUDIO_RELEASE || "keep";
if (!["keep","enable","enable_without_media","disable"].includes(studio) || (studio !== "keep" && !updateOnly))
  throw new Error("Проверь режим студии");
if (!acc && updateOnly) {
  // A scoped token can identify a unique account without any additional input.
  const list = await fetch("https://api.cloudflare.com/client/v4/accounts?per_page=2", {
    headers: { Authorization: "Bearer " + tok }, redirect: "error"
  });
  const result: any = list.ok ? await list.json() : null;
  if (!result?.success || result.result?.length !== 1 || result.result_info?.total_count > 1) {
    throw new Error("Не удалось однозначно определить аккаунт. Укажи Cloudflare Account ID при запуске. HTTP " + list.status);
  }
  acc = result.result[0].id;
}
if (!acc || !/^[a-f0-9]{32}$/i.test(acc)) throw new Error("Проверь Cloudflare Account ID");
const NAME = "xorus-api";
const API = "https://api.cloudflare.com/client/v4/accounts/" + acc + "/workers/scripts/" + NAME;
const checks = await checkRelease();
const out = await Bun.build({ entrypoints: [import.meta.dir + "/../worker/src/index.ts"], target: "browser", format: "esm", minify: {syntax:true}, define: {__XORUS_TEST_BUILD__: "false", __XORUS_PREFLIGHT__: JSON.stringify(checks)} });
if (!out.success) { console.error(out.logs); process.exit(1); }
const code = await out.outputs[0].text();
const meta: any = {
  main_module: "index.js", compatibility_date: "2026-09-01",
  bindings: [
    { type: "durable_object_namespace", name: "DB", class_name: "XorusDB" },
    { type: "plain_text", name: "ALLOWED_ORIGINS", text: "https://dsssssz.github.io,https://xoruswork.ru,https://www.xoruswork.ru" },
    { type: "plain_text", name: "TG_ALERTS_ENABLED", text: "1" },
    { type: "plain_text", name: "DEMO_LOGIN", text: "0" },
    { type: "kv_namespace", name: "PRIV", namespace_id: "87aebfc0c8c34af1bdd7bbf7deb09ed5" },
  ],
  keep_bindings: ["secret_text"],
};
if (updateOnly) {
  // Refuse to create a different Worker or redirect the existing database.
  const current = await fetch(API + "/settings", {
    headers: { Authorization: "Bearer " + tok }, redirect: "error"
  });
  if (!current.ok) throw new Error("Не удалось проверить xorus-api. Проверь Account ID и право Workers Scripts Edit. HTTP " + current.status);
  const settings: any = await current.json();
  const existing: any[] = settings.result?.bindings || [];
  const kv = meta.bindings.find((b:any) => b.name === "PRIV");
  if (!existing.some(b => b.type === "kv_namespace" && b.name === "PRIV" && b.namespace_id === kv.namespace_id) ||
      !existing.some(b => b.type === "durable_object_namespace" && b.name === "DB" && b.class_name === "XorusDB" && (!b.script_name || b.script_name === NAME))) {
    throw new Error("Привязки DB или PRIV отличаются от ожидаемых. Публикация остановлена.");
  }
  const fixed = ["ALLOWED_ORIGINS", "DEMO_LOGIN"];
  const plain = existing.filter(b => b.type === "plain_text" && !fixed.includes(b.name) && !["XORUS_TEST_STAND", "XORUS_TEST_MAIL", "ISOLATED_TEST"].includes(b.name));
  if (plain.some(b => typeof b.text !== "string")) throw new Error("Не удалось прочитать все текстовые привязки.");
  meta.bindings = meta.bindings.filter((b:any) => b.type !== "plain_text" || fixed.includes(b.name)).concat(plain);
  if (studio !== "keep") {
    meta.bindings = meta.bindings.filter((binding:any) => !["XORUS_STUDIO","XORUS_STUDIO_MEDIA"].includes(binding.name));
    meta.bindings.push({ type: "plain_text", name: "XORUS_STUDIO", text: studio === "disable" ? "0" : "1" });
    meta.bindings.push({ type: "plain_text", name: "XORUS_STUDIO_MEDIA", text: studio === "enable" ? "1" : "0" });
  }
  if (studio === "enable") {
    const binding = existing.find(item => item.name === "STUDIO_IMAGES");
    if (binding && binding.type !== "images") throw new Error("Привязка STUDIO_IMAGES уже используется");
    if (!binding) meta.bindings.push({ type: "images", name: "STUDIO_IMAGES" });
  }
  meta.keep_bindings = [...new Set(["secret_text", ...existing.filter(b => b.type !== "plain_text" && b.name !== "DB" && b.name !== "PRIV").map(b => b.type)])];
  if (settings.result.compatibility_date) meta.compatibility_date = settings.result.compatibility_date;
  if (settings.result.compatibility_flags) meta.compatibility_flags = settings.result.compatibility_flags;
}
if (!updateOnly && process.env.DO_MIGRATION_TAG) meta.migrations = { new_tag: process.env.DO_MIGRATION_TAG, new_sqlite_classes: ["XorusDB"] };
const fd = new FormData();
fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
fd.append("index.js", new Blob([code], { type: "application/javascript+module" }), "index.js");
const r = await fetch(API, { method: "PUT", redirect: "error", headers: { Authorization: "Bearer " + tok }, body: fd });
const j: any = await r.json();
if (!r.ok || !j.success) throw new Error("Ошибка публикации Worker. HTTP " + r.status + ", Cloudflare " + (j.errors?.[0]?.code ?? "unknown"));
console.log("Worker xorus-api updated");
if (updateOnly) process.exit(0);
const s = await fetch(API + "/subdomain", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true, previews_enabled: false }) });
const sj: any = await s.json(); console.log("subdomain", sj.success, JSON.stringify(sj.errors));
