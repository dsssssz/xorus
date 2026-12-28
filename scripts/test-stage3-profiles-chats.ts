import assert from "node:assert/strict";
import { fixture, moderatorSession, testRules } from "./test-feed";
import { feedback } from "../shared/reviews";

const db = await fixture();
db.env.ISOLATED_TEST = "1";
db.env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify(testRules) : null;

async function req(path: string, token = "", body?: object, expected = 200, method?: string) {
  const res = await db.fetch(new Request("http://localhost/api" + path, {
    method: method ?? (body !== undefined ? "POST" : "GET"),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }));
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 300));
  try { return JSON.parse(raw); } catch { return raw; }
}
let groups = 0;
const ok = (label: string) => { groups++; console.log("  [OK]", label); };

const reg = async (login: string, role: string, name: string) =>
  (await req("/auth/register", "", { login, password: "Password123!", name, role, ...(role === "teen" ? { ageBand: "18+" } : {}), terms: true }));
const cust = await reg("s3_cust", "customer", "Заказчик S3");
const cust2 = await reg("s3_cust2", "customer", "Второй заказчик");
const teen = await reg("s3_teen", "teen", "Исполнитель S3");
const teen2 = await reg("s3_teen2", "teen", "Второй исполнитель");
for (const t of [teen, teen2]) db.run("UPDATE users SET consent=1 WHERE id=?", t.user.id);
db.ledgerAdd(cust.user.id, null, "topup", 80000, "Стартовый баланс");
db.ledgerAdd(cust2.user.id, null, "topup", 20000, "Стартовый баланс");
const C = cust.token, C2 = cust2.token, T = teen.token, T2 = teen2.token;
const mod = moderatorSession(db, "moder");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]).toString("base64");
const MP4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]).toString("base64");

async function makeTask(title: string, price = 2000, token = C) {
  return (await req("/tasks", token, { title, desc: "Подробное описание задачи для проверки этапа три", cat: "Превью и дизайн", price, days: 3, deliveryFormat: "text" })).id as number;
}
async function completeDeal(taskId: number, teenTok = T) {
  const chatId = (await req("/tasks/" + taskId + "/respond", teenTok, { text: "Готов выполнить задачу в срок." })).chatId;
  const offerId = (await req("/chats/" + chatId + "/offers", C, { amount: 2000, days: 3, doneText: "Готовый макет в PNG" })).offerId;
  const dealId = (await req("/offers/" + offerId + "/accept", teenTok, {})).dealId;
  await req("/deals/" + dealId + "/pay", C, {});
  await req("/deals/" + dealId + "/deliver", teenTok, { note: "Работа сдана, проверь результат" });
  await req("/deals/" + dealId + "/accept", C, {});
  const d = (await req("/deals/" + dealId, C)).deal;
  assert.equal(d.stage, "paid", "deal should be paid, got " + d.stage);
  return { chatId, offerId, dealId };
}

// 1. Sync favorites, interests, settings, drafts + isolation
{
  const empty = await req("/me/sync", C);
  assert.deepEqual([empty.favorites, empty.interests, empty.settings, empty.drafts], [[], [], {}, {}]);
  const saved = await req("/me/sync", C, { favorites: [3, 5, 5], interests: ["Монтаж", "Превью и дизайн"], settings: { theme: "dark", compact: true }, drafts: { task: { title: "Черновик обложки" } } });
  assert.deepEqual(saved.favorites, [3, 5]);
  await req("/me/sync", C, { drafts: { chat1: "недописанное сообщение" }, settings: { compact: false } });
  const got = await req("/me/sync", C);
  assert.deepEqual(got.favorites, [3, 5]);
  assert.deepEqual(got.interests, ["Монтаж", "Превью и дизайн"]);
  assert.deepEqual(got.settings, { theme: "dark", compact: false });
  assert.deepEqual(got.drafts, { task: { title: "Черновик обложки" }, chat1: "недописанное сообщение" });
  assert(got.updatedAt > 0);
  const other = await req("/me/sync", C2);
  assert.deepEqual([other.favorites, other.interests, other.settings, other.drafts], [[], [], {}, {}], "second account must not see first account sync");
  await req("/me/sync", C2, { favorites: [9], drafts: { task: { title: "Чужой черновик" } } });
  const again = await req("/me/sync", C);
  assert.deepEqual(again.favorites, [3, 5]);
  assert.equal(again.drafts.task.title, "Черновик обложки");
  await req("/me/sync", C, { drafts: { chat1: null } });
  assert.deepEqual(Object.keys((await req("/me/sync", C)).drafts), ["task"]);
  await req("/me/sync", "", undefined, 401);
  ok("1. /api/me/sync: favorites, interests, settings, drafts saved/merged/cleared and isolated between accounts");
}

