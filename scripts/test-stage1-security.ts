import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { fixture, moderatorSession, testRules } from "./test-feed";
import { inspectImageUpload } from "../worker/src/media-guard";

const CLEAN_JPEG_B64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCABAAEADAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6ToAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoAKACgAoA//2Q==";
const QR_JPEG_B64 = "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";

function injectJpegComment(jpegBytes: Uint8Array, comment: string): Uint8Array {
  const txt = new TextEncoder().encode(comment);
  const segLen = txt.length + 2;
  const out = new Uint8Array(jpegBytes.length + 4 + txt.length);
  out[0] = 0xff; out[1] = 0xd8;
  out[2] = 0xff; out[3] = 0xfe;
  out[4] = (segLen >> 8) & 0xff; out[5] = segLen & 0xff;
  out.set(txt, 6);
  out.set(jpegBytes.subarray(2), 6 + txt.length);
  return out;
}

const db = await fixture();
const _kv = new Map<string, any>([["backup-status", { ok: true, at: Date.now() }]]);
db.storage.get = async (k: string) => _kv.get(k);
db.storage.put = async (k: string, val: any) => { _kv.set(k, val); };
db.env.XORUS_TEST_STAND = "1";
db.env.XORUS_TEST_MAIL = "1";
db.env.XORUS_EMAIL_CODE_SECRET = "stage1-local-test-secret-at-least-32-chars";
db.env.XORUS_SUPPORT_EMAIL = "support@xorus.local";
db.env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify({
  ...testRules,
  contact: [String.raw`@[a-z_0-9]{3,}`, String.raw`(?:[0-9][ ().+-]*){10,}`],
  link: [String.raw`https?://[^\s]+`],
}) : null;

async function req(path: string, token = "", body?: object, expected = 200) {
  const res = await db.fetch(new Request("http://localhost/api" + path, {
    method: body ? "POST" : "GET",
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }));
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 200));
  return res.headers.get("Content-Type")?.includes("json") ? JSON.parse(raw) : raw;
}

// 1. Unified Account (Customer <-> Executor in one account without re-registering)
const unified = await req("/auth/register", "", {
  login: "unified_user", password: "StrongPassword123", name: "Универсал", role: "teen", ageBand: "18+", terms: true,
});
db.ledgerAdd(unified.user.id, null, "topup", 15000, "Начальный баланс");
const svc = await req("/services", unified.token, {
  title: "Оформлю обложку", desc: "Сделаю чистую студийную обложку в JPG", cat: "Превью и дизайн", price: 1500, days: 2,
});
assert(svc.id > 0);
const switchedToCustomer = await req("/me/mode", unified.token, { mode: "customer" });
assert.equal(switchedToCustomer.user.id, unified.user.id);
assert.equal(switchedToCustomer.user.role, "customer");
assert.equal(switchedToCustomer.balance, 15000);
const createdTask = await req("/tasks", unified.token, {
  title: "Нужен монтаж ролика", desc: "Смонтировать ролик 20 секунд с титрами", cat: "Монтаж", price: 2000, days: 3, deliveryFormat: "txt",
});
assert(createdTask.id > 0);
const switchedBack = await req("/me/mode", unified.token, { mode: "teen" });
assert.equal(switchedBack.user.id, unified.user.id);
assert.equal(switchedBack.user.role, "teen");
assert.equal(switchedBack.balance, 15000);
const meUnified = await req("/me", unified.token);
assert.equal(meUnified.canSwitchMode, true);
assert("dualReputation" in meUnified);

// Parent and moderator cannot switch mode
const parentToken = (await req("/auth/demo", "", { role: "parent" })).token;
await req("/me/mode", parentToken, { mode: "customer" }, 403);
const modToken = moderatorSession(db);
await req("/me/mode", modToken, { mode: "customer" }, 403);

