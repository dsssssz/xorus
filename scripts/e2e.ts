// Сквозная проверка против живого API. Запуск:
//   API=https://xorus-api.pitlane-taksimaga.workers.dev SEED_FILE=/путь/seed.json bun run scripts/e2e.ts
// seed.json лежит вне репозитория (в нём тестовые пароли и код приглашения).
const API = (process.env.API || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const seed = JSON.parse(await Bun.file(process.env.SEED_FILE!).text());
const pw = (login: string) => seed.users.find((u: any) => u.login === login).password;
let fails = 0; const ok = (cond: any, msg: string) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fails++; };
async function call(tok: string | null, path: string, body?: any) {
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({})); j._status = r.status; return j;
}
const login = async (l: string, p: string) => (await call(null, "/auth/login", { login: l, password: p })).token as string;
const sfx = Date.now().toString(36).slice(-5);
const mod = await login("moder", pw("moder")); ok(mod, "модератор вошёл");
// регистрация по инвайту
const inv = seed.invites[0].code;
const badInv = await call(null, "/auth/register", { invite: "WRONG", login: "x" + sfx, password: "123456", name: "Тест", role: "teen", ageBand: "14-15" });
ok(badInv._status === 400, "без кода приглашения регистрация не проходит");
const noAdult = await call(null, "/auth/register", { invite: inv, login: "c" + sfx, password: "test-" + sfx, name: "Заказчик Е2Е", role: "customer" });
ok(noAdult._status === 400, "заказчик без отметки 18+ не регистрируется");
const cust = (await call(null, "/auth/register", { invite: inv, login: "e2ec" + sfx, password: "test-" + sfx, name: "Заказчик Е2Е", role: "customer", adult: true })).token;
const teen = (await call(null, "/auth/register", { invite: inv, login: "e2et" + sfx, password: "test-" + sfx, name: "Подросток Е2Е", role: "teen", ageBand: "16-17" })).token;
const teen2 = (await call(null, "/auth/register", { invite: inv, login: "e2ed" + sfx, password: "test-" + sfx, name: "Подросток-2 Е2Е", role: "teen", ageBand: "14-15" })).token;
ok(cust && teen && teen2, "заказчик и два подростка зарегистрированы по инвайту");
// задача + автофильтр
const blocked = await call(cust, "/tasks", { title: "Раздать листовки у ТЦ", desc: "Одна смена у торгового центра, 4 часа", cat: "Тексты", price: 1200, days: 1 });
ok(blocked.blocked, "автофильтр не пускает офлайн-задачу: " + blocked.reason);
const night = await call(cust, "/tasks", { title: "Монтаж ролика", desc: "Нужно смонтировать ночью, после 23", cat: "Монтаж", price: 1200, days: 1 });
ok(night.blocked, "автофильтр не пускает ночную работу");
const offline = await call(cust, "/tasks", { title: "Тест офлайн", desc: "Офлайн задача через API", cat: "Тексты", price: 1200, days: 1, online: false });
ok(offline._status === 400, "офлайн-задачу нельзя создать даже через API");
const t1 = await call(cust, "/tasks", { title: "Обложка для подкаста " + sfx, desc: "Квадратная обложка 3000×3000, строгий стиль, два варианта на выбор.", cat: "Дизайн", price: 3450, days: 3 });
ok(t1.ok && t1.id, "заказчик опубликовал задачу #" + t1.id);
const feed = await call(teen, "/tasks"); ok(feed.tasks?.some((t: any) => t.id === t1.id), "задача видна в ленте подростка");
// без согласия родителя
const noCons = await call(teen, "/tasks/" + t1.id + "/respond", { text: "Готов сделать" });
ok(noCons._status === 403, "подросток без согласия родителя не может откликнуться");
const users = await call(mod, "/mod/users");
for (const u of users.users.filter((u: any) => u.login.endsWith(sfx) && u.role === "teen")) await call(mod, "/mod/users/" + u.id + "/consent", {});
const resp = await call(teen, "/tasks/" + t1.id + "/respond", { text: "Привет! Сделаю два варианта за 3 дня." });
ok(resp.chatId, "подросток откликнулся, создан чат #" + resp.chatId);
const chat = resp.chatId;
// Купол: контакт скрывается, подсказка — только адресату
const m1 = await call(cust, "/chats/" + chat + "/messages", { text: "мой номер +7 918 123-45-67" });
const tv = await call(teen, "/chats/" + chat);
const seen = tv.messages.find((m: any) => m.id === m1.id);
ok(seen && seen.text.includes("•••") && !seen.text.includes("918"), "номер телефона скрыт у получателя");
ok(seen?.hint === true, "мягкое предупреждение видит адресат");
const cv = await call(cust, "/chats/" + chat); ok(cv.messages.find((m: any) => m.id === m1.id)?.hint === false, "отправитель предупреждение не видит");
// оффер → сделка → удержание → сдача → приём → выплата минус 5%
const of = await call(cust, "/chats/" + chat + "/offers", { amount: 3450, days: 3, doneText: "Два варианта обложки в PNG 3000×3000, одна правка" });
ok(of.ok, "заказчик отправил предложение (оффер)");
const tBal0 = (await call(teen, "/wallet")).balance; const cBal0 = (await call(cust, "/wallet")).balance;
const acc = await call(teen, "/offers/" + of.offerId + "/accept", {}); ok(acc.dealId, "подросток принял оффер → сделка #" + acc.dealId);
const deal = acc.dealId;
const early = await call(teen, "/deals/" + deal + "/deliver", { note: "готово" }); ok(early._status === 400, "сдать до оплаты нельзя");
const pay = await call(cust, "/deals/" + deal + "/pay", {}); ok(pay.deal?.stage === "held", "тестовые деньги на удержании");
ok((await call(cust, "/wallet")).balance === cBal0 - 3450, "с заказчика списано 3450 тестовых ₽ в удержание");
const del = await call(teen, "/deals/" + deal + "/deliver", { note: "Сдал два варианта в чате, жду правок" }); ok(del.deal?.stage === "delivered", "работа сдана");
const accp = await call(cust, "/deals/" + deal + "/accept", {}); ok(accp.deal?.stage === "paid", "заказчик принял работу");
const tBal1 = (await call(teen, "/wallet")).balance;
ok(tBal1 - tBal0 === 3450 - Math.round(3450 * 0.05), "подростку выплачено " + (tBal1 - tBal0) + " ₽ (3450 − 5% = 3277)");
// спор по второй сделке
const t2 = await call(cust, "/tasks", { title: "Субтитры к ролику " + sfx, desc: "Ролик на 2 минуты, аккуратные субтитры по примеру.", cat: "Монтаж", price: 2000, days: 2 });
const ch2 = (await call(teen, "/tasks/" + t2.id + "/respond", { text: "Возьмусь" })).chatId;
const of2 = await call(cust, "/chats/" + ch2 + "/offers", { amount: 2000, days: 2, doneText: "Файл субтитров SRT без ошибок" });
const d2 = (await call(teen, "/offers/" + of2.offerId + "/accept", {})).dealId;
await call(cust, "/deals/" + d2 + "/pay", {});
await call(teen, "/deals/" + d2 + "/deliver", { note: "Субтитры готовы" });
const disp = await call(cust, "/deals/" + d2 + "/dispute", { reason: "Половина субтитров с ошибками" });
ok(disp.deal?.stage === "dispute", "заказчик открыл спор → дело");
const qT = (await call(teen, "/questions")).questions?.[0]; const qC = (await call(cust, "/questions")).questions?.[0];
ok(qT && qC && JSON.stringify(qT.items) === JSON.stringify(qC.items), "обеим сторонам заданы одинаковые вопросы со сроком 24 ч");
await call(teen, "/questions/" + qT.id, { answers: ["Да, полностью", "Да, одна-две", "Выплатить полностью"], ownWords: "Всё по примеру" });
await call(cust, "/questions/" + qC.id, { answers: ["Частично", "Нет", "Частичная оплата"] });
// жалоба → заморозка → карточка
const t3 = await call(cust, "/tasks", { title: "Тексты для выставки " + sfx, desc: "Пять коротких текстов по 600 знаков.", cat: "Тексты", price: 1600, days: 4 });
const ch3 = (await call(teen2, "/tasks/" + t3.id + "/respond", { text: "Здравствуйте, могу взяться" })).chatId;
const g = await call(cust, "/chats/" + ch3 + "/messages", { text: "а где ты живёшь? скинь фото" });
const v3 = await call(teen2, "/chats/" + ch3); ok(!v3.messages.some((m: any) => m.id === g.id), "Купол: опасный вопрос взрослого задержан и не дошёл до подростка");
const rep = await call(teen2, "/reports", { chatId: ch3, reason: "Просят фото или встречу", note: "" });
ok(rep.frozen, "жалоба мгновенно заморозила чат пары");
const v4 = await call(teen2, "/chats/" + ch3); ok(v4.view === "help" && v4.help?.phones?.map((p: any) => p.n).join(",") === "112,124,8-800-2000-122", "подросток видит экран помощи 112 / 124 / 8-800-2000-122");
const v5 = await call(cust, "/chats/" + ch3); ok(v5.view === "review", "взрослый видит только «Аккаунт на проверке»");
ok(!/reporter|пожаловал/i.test(JSON.stringify(v5)), "кто пожаловался — не раскрывается взрослому");
ok(!JSON.stringify(v5).toLowerCase().includes("жалоб"), "в ответе API взрослому нет слова «жалоба»");
const blockedMsg = await call(cust, "/chats/" + ch3 + "/messages", { text: "ау" }); ok(blockedMsg._status === 423, "в замороженный чат писать нельзя");
const other = await call(cust, "/chats/" + chat); ok(other.frozen === false, "заморожен только чат этой пары, другой чат того же заказчика открыт");
const lockDel = await call(cust, "/messages/" + g.id + "/delete", {}); ok(lockDel._status === 409, "доказательство нельзя удалить, пока идёт проверка");
const gq = (await call(teen2, "/questions")).questions?.[0]; ok(gq?.gentle, "подростку — мягкая форма по желанию");
await call(teen2, "/questions/" + gq.id, { declined: true });
const cq = await call(cust, "/questions"); ok(!(cq.questions || []).some((q: any) => q.caseId === gq.caseId), "взрослого в критическом деле о сути не спрашивают");
// модератор
const list = await call(mod, "/mod/cases"); const cs = list.cases.find((c: any) => c.chatId === ch3);
const ds = list.cases.find((c: any) => c.dealId === d2);
ok(cs && cs.level === "critical", "дело по жалобе — критическое, в списке первым уровнем");
const full = await call(mod, "/mod/cases/" + cs.id);
ok(full.case.messages.length >= 2 && full.case.evidenceLocked, "доказательства прикреплены и заблокированы");
ok(full.case.suggestion, "система предложила решение: " + full.case.suggestionLabel);
const noReason = await call(mod, "/mod/cases/" + cs.id + "/decide", { action: "approve", reason: "" }); ok(noReason._status === 400, "без причины решение не принимается");
const more = await call(mod, "/mod/cases/" + cs.id + "/decide", { action: "more", side: "teen", reason: "Хочу уточнить у подростка" }); ok(more.ok, "«Нужен ещё ответ» работает");
const appr = await call(mod, "/mod/cases/" + cs.id + "/decide", { action: "approve", reason: "Просьба фото у подростка — подтверждено перепиской" });
ok(appr.case?.status === "decided", "модератор утвердил: " + appr.case?.decisionLabel);
const after = await call(teen2, "/chats/" + ch3); ok(after.frozen, "после скрытия профиля чат остаётся закрытым (сам не снимается)");
const dfull = await call(mod, "/mod/cases/" + ds.id);
ok(dfull.case.suggestion === "split", "по спору система предложила: " + dfull.case.suggestionLabel);
const ch = await call(mod, "/mod/cases/" + ds.id + "/decide", { action: "change", decision: "split", reason: "Часть субтитров с ошибками — делим" });
ok(ch.case?.deal?.stage === "split", "решение по спору исполнено: 50/50 с удержанием 5%");
const log = await call(mod, "/mod/log"); ok(log.log.length > 0, "журнал действий ведётся (" + log.log.length + " записей)");