// 2. Edit open task, revision history, notify responders
const editTask = await makeTask("Обложка для подкаста про авто");
const respChat = (await req("/tasks/" + editTask + "/respond", T, { text: "Сделаю обложку в двух вариантах." })).chatId;
await req("/tasks/" + editTask + "/respond", T2, { text: "Могу взять задачу." });
{
  await req("/tasks/" + editTask + "/edit", C2, { price: 3000 }, 404);
  await req("/tasks/" + editTask + "/edit", T, { price: 3000 }, 404);
  await req("/tasks/" + editTask + "/edit", C, { title: "abc" }, 400);
  const edited = await req("/tasks/" + editTask + "/edit", C, { title: "Обложка для подкаста про авто и игры", price: 2600, days: 5 });
  assert.equal(edited.changed, true);
  assert.equal(edited.substantial, true);
  assert.equal(edited.notified, 2, "both responders notified");
  assert.equal(edited.task.price, 2600);
  assert.equal(edited.revisions.length, 1);
  const fields = edited.revisions[0].changes.map((c: any) => c.field).sort();
  assert.deepEqual(fields, ["days", "price", "title"]);
  const priceChange = edited.revisions[0].changes.find((c: any) => c.field === "price");
  assert.deepEqual([priceChange.from, priceChange.to], [2000, 2600]);
  await req("/tasks/" + editTask + "/edit", C, { desc: "Новое подробное описание задачи: нужна обложка с машиной и логотипом подкаста" });
  const view = await req("/tasks/" + editTask, C);
  assert.equal(view.revisions.length, 2);
  assert.equal(view.task.days, 5);
  const mine = (await req("/my/tasks", C)).tasks.find((t: any) => t.id === editTask);
  assert.equal(mine.revisions.length, 2);
  const notes = (await req("/notifications", T)).items;
  assert(notes.some((n: any) => n.link === "task:" + editTask && /Изменилась задача/.test(n.text)), "responder gets task: notification");
  const chat = await req("/chats/" + respChat, T);
  assert(chat.messages.some((m: any) => /обновил задачу/.test(m.text || m.shown || "")), "system message in responder chat");
  ok("2. /api/tasks/:id/edit: owner-only edit, task_revisions history, responders notified (task: link + chat system message)");
}

// 3. Accepted offer cannot be changed unilaterally (409) + completed deal flow
let mainDeal: { chatId: number; offerId: number; dealId: number };
{
  const t = await makeTask("Монтаж короткого ролика для канала", 2000);
  const chatId = (await req("/tasks/" + t + "/respond", T, { text: "Смонтирую ролик." })).chatId;
  const offerId = (await req("/chats/" + chatId + "/offers", C, { amount: 2000, days: 3, doneText: "Готовый ролик MP4" })).offerId;
  await req("/offers/" + offerId + "/edit", C, { amount: 1500 }, 409);
  const dealId = (await req("/offers/" + offerId + "/accept", T, {})).dealId;
  await req("/offers/" + offerId + "/edit", C, { amount: 1500 }, 409);
  await req("/offers/" + offerId + "/edit", T, { amount: 2500 }, 409);
  await req("/offers/" + offerId + "/edit", C2, { amount: 2500 }, 404);
  const offer = db.one("SELECT amount, status FROM offers WHERE id=?", offerId);
  assert.equal(offer.amount, 2000);
  assert.equal(offer.status, "accepted");
  // review before completion is rejected
  await req("/deals/" + dealId + "/review", C, { score: 5, note: feedback[0] }, 400);
  await req("/tasks/" + t + "/edit", C, { price: 1000 }, 409);
  await req("/deals/" + dealId + "/pay", C, {});
  await req("/deals/" + dealId + "/deliver", T, { note: "Ролик сдан" });
  await req("/deals/" + dealId + "/accept", C, {});
  assert.equal((await req("/deals/" + dealId, C)).deal.stage, "paid");
  mainDeal = { chatId, offerId, dealId };
  ok("3. /api/offers/:id/edit returns 409 before and after acceptance; task edit after deal is 409; review before completion rejected");
}

