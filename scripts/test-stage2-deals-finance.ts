import assert from "node:assert/strict";
import { fixture, moderatorSession, testRules } from "./test-feed";
import { inspectZipArchive, inspectDealFile } from "../worker/src/deal-files";
import { FEE_RATE, WITHDRAW_RATE, WITHDRAW_MIN, TASK_MIN, AUTO_ACCEPT_HOURS, NO_RESPONSE_HOURS } from "../worker/src/payments";

// Helper: build a minimal valid uncompressed ZIP buffer in pure TS
function makeZip(entries: { name: string; content: Uint8Array; fakeUncompSize?: number }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;
  const enc = new TextEncoder();

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = e.content;
    const uncomp = e.fakeUncompSize ?? data.length;

    const lh = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, uncomp, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    lh.set(data, 30 + nameBytes.length);
    localParts.push(lh);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, uncomp, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lh.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) { out.set(p, pos); pos += p.length; }
  return out;
}

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const MP4_BYTES = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]);
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
const SAFE_ZIP = makeZip([{ name: "brief/spec.txt", content: new TextEncoder().encode("ТЗ для макета") }]);
const BAD_EXE_ZIP = makeZip([{ name: "payload/run.exe", content: new Uint8Array([1, 2, 3]) }]);
const TRAVERSAL_ZIP = makeZip([{ name: "../../etc/passwd", content: new TextEncoder().encode("x") }]);
const ZIP_BOMB = makeZip([{ name: "huge.txt", content: new Uint8Array(200), fakeUncompSize: 150 * 1024 * 1024 }]);

const db = await fixture();
db.env.ADMIN_KEY = "stage2-admin-key";
db.env.ISOLATED_TEST = "1";
db.env.XORUS_MAX_REVISIONS = "2";
db.env.XORUS_REVISION_HOURS = "48";
db.env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify(testRules) : null;

async function req(path: string, token = "", body?: object, expected = 200, extraHeaders: Record<string, string> = {}) {
  const res = await db.fetch(new Request("http://localhost/api" + path, {
    method: body !== undefined ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }));
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 260));
  return { status: res.status, headers: res.headers, body: res.headers.get("Content-Type")?.includes("json") ? JSON.parse(raw) : raw };
}

async function reqRaw(path: string, token: string, bytes: Uint8Array, mime = "application/octet-stream", expected = 200) {
  const res = await db.fetch(new Request("http://localhost/api" + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": mime },
    body: bytes,
  }));
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 260));
  return { status: res.status, headers: res.headers, body: JSON.parse(raw) };
}

let passedChecks = 0;
function ok(label: string) { passedChecks++; console.log("  [OK]", label); }

// Setup accounts: customer, teen, outsider, parent, mod1, mod2
const cust = (await req("/auth/register", "", { login: "s2_cust", password: "Password123!", name: "Заказчик S2", role: "customer", terms: true })).body;
const teen = (await req("/auth/register", "", { login: "s2_teen", password: "Password123!", name: "Исполнитель S2", role: "teen", ageBand: "18+", terms: true })).body;
const outsider = (await req("/auth/register", "", { login: "s2_out", password: "Password123!", name: "Посторонний", role: "customer", terms: true })).body;
db.run("UPDATE users SET consent=1 WHERE id=?", teen.user.id);
db.ledgerAdd(cust.user.id, null, "topup", 50000, "Стартовый баланс");

// Link a parent to teen to verify parent gets 403 on deal files
const pinv = (await req("/parent/my-invite", teen.token, {})).body;
const ptok = String(pinv.url).split("#/parent/")[1];
const parentReg = (await req("/auth/register-parent", "", { token: ptok, login: "s2_parent", password: "Password123!", name: "Родитель S2", adult: true, terms: true })).body;

// Two confirmed moderators (mod1 and mod2)
const mod1 = moderatorSession(db, "moder");
const mod2 = moderatorSession(db, "moder2");

