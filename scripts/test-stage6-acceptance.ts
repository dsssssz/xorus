// Stage 6 Acceptance Test Suite (Разделы 9–10 ТЗ XORUS):
// 1. Chunked backup (>48 MB architecture) & atomic restore into a separate clean DB (with video SHA-256 + 422 on corrupted chunk)
// 2. Structured monitoring & log sanitizer (no secrets/PII in ops_events, 401/403 ACL)
// 3. Full end-to-end deal lifecycle on 2 accounts (task -> search -> respond -> offer -> pay/escrow -> video v1 -> revision -> video v2 -> accept -> wallet & receipt XOR-... -> review -> repeat order)
// 4. Dispute, refund, partial split (split_custom), 72h auto-accept, 48h no-response escalation
// 5. Concurrency & no double payouts (Promise.all on pay, accept, site booking, withdraw)
// 6. Network retry & idempotency (clientMsgId, file re-upload, state preservation)

import assert from "node:assert/strict";
import { fixture, testRules } from "./test-feed";
import { feedback } from "../shared/reviews";
import { sanitizeForLog, recordOpsEvent } from "../worker/src/monitoring";

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function makeFakeMp4(sizeBytes: number, seedByte = 0x42): Uint8Array {
  const out = new Uint8Array(Math.max(64, sizeBytes));
  // Valid ISO BMFF ftyp box header (recognized as video/mp4 by deal-files.ts)
  const hdr = [
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // size=24, 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00, // 'isom', minor=512
    0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31, // 'isom', 'mp41'
    0x00, 0x00, 0x00, 0x08, 0x6d, 0x64, 0x61, 0x74, // 'mdat'
  ];
  out.set(hdr, 0);
  for (let i = hdr.length; i < out.length; i++) {
    out[i] = (seedByte + i * 31) & 0xff;
  }
  return out;
}

function createClient(db: any, adminKey = "stage6-admin-key") {
  db.env.ISOLATED_TEST = "1";
  db.env.ADMIN_KEY = adminKey;
  const metaStore = new Map<string, any>();
  db.storage.get = async (k: string) => metaStore.get(k);
  db.storage.put = async (k: string, v: any) => { metaStore.set(k, v); };
  db.storage.setAlarm = async () => {};
  db.storage.getAlarm = async () => null;
  const kvStore = new Map<string, { value: string; metadata?: any; expiration?: number }>();
  db.env.PRIV = {
    async get(key: string) {
      if (key === "kupol-rules") return JSON.stringify(testRules);
      return kvStore.get(key)?.value ?? null;
    },
    async put(key: string, value: string, opts?: { expirationTtl?: number; metadata?: any }) {
      kvStore.set(key, {
        value: String(value),
        metadata: opts?.metadata,
        expiration: opts?.expirationTtl ? Math.floor(Date.now() / 1000) + opts.expirationTtl : undefined,
      });
    },
    async list(opts?: { prefix?: string }) {
      const prefix = opts?.prefix || "";
      const keys = [];
      for (const [name, entry] of kvStore.entries()) {
        if (name.startsWith(prefix)) keys.push({ name, metadata: entry.metadata, expiration: entry.expiration });
      }
      return { keys };
    },
  };

  async function reqRaw(
    path: string,
    token = "",
    body?: any,
    contentType?: string,
    expected?: number,
    extraHeaders?: Record<string, string>,
    method?: string
  ) {
    const isBinary = body instanceof Uint8Array;
    const headers: Record<string, string> = { ...(extraHeaders || {}) };
    if (token) headers["Authorization"] = "Bearer " + token;
    if (isBinary) headers["Content-Type"] = contentType || "application/octet-stream";
    else if (body !== undefined) headers["Content-Type"] = contentType || "application/json";

    const res = await db.fetch(
      new Request("http://localhost/api" + path, {
        method: method ?? (body !== undefined ? "POST" : "GET"),
        headers,
        body: isBinary ? body : body !== undefined ? JSON.stringify(body) : undefined,
      })
    );
    if (expected !== undefined) {
      if (res.status !== expected) {
        const txt = await res.clone().text();
        assert.equal(res.status, expected, `${path} expected ${expected} got ${res.status}: ${txt.slice(0, 300)}`);
      }
    }
    if ((res.headers.get("Content-Type") || "").includes("application/json")) {
      return { status: res.status, headers: res.headers, body: await res.json() };
    }
    return { status: res.status, headers: res.headers, body: new Uint8Array(await res.arrayBuffer()) };
  }

  async function req(
    path: string,
    token = "",
    body?: any,
    expected = 200,
    extraHeaders?: Record<string, string>,
    method?: string
  ) {
    return (await reqRaw(path, token, body, undefined, expected, extraHeaders, method)).body;
  }

  return { req, reqRaw };
}