// 4. Task expiry, extend, unpublish, republish
{
  const t = await makeTask("Баннер для стрима на выходных", 1500);
  const row = db.one("SELECT expires_at, created_at FROM tasks WHERE id=?", t);
  assert(row.expires_at > Date.now() + 13 * 86400000, "default TTL ~14 days");
  const inFeed = async () => (await req("/tasks", T)).tasks.some((x: any) => x.id === t);
  assert(await inFeed());
  db.run("UPDATE tasks SET expires_at=? WHERE id=?", Date.now() - 1000, t);
  assert(!(await inFeed()), "expired task hidden from feed");
  const ext = await req("/tasks/" + t + "/extend", C, { days: 7 });
  assert(ext.expiresAt > Date.now() + 6 * 86400000);
  assert(await inFeed(), "extended task back in feed");
  await req("/tasks/" + t + "/extend", C2, { days: 7 }, 404);
  await req("/tasks/" + t + "/respond", T, { text: "Сделаю баннер." });
  const un = await req("/tasks/" + t + "/unpublish", C, {});
  assert.equal(un.status, "unpublished");
  assert(!(await inFeed()), "unpublished task hidden");
  await req("/tasks/" + t + "/unpublish", C, {}, 400);
  await req("/tasks/" + t + "/respond", T2, { text: "Возьму." }, 404);
  const re = await req("/tasks/" + t + "/republish", C, {});
  assert.equal(re.status, "open");
  assert(re.expiresAt > Date.now());
  assert(await inFeed(), "republished task visible again");
  await req("/tasks/" + t + "/republish", C2, {}, 404);
  const mine = (await req("/me/tasks", C)).tasks.find((x: any) => x.id === t);
  assert.equal(mine.status, "open");
  ok("4. Task TTL, expiry hides from feed, /extend, /unpublish and /republish work and are owner-only");
}

// A stale tab must not turn a hidden listing into a new deal. Preserve existing
// conversations and let the owner extend the task without losing its responses.
{
  const id = await makeTask("Сценарий про маяк");
  const task = "/tasks/" + id;
  const response = { text: "Напишу сценарий за два дня" };
  const chat = "/chats/" + (await req(task + "/respond", T, response)).chatId;
  const bid = { amount: 1500, days: 2 };
  const offer = { ...bid, doneText: "Сценарий ролика" };
  const accept = "/offers/" + (await req(chat + "/offers", C, offer)).offerId + "/accept";
  db.run("UPDATE tasks SET expires_at=? WHERE id=?", Date.now() - 1, id);
  await req("/public/tasks/" + id, "", undefined, 404);
  await req(task, T2, undefined, 404);
  await req(task + "/respond", T2, response, 404);
  await req(chat + "/bid", T, bid, 400);
  await req(chat + "/terms", T, { ...bid, scope: offer.doneText, revisions: 1 }, 409);
  await req(accept, T, {}, 400);
  assert.equal(db.one("SELECT count(*) n FROM chats WHERE task_id=?", id).n, 1);
  assert.equal(db.one("SELECT count(*) n FROM deals WHERE task_id=?", id).n, 0);
  assert.equal((await req(task, T)).task.expired, true);
  await req(task + "/extend", C, { days: 1 });
  await req(accept, T, {});
  const second = await makeTask("Сценарий про город");
  const chat2 = "/chats/" + (await req("/tasks/" + second + "/respond", T2, response)).chatId;
  db.run("UPDATE tasks SET expires_at=? WHERE id=?", Date.now() - 1, second);
  await req(chat2 + "/offers", C, offer, 400);
}