// 1. Economy single source of truth (/public/config & /me)
const cfg = (await req("/public/config")).body;
assert.equal(cfg.economy.feePercent, Math.round(FEE_RATE * 100));
assert.equal(cfg.economy.withdrawPercent, Math.round(WITHDRAW_RATE * 100));
assert.equal(cfg.economy.withdrawMin, WITHDRAW_MIN);
assert.equal(cfg.economy.taskMin, TASK_MIN);
assert.equal(cfg.economy.autoAcceptHours, AUTO_ACCEPT_HOURS);
assert.equal(cfg.economy.noResponseHours, NO_RESPONSE_HOURS);
const meCust = (await req("/me", cust.token)).body;
assert.deepEqual(meCust.economy, cfg.economy);
ok("1. Single source of truth economy matches /public/config and /me");

// 2. Unit checks on ZIP & deal file guard
assert.equal(inspectZipArchive(SAFE_ZIP).ok, true);
assert.equal(inspectZipArchive(BAD_EXE_ZIP).ok, false);
assert.equal(inspectZipArchive(TRAVERSAL_ZIP).ok, false);
assert.equal(inspectZipArchive(ZIP_BOMB).ok, false);
assert.equal(inspectDealFile(PNG_BYTES, "preview.png").ok, true);
assert.equal(inspectDealFile(MP4_BYTES, "clip.mp4").ok, true);
assert.equal(inspectDealFile(PDF_BYTES, "doc.pdf").ok, true);
assert.equal(inspectDealFile(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), "fake.png").ok, false);
ok("2. Deal file & ZIP security guard (safe ZIP, bad .exe ZIP, path traversal, zip-bomb, magic bytes)");

// 3. Withdraw response before deal (updates counter & notifies customer)
const tWithdraw = (await req("/tasks", cust.token, { title: "Задача для отзыва отклика", desc: "Нужен баннер для канала", cat: "Превью и дизайн", price: 1200, days: 2, deliveryFormat: "text" })).body;
await req("/tasks/" + tWithdraw.id + "/respond", teen.token, { text: "Могу выполнить быстро" });
assert.equal((await req("/tasks/" + tWithdraw.id, cust.token)).body.task.responses, 1);
const wdRes = (await req("/tasks/" + tWithdraw.id + "/respond/withdraw", teen.token, {})).body;
assert.equal(wdRes.responses, 0);
const custNotifs = (await req("/notifications", cust.token)).body.items;
assert(custNotifs.some((n: any) => String(n.text).includes("отозвал отклик")));
ok("3. Withdraw response before deal decrements counter and notifies customer");

// 4. Payment window expiry + task returns to feed + pay/cancel race protection
const tPayExp = (await req("/tasks", cust.token, { title: "Задача с истечением срока оплаты", desc: "Сделать превью в срок", cat: "Превью и дизайн", price: 1500, days: 2, deliveryFormat: "text" })).body;
const chExp = (await req("/tasks/" + tPayExp.id + "/respond", teen.token, { text: "Готов взяться" })).body.chatId;
const offExp = (await req("/chats/" + chExp + "/offers", cust.token, { amount: 1500, days: 2, doneText: "Готовое превью" })).body.offerId;
const dealExpId = (await req("/offers/" + offExp + "/accept", teen.token, {})).body.dealId;
const dealExpInfo = (await req("/deals/" + dealExpId, cust.token)).body.deal;
assert(dealExpInfo.payDueAt > Date.now());
assert.equal(dealExpInfo.statusView.fundsState, "awaiting_payment");
assert.equal(dealExpInfo.statusView.nextActor, "me");
// Backdate pay_due_at and try paying -> must get 409, deal cancelled, task reopened!
await req("/admin/deals/" + dealExpId + "/backdate-pay-due", "", { minutes: 10 }, 200, { "X-Admin-Key": "stage2-admin-key" });
await req("/deals/" + dealExpId + "/pay", cust.token, {}, 409);
assert.equal((await req("/deals/" + dealExpId, cust.token)).body.deal.stage, "cancelled");
assert.equal((await req("/tasks/" + tPayExp.id, cust.token)).body.task.status, "open");
ok("4. Payment window expiry cancels unpaid deal, returns task to feed, rejects late pay with 409");