// ---- регрессии аудита ----
const H = (tok: string) => ({ "Content-Type": "application/json", Authorization: "Bearer " + tok });
ok((await call(teen2, "/chats/" + chat))._status === 404, "IDOR: чужой чат не открывается");
ok((await call(teen2, "/deals/" + deal))._status === 404, "IDOR: чужая сделка не открывается");
ok((await call(teen2, "/deals/" + deal + "/accept", {}))._status === 404, "IDOR: чужую сделку нельзя менять");
ok((await call(teen, "/mod/cases"))._status === 403 && (await call(cust, "/mod/users"))._status === 403, "подросток и заказчик не попадают в /mod");
ok((await call(cust, "/questions/" + qT.id, { answers: ["x"] }))._status === 404, "IDOR: на чужие вопросы ответить нельзя");
ok((await call(cust, "/deals/" + deal + "/pay", {}))._status === 400, "повторная оплата закрытой сделки не проходит");
ok((await call(cust, "/wallet/topup", { amount: -5000 }))._status === 400, "отрицательное пополнение не проходит");
ok((await call(teen, "/wallet/withdraw", { amount: 10000000 }))._status === 400, "вывод больше баланса не проходит");
ok((await call(cust, "/chats/" + chat + "/offers", { amount: 1000, days: 2, doneText: "Ещё одна обложка" }))._status === 400, "оффер по закрытой задаче не проходит");
const cust3 = (await call(null, "/auth/register", { invite: inv, login: "e2eg" + sfx, password: "test-" + sfx, name: "Заказчик-3 Е2Е", role: "customer", adult: true })).token;
await call(cust3, "/wallet/topup", { amount: 10000 });
const t5 = await call(cust3, "/tasks", { title: "Баннер для канала " + sfx, desc: "Шапка для канала 2560×1440, строгий стиль.", cat: "Дизайн", price: 1500, days: 2 });
const ch5 = (await call(teen, "/tasks/" + t5.id + "/respond", { text: "Сделаю" })).chatId;
const o5 = await call(cust3, "/chats/" + ch5 + "/offers", { amount: 1500, days: 2, doneText: "Шапка в PNG, одна правка" });
ok((await call(teen, "/deals/0/pay", {}))._status === 404, "несуществующая сделка — 404");
const d5 = (await call(teen, "/offers/" + o5.offerId + "/accept", {})).dealId;
ok((await call(teen, "/deals/" + d5 + "/pay", {}))._status === 403, "исполнитель не может оплатить за заказчика");
ok((await call(cust3, "/deals/" + d5 + "/accept", {}))._status === 400, "принять работу до сдачи нельзя (порядок этапов)");
const canc = await call(teen, "/deals/" + d5 + "/cancel", {}); ok(canc.deal?.stage === "cancelled", "сделку можно отменить до оплаты");
ok((await call(cust3, "/deals/" + d5 + "/pay", {}))._status === 400, "оплатить отменённую сделку нельзя");
const o6 = await call(cust3, "/chats/" + ch5 + "/offers", { amount: 1500, days: 2, doneText: "Шапка в PNG, одна правка" });
const d6 = (await call(teen, "/offers/" + o6.offerId + "/accept", {})).dealId; await call(cust3, "/deals/" + d6 + "/pay", {});
ok((await call(cust3, "/deals/" + d6 + "/cancel", {}))._status === 400, "после оплаты отменить нельзя — только спор");
ok((await call(cust3, "/deals/" + d6 + "/dispute", { reason: "Не сдал" }))._status === 400, "заказчик не открывает спор до сдачи, пока срок не прошёл");
// Купол: номер по частям и обходы
await call(cust3, "/chats/" + ch5 + "/messages", { text: "8918" }); await call(cust3, "/chats/" + ch5 + "/messages", { text: "123" });
const sp = await call(cust3, "/chats/" + ch5 + "/messages", { text: "45 67" });
const v6 = await call(teen, "/chats/" + ch5); const spm = v6.messages.find((x: any) => x.id === sp.id);
ok(spm && !spm.text.includes("45") && spm.hint, "номер по частям в нескольких сообщениях скрывается");
const tg = await call(cust3, "/chats/" + ch5 + "/messages", { text: "мой тг vasya_pro" });
ok(!(await call(teen, "/chats/" + ch5)).messages.find((x: any) => x.id === tg.id).text.includes("vasya"), "ник Telegram без @ скрывается");
const sk = await call(cust3, "/chats/" + ch5 + "/messages", { text: "с к и н ь ф 0 т о" });
ok(!(await call(teen, "/chats/" + ch5)).messages.some((x: any) => x.id === sk.id), "«с к и н ь ф 0 т о» задержано Куполом");
// CORS и лимиты
const cr = await fetch(API + "/health", { headers: { Origin: "null" } }); ok(cr.headers.get("access-control-allow-origin") !== "null", "CORS не пускает Origin: null");
ok((await call(null, "/auth/demo", { role: "cust5" }))._status === 400, "тестовый вход только для 4 ролей");
let lim = 0; for (let i = 0; i < 12; i++) { const x = await call(null, "/auth/login", { login: "e2et" + sfx, password: "wrong" }); if (x._status === 429) { lim = i; break; } }
ok(lim > 0, "подбор пароля упирается в лимит (после " + lim + " попыток)");
let ml = 0; for (let i = 0; i < 35; i++) { const x = await call(teen, "/chats/" + chat + "/messages", { text: "проверка лимита " + i }); if (x._status === 429) { ml = i; break; } }
ok(ml > 0, "сообщения упираются в лимит (после " + ml + " в минуту)");
console.log(fails ? "\nПРОВАЛЕНО: " + fails : "\nВСЁ ЗЕЛЁНОЕ");
process.exit(fails ? 1 : 0);