// 5. Service edit, pause, resume
{
  const sid = (await req("/services", T, { title: "Нарисую афишу", desc: "Сделаю два эскиза и подготовлю макет в JPG.", cat: "Превью и дизайн", price: 1600, days: 3 })).id;
  const ed = await req("/services/" + sid + "/edit", T, { title: "Нарисую афишу для концерта", price: 1900, days: 4 });
  assert.equal(ed.service.title, "Нарисую афишу для концерта");
  assert.equal(ed.service.price, 1900);
  await req("/services/" + sid + "/edit", T2, { title: "Чужая правка услуги" }, 404);
  await req("/services/" + sid + "/edit", T, { title: "ok" }, 400);
  await req("/services/" + sid + "/pause", T2, {}, 404);
  assert.equal((await req("/services/" + sid + "/pause", T, {})).paused, true);
  const pub = (await req("/public/services")).services;
  assert(!pub.some((s: any) => s.id === sid), "paused service hidden from guests");
  assert(!("paused" in (pub[0] || {})), "public card keeps original shape");
  const asCustomer = (await req("/services", C)).services;
  assert(!asCustomer.some((s: any) => s.id === sid), "paused service hidden from other users");
  const asOwner = (await req("/services", T)).services.find((s: any) => s.id === sid);
  assert(asOwner && asOwner.mine && asOwner.paused === true, "paused service visible to its author");
  await req("/service-orders", C, { serviceId: sid }, 400);
  assert.equal((await req("/services/" + sid + "/resume", T, {})).paused, false);
  assert((await req("/public/services")).services.some((s: any) => s.id === sid), "resumed service visible again");
  assert((await req("/services", C)).services.some((s: any) => s.id === sid));
  ok("5. /api/services/:id/edit, /pause (hidden for others, visible to author) and /resume");
}

// 6. Portfolio: up to 3, client consent, delete
let portfolioDealItem = 0;
{
  const add = (body: object, expected = 200, tok = T) => req("/me/portfolio", tok, body, expected);
  const a = await add({ title: "Афиша фестиваля", descr: "Собственная работа", voluntary: true, data: PNG, fileName: "poster.png", mime: "image/png" });
  const service = (await req("/services", C)).services.find((s: any) => s.title === "Нарисую афишу для концерта");
  assert(service?.coverFileId && service.coverFileId === a.items[0].fileId, "customer sees available portfolio photo");
  const guest = (await req("/public/services?summary=1")).services.find((s: any) => s.id === service.id);
  assert(guest && !("coverFileId" in guest) && !("name" in guest), "guest sees only aggregate reputation");
  await add({ title: "Без подтверждения", voluntary: false, data: PNG, fileName: "a.png" }, 400);
  await add({ title: "Без файла", voluntary: true }, 400);
  await add({ title: "Документ вместо фото", voluntary: true, data: Buffer.from("%PDF-1.4 test").toString("base64"), fileName: "doc.pdf" }, 400);
  const denied = await add({ title: "Ролик клиента", voluntary: true, dealId: mainDeal.dealId, data: MP4, fileName: "clip.mp4", mime: "video/mp4" }, 403);
  assert(/разрешени/.test(denied.error));
  await req("/deals/" + mainDeal.dealId + "/portfolio-consent", T, { consent: true }, 403);
  await req("/deals/" + mainDeal.dealId + "/portfolio-consent", C2, { consent: true }, 404);
  const consent = await req("/deals/" + mainDeal.dealId + "/portfolio-consent", C, { consent: true });
  assert.equal(consent.portfolioConsent, true);
  assert.equal((await req("/deals/" + mainDeal.dealId, T)).deal.portfolioConsent, true);
  const linked = await add({ title: "Ролик клиента", voluntary: true, dealId: mainDeal.dealId, data: MP4, fileName: "clip.mp4", mime: "video/mp4" });
  const linkedItem = linked.items.find((i: any) => i.dealId === mainDeal.dealId);
  assert(linkedItem && linkedItem.mediaType === "video" && linkedItem.verifiedDeal === true);
  portfolioDealItem = linkedItem.id;
  await add({ title: "Ролик монтажа", voluntary: true, data: MP4, fileName: "own.mp4", mime: "video/mp4" });
  assert.equal((await req("/users/" + teen.user.id + "/portfolio", C)).items.length, 3);
  await add({ title: "Четвёртая работа", voluntary: true, data: PNG, fileName: "four.png" }, 400);
  // customer revokes consent -> client material hidden from others, still visible to owner
  await req("/deals/" + mainDeal.dealId + "/portfolio-consent", C, { consent: false });
  assert(!(await req("/users/" + teen.user.id + "/portfolio", C2)).items.some((i: any) => i.id === portfolioDealItem), "revoked client material hidden from others");
  assert((await req("/users/" + teen.user.id + "/portfolio", T)).items.some((i: any) => i.id === portfolioDealItem));
  await req("/deals/" + mainDeal.dealId + "/portfolio-consent", C, { consent: true });
  await req("/me/portfolio/" + a.id + "/delete", T2, {}, 404);
  const del = await req("/me/portfolio/" + a.id, T, undefined, 200, "DELETE");
  assert.equal(del.items.length, 2);
  assert(!del.items.some((i: any) => i.id === a.id));
  ok("6. Portfolio: photo/video, voluntary flag, max 3 (4th rejected), 403 without client consent, 200 after /portfolio-consent, revoke hides, delete");
}