// 2. 6-Digit Email Code Verification, Passwordless Email Login, and Recovery
const verifyStart = await req("/profile/email/start", unified.token, { email: "unified@xorus.local", password: "StrongPassword123" });
assert(verifyStart.id && /^\d{6}$/.test(verifyStart.testCode));
const wrongCode = verifyStart.testCode === "000000" ? "111111" : "000000";
assert.equal((await req("/profile/email/verify", unified.token, { id: verifyStart.id, code: wrongCode })).result, "incorrect");
assert.equal((await req("/profile/email/verify", unified.token, { id: verifyStart.id, code: verifyStart.testCode })).result, "verified");
assert.equal((await req("/profile/email/verify", unified.token, { id: verifyStart.id, code: verifyStart.testCode })).result, "expired");

// Email code login
const loginStart = await req("/auth/email/start", "", { email: "unified@xorus.local" });
assert(loginStart.id && /^\d{6}$/.test(loginStart.testCode));
const wrongLogin = loginStart.testCode === "123456" ? "654321" : "123456";
const badLoginRes = await req("/auth/email/verify", "", { id: loginStart.id, code: wrongLogin });
assert.equal(badLoginRes.result, "incorrect");
assert.equal(badLoginRes.token, undefined);
const okLoginRes = await req("/auth/email/verify", "", { id: loginStart.id, code: loginStart.testCode });
assert.equal(okLoginRes.result, "verified");
assert(typeof okLoginRes.token === "string" && okLoginRes.token.length > 20);
assert.equal((await req("/me", okLoginRes.token)).user.id, unified.user.id);

// 5 failed attempts expire email login challenge
const lockStart = await req("/auth/email/start", "", { email: "unified@xorus.local" });
const wrongLock = lockStart.testCode === "999999" ? "888888" : "999999";
for (let i = 0; i < 4; i++) assert.equal((await req("/auth/email/verify", "", { id: lockStart.id, code: wrongLock })).result, "incorrect");
assert.equal((await req("/auth/email/verify", "", { id: lockStart.id, code: wrongLock })).result, "expired");
assert.equal((await req("/auth/email/verify", "", { id: lockStart.id, code: lockStart.testCode })).result, "expired");

// Recovery via verified email with server-side /auth/reset/verify
const resetStart = await req("/auth/reset/start", "", { login: "unified@xorus.local" });
assert(/^\d{6}$/.test(resetStart.testCode));
const wrongReset = resetStart.testCode === "222222" ? "333333" : "222222";
assert.equal((await req("/auth/reset/verify", "", { login: "unified@xorus.local", code: wrongReset })).result, "incorrect");
assert.equal((await req("/auth/reset/verify", "", { login: "unified@xorus.local", code: resetStart.testCode })).result, "verified");
await req("/auth/reset/finish", "", { login: "unified@xorus.local", code: resetStart.testCode, password: "NewStrongPassword456" });
await req("/me", okLoginRes.token, undefined, 401);
const relogin = await req("/auth/login", "", { login: "unified_user", password: "NewStrongPassword456" });
assert.equal(relogin.user.id, unified.user.id);

// 3. Minors, No Auto-Consent & Pilot Server Lock
const minor = await req("/auth/register", "", {
  login: "minor_test", password: "MinorPassword123", name: "Подросток Тест", role: "teen", ageBand: "under18", terms: true,
  consent: true, ageVerified: true, guardianVerified: true, // spoofed client flags must be ignored!
});
assert.equal(db.one("SELECT consent FROM users WHERE id=?", minor.user.id).consent, 0);
const minorMe = await req("/me", minor.token);
assert.equal(minorMe.eligibility.underage, true);
assert.equal(minorMe.eligibility.guardianVerified, false);
assert.equal(minorMe.eligibility.orderAllowed, false);
await req("/mod/users/" + minor.user.id + "/consent", modToken, {}, 403);

// Enable pilot lock: guest browsing works, public registration & unverified deals blocked on server
db.env.XORUS_PILOT = "1";
const healthPilot = await req("/health");
assert.equal(healthPilot.registrationOpen, false);
const guestFeed = await req("/public/task-feed");
assert(Array.isArray(guestFeed.tasks));
await req("/auth/register", "", {
  login: "blocked_pilot", password: "BlockedPassword123", name: "Закрыто", role: "customer", ageBand: "18+", terms: true,
}, 403);
await req("/tasks/" + createdTask.id + "/respond", minor.token, { text: "Готов взяться" }, 403);
db.env.XORUS_PILOT = "0";