// 5. Concurrent race between pay and cancel -> exactly one wins, second gets 409
const tRace = (await req("/tasks", cust.token, { title: "Гонка оплаты и отмены", desc: "Проверка атомарности", cat: "Тексты", price: 1000, days: 2, deliveryFormat: "text" })).body;
const chRace = (await req("/tasks/" + tRace.id + "/respond", teen.token, { text: "Беру задачу" })).body.chatId;
const offRace = (await req("/chats/" + chRace + "/offers", cust.token, { amount: 1000, days: 2, doneText: "Текст готов" })).body.offerId;
const dealRaceId = (await req("/offers/" + offRace + "/accept", teen.token, {})).body.dealId;
const [rPay, rCancel] = await Promise.all([
  db.fetch(new Request("http://localhost/api/deals/" + dealRaceId + "/pay", { method: "POST", headers: { Authorization: "Bearer " + cust.token, "Content-Type": "application/json" }, body: "{}" })),
  db.fetch(new Request("http://localhost/api/deals/" + dealRaceId + "/cancel", { method: "POST", headers: { Authorization: "Bearer " + teen.token, "Content-Type": "application/json" }, body: "{}" })),
]);
const statuses = [rPay.status, rCancel.status].sort();
assert.deepEqual(statuses, [200, 409], "Expected one 200 and one 409, got " + JSON.stringify(statuses));
ok("5. Concurrent pay vs cancel race: exactly one wins (200), loser gets 409");

// 6. Full deal: secure files (source + delivery v1/v2, safe ZIP, reject bad ZIP), ACL (200 parties+mod, 403 parent+outsider), security headers, revisions & revision limit
const tMain = (await req("/tasks", cust.token, { title: "Монтаж ролика со сдачей версий", desc: "Собрать промо-ролик с исходниками", cat: "Монтаж", price: 2000, days: 3, deliveryFormat: "text" })).body;
const chMain = (await req("/tasks/" + tMain.id + "/respond", teen.token, { text: "Сделаю промо" })).body.chatId;
const offMain = (await req("/chats/" + chMain + "/offers", cust.token, { amount: 2000, days: 3, doneText: "Видео MP4 и архив исходников" })).body.offerId;
const dMainId = (await req("/offers/" + offMain + "/accept", teen.token, {})).body.dealId;
await req("/deals/" + dMainId + "/pay", cust.token, {});

// The separate file vault must respect the same restrictions as the chat.
const upload = "/deals/" + dMainId + "/files?role=delivery&name=frame.png";
const limits = (photos: boolean) => req("/parent/limits", parentReg.token, {teenId: teen.user.id, orders: true, photos});
await limits(false);
await reqRaw(upload, teen.token, PNG_BYTES, "image/png", 400);
await reqRaw(upload.replace("delivery","source"), cust.token, PNG_BYTES, "image/png", 400);
await limits(true);
db.run("UPDATE chats SET frozen=1 WHERE id=?",chMain);
await reqRaw(upload, teen.token, PNG_BYTES, "image/png", 423);
db.run("UPDATE chats SET frozen=0 WHERE id=?",chMain);
assert.equal((await req("/deals/" + dMainId + "/files", cust.token)).body.files.length,0);

// Upload source ZIP (safe), reject malicious ZIP & traversal ZIP
const upSrc = (await reqRaw("/deals/" + dMainId + "/files?role=source&name=brief.zip", cust.token, SAFE_ZIP, "application/zip", 200)).body;
assert.equal(upSrc.file.role, "source");
await reqRaw("/deals/" + dMainId + "/files?role=source&name=bad.zip", cust.token, BAD_EXE_ZIP, "application/zip", 400);
await reqRaw("/deals/" + dMainId + "/files?role=source&name=trav.zip", cust.token, TRAVERSAL_ZIP, "application/zip", 400);

// Upload delivery v1 video MP4 + deliver v1
const upV1 = (await reqRaw("/deals/" + dMainId + "/files?role=delivery&name=promo_v1.mp4", teen.token, MP4_BYTES, "video/mp4", 200)).body;
assert.equal(upV1.file.version, 1);
await req("/deals/" + dMainId + "/deliver", teen.token, { note: "Сдана первая версия ролика" });