// 7. Reviews only after completed deal + real ratings/deals/portfolio in candidates
{
  await req("/deals/" + mainDeal.dealId + "/review", C, { score: 5, note: feedback[0] });
  await req("/deals/" + mainDeal.dealId + "/review", T, { score: 4, note: feedback[1] });
  const t = await makeTask("Превью для нового выпуска", 1800);
  await req("/tasks/" + t + "/respond", T, { text: "Сделаю превью.", amount: 1700, days: 2 });
  await req("/tasks/" + t + "/respond", T2, { text: "Тоже могу." });
  const cand = (await req("/tasks/" + t + "/candidates", C)).candidates;
  const c1 = cand.find((c: any) => c.userId === teen.user.id);
  const c2 = cand.find((c: any) => c.userId === teen2.user.id);
  assert(c1 && c2);
  assert.equal(c1.completedDeals, 1);
  assert.equal(c1.rating, 5);
  assert.equal(c1.reviewCount, 1);
  assert.equal(c1.portfolioItems.length, 2);
  assert(c1.portfolioCount >= 2);
  assert.equal(c2.completedDeals, 0);
  assert.equal(c2.rating, null);
  assert.equal(c2.portfolioItems.length, 0);
  await req("/tasks/" + t + "/candidates", C2, undefined, 404);
  ok("7. Reviews only after completed deal; /api/tasks/:id/candidates shows real rating, completed deals and confirmed portfolio");
}

// 8. Repeat order with changed TZ, days and price
{
  const fav = await req("/favorites", C, { chatId: mainDeal.chatId, save: true });
  assert(fav.ok);
  const favs = (await req("/services", C)).favorites;
  const f = favs.find((x: any) => x.chatId === mainDeal.chatId);
  assert(f && f.repeat && f.repeat.dealId === mainDeal.dealId, "favorite exposes repeat source deal");
  const rep = await req("/service-orders", C, { dealId: mainDeal.dealId, title: "Повторный монтаж второго ролика", desc: "Новое ТЗ: смонтировать второй выпуск с другими титрами", price: 3200, days: 6 });
  assert.equal(rep.title, "Повторный монтаж второго ролика");
  assert.equal(rep.price, 3200);
  assert.equal(rep.days, 6);
  const row = db.one("SELECT * FROM service_orders WHERE id=?", rep.id);
  assert.equal(row.teen_id, teen.user.id);
  assert.equal(row.descr, "Новое ТЗ: смонтировать второй выпуск с другими титрами");
  assert.equal(row.price, 3200);
  assert.equal(row.days, 6);
  const teenOrders = (await req("/services", T)).orders;
  assert(teenOrders.some((o: any) => o.id === rep.id && o.price === 3200 && o.days === 6));
  await req("/service-orders", C2, { dealId: mainDeal.dealId, title: "Чужой повторный заказ", desc: "Попытка повторить чужую сделку" }, 404);
  ok("8. Repeat order via /api/service-orders with edited TZ, deadline and amount; favorites expose repeat deal");
}