// 4. Parental Cabinet Privacy (Strict API-level isolation of private chats)
const teenToken = (await req("/auth/demo", "", { role: "teen14" })).token;
const custToken = (await req("/auth/demo", "", { role: "customer" })).token;
db.run("INSERT OR IGNORE INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)", Date.now());
const replyChat = await req("/tasks/" + createdTask.id + "/respond", teenToken, { text: "Сделаю монтаж аккуратно" });
await req("/chats/" + replyChat.chatId + "/messages", teenToken, { text: "Личное сообщение в чате, которое родитель не должен видеть" });
const chatPhoto = await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: CLEAN_JPEG_B64, filename: "preview.jpg" });
assert(chatPhoto.ok && chatPhoto.id > 0);

const parentOverview = await req("/parent/overview", parentToken);
assert.equal(parentOverview.privateChatsHidden, true);
assert(!JSON.stringify(parentOverview).includes("Личное сообщение в чате"));
await req("/chats", parentToken, undefined, 403);
await req("/chats/" + replyChat.chatId, parentToken, undefined, 403);
await req("/chats/" + replyChat.chatId + "/messages", parentToken, { text: "Тест" }, 403);
await req("/chats/" + replyChat.chatId + "/offers", parentToken, { amount: 1000, days: 2, doneText: "Тест" }, 403);
await req("/files/" + chatPhoto.id, parentToken, undefined, 404);

// 5. Server-side Image, QR, Contact, Metadata & Attachment Verification + Kupol
const qrBytes = new Uint8Array(Buffer.from(QR_JPEG_B64, "base64"));
const qrCheck = inspectImageUpload(qrBytes, "qr.jpg", undefined, true);
assert.equal(qrCheck.ok, false);
assert.equal(qrCheck.rule, "server_qr");

// Upload QR JPEG directly to API WITHOUT b.qr flag -> server MUST reject!
await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: QR_JPEG_B64, filename: "photo.jpg" }, 400);

// Upload JPEG with hidden contact in COM metadata WITHOUT b.photoContact flag -> server MUST reject!
const cleanBytes = new Uint8Array(Buffer.from(CLEAN_JPEG_B64, "base64"));
const metaContactJpeg = injectJpegComment(cleanBytes, "Пиши мне в телегу @hidden_contact_99 или +7 999 123-45-67");
await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: Buffer.from(metaContactJpeg).toString("base64"), filename: "clean.jpg" }, 400);

// Upload JPEG polyglot with trailing payload -> server MUST reject!
const polyglot = new Uint8Array(cleanBytes.length + 64);
polyglot.set(cleanBytes, 0);
polyglot.set(new TextEncoder().encode("<script>alert(1)</script>PK\x03\x04polyglot_payload_data"), cleanBytes.length);
await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: Buffer.from(polyglot).toString("base64"), filename: "poly.jpg" }, 400);

// Upload PE/EXE disguised as .jpg -> server MUST reject!
const fakeExe = new Uint8Array(256);
fakeExe[0] = 0x4d; fakeExe[1] = 0x5a;
await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: Buffer.from(fakeExe).toString("base64"), filename: "image.jpg" }, 400);

// Dangerous double extension filename -> server MUST reject!
await req("/files", teenToken, { kind: "chat", refId: replyChat.chatId, data: CLEAN_JPEG_B64, filename: "avatar.jpg.exe" }, 400);

// Kupol still masks contacts in chat messages
const kupolMsg = await req("/chats/" + replyChat.chatId + "/messages", teenToken, { text: "Напиши мне на @offplatform_nick" });
assert(!kupolMsg.chat.messages.at(-1).text.includes("@offplatform_nick"));