let passedGroups = 0;
const ok = (label: string) => {
  passedGroups++;
  console.log("  [OK]", label);
};

// ============================================================================
// Setup primary isolated DB
// ============================================================================
const db = await fixture();
const { req, reqRaw } = createClient(db);

// Create owner moderator + second moderator + customer + executor + extra customer
const reg = (login: string, role: string, name: string) =>
  req("/auth/register", "", {
    login,
    password: "Password123!",
    name,
    role,
    ...(role === "teen" ? { ageBand: "18+" } : {}),
    terms: true,
  });

const cust = await reg("s6_customer", "customer", "Артём Заказчик");
const teen = await reg("s6_executor", "teen", "Даниил Монтажёр");
const cust2 = await reg("s6_customer2", "customer", "Максим Покупатель");
db.run("UPDATE users SET consent=1 WHERE id=?", teen.user.id);

// Promote a clean owner moderator directly in isolated DB
const ownerMod = await reg("s6_chief", "customer", "Артём Главный");
db.run("UPDATE users SET role='moderator' WHERE id=?", ownerMod.user.id);
db.run("UPDATE sessions SET mfa=1, confirmed=1 WHERE user_id=?", ownerMod.user.id);
db.env.XORUS_OWNER_ID = String(ownerMod.user.id);

// Top up balances
db.ledgerAdd(cust.user.id, null, "topup", 150000, "Тестовый баланс заказчика");
db.ledgerAdd(cust2.user.id, null, "topup", 100000, "Тестовый баланс заказчика 2");

const C = cust.token;
const T = teen.token;
const C2 = cust2.token;
const MOD = ownerMod.token;

// ============================================================================
// GROUP 3 (first, so rich real data exists for Group 1 backup & restore!):
// Full end-to-end deal lifecycle on two accounts
// ============================================================================
let mainDealId = 0;
let videoV2FileId = 0;
const videoV1Bytes = makeFakeMp4(36 * 1024, 0x11); // 36 KB video v1
const videoV2Bytes = makeFakeMp4(44 * 1024, 0x77); // 44 KB video v2
const videoV2Sha = await sha256Hex(videoV2Bytes);