// ACL & security headers on GET /files/:id
const fCust = await req("/files/" + upV1.file.id + "?inline=1", cust.token, undefined, 200);
assert.equal(fCust.headers.get("X-Content-Type-Options"), "nosniff");
assert((fCust.headers.get("Content-Security-Policy") || "").includes("sandbox"));
await req("/files/" + upV1.file.id, teen.token, undefined, 200);
await req("/files/" + upV1.file.id, mod1, undefined, 200);
await req("/files/" + upV1.file.id, parentReg.token, undefined, 403);
await req("/files/" + upV1.file.id, outsider.token, undefined, 403);
await req("/deals/" + dMainId + "/files", parentReg.token, undefined, 403);
ok("6. Deal files: safe ZIP + MP4 upload, malicious ZIP blocked, strict ACL (403 parent/outsider), nosniff + sandbox CSP");

// Revisions: return for revision #1, deliver v2, return #2, deliver v3, revision #3 blocked by maxRevisions=2 (409)
const afterRev1 = (await req("/deals/" + dMainId + "/revision", cust.token, { note: "Поправь тайминг титров в первой трети ролика" })).body.deal;
assert.equal(afterRev1.stage, "held");
assert.equal(afterRev1.revisionCount, 1);
assert.equal(afterRev1.statusView.fundsState, "held");
const upV2 = (await reqRaw("/deals/" + dMainId + "/files?role=delivery&name=promo_v2.mp4", teen.token, MP4_BYTES, "video/mp4", 200)).body;
assert.equal(upV2.file.version, 2);
const afterDel2 = (await req("/deals/" + dMainId + "/deliver", teen.token, { note: "Исправил тайминг титров, версия 2" })).body.deal;
assert.equal(afterDel2.deliveryVersion, 2);
assert(afterDel2.versions.length >= 3); // delivery v1, revision 1, delivery v2
await req("/deals/" + dMainId + "/revision", cust.token, { note: "Добавь финальный кадр с логотипом по ТЗ" });
await req("/deals/" + dMainId + "/deliver", teen.token, { note: "Финальный кадр добавлен, версия 3" });
await req("/deals/" + dMainId + "/revision", cust.token, { note: "Третья попытка должна быть заблокирована" }, 409);
ok("7. Revision flow (v1 -> revision 1 -> v2 -> revision 2 -> v3 -> limit 409) with funds held and full history");

// 8. 48h "Customer not responding" + 72h Auto-accept
const tAuto = (await req("/tasks", cust.token, { title: "Проверка автоприёмки 72ч", desc: "Текст статьи", cat: "Тексты", price: 1000, days: 2, deliveryFormat: "text" })).body;
const chAuto = (await req("/tasks/" + tAuto.id + "/respond", teen.token, { text: "Сделаю" })).body.chatId;
const offAuto = (await req("/chats/" + chAuto + "/offers", cust.token, { amount: 1000, days: 2, doneText: "Готовая статья" })).body.offerId;
const dAutoId = (await req("/offers/" + offAuto + "/accept", teen.token, {})).body.dealId;
await req("/deals/" + dAutoId + "/pay", cust.token, {});
await req("/deals/" + dAutoId + "/deliver", teen.token, { note: "Статья сдана" });
const deliveredAt = db.one("SELECT delivered_at FROM deals WHERE id=?", dAutoId).delivered_at;
const originalNow = Date.now;
try {
  const deadline = deliveredAt + 72 * 3600000;
  Date.now = () => deadline - 1;
  const path = "/deals/" + dAutoId;
  assert.equal((await req(path, cust.token)).body.deal.stage, "delivered");
  Date.now = () => deadline;
  const reads = await Promise.all([req(path, teen.token), req(path, cust.token)]);
  assert(reads.every(r => r.body.deal.stage === "paid"));
  await req(path, cust.token);
  const transfers = db.q("SELECT type, amount FROM ledger WHERE deal_id=? ORDER BY id", dAutoId);
  assert.deepEqual(transfers.filter(r => r.type === "release"), [{type:"release",amount:1000}]);
  assert.equal(transfers.reduce((sum,r) => sum + r.amount,0), 0);
} finally {
  Date.now = originalNow;
}

// 48h no-response still works on dMainId
await req("/admin/deals/" + dMainId + "/backdate-delivery", "", { hours: 49 }, 200, { "X-Admin-Key": "stage2-admin-key" });
const nrRes = (await req("/deals/" + dMainId + "/no-response", teen.token, { note: "Заказчик молчит больше 48 часов" })).body.deal;
assert.equal(nrRes.stage, "dispute");
assert.equal(nrRes.noResponse, true);
ok("8. Auto-accept 72h and 48h 'Customer not responding' both work");