// A JPEG in the deal vault follows the same checks as a chat photo.
// Neither the source nor a previous delivery proves a new JPG revision.
{
  db.ledgerAdd(2, null, "topup", 3000, "Тест");
  const task = await req("/tasks", custToken, {
    title:"Афиша для канала", desc:"Сделать афишу в светлых тонах", cat:"Превью и дизайн",
    price:1000, days:2, deliveryFormat:"jpg",
  });
  const {chatId} = await req("/tasks/"+task.id+"/respond", teenToken, {text:"Подготовлю афишу"});
  const {offerId} = await req("/chats/"+chatId+"/offers", custToken, {amount:1000,days:2,doneText:"Афиша в JPG"});
  const {dealId} = await req("/offers/"+offerId+"/accept",teenToken,{});
  const path = "/deals/"+dealId;
  await req(path+"/pay",custToken,{});
  const jpeg = {role:"delivery", name:"poster.jpg", data:CLEAN_JPEG_B64};
  await req(path+"/files",teenToken,{...jpeg,data:QR_JPEG_B64},400);
  await req(path+"/files",teenToken,{...jpeg,data:Buffer.from(metaContactJpeg).toString("base64")},400);
  await req(path+"/files",teenToken,{...jpeg,role:"source"});
  await req(path+"/deliver",teenToken,{note:"Афиша готова"},400);
  await req(path+"/files",teenToken,jpeg);
  await req(path+"/deliver",teenToken,{note:"Афиша готова"});
  await req(path+"/revision",custToken,{note:"Сделай заголовок крупнее"});
  await req(path+"/deliver",teenToken,{note:"Новая афиша"},400);
  await req("/files",teenToken,{kind:"deal", refId:dealId, data:CLEAN_JPEG_B64, filename:"poster-v2.jpg"});
  assert.equal((await req(path+"/deliver",teenToken,{note:"Новая афиша"})).deal.deliveryVersion,2);
}

// 6. Single Personal Owner Admin Account & Synthetic Dispute on Isolated Test Stand
await req("/auth/demo", "", { role: "moderator" }, 403);
await req("/mod/cases", teenToken, undefined, 403);
await req("/mod/cases", parentToken, undefined, 403);
await req("/mod/release", modToken, undefined, 403); // non-owner moderator cannot access owner release

const salt = randomBytes(16).toString("base64");
const pwHash = "pbkdf2:100000:" + pbkdf2Sync("OwnerStand#2026", Buffer.from(salt, "base64"), 100000, 32, "sha256").toString("base64");
const ownerId = db.run(
  "INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,created_at,terms_at,age_verified_at) VALUES('owner_test','Владелец','moderator','18+',?,?,1,0,?,?,?)",
  pwHash, salt, Date.now(), Date.now(), Date.now()
);
db.env.XORUS_OWNER_ID = String(ownerId);
const ownerLogin = await req("/auth/login", "", { login: "owner_test", password: "OwnerStand#2026" });
assert.equal(ownerLogin.user.role, "moderator");
const releaseStatus = await req("/mod/release", ownerLogin.token);
assert.equal(releaseStatus.db, true);

// Seed synthetic dispute and verify owner admin can inspect it
const dispCaseId = db.run(
  "INSERT INTO cases(level,type,status,chat_id,teen_id,adult_id,reporter_id,reason,summary,created_at,updated_at) VALUES('high','dispute','open',?,?,2,2,'Синтетический спор по качеству','Спор по тестовой сделке',?,?)",
  replyChat.chatId, 1, Date.now(), Date.now()
);
db.run("INSERT INTO case_evidence(case_id,user_id,text,created_at) VALUES(?,1,'Доказательство исполнителя: таймкоды и исходник',?)", dispCaseId, Date.now());
const casesRes = await req("/mod/cases", ownerLogin.token);
assert(casesRes.cases.some((c: any) => c.id === dispCaseId));
const fullCase = await req("/mod/cases/" + dispCaseId, ownerLogin.token);
assert.equal(fullCase.case.id, dispCaseId);
assert(fullCase.case.evidenceFiles.length >= 1);

console.log("OK — Stage 1 Security & Accounts: unified account, 6-digit email login/verify/reset, no minor auto-consent & pilot lock, parent chat isolation, server-side QR/EXIF/polyglot/Kupol guard, single owner admin & synthetic dispute");