{
  // 1. Publish task
  const task = await req("/tasks", C, {
    title: "Смонтировать динамичный рилс для авто-канала",
    desc: "Нужен монтаж ролика 40 секунд с титрами, саунд-дизайном и цветокоррекцией",
    cat: "Монтаж",
    price: 4500,
    days: 3,
    deliveryFormat: "text",
  });
  assert.ok(task.id > 0);

  // 2. Search finds the published task
  const feed = await req("/tasks?cat=" + encodeURIComponent("Монтаж") + "&q=" + encodeURIComponent("рилс"), T);
  assert.ok(feed.tasks.some((t: any) => t.id === task.id), "Published task must appear in search");

  // 3. Respond & select executor via offer
  const resp = await req("/tasks/" + task.id + "/respond", T, { text: "Сделаю монтаж за 2 дня в 4K" });
  assert.ok(resp.chatId > 0);
  const offer = await req("/chats/" + resp.chatId + "/offers", C, {
    amount: 4500,
    days: 3,
    doneText: "Готовый ролик MP4 1080p с титрами и музыкой",
  });
  assert.ok(offer.offerId > 0);
  const accOffer = await req("/offers/" + offer.offerId + "/accept", T, {});
  mainDealId = accOffer.dealId;
  assert.ok(mainDealId > 0);

  // 4. Pay / hold funds in escrow
  const paid = await req("/deals/" + mainDealId + "/pay", C, {});
  assert.equal(paid.deal.stage, "held");
  assert.equal(paid.deal.statusView.fundsState, "held");

  // 5. Deliver video v1
  const upV1 = (
    await reqRaw("/deals/" + mainDealId + "/files?role=delivery&name=reels_v1.mp4", T, videoV1Bytes, "video/mp4", 200)
  ).body;
  assert.equal(upV1.file.version, 1);
  const del1 = await req("/deals/" + mainDealId + "/deliver", T, { note: "Сдана первая версия рилса v1" });
  assert.equal(del1.deal.stage, "delivered");

  // 6. Request revision
  const rev1 = await req("/deals/" + mainDealId + "/revision", C, {
    note: "Сделай шрифт титров крупнее и добавь вспышку на переходе",
  });
  assert.equal(rev1.deal.stage, "held");
  assert.equal(rev1.deal.revisionCount, 1);

  // 7. Re-deliver video v2
  const upV2 = (
    await reqRaw("/deals/" + mainDealId + "/files?role=delivery&name=reels_v2.mp4", T, videoV2Bytes, "video/mp4", 200)
  ).body;
  videoV2FileId = upV2.file.id;
  assert.equal(upV2.file.version, 2);
  const del2 = await req("/deals/" + mainDealId + "/deliver", T, { note: "Исправил титры и переход, версия v2" });
  assert.equal(del2.deal.stage, "delivered");
  assert.equal(del2.deal.deliveryVersion, 2);

  // 8. Accept deal -> wallet ledger entry + XOR-... receipt
  const accepted = await req("/deals/" + mainDealId + "/accept", C, {});
  assert.equal(accepted.deal.stage, "paid");

  const walletT = await req("/wallet", T);
  assert.ok(walletT.balance >= 4200, "Executor must receive payout in wallet");
  const payoutEntry = walletT.items.find((e: any) => (e.dealId === mainDealId || e.deal_id === mainDealId) && (e.type === "release" || e.type === "payout"));
  assert.ok(payoutEntry, "Wallet must contain payout/release entry for completed deal");
  const receipt = await req("/wallet/receipt/" + payoutEntry.id, T);
  assert.match(String(receipt.receipt.receiptNo), /^XOR-/);

  // 9. Review after completed deal
  await req("/deals/" + mainDealId + "/review", C, { score: 5, note: feedback[0] });
  await req("/deals/" + mainDealId + "/review", T, { score: 5, note: feedback[1] });

  // 10. Repeat order (via executor's service with edited TZ, deadline, amount)
  const svc = await req("/services", T, {
    title: "Монтаж вертикального ролика",
    desc: "Динамичный монтаж рилс и шортс",
    cat: "Монтаж",
    price: 4000,
    days: 3,
  });
  const repeatOrder = await req("/service-orders", C, {
    serviceId: svc.id,
    note: "Повторный заказ по итогам сделки: новый ролик про BMW M2",
    price: 5200,
    days: 4,
  });
  assert.ok(repeatOrder.order?.id > 0 || repeatOrder.id > 0);
  ok("3. Full E2E deal lifecycle (task -> search -> respond -> offer -> pay -> video v1 -> revision -> video v2 -> accept -> wallet & receipt XOR-... -> review -> repeat order)");
}

