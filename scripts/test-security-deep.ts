import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixture, testRules } from "./test-feed";
import worker from "../worker/src/index";
import { fold } from "../worker/src/kupol";
import { cleanText, sanitizeHttpUrl, renderRadarPreviewPage } from "../worker/src/radar-sites";
import { publicTaskPage } from "../worker/src/public-task-page";
import { handleAiKupolCheck } from "../worker/src/ai-routes";

const root = join(import.meta.dir, "..");
const db = await fixture();
const env = db.env;
env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify(testRules) : null;
env.DEMO_LOGIN = "1";
env.XORUS_TG_TOKEN = "123456:TEST_BOT_TOKEN";
env.XORUS_TG_USERNAME = "xorus_test_bot";
env.XORUS_TG_SECRET = "super_secret_tg_webhook_token_123456";

let ipSeq = 1;
async function rawReq(path: string, token = "", body?: unknown, method?: string, extraHeaders?: Record<string, string>) {
  const m = method || (body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = { "CF-Connecting-IP": "198.51.100." + ((ipSeq++ % 200) + 1), ...(extraHeaders || {}) };
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const url = path.startsWith("/api/") || path.startsWith("/.") || path.startsWith("/task/") || path.startsWith("/preview/")
    ? "https://x.test" + path
    : "https://x.test/api" + path;
  const req = new Request(url, {
    method: m,
    headers,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  return worker.fetch(req, { ...env, DB: { idFromName: () => "main", get: () => ({ fetch: (r: Request) => db.fetch(r) }) } });
}

async function req(path: string, token = "", body?: unknown, expected = 200, method?: string, extraHeaders?: Record<string, string>) {
  const res = await rawReq(path, token, body, method, extraHeaders);
  const text = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + ": " + text.slice(0, 240));
  return res.headers.get("Content-Type")?.includes("json") ? JSON.parse(text) : text;
}

// =========================================================================
// 1. CSWSH (Cross-Site WebSocket Hijacking) & strict CORS Origin validation
// =========================================================================
for (const badOrigin of ["https://evil.example", "null", "https://dsssssz.github.io.evil.com", "https://evil.dsssssz.github.io", "*"]) {
  const wsRes = await rawReq("/api/live", "", undefined, "GET", { Upgrade: "websocket", Origin: badOrigin });
  assert.equal(wsRes.status, 403, "WS upgrade must reject origin: " + badOrigin);

  const corsRes = await rawReq("/health", "", undefined, "GET", { Origin: badOrigin });
  assert.equal(corsRes.headers.get("Access-Control-Allow-Origin"), null, "CORS must not reflect: " + badOrigin);
}
const wsNoOrigin = await rawReq("/api/live", "", undefined, "GET", { Upgrade: "websocket" });
assert.equal(wsNoOrigin.status, 403, "WS upgrade without Origin must be rejected");
const wsWrongPath = await rawReq("/api/health", "", undefined, "GET", { Upgrade: "websocket", Origin: "https://dsssssz.github.io" });
assert.equal(wsWrongPath.status, 403, "WS upgrade on non-/api/live path must be rejected");

const goodCors = await rawReq("/health", "", undefined, "GET", { Origin: "https://dsssssz.github.io" });
assert.equal(goodCors.headers.get("Access-Control-Allow-Origin"), "https://dsssssz.github.io");
assert.equal(goodCors.headers.get("Vary"), "Origin");

// =========================================================================
// 2. X-Forwarded-For / X-Real-IP spoofing cannot bypass rate limiter
// =========================================================================
const fixedIp = "203.0.113.77";
let hit429 = false;
for (let i = 0; i < 45; i++) {
  const res = await rawReq("/auth/login", "", { login: "nonexistent_user_" + i, password: "WrongPassword123" }, "POST", {
    "CF-Connecting-IP": fixedIp,
    "X-Forwarded-For": "192.0.2." + ((i % 200) + 1),
    "X-Real-IP": "198.18.0." + ((i % 200) + 1),
  });
  if (res.status === 429) { hit429 = true; break; }
}
assert.equal(hit429, true, "Rate limiter must ignore X-Forwarded-For / X-Real-IP and enforce CF-Connecting-IP");

// =========================================================================
// 3. Defense-in-depth Security Headers (API + Public Task HTML + Radar Preview)
// =========================================================================
const hRes = await rawReq("/health", "", undefined, "GET");
assert.equal(hRes.status, 200);
assert.equal(hRes.headers.get("X-Frame-Options"), "DENY");
assert.equal(hRes.headers.get("X-Content-Type-Options"), "nosniff");
assert.equal(hRes.headers.get("Cache-Control"), "no-store");
assert.equal(hRes.headers.get("X-Permitted-Cross-Domain-Policies"), "none");
assert.equal(hRes.headers.get("Cross-Origin-Opener-Policy"), "same-origin");
assert.ok((hRes.headers.get("Strict-Transport-Security") || "").includes("max-age=31536000"));
assert.ok((hRes.headers.get("Content-Security-Policy") || "").includes("frame-ancestors 'none'"));

const pubHtml = publicTaskPage({ id: 1, title: "Тест", desc: "Описание", cat: "ТГ-боты", price: 1500, days: 3 });
assert.equal(pubHtml.headers.get("X-Frame-Options"), "DENY");
assert.equal(pubHtml.headers.get("Cross-Origin-Opener-Policy"), "same-origin");
assert.equal(pubHtml.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
assert.equal(pubHtml.headers.get("Cache-Control"), "no-store");

const prevHtml = renderRadarPreviewPage({
  companyName: "Студия", city: "Краснодар", address: "", niche: "Детейлинг", siteStatus: "Нет сайта",
  hours: "", issues: [], services: [], theme: "silver", accent: "graphite", format: "landing",
  headline: "Превью", expiresAt: Date.now() + 86400_000,
});
assert.equal(prevHtml.headers.get("X-Frame-Options"), "DENY");
assert.equal(prevHtml.headers.get("Cross-Origin-Opener-Policy"), "same-origin");
assert.equal(prevHtml.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
assert.ok((prevHtml.headers.get("Content-Security-Policy") || "").includes("frame-ancestors 'none'"));

// =========================================================================
// 4. Malformed percent-encoding returns 400 (not 503)
// =========================================================================
const badUriRes = await rawReq("/api/%E0%A4%A", "", undefined, "GET");
assert.equal(badUriRes.status, 400, "Malformed URI encoding must return 400");

// =========================================================================
// 5. JSON Depth Bombing, Oversized Body & Global Prototype Pollution
// =========================================================================
let deepObj: any = { leaf: 1 };
for (let i = 0; i < 24; i++) deepObj = { next: deepObj };
await req("/auth/login", "", deepObj, 400);

const hugeBody = JSON.stringify({ login: "a", password: "b", pad: "x".repeat(70_000) });
const hugeRes = await rawReq("/auth/login", "", hugeBody, "POST");
assert.equal(hugeRes.status, 413, "Oversized JSON body must return 413");

const protoPayload = '{"login":"proto_test","password":"StrongPassword123","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}}}';
await rawReq("/auth/login", "", protoPayload, "POST");
assert.equal(({} as any).polluted, undefined, "Object.prototype must not be polluted");
assert.equal(({} as any).polluted2, undefined, "Object.prototype must not be polluted via constructor");

// =========================================================================
// 6. Dangerous URL Schemes & Open Redirect guard in radar_companies.websiteUrl
// =========================================================================
for (const badUrl of [
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "//evil.example/phish",
  "\\evil.example\phish",
  "https://user:pass@evil.example/",
]) {
  const check = sanitizeHttpUrl(badUrl);
  assert.equal(check.ok, false, "sanitizeHttpUrl must reject: " + badUrl);
}
const okUrl = sanitizeHttpUrl("https://example.com/studio");
assert.equal(okUrl.ok, true);

const userA = await req("/auth/register", "", {
  login: "deep_user_a", password: "StrongPassword123", name: "Иван\u202EТест\u2067\u0000", role: "customer", ageBand: "18+", terms: true,
});
// BiDi/RLO/null stripped from registered name!
assert.equal(userA.user.name, "ИванТест", "BiDi & null characters must be stripped from user name");

// API-level websiteUrl injection rejected on POST and PATCH
await req("/radar/companies", userA.token, {
  name: "Автомойка", city: "Краснодар", niche: "Детейлинг", websiteUrl: "javascript:alert(1)",
}, 400);
const createdCo = await req("/radar/companies", userA.token, {
  name: "Автомойка\u202E", city: "Краснодар", niche: "Детейлинг", websiteUrl: "https://example.com/wash",
}, 200);
assert.equal(createdCo.company.name, "Автомойка");
await req("/radar/companies/" + createdCo.id, userA.token, { websiteUrl: "data:text/html,<h1>x</h1>" }, 400, "PATCH");

// =========================================================================
// 7. Unicode BiDi Isolates in kupol.fold & cleanText
// =========================================================================
assert.equal(fold("тест\u2066\u2067\u2068\u2069\u202Eтекст"), "тесттекст");
assert.equal(cleanText("Имя\u202E\u2067\u0000Компании", 80), "Имя   Компании");

// =========================================================================
// 8. ReDoS resilience on AI Kupol Check
// =========================================================================
const t0 = performance.now();
await handleAiKupolCheck({ ...env, AI_ENABLED: "0" }, "перевод " + "а".repeat(10_000), JSON.stringify(testRules));
const elapsed = performance.now() - t0;
assert.ok(elapsed < 100, "Kupol regex check must finish in <100ms, took " + elapsed.toFixed(1) + "ms");

// =========================================================================
// 9. Password length cap & session revocation on /me/password
// =========================================================================
const login2 = await req("/auth/login", "", { login: "deep_user_a", password: "StrongPassword123" });
await req("/me/password", userA.token, { old: "A".repeat(200), password: "NewPassword123" }, 400);
await req("/me/password", userA.token, { old: "StrongPassword123", password: "B".repeat(200) }, 400);
await req("/me/delete", userA.token, { password: "C".repeat(200) }, 400);

await req("/me/password", userA.token, { old: "StrongPassword123", password: "NewStrongPassword456" }, 200);
// Current session remains valid, second session was revoked
await req("/me", userA.token, undefined, 200);
await req("/me", login2.token, undefined, 401);

// =========================================================================
// 10. Business logic: mode-switch self-deal blocked
// =========================================================================
const taskRes = await req("/tasks", userA.token, {
  title: "Сделать обложку для канала", desc: "Нужна аккуратная обложка в современном стиле для YouTube канала",
  cat: "Превью и дизайн", price: 1500, days: 3,
}, 200);
await req("/me/mode", userA.token, { mode: "teen" }, 200);
await req("/tasks/" + taskRes.id + "/respond", userA.token, { text: "Готов выполнить свою же задачу" }, 403);

// =========================================================================
// 11. Static checks: outbound fetch redirect:error + build-web CSP object-src
// =========================================================================
for (const file of ["worker/src/email.ts", "worker/src/live.ts", "worker/src/ai-provider.ts"]) {
  const src = readFileSync(join(root, file), "utf8");
  assert.ok(src.includes('redirect: "error"') || src.includes('redirect:"error"'), file + " must set redirect: error on outbound fetch");
}
const indexSrc = readFileSync(join(root, "worker/src/index.ts"), "utf8");
assert.ok(indexSrc.includes('https://api.telegram.org/bot" + this.env.XORUS_TG_TOKEN + "/sendMessage", { method: "POST", redirect: "error"'), "tgRaw must set redirect: error");
const buildWebSrc = readFileSync(join(root, "scripts/build-web.ts"), "utf8");
assert.ok(buildWebSrc.includes("object-src 'none'"), "build-web.ts CSP must include object-src 'none'");

console.log("test-security-deep: ALL DEEP SECURITY CHECKS PASSED");