// 9. Mutual cancellation after escrow hold with two-party confirmation & exact settlement
const tMc = (await req("/tasks", cust.token, { title: "Взаимное расторжение сделки", desc: "Дизайн обложки", cat: "Превью и дизайн", price: 2000, days: 3, deliveryFormat: "text" })).body;
const chMc = (await req("/tasks/" + tMc.id + "/respond", teen.token, { text: "Готов" })).body.chatId;
const offMc = (await req("/chats/" + chMc + "/offers", cust.token, { amount: 2000, days: 3, doneText: "Обложка" })).body.offerId;
const dMcId = (await req("/offers/" + offMc + "/accept", teen.token, {})).body.dealId;
await req("/deals/" + dMcId + "/pay", cust.token, {});
const teenBalBeforeMc = (await req("/wallet", teen.token)).body.balance;
const custBalBeforeMc = (await req("/wallet", cust.token)).body.balance;
await req("/deals/" + dMcId + "/mutual-cancel", cust.token, { action: "propose", teenAmount: 800, reason: "Решили остановить проект после черновиков" });
// Initiator cannot self-confirm!
await req("/deals/" + dMcId + "/mutual-cancel", cust.token, { action: "accept" }, 403);
const mcDone = (await req("/deals/" + dMcId + "/mutual-cancel", teen.token, { action: "accept" })).body.deal;
assert.equal(mcDone.stage, "split");
assert.equal((await req("/wallet", teen.token)).body.balance - teenBalBeforeMc, 800);
assert.equal((await req("/wallet", cust.token)).body.balance - custBalBeforeMc, 2100 - 800 - 40); // fee on 800 = 40
ok("9. Mutual cancellation: two-party confirmation, self-accept 403, exact server settlement");

// 10. Early dispute + Equal evidence (both sides) + Custom proportional split (73%/27%) + Appeal (no auto-debit) + Same mod 403 + Second mod adjusts
const tDisp = (await req("/tasks", cust.token, { title: "Сделка для пропорционального арбитража", desc: "Разработка бота", cat: "ТГ-боты", price: 3000, days: 5, deliveryFormat: "text" })).body;
const chDisp = (await req("/tasks/" + tDisp.id + "/respond", teen.token, { text: "Сделаю бота" })).body.chatId;
const offDisp = (await req("/chats/" + chDisp + "/offers", cust.token, { amount: 3000, days: 5, doneText: "Готовый бот" })).body.offerId;
const dDispId = (await req("/offers/" + offDisp + "/accept", teen.token, {})).body.dealId;
await req("/deals/" + dDispId + "/pay", cust.token, {});

// Early urgent dispute during 'held' before deadline
const dispDeal = (await req("/deals/" + dDispId + "/dispute", cust.token, { urgent: true, reason: "Серьёзная проблема: исполнитель перестал выполнять согласованное ТЗ" })).body.deal;
assert.equal(dispDeal.stage, "dispute");
assert.equal(dispDeal.statusView.fundsState, "dispute_frozen");
const caseId = dispDeal.hold.caseId;

// Both sides submit equal evidence
await req("/cases/" + caseId + "/evidence", teen.token, { text: "Доказательство исполнителя: ядро бота готово на 73%" });
const evBoth = (await req("/cases/" + caseId + "/evidence", cust.token, { text: "Доказательство заказчика: меню не доделано по ТЗ" })).body;
assert.equal(evBoth.evidence.length, 2);
assert(evBoth.evidence.some((e: any) => e.side === "teen"));
assert(evBoth.evidence.some((e: any) => e.side === "customer"));

// Server split preview 73%/27%
const prev = (await req("/mod/cases/" + caseId + "/split-preview", mod1, { teenPercent: 73 })).body.split;
assert.equal(prev.teenPayout + prev.fee + prev.customerRefund, 3150);
assert.equal(prev.teenPayout, 2190);