// Add Radar company + Site listing so backup covers ALL stages (1..5)
let radarCompanyId = 0;
let siteListingId = 0;
{
  const rc = await req("/radar/companies", T, {
    name: "M2 Detailing Studio",
    city: "Краснодар",
    niche: "Детейлинг",
    siteStatus: "Нет сайта",
    notes: "Внутренняя заметка для проверки бэкапа",
  });
  radarCompanyId = rc.id;
  const sl = await req("/sites", T, {
    kind: "asset",
    title: "Готовый сайт детейлинг-студии",
    niche: "Детейлинг",
    city: "Краснодар",
    price: 15000,
    days: 5,
    description: "Современный лендинг с калькулятором и заявками в Telegram",
  });
  siteListingId = sl.id;
}

// ============================================================================
// GROUP 1: Chunked backup (>48 MB architecture) & atomic restore into CLEAN DB
// ============================================================================
{
  // ACL check: guest -> 401, regular user -> 403
  await req("/mod/backups/export", "", {}, 401);
  await req("/mod/backups/export", C, {}, 403);
  await req("/mod/backups", T, undefined, 403);

  // Export chunked backup with small chunk size (8 KB) to exercise multi-chunk splitting
  // across both DB tables AND binary video attachments (proving no monolithic 48 MB bottleneck)
  const exp = await req("/mod/backups/export", MOD, { chunkSizeBytes: 8192 });
  const manifest = exp.manifest;
  assert.equal(manifest.v, 3);
  assert.equal(manifest.format, "xorus-chunked-v3");
  assert.ok(manifest.chunks.length >= 10, "Small chunkSizeBytes must split DB + videos into multiple chunks");
  const attChunks = manifest.chunks.filter((c: any) => c.kind === "attachment");
  assert.ok(attChunks.length >= 6, "36KB + 44KB videos must split into >=6 attachment chunks at 8KB");
  assert.equal(manifest.attachmentCount, 2);

  // Fetch all chunks via authenticated chunk API to build portable bundle
  const listed = await req("/mod/backups", MOD);
  assert.ok(listed.backups.some((b: any) => b.backupId === manifest.backupId));
  const fetchedManifest = (await req("/mod/backups/" + manifest.backupId + "/manifest", MOD)).manifest;
  assert.equal(fetchedManifest.backupId, manifest.backupId);

  const chunksMap: Record<string, string> = {};
  for (const ref of fetchedManifest.chunks) {
    const ch = await req("/mod/backups/" + manifest.backupId + "/chunk/" + ref.id, MOD);
    chunksMap[ref.id] = ch.payload;
  }

  // Create a BRAND NEW, completely clean isolated DB instance (separate SQLite!)
  const cleanDb = await fixture();
  const cleanClient = createClient(cleanDb);
  // Seed clean owner mod on cleanDb to authorize restore endpoint
  const cleanOwner = await cleanClient.req("/auth/register", "", {
    login: "clean_chief",
    password: "Password123!",
    name: "Артём Чистый",
    role: "customer",
    terms: true,
  });
  cleanDb.run("UPDATE users SET role='moderator' WHERE id=?", cleanOwner.user.id);
  cleanDb.run("UPDATE sessions SET mfa=1, confirmed=1 WHERE user_id=?", cleanOwner.user.id);
  cleanDb.env.XORUS_OWNER_ID = String(cleanOwner.user.id);
  const CLEAN_MOD = cleanOwner.token;

  // Verify cleanDb does NOT have our deal or Radar company yet
  assert.equal(cleanDb.one("SELECT COUNT(*) AS n FROM radar_companies WHERE id=?", radarCompanyId).n, 0);

  // 1a. Corrupted chunk MUST be rejected with 422 without modifying cleanDb!
  const tamperedChunks = { ...chunksMap };
  const targetChunkId = attChunks[0].id;
  tamperedChunks[targetChunkId] = "CORRUPTED_" + tamperedChunks[targetChunkId].slice(10);
  await cleanClient.req(
    "/mod/backups/restore",
    CLEAN_MOD,
    { confirm: "RESTORE", manifest: fetchedManifest, chunks: tamperedChunks },
    422
  );
  // Clean DB must remain completely intact (clean_owner still exists!)
  assert.ok(cleanDb.one("SELECT id FROM users WHERE login='clean_chief'"), "Rejected restore must leave existing DB untouched");

  // 1b. Atomic restore of valid bundle into cleanDb
  const restored = await cleanClient.req(
    "/mod/backups/restore",
    CLEAN_MOD,
    { confirm: "RESTORE", manifest: fetchedManifest, chunks: chunksMap },
    200
  );
  assert.equal(restored.ok, true);
  assert.equal(restored.restoredFiles, 2);
  assert.equal(restored.verifiedChunks, fetchedManifest.chunks.length);

  // 1c. Verify ALL restored entities & byte-for-byte video SHA-256 on cleanDb!
  const rDeal = cleanDb.one("SELECT * FROM deals WHERE id=?", mainDealId);
  assert.equal(rDeal.stage, "paid");
  assert.equal(rDeal.amount, 4500);
  const rRadar = cleanDb.one("SELECT * FROM radar_companies WHERE id=?", radarCompanyId);
  assert.equal(rRadar.name, "M2 Detailing Studio");
  const rSite = cleanDb.one("SELECT * FROM site_listings WHERE id=?", siteListingId);
  assert.equal(rSite.title, "Готовый сайт детейлинг-студии");
  const rLedgerCount = cleanDb.one("SELECT COUNT(*) AS n FROM ledger WHERE deal_id=?", mainDealId).n;
  assert.ok(rLedgerCount >= 2, "Wallet ledger rows for deal must be restored");

  // Reassemble restored video v2 from cleanDb.file_chunks and compare SHA-256 byte-for-byte
  const fChunks = cleanDb.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx ASC", videoV2FileId);
  const totalLen = fChunks.reduce((a: number, c: any) => a + new Uint8Array(c.data).byteLength, 0);
  const restoredVideo = new Uint8Array(totalLen);
  let off = 0;
  for (const c of fChunks) {
    const u8 = new Uint8Array(c.data);
    restoredVideo.set(u8, off);
    off += u8.byteLength;
  }
  const restoredVideoSha = await sha256Hex(restoredVideo);
  assert.equal(restoredVideoSha, videoV2Sha, "Restored video MP4 must match original SHA-256 byte-for-byte");

  ok("1. Chunked backup (>48 MB chunked architecture) + 422 reject on corrupted chunk + clean isolated DB atomic restore with byte-for-byte video SHA-256 match");
}