// 9. Unread counters, ?unread=1, read sync, /me counters
{
  const chatId = mainDeal.chatId;
  await req("/chats/" + chatId + "/read", C, {});
  await req("/chats/" + chatId + "/read", T, {});
  await req("/chats/" + chatId + "/messages", T, { text: "Первое новое сообщение по сделке" });
  await req("/chats/" + chatId + "/messages", T, { text: "Второе новое сообщение по сделке" });
  const list = await req("/chats", C);
  const item = list.chats.find((c: any) => c.id === chatId);
  assert.equal(item.unreadCount, 2);
  assert(list.totalUnread >= 2 && list.unreadChats >= 1);
  const unreadList = await req("/chats?unread=1", C);
  assert(unreadList.chats.some((c: any) => c.id === chatId));
  assert(unreadList.chats.every((c: any) => c.unreadCount > 0));
  const me1 = await req("/me", C);
  assert(me1.unreadMessages >= 2 && me1.unreadChats >= 1);
  // sender does not count own messages
  const teenList = await req("/chats", T);
  assert.equal(teenList.chats.find((c: any) => c.id === chatId).unreadCount, 0);
  const msgs = (await req("/chats/" + chatId, C)).messages.filter((m: any) => m.kind !== "system");
  const firstNew = msgs.find((m: any) => /Первое новое/.test(m.text || m.shown || ""));
  const partial = await req("/chats/" + chatId + "/read", C, { lastMessageId: firstNew.id });
  assert.equal(partial.unreadCount, 1);
  const full = await req("/chats/" + chatId + "/read", C, {});
  assert.equal(full.unreadCount, 0);
  // reading backwards does not resurrect unread
  const back = await req("/chats/" + chatId + "/read", C, { lastMessageId: 0 });
  assert.equal(back.unreadCount, 0);
  assert(!(await req("/chats?unread=1", C)).chats.some((c: any) => c.id === chatId));
  await req("/chats/" + chatId + "/read", C2, {}, 404);
  ok("9. Chat unread counters, ?unread=1 filter, /api/chats/:id/read (partial, full, monotonic) and /api/me counters");
}

// 10. Idempotent message send by clientMsgId
{
  const chatId = mainDeal.chatId;
  const before = db.one("SELECT COUNT(*) n FROM messages WHERE chat_id=?", chatId).n;
  const first = await req("/chats/" + chatId + "/messages", C, { text: "Спасибо за работу, всё отлично", clientMsgId: "cmid-stage3-0001" });
  const dup = await req("/chats/" + chatId + "/messages", C, { text: "Спасибо за работу, всё отлично", clientMsgId: "cmid-stage3-0001" });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.id, first.id);
  const after = db.one("SELECT COUNT(*) n FROM messages WHERE chat_id=?", chatId).n;
  assert.equal(after, before + 1, "duplicate clientMsgId must not create a second message");
  const other = await req("/chats/" + chatId + "/messages", C, { text: "И ещё один вопрос по следующему ролику", clientMsgId: "cmid-stage3-0002" });
  assert.notEqual(other.id, first.id);
  // same clientMsgId from the other participant is a different message
  const peer = await req("/chats/" + chatId + "/messages", T, { text: "Рад, что понравилось", clientMsgId: "cmid-stage3-0001" });
  assert(!peer.duplicate);
  ok("10. Idempotent send by clientMsgId: retry returns same id, no duplicates, scoped per sender");
}