// Mod1 decides split_custom 73%
const teenBalBeforeSplit = (await req("/wallet", teen.token)).body.balance;
const custBalBeforeSplit = (await req("/wallet", cust.token)).body.balance;
await req("/mod/cases/" + caseId + "/decide", mod1, { action: "change", decision: "split_custom", teenPercent: 73, reason: "Большая часть работы выполнена качественно, но финал не сдан" });
assert.equal((await req("/wallet", teen.token)).body.balance - teenBalBeforeSplit, prev.teenPayout);
assert.equal((await req("/wallet", cust.token)).body.balance - custBalBeforeSplit, prev.customerRefund);

// Customer files financial appeal -> NO automatic debit/refund on filing!
const teenBalBeforeAppeal = (await req("/wallet", teen.token)).body.balance;
const custBalBeforeAppeal = (await req("/wallet", cust.token)).body.balance;
const apFiled = (await req("/appeals", cust.token, { caseId, text: "Прошу пересмотреть пропорцию другим модератором: ключевые модули бота не работали." })).body;
assert.equal((await req("/wallet", teen.token)).body.balance, teenBalBeforeAppeal);
assert.equal((await req("/wallet", cust.token)).body.balance, custBalBeforeAppeal);

// Same moderator (mod1) tries to decide appeal -> 403!
await req("/mod/appeals/" + apFiled.appeal.id + "/decide", mod1, { outcome: "uphold", reason: "Не должен иметь права" }, 403);

// Second moderator (mod2) adjusts to 60%/40%
const apDone = (await req("/mod/appeals/" + apFiled.appeal.id + "/decide", mod2, { outcome: "adjust", decision: "split_custom", teenPercent: 60, reason: "Пересмотр вторым модератором: справедливо 60/40" })).body;
assert.equal(apDone.appeal.status, "decided");
assert.equal((await req("/wallet", teen.token)).body.balance - teenBalBeforeSplit, 1800);
ok("10. Early dispute, equal evidence, 73%/27% custom split, financial appeal (no auto-debit), same-mod 403, second-mod adjustment");

// 11. Paginated wallet history, filter by dealId, and receipt endpoint
const wPage1 = (await req("/wallet?page=1&limit=3", cust.token)).body;
assert.equal(wPage1.items.length, 3);
assert(wPage1.total > 3);
assert.equal(wPage1.hasMore, true);
const wByDeal = (await req("/wallet?dealId=" + dDispId, cust.token)).body;
assert(wByDeal.items.length >= 2);
assert(wByDeal.items.every((x: any) => x.dealId === dDispId));
const rec = (await req("/wallet/receipt/" + wByDeal.items[0].id, cust.token)).body.receipt;
assert(String(rec.receiptNo).startsWith("XOR-"));
assert.equal(rec.dealId, dDispId);
// Outsider cannot read another user's receipt
await req("/wallet/receipt/" + wByDeal.items[0].id, outsider.token, undefined, 403);
ok("11. Paginated wallet history, dealId filter, receipt endpoint & ACL");

// 12. Account deletion with small balance below minimum withdrawal (0 < balance < 500)
const smallUser = (await req("/auth/register", "", { login: "s2_smallbal", password: "Password123!", name: "Малый Остаток", role: "teen", ageBand: "18+", terms: true })).body;
db.ledgerAdd(smallUser.user.id, null, "release", 240, "Небольшой остаток ниже порога вывода");
// Without explicit confirmation -> 409 SMALL_BALANCE_CONFIRM
const delBlock = (await req("/me/delete", smallUser.token, { password: "Password123!" }, 409)).body;
assert.equal(delBlock.code, "SMALL_BALANCE_CONFIRM");
assert.equal(delBlock.balance, 240);
assert.equal(delBlock.minWithdraw, WITHDRAW_MIN);
// With explicit confirmation -> 200 OK, balance zeroed & logged in ledger
await req("/me/delete", smallUser.token, { password: "Password123!", forfeitSmallBalance: true }, 200);
assert.equal(db.balance(smallUser.user.id), 0);
const forfeitRow = db.one("SELECT * FROM ledger WHERE user_id=? AND type='account_close_forfeit'", smallUser.user.id);
assert(forfeitRow && forfeitRow.amount === -240);
ok("12. Account deletion with balance < 500 ₽: requires confirmation, logs forfeit, deletes account");

console.log("\nALL STAGE 2 CHECKS PASSED (" + passedChecks + "/12 groups)");