// ============================================================================
// GROUP 2: Structured monitoring & log sanitizer (no secrets/PII, 401/403 ACL)
// ============================================================================
{
  // ACL: guest -> 401, non-moderator -> 403
  await req("/mod/ops/health", "", undefined, 401);
  await req("/mod/ops/health", C, undefined, 403);
  await req("/mod/ops/health", T, undefined, 403);

  // Unit check + DB persistence check of sanitizer with realistic secrets & PII
  const dirtyMsg =
    "Fail Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.supersecret1234567890 " +
    "nvapi-AbCdEfGhIjKlMnOpQrStUvWxYz123456 password=MySecretPass! " +
    "email=maga.taxi@example.com phone=+7 (918) 555-44-33 код 849201";
  const cleaned = sanitizeForLog(dirtyMsg);
  assert.ok(!cleaned.includes("supersecret1234567890"), "Bearer token must be scrubbed");
  assert.ok(!cleaned.includes("nvapi-AbCdEf"), "NVIDIA API key must be scrubbed");
  assert.ok(!cleaned.includes("MySecretPass"), "Password must be scrubbed");
  assert.ok(!cleaned.includes("maga.taxi@example.com"), "Email must be scrubbed");
  assert.ok(!cleaned.includes("555-44-33"), "Phone must be scrubbed");
  assert.ok(!cleaned.includes("849201"), "6-digit code must be scrubbed");

  // Record synthetic events across categories (api_error, finance, ai) containing secrets
  recordOpsEvent(db, {
    level: "error",
    category: "api_error",
    event: "test_5xx_scrub",
    message: dirtyMsg,
    meta: { password: "TopSecretPassword", nvidia_api_key: "nvapi-999999999999", dealId: 42 },
    path: "/api/deals/42",
  });
  recordOpsEvent(db, {
    level: "warn",
    category: "ai",
    event: "ai_provider_timeout",
    message: "NVIDIA timeout with key nvapi-SecretKeyForAiTest123456",
    path: "/api/ai/search",
  });

  const health = await req("/mod/ops/health", MOD);
  assert.equal(health.ok, true);
  assert.ok(health.errors24h >= 1);
  assert.ok(health.aiErrors24h >= 1);
  assert.ok(health.backup?.ok === true && health.backup?.mode === "chunked-v3");
  const serialized = JSON.stringify(health.recentEvents);
  assert.ok(!serialized.includes("TopSecretPassword"));
  assert.ok(!serialized.includes("nvapi-"));
  assert.ok(!serialized.includes("maga.taxi@example.com"));
  assert.ok(!serialized.includes("555-44-33"));
  assert.ok(!serialized.includes("849201"));

  ok("2. Monitoring /api/mod/ops/health (401/403 ACL) + strict sanitizer scrubs tokens, keys, passwords, codes, emails, phones");
}