// 11. Support ticket history
let ticketId = 0;
{
  const created = await req("/support/tickets", C, { dealId: mainDeal.dealId, text: "Вопрос по закрывающим документам сделки, подскажите порядок." });
  ticketId = created.ticketId;
  assert.equal(created.ticket.status, "open");
  assert.equal(created.ticket.dealId, mainDeal.dealId);
  assert.equal(created.ticket.topic, "Сделка");
  assert.equal(created.ticket.messages.length, 1);
  await req("/support/tickets", C2, { dealId: mainDeal.dealId, text: "Попытка открыть обращение по чужой сделке" }, 404);
  const byDeal = (await req("/support/tickets?dealId=" + mainDeal.dealId, C)).tickets;
  assert(byDeal.some((t: any) => t.id === ticketId));
  assert.equal((await req("/deals/" + mainDeal.dealId, C)).deal.supportTicketId, ticketId);
  await req("/support/tickets/" + ticketId, C2, undefined, 404);
  const modList = (await req("/mod/support", mod)).tickets;
  assert(modList.some((t: any) => t.id === ticketId));
  await req("/mod/support/" + ticketId + "/reply", C, { text: "Пользователь не модератор" }, 403);
  const ans = await req("/mod/support/" + ticketId + "/reply", mod, { text: "Документы доступны в истории кошелька, раздел квитанций." });
  assert.equal(ans.ticket.status, "answered");
  assert(ans.ticket.messages.some((m: any) => m.senderRole === "moderator" && m.senderName === "Поддержка XORUS"));
  const notes = (await req("/notifications", C)).items;
  assert(notes.some((n: any) => n.link === "support:" + ticketId), "support reply notification links to support:id");
  const cont = await req("/support/tickets/" + ticketId + "/reply", C, { text: "Спасибо, а можно получить их на почту?" });
  assert.equal(cont.ticket.status, "open");
  assert.equal(cont.ticket.messages.length, 3);
  await req("/support/tickets/" + ticketId + "/reply", C2, { text: "Чужое продолжение" }, 404);
  const closed = await req("/mod/support/" + ticketId + "/reply", mod, { text: "Да, отправим на подтверждённую почту.", status: "closed" });
  assert.equal(closed.ticket.status, "closed");
  const reopened = await req("/support/tickets/" + ticketId + "/reply", C, { text: "Хорошо, жду письмо." });
  assert.equal(reopened.ticket.status, "open");
  const history = (await req("/support/tickets", C)).tickets;
  assert(history.some((t: any) => t.id === ticketId && t.messages.length === 5));
  ok("11. Support history: create with dealId, list, moderator reply (answered/closed), user continuation reopens, ACL");
}

// 12. Notifications and links + per-item read
{
  const items = (await req("/notifications", C)).items;
  const links: string[] = items.map((n: any) => n.link || "");
  for (const prefix of ["support:", "deal:"]) assert(links.some((l) => l.startsWith(prefix)), "customer has " + prefix + " link");
  const teenLinks: string[] = (await req("/notifications", T)).items.map((n: any) => n.link || "");
  for (const prefix of ["task:", "chat:", "deal:"]) assert(teenLinks.some((l) => l.startsWith(prefix)), "teen has " + prefix + " link");
  const target = items.find((n: any) => n.link === "support:" + ticketId);
  const unreadBefore = (await req("/me", C)).unread;
  await req("/notifications/" + target.id + "/read", C, {});
  const after = (await req("/notifications", C)).items;
  assert.equal(after.find((n: any) => n.id === target.id).read, true);
  const unreadAfter = (await req("/me", C)).unread;
  if (!target.read) assert.equal(unreadAfter, unreadBefore - 1);
  assert(after.some((n: any) => n.id !== target.id && !n.read) || unreadAfter === 0, "other notifications stay unread");
  // another user cannot mark it read
  const otherUnread = after.find((n: any) => !n.read);
  if (otherUnread) {
    await req("/notifications/" + otherUnread.id + "/read", C2, {});
    assert.equal((await req("/notifications", C)).items.find((n: any) => n.id === otherUnread.id).read, false);
  }
  ok("12. Notification links task:/chat:/deal:/support: and per-item /api/notifications/:id/read scoped to owner");
}

console.log("\nALL STAGE 3 CHECKS PASSED (" + groups + "/12 groups)");
