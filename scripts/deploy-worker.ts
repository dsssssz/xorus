// Сборка и выкладка API на Cloudflare Workers через REST API (без wrangler).
// Нужны переменные окружения CLOUDFLARE_API_TOKEN и CF_ACCOUNT_ID. Секреты кладутся отдельно (put-secrets).
const acc = process.env.CF_ACCOUNT_ID!; const tok = process.env.CLOUDFLARE_API_TOKEN!;
const NAME = "xorus-api";
const API = "https://api.cloudflare.com/client/v4/accounts/" + acc + "/workers/scripts/" + NAME;
const out = await Bun.build({ entrypoints: [import.meta.dir + "/../worker/src/index.ts"], target: "browser", format: "esm", minify: false });
if (!out.success) { console.error(out.logs); process.exit(1); }
const code = await out.outputs[0].text();
const meta: any = {
  main_module: "index.js", compatibility_date: "2026-09-01",
  bindings: [
    { type: "durable_object_namespace", name: "DB", class_name: "XorusDB" },
    { type: "plain_text", name: "ALLOWED_ORIGINS", text: "https://dsssssz.github.io,http://localhost:8080,http://127.0.0.1:8080" },
    { type: "plain_text", name: "TG_ALERTS_ENABLED", text: "0" },
    { type: "plain_text", name: "DEMO_LOGIN", text: "1" },
    { type: "kv_namespace", name: "PRIV", namespace_id: "87aebfc0c8c34af1bdd7bbf7deb09ed5" },
  ],
  keep_bindings: ["secret_text"],
};
if (process.env.DO_MIGRATION_TAG) meta.migrations = { new_tag: process.env.DO_MIGRATION_TAG, new_sqlite_classes: ["XorusDB"] };
const fd = new FormData();
fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
fd.append("index.js", new Blob([code], { type: "application/javascript+module" }), "index.js");
const r = await fetch(API, { method: "PUT", headers: { Authorization: "Bearer " + tok }, body: fd });
const j: any = await r.json(); console.log("deploy", j.success, JSON.stringify(j.errors));
const s = await fetch(API + "/subdomain", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true, previews_enabled: false }) });
const sj: any = await s.json(); console.log("subdomain", sj.success, JSON.stringify(sj.errors));