// ============================================================================
// GROUP 4: Dispute, refund, split_custom, 72h auto-accept, 48h no-response
// ============================================================================
async function makeHeldDeal(title: string, amount: number) {
  const t = await req("/tasks", C, {
    title,
    desc: "Подробное ТЗ для проверки сценария сделки",
    cat: "Превью и дизайн",
    price: amount,
    days: 3,
    deliveryFormat: "text",
  });
  const ch = (await req("/tasks/" + t.id + "/respond", T, { text: "Возьму в работу" })).chatId;
  const off = (await req("/chats/" + ch + "/offers", C, { amount, days: 3, doneText: "Готовый результат" })).offerId;
  const dealId = (await req("/offers/" + off + "/accept", T, {})).dealId;
  await req("/deals/" + dealId + "/pay", C, {});
  return { taskId: t.id, chatId: ch, dealId };
}

{
  // 4a. Dispute + full refund
  const dRef = await makeHeldDeal("Сделка для полного возврата", 2000);
  await req("/deals/" + dRef.dealId + "/dispute", C, { reason: "Серьёзная проблема: исполнитель перестал выходить на связь по сделке", urgent: true });
  const openCases1 = (await req("/mod/cases?status=open&deal=" + dRef.dealId, MOD)).cases;
  assert.ok(openCases1.length >= 1);
  await req("/mod/cases/" + openCases1[0].id + "/decide", MOD, {
    decision: "refund",
    reason: "Работа не сдана, полный возврат заказчику",
  });
  assert.equal((await req("/deals/" + dRef.dealId, C)).deal.stage, "refunded");

  // 4b. Dispute + custom partial split (split_custom)
  const dSplit = await makeHeldDeal("Сделка для частичного распределения", 3000);
  await req("/deals/" + dSplit.dealId + "/deliver", T, { note: "Сделана большая часть работы" });
  await req("/deals/" + dSplit.dealId + "/dispute", C, { reason: "Готово не полностью, прошу разделить" });
  const openCases2 = (await req("/mod/cases?status=open&deal=" + dSplit.dealId, MOD)).cases;
  assert.ok(openCases2.length >= 1);
  await req("/mod/cases/" + openCases2[0].id + "/decide", MOD, {
    decision: "split_custom",
    teenPercent: 60,
    reason: "Выполнено 60% объёма, справедливое распределение",
  });
  const splitDeal = (await req("/deals/" + dSplit.dealId, C)).deal;
  assert.equal(splitDeal.stage, "split");

  // 4c. 48h manual escalation ("Заказчик не отвечает")
  const dNoResp = await makeHeldDeal("Сделка для обращения через 48ч", 1500);
  await req("/deals/" + dNoResp.dealId + "/deliver", T, { note: "Сдал работу, жду проверку" });
  // Before 48h must be rejected
  await req("/deals/" + dNoResp.dealId + "/no-response", T, { note: "Не отвечает" }, 400);
  // Backdate delivery by 49 hours -> succeeds
  await req("/admin/deals/" + dNoResp.dealId + "/backdate-delivery", "", { hours: 49 }, 200, { "X-Admin-Key": "stage6-admin-key" });
  await req("/deals/" + dNoResp.dealId + "/no-response", T, { note: "Заказчик не отвечает более 48 часов" });
  assert.equal((await req("/deals/" + dNoResp.dealId, T)).deal.stage, "dispute");

  // 4d. 72h auto-accept via backdated test time + alarm()
  const dAuto = await makeHeldDeal("Сделка для автоприёмки через 72ч", 1800);
  await req("/deals/" + dAuto.dealId + "/deliver", T, { note: "Сдал готовую работу для автоприёмки" });
  await req("/admin/deals/" + dAuto.dealId + "/backdate-delivery", "", { hours: 73 }, 200, { "X-Admin-Key": "stage6-admin-key" });
  await db.alarm();
  assert.equal((await req("/deals/" + dAuto.dealId, C)).deal.stage, "paid");

  ok("4. Dispute full refund, partial split_custom (60/40), 48h no-response escalation, 72h auto-accept");
}

// ============================================================================
// GROUP 5: Concurrency & zero double payouts (Promise.all)
// ============================================================================
{
  // 5a. Parallel pay on same deal -> exactly 1 success, 1 hold ledger entry
  const tPay = await req("/tasks", C, { title: "Параллельная оплата", desc: "Тест гонки оплаты", cat: "Тексты", price: 1200, days: 2, deliveryFormat: "text" });
  const chPay = (await req("/tasks/" + tPay.id + "/respond", T, { text: "Беру" })).chatId;
  const offPay = (await req("/chats/" + chPay + "/offers", C, { amount: 1200, days: 2, doneText: "Текст" })).offerId;
  const dPayId = (await req("/offers/" + offPay + "/accept", T, {})).dealId;

  const payResults = await Promise.all([
    reqRaw("/deals/" + dPayId + "/pay", C, {}),
    reqRaw("/deals/" + dPayId + "/pay", C, {}),
    reqRaw("/deals/" + dPayId + "/pay", C, {}),
  ]);
  assert.equal(payResults.filter((r) => r.status === 200).length, 1, "Only 1 parallel pay must succeed");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM ledger WHERE deal_id=? AND type='hold'", dPayId).n, 1);

  // 5b. Parallel accept on delivered deal -> exactly 1 payout ledger entry
  await req("/deals/" + dPayId + "/deliver", T, { note: "Сдано" });
  const accResults = await Promise.all([
    reqRaw("/deals/" + dPayId + "/accept", C, {}),
    reqRaw("/deals/" + dPayId + "/accept", C, {}),
    reqRaw("/deals/" + dPayId + "/accept", C, {}),
  ]);
  assert.equal(accResults.filter((r) => r.status === 200).length, 1, "Only 1 parallel accept must succeed");
  assert.equal(db.one("SELECT COUNT(*) AS n FROM ledger WHERE deal_id=? AND type IN ('release','payout')", dPayId).n, 1);

  // 5c. Parallel site booking approval -> exactly 1 deal created, 0 double bookings
  const slRace = await req("/sites", T, {
    kind: "asset",
    title: "Лот для проверки гонки бронирования",
    niche: "Кофейня",
    city: "Краснодар",
    price: 8000,
    days: 4,
    description: "Лендинг кофейни с меню",
  });
  const bk1 = await req("/sites/" + slRace.id + "/book", C, { price: 8000, days: 4, message: "Бронирую первый" });
  const bk2 = await req("/sites/" + slRace.id + "/book", C2, { price: 8000, days: 4, message: "Бронирую второй" });
  const approveRes = await Promise.all([
    reqRaw("/sites/bookings/" + bk1.bookingId + "/confirm", T, {}),
    reqRaw("/sites/bookings/" + bk2.bookingId + "/confirm", T, {}),
  ]);
  assert.equal(approveRes.filter((r) => r.status === 200).length, 1, "Only 1 parallel site booking approval must succeed");

  // 5d. Parallel withdraw exceeding balance -> balance never goes negative
  const balBefore = db.balance(T ? teen.user.id : 0);
  const halfPlus = Math.floor(balBefore * 0.65);
  const wdRes = await Promise.all([
    reqRaw("/wallet/withdraw", T, { amount: halfPlus }),
    reqRaw("/wallet/withdraw", T, { amount: halfPlus }),
  ]);
  assert.equal(wdRes.filter((r) => r.status === 200).length, 1, "Only 1 parallel withdraw exceeding balance must succeed");
  assert.ok(db.balance(teen.user.id) >= 0, "Balance must never go negative");

  ok("5. Concurrency protection (Promise.all on pay, accept, site booking, withdraw) — zero double payouts & non-negative balance");
}

// ============================================================================
// GROUP 6: Network retry & idempotency (clientMsgId, file re-upload, preserved state)
// ============================================================================
{
  const dRetry = await makeHeldDeal("Сделка для проверки повторов", 1400);

  // 6a. Idempotent chat message retry with same clientMsgId
  const m1 = await req("/chats/" + dRetry.chatId + "/messages", C, {
    text: "Отправляю уточнение по ТЗ с защитой от дублей",
    clientMsgId: "stage6-retry-msg-001",
  });
  const m2 = await req("/chats/" + dRetry.chatId + "/messages", C, {
    text: "Отправляю уточнение по ТЗ с защитой от дублей",
    clientMsgId: "stage6-retry-msg-001",
  });
  assert.equal(m1.id, m2.id, "Retry with same clientMsgId must return same message id");
  const msgCount = db.one("SELECT COUNT(*) AS n FROM messages WHERE chat_id=? AND client_msg_id='stage6-retry-msg-001'", dRetry.chatId).n;
  assert.equal(msgCount, 1);

  // 6b. Failed/corrupted upload rejected cleanly, subsequent retry succeeds cleanly
  const badBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
  await reqRaw("/deals/" + dRetry.dealId + "/files?role=delivery&name=broken.mp4", T, badBytes, "video/mp4", 400);
  const goodRetry = (
    await reqRaw("/deals/" + dRetry.dealId + "/files?role=delivery&name=recovered.mp4", T, makeFakeMp4(12 * 1024, 0x33), "video/mp4", 200)
  ).body;
  assert.ok(goodRetry.file.id > 0);
  const filesList = await req("/deals/" + dRetry.dealId + "/files", T);
  assert.equal(filesList.files.length, 1, "Only the valid retried upload should be stored");

  // 6c. Sync draft survives across reloads / reconnects
  await req("/me/sync", C, { drafts: { task: { title: "Сохранённый черновик при обрыве" } } });
  const synced = await req("/me/sync", C);
  assert.equal(synced.drafts.task.title, "Сохранённый черновик при обрыве");

  ok("6. Network retry & idempotency (clientMsgId deduplication, file upload recovery after failure, synced draft persistence)");
}

console.log(`PASS test-stage6-acceptance (${passedGroups} groups)`);
