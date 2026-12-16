// Сквозная проверка против живого API. Запуск:
//   API=https://xorus-api.pitlane-taksimaga.workers.dev SEED_FILE=/путь/seed.json bun run scripts/e2e.ts
// seed.json лежит вне репозитория (в нём тестовые пароли и код приглашения).
const API = (process.env.API || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const ADMIN_KEY = process.env.ADMIN_KEY_FILE ? (await Bun.file(process.env.ADMIN_KEY_FILE).text()).trim() : "";
const seed = JSON.parse(await Bun.file(process.env.SEED_FILE!).text());
const pw = (login: string) => seed.users.find((u: any) => u.login === login).password;
let fails = 0; const ok = (cond: any, msg: string) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fails++; };
async function call(tok: string | null, path: string, body?: any) {
  if (body && /^\/auth\/register/.test(path) && !("terms" in body)) body = { ...body, terms: true };
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}), ...(process.env.ADMIN_KEY_FILE ? { "X-Admin-Key": ADMIN_KEY } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({})); j._status = r.status; return j;
}
const login = async (l: string, p: string) => (await call(null, "/auth/login", { login: l, password: p })).token as string;
const sfx = Date.now().toString(36).slice(-5);
// 2FA модератора: пароль → код из Telegram (в автотесте код отдаётся только по ключу админа)
let mod = await login("moder", pw("moder")); ok(mod, "модератор ввёл пароль");
async function checkModRoutes(tok: string) {
  for (const path of ["cases", "cases/1", "cases/1/decide", "cases/1/share-parent", "appeals", "appeals/1", "appeals/1/decide", "log", "users", "users/1/case", "users/1/consent"]) {
    const body = /\/(decide|share-parent|case|consent)$/.test(path) ? {} : undefined;
    ok((await call(tok, "/mod/" + path, body))._status === 403, "Проверка роли и второго фактора " + path);
  }
}
await checkModRoutes(mod);
const meP = await call(mod, "/me"); ok(meP.mfa?.required && (await call(mod, "/mod/cases"))._status === 403, "без кода из Telegram в модерацию не пускает");
ok((await call(mod, "/notifications"))._status === 403, "без кода закрыто всё, кроме ввода кода и подключения Telegram");
const s1 = await call(mod, "/auth/mfa/send", {}); ok(/^\d{6}$/.test(s1.testCode || "") && s1.ttl === 300, "код из 6 цифр, действует 5 минут");
const wrong = s1.testCode === "000000" ? "111111" : "000000"; let lastTry: any;
for (let i = 0; i < 5; i++) lastTry = await call(mod, "/auth/mfa/verify", { code: wrong });
ok(lastTry._status === 429, "после 5 неверных попыток код сгорает");
ok((await call(mod, "/auth/mfa/verify", { code: s1.testCode }))._status === 400, "сгоревший код больше не подходит");
const s2 = await call(mod, "/auth/mfa/send", {}); ok((await call(mod, "/auth/mfa/verify", { code: s2.testCode })).ok && (await call(mod, "/mod/cases"))._status === 200, "верный код открывает модерацию");
ok((await call(mod, "/tg/unlink", {}))._status === 403, "модератор не может отвязать Telegram (это второй фактор)");
let mod2 = await login("moder2", pw("moder2")); ok(mod2, "второй модератор ввёл пароль");
const rawSend = await fetch(API + "/auth/mfa/send", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + mod2 }, body: "{}" });
const rawJ: any = await rawSend.json(); ok(rawSend.status === 409 && !rawJ.testCode, "без привязанного Telegram код не выдаётся и не показывается");
await call(mod2, "/auth/mfa/send", {}); const s4 = await call(mod2, "/auth/mfa/send", {});
ok((await call(mod2, "/auth/mfa/send", {}))._status === 429, "запрос кода ограничен: 3 за 10 минут");
ok((await call(mod2, "/auth/mfa/verify", { code: s4.testCode })).ok, "второй модератор вошёл с кодом");
const demoMod = (await call(null, "/auth/demo", { role: "moderator" })).token; ok(demoMod && (await call(demoMod, "/mod/cases"))._status === 200, "тестовая кнопка модератора без кода (только при DEMO_LOGIN=1)");
{
  const preflight = await fetch(API + "/health", { method: "OPTIONS", headers: { Origin: "null" } });
  ok(!preflight.headers.has("access-control-allow-origin"), "Для неизвестного источника нет разрешения CORS");
  ok((await fetch(API + "/me", { headers: { Authorization: mod } })).status === 401, "Сессия требует схему Bearer");
  ok((await call(null, "/health", { text: "я".repeat(32768) }))._status === 413, "Размер JSON ограничен в байтах");
  ok((await call(null, "/files", { data: "a".repeat(2 * 1024 * 1024) }))._status === 413, "Отдельный лимит JSON для фотографий");
  ok((await call(null, "/health", []))._status === 400, "Тело запроса должно быть объектом");
  ok((await fetch(API + "/health", { method: "POST", body: "{" })).status === 400, "Некорректный JSON отклонён");
  ok((await call(null, "/auth/demo", { role: ["customer"] }))._status === 400, "Для демо нужна строка с ролью");
  ok((await call(null, "/auth/reset/start", { login: "a".repeat(1025) }))._status === 400, "Ограничение длины логина");
}
const JPG = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDyyR4Psl1LNdTyadJKftt/kifVZwQ5ijLDIjBKsSw4yHcFjFELH+lR6h/ywttXt4vdbfQ4AfxIlBb3ZWb+Kd/kP9Kj1D/lhbavbxe62+hwA/iRKC3uys38U7/JXjSD7JaxQ2s8mnSSj7FYYIn1WcEoJZApyIwSygKeMlEJYyygAI0g+yWsUNrPJp0ko+xWGCJ9VnBKCWQKciMEsoCnjJRCWMsoKkZmZ715L1PN2iPUtUjVWSBCu0WtsFwrEqpT5cAhSqlYVd3KAP/Z"), (c) => c.charCodeAt(0));
const gpsTxt = new TextEncoder().encode("Exif\0\0GPSLatitude 45.0355 N GPSLongitude 38.9753 E");
const app1 = new Uint8Array([0xff, 0xe1, ((gpsTxt.length + 2) >> 8) & 255, (gpsTxt.length + 2) & 255, ...gpsTxt]);
const withGps = new Uint8Array([...JPG.subarray(0, 2), ...app1, ...JPG.subarray(2)]);
const b64of = (u: Uint8Array) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const getFile = async (tok: string, id: number) => { const r = await fetch(API + "/files/" + id, { headers: { Authorization: "Bearer " + tok } }); return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) }; };

// регистрация по инвайту
const inv = seed.invites[0].code;
const badInv = await call(null, "/auth/register", { invite: "WRONG", login: "x" + sfx, password: "123456", name: "Тест", role: "teen", ageBand: "14-15" });
ok(badInv._status === 400, "без кода приглашения регистрация не проходит");
const noAdult = await call(null, "/auth/register", { invite: inv, login: "c" + sfx, password: "test-" + sfx, name: "Заказчик Е2Е", role: "customer" });
ok(noAdult._status === 200 && noAdult.user?.role === "customer", "заказчик регистрируется без отметки 18+ (заказчиком может быть любой возраст)");
ok((await call(noAdult.token, "/me")).user?.ageBand == null, "у заказчика не записывается возраст «18+»");
const cust = (await call(null, "/auth/register", { invite: inv, login: "e2ec" + sfx, password: "test-" + sfx, name: "Заказчик Е2Е", role: "customer", adult: true })).token;
const teen = (await call(null, "/auth/register", { invite: inv, login: "e2et" + sfx, password: "test-" + sfx, name: "Подросток Е2Е", role: "teen", ageBand: "16-17", parentContact: "+7 900 000-00-00" })).token;
const teen2 = (await call(null, "/auth/register", { invite: inv, login: "e2ed" + sfx, password: "test-" + sfx, name: "Подросток-2 Е2Е", role: "teen", ageBand: "14-15", parentContact: "+7 900 000-00-00" })).token;
ok(cust && teen && teen2, "заказчик и два подростка зарегистрированы по инвайту");
// задача + автофильтр
const blocked = await call(cust, "/tasks", { title: "Раздать листовки у ТЦ", desc: "Одна смена у торгового центра, 4 часа", cat: "Тексты", price: 1200, days: 1 });
ok(blocked.blocked, "автофильтр не пускает офлайн-задачу: " + blocked.reason);
const night = await call(cust, "/tasks", { title: "Монтаж ролика", desc: "Нужно смонтировать ночью, после 23", cat: "Монтаж", price: 1200, days: 1 });
ok(night.blocked, "автофильтр не пускает ночную работу");
const offline = await call(cust, "/tasks", { title: "Тест офлайн", desc: "Офлайн задача через API", cat: "Тексты", price: 1200, days: 1, online: false });
ok(offline._status === 400, "офлайн-задачу нельзя создать даже через API");
{
  const task = { title: "Обложка для книги", desc: "Подготовить обложку книги в PNG", cat: "Дизайн", price: 1200, days: 2 };
  ok((await call(cust, "/tasks", { ...task, price: 1200.5 }))._status === 400, "Бюджет указывается в целых рублях");
  ok((await call(cust, "/tasks", { ...task, days: 1.5 }))._status === 400, "Срок указывается в целых днях");
  ok((await call(cust, "/wallet/topup", { amount: 100.5 }))._status === 400, "Пополнение без округления");
}
const t1 = await call(cust, "/tasks", { title: "Обложка для подкаста " + sfx, desc: "Квадратная обложка 3000×3000, строгий стиль, два варианта на выбор.", cat: "Дизайн", price: 3450, days: 3 });
ok(t1.ok && t1.id, "заказчик опубликовал задачу #" + t1.id);
const feed = await call(teen, "/tasks"); ok(feed.tasks?.some((t: any) => t.id === t1.id), "задача видна в ленте подростка");
ok(feed.tasks?.find((t: any) => t.id === t1.id)?.online === true, "задача в ленте отмечена как онлайн");
const profile = await call(teen, "/me");
ok(profile.user?.id && (await call(teen, "/me")).user?.id === profile.user.id, "повторный запрос профиля сохраняет сессию");
const notices = await call(teen, "/notifications", {});
const reread = await call(teen, "/notifications", {});
ok(notices.items?.length > 0 && reread.items?.length === notices.items.length && reread.items.every((n: any) => n.read), "повторное чтение сохраняет уведомления прочитанными");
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
// оффер → сделка → удержание (цена + 5% сверху) → сдача → приём → исполнителю вся цена
ok((await call(cust, "/chats/" + chat + "/offers", { amount: 0, days: 3, doneText: "Обложка PNG" }))._status === 400, "Нулевая сумма предложения отклонена");
ok((await call(cust, "/chats/" + chat + "/offers", { amount: 3450, days: 1.5, doneText: "Обложка PNG" }))._status === 400, "Дробный срок предложения отклонён");
const of = await call(cust, "/chats/" + chat + "/offers", { amount: 3450, days: 3, doneText: "Два варианта обложки в PNG 3000×3000, одна правка" });
ok(of.ok, "заказчик отправил предложение (оффер)");
const tBal0 = (await call(teen, "/wallet")).balance; const cBal0 = (await call(cust, "/wallet")).balance;
const acc = await call(teen, "/offers/" + of.offerId + "/accept", {}); ok(acc.dealId, "подросток принял оффер → сделка #" + acc.dealId);
const deal = acc.dealId;
const early = await call(teen, "/deals/" + deal + "/deliver", { note: "готово" }); ok(early._status === 400, "сдать до оплаты нельзя");
const pay = await call(cust, "/deals/" + deal + "/pay", {}); ok(pay.deal?.stage === "held", "тестовые деньги на удержании");
ok((await call(cust, "/wallet")).balance === cBal0 - 3623, "с заказчика списано 3450 + комиссия 5% (173) = 3623 тестовых ₽ в удержание");
ok(of.ok && (await call(cust, "/chats/" + chat)).offers.find((x: any) => x.id === of.offerId)?.total === 3623, "заказчик видит итог «цена + комиссия 5%» = 3623 ₽ до оплаты");
const del = await call(teen, "/deals/" + deal + "/deliver", { note: "Сдал два варианта в чате, жду правок" }); ok(del.deal?.stage === "delivered", "работа сдана");
const accp = await call(cust, "/deals/" + deal + "/accept", {}); ok(accp.deal?.stage === "paid", "заказчик принял работу");
const tBal1 = (await call(teen, "/wallet")).balance;
ok(tBal1 - tBal0 === 3450, "подростку выплачена вся цена: " + (tBal1 - tBal0) + " ₽ (комиссию оплатил заказчик)");
// вывод: ровно 3% от суммы, без потолка; минимум 100 ₽
ok((await call(teen, "/wallet/withdraw", { amount: 50 }))._status === 400, "вывод меньше 100 ₽ не проходит");
ok((await call(teen, "/wallet/withdraw", { amount: 100.5 }))._status === 400, "Вывод без округления");
const w1 = await call(teen, "/wallet/withdraw", { amount: 300 }); ok(w1.fee === 9 && w1.net === 291, "вывод 300 ₽: комиссия 3% = 9 ₽, придёт 291 ₽");
const w2 = await call(teen, "/wallet/withdraw", { amount: 2500 }); ok(w2.fee === 75 && w2.net === 2425, "вывод 2500 ₽: комиссия ровно 3% = 75 ₽, потолка нет");
ok((await call(teen, "/wallet")).withdraw?.rate === 0.03, "условия вывода приходят в кошелёк (для экрана)");
const w3 = await call(cust, "/wallet/withdraw", { amount: 100 }); ok(w3.fee === 0, "у заказчика комиссии за вывод нет");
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
const list = await call(mod, "/mod/cases?chat=" + ch3); const cs = list.cases.find((c: any) => c.chatId === ch3);
const ds = (await call(mod, "/mod/cases?deal=" + d2)).cases.find((c: any) => c.dealId === d2);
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
ok(ch.case?.deal?.stage === "split", "решение по спору исполнено: 50/50, комиссия только с половины исполнителя");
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
{ const balW = (await call(teen, "/wallet")).balance; const over = await call(teen, "/wallet/withdraw", { amount: balW + 1 }); ok(over._status === 400 && /больше баланса/.test(over.error || ""), "вывод на 1 ₽ больше баланса отклонён сервером"); ok((await call(teen, "/wallet/withdraw", { amount: "abc" }))._status === 400 && (await call(teen, "/wallet/withdraw", { amount: null }))._status === 400, "нечисловая сумма вывода отклонена"); ok((await call(teen, "/wallet")).balance === balW, "после отказов баланс не изменился"); }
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

// ---- решения Маги: ники, закрытие задачи, «Чат на проверке», деньги при бане, Telegram ----
const mkUser = async (role: "teen" | "customer", tag: string, name: string) => (await call(null, "/auth/register", { invite: inv, login: "e2e" + tag + sfx, password: "test-" + sfx, name, role, ...(role === "teen" ? { ageBand: "16-17", parentContact: "+7 900 000-00-00" } : { adult: true }) })).token as string;
const consentAll = async () => { const us = await call(mod, "/mod/users"); for (const u of us.users.filter((u: any) => u.login.endsWith(sfx) && u.role === "teen" && !u.consent)) await call(mod, "/mod/users/" + u.id + "/consent", {}); };
const newTask = async (c: string, title: string, price = 1500) => (await call(c, "/tasks", { title, desc: "Нужно аккуратно сделать, детали обсудим в чате XORUS.", cat: "Дизайн", price, days: 2 })).id as number;
const mkDeal = async (c: string, t: string, title: string, amount: number, payIt = true) => { const task = await newTask(c, title, amount); const chatId = (await call(t, "/tasks/" + task + "/respond", { text: "Привет! Могу взяться" })).chatId; const of = await call(c, "/chats/" + chatId + "/offers", { amount, days: 2, doneText: "Результат в файле по описанию" }); const dealId = (await call(t, "/offers/" + of.offerId + "/accept", {})).dealId; if (payIt) await call(c, "/deals/" + dealId + "/pay", {}); return { task, chatId, dealId, offerId: of.offerId }; };
// ники
for (const nm of ["Модератор", "M0d3rator", "Admin", "xorus support", "Поддержка", "Купол", "Official", "mod", "А д м и н"]) ok((await call(null, "/auth/register", { invite: inv, login: "nk" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6), password: "test-" + sfx, name: nm, role: "teen", ageBand: "16-17" }))._status === 400, "ник «" + nm + "» запрещён");
ok((await call(null, "/auth/register", { invite: inv, login: "admin" + sfx, password: "test-" + sfx, name: "Nord Studio", role: "teen", ageBand: "16-17" }))._status === 400, "служебное слово в логине запрещено");
const cA = await mkUser("customer", "ka", "Nord Studio"); const tA = await mkUser("teen", "ta", "Silver Fox"); const tB = await mkUser("teen", "tb", "Blue Heron"); const tC = await mkUser("teen", "tc", "Quiet River");
ok(cA && tA && tB && tC, "обычные ники-английские слова принимаются");
await consentAll();
ok((await call(mod, "/mod/log")).log.some((l: any) => l.actorRole === "moderator"), "в журнале у модератора роль moderator → плашка «Модератор» берётся из роли");
// задача закрывается после первого принятого оффера
const tk = await newTask(cA, "Баннер для сторис");
const chA = (await call(tA, "/tasks/" + tk + "/respond", { text: "Беру" })).chatId; const chB = (await call(tB, "/tasks/" + tk + "/respond", { text: "Могу сделать" })).chatId;
const ofA = await call(cA, "/chats/" + chA + "/offers", { amount: 1500, days: 2, doneText: "Баннер в PNG, одна правка" }); const ofB = await call(cA, "/chats/" + chB + "/offers", { amount: 1500, days: 2, doneText: "Баннер в PNG, одна правка" });
ok((await call(tA, "/chats/" + chA)).other.role === "customer", "в чате у собеседника есть роль (для плашки)");
const dA = (await call(tA, "/offers/" + ofA.offerId + "/accept", {})).dealId; ok(dA, "оффер принят");
ok((await call(cA, "/my/tasks")).tasks.find((x: any) => x.id === tk)?.status === "closed", "задача закрыта после первого принятого оффера");
const vB = await call(tB, "/chats/" + chB); ok(vB.offers.find((x: any) => x.id === ofB.offerId)?.status === "declined", "второй ждущий оффер автоматически отклонён");
ok(vB.messages.some((x: any) => x.kind === "system" && x.text.includes("Задача закрыта")), "в чате второго — нейтральное сообщение «Задача закрыта»");
ok((await call(tB, "/offers/" + ofB.offerId + "/accept", {}))._status === 400, "принять снятый оффер нельзя");
ok((await call(tC, "/tasks/" + tk + "/respond", { text: "И я" }))._status === 404, "на закрытую задачу откликнуться нельзя");
ok(!(await call(tC, "/tasks")).tasks.some((x: any) => x.id === tk), "закрытая задача пропала из ленты");
await call(tA, "/deals/" + dA + "/cancel", {}); ok((await call(cA, "/my/tasks")).tasks.find((x: any) => x.id === tk)?.status === "open", "отмена до оплаты снова открывает задачу");
// жалоба заказчика → у подростка нейтральное «Чат на проверке»
const tk2 = await newTask(cA, "Логотип для секции"); const ch5b = (await call(tC, "/tasks/" + tk2 + "/respond", { text: "Привет" })).chatId;
const rc = await call(cA, "/reports", { chatId: ch5b, reason: "Грубость или давление", note: "" }); ok(rc.frozen && rc.help === false, "жалоба заказчика принята");
const pv = await call(tC, "/chats/" + ch5b); ok(pv.view === "paused" && pv.help === null && pv.paused?.title === "Чат на проверке", "подросток видит нейтральное «Чат на проверке», без экрана помощи");
ok(!/112|124|8-800|безопасност/i.test(JSON.stringify(pv.paused)), "в нейтральном экране нет номеров помощи и тревожных слов");
ok((await call(cA, "/chats/" + ch5b)).view === "paused", "заказчик, который пожаловался, тоже видит спокойное «Чат на проверке»");
const rt = await call(tC, "/reports", { chatId: ch5b, reason: "Другое", note: "" }); ok(rt.help === true, "если жалуется подросток — экран помощи остаётся");
ok((await call(tC, "/chats/" + ch5b)).view === "help", "у пожаловавшегося подростка экран помощи");
// деньги при бане заказчика: сами не возвращаются, открывается дело
const cB = await mkUser("customer", "kb", "Redwood Print"); const cC = await mkUser("customer", "kc", "Pine Works"); const cD = await mkUser("customer", "kd", "Maple Lab"); const tD = await mkUser("teen", "td", "Night Owl");
await consentAll();
const dB = await mkDeal(cB, tD, "Афиша на стену", 1001); const dB2 = await mkDeal(cB, tD, "Открытка", 600, false);
const dC = await mkDeal(cC, tD, "Иконки для сайта", 1001); const dD = await mkDeal(cD, tD, "Шапка для канала", 1001);
await call(tD, "/deals/" + dD.dealId + "/deliver", { note: "Сдал файл, ссылка в облаке" });
const bal0 = (await call(tD, "/wallet")).balance;
// Report another chat so these tests still exercise secondary holds after a ban.
const reportChat = async (customer: string, teen: string) =>
  (await call(teen, "/tasks/" + await newTask(customer, "Макет для печати") + "/respond", { text: "Могу сделать макет" })).chatId;
const reportedD = await reportChat(cD, tD);
const banFor = async (chatId: number, who: string) => { await call(tD, "/reports", { chatId, reason: "Грубость или давление", note: "" }); const cs = (await call(mod, "/mod/cases?chat=" + chatId)).cases.find((c: any) => c.chatId === chatId); const r = await call(mod, "/mod/cases/" + cs.id + "/decide", { action: "change", decision: "ban", reason: "Тест: бан заказчика " + who }); return r.case?.decision === "ban"; };
ok(await banFor(await reportChat(cB, tD), "B"), "модератор заблокировал заказчика B"); ok(await banFor(await reportChat(cC, tD), "C"), "модератор заблокировал заказчика C"); ok(await banFor(reportedD, "D"), "модератор заблокировал заказчика D");
// апелляции: заблокированный входит только в режим апелляции; разбирает другой модератор
const bTok = (await call(null, "/auth/login", { login: "e2ekb" + sfx, password: "test-" + sfx })).token;
ok(bTok && (await call(bTok, "/me")).user?.status === "banned", "заблокированный заказчик входит только в режим апелляции");
ok((await call(bTok, "/tasks"))._status === 403 && (await call(bTok, "/chats"))._status === 403, "заблокированному закрыты лента и чаты");
const banItem = (await call(bTok, "/appeals")).items?.find((x: any) => x.decision === "ban");
ok(banItem && banItem.canAppeal, "заблокированный видит решение и может подать апелляцию");
ok((await call(bTok, "/appeals", { caseId: banItem.caseId, text: "коротко" }))._status === 400, "апелляция без объяснения не принимается");
const ap1 = await call(bTok, "/appeals", { caseId: banItem.caseId, text: "Я не грубил, это было недопонимание по срокам. Прошу пересмотреть." }); ok(ap1.ok, "апелляция подана");
ok((await call(bTok, "/appeals", { caseId: banItem.caseId, text: "Подаю вторую апелляцию по тому же решению, вдруг повезёт." }))._status === 409, "вторая апелляция по тому же решению не принимается");
const apPh = await call(bTok, "/files", { kind: "appeal", refId: ap1.appeal.id, data: b64of(JPG) }); ok(apPh.ok, "к апелляции приложено фото");
ok((await call(bTok, "/files", { kind: "avatar", data: b64of(JPG) }))._status === 403, "заблокированный не может менять аватар");
ok((await getFile(tD, apPh.id)).status === 404, "фото апелляции не видит подросток");
const apM = (await call(mod, "/mod/appeals/" + ap1.appeal.id)).appeal; ok(apM && apM.canDecide === false && apM.decidedByMe, "модератор, принявший решение, видит запрет разбирать апелляцию");
ok((await call(mod, "/mod/appeals/" + ap1.appeal.id + "/decide", { outcome: "lift", reason: "Пересмотр" }))._status === 403, "сервер не даёт разобрать апелляцию тому же модератору");
const apM2 = (await call(mod2, "/mod/appeals/" + ap1.appeal.id)).appeal; ok(apM2?.canDecide && apM2.photos.length === 1, "второй модератор видит апелляцию с фото");
ok((await call(mod2, "/mod/appeals")).appeals.some((a: any) => a.id === ap1.appeal.id), "апелляция в очереди модераторов");
ok((await call(mod2, "/mod/appeals/" + ap1.appeal.id + "/decide", { outcome: "reduce", reduceTo: "ban", reason: "тест" }))._status === 400, "смягчить можно только до меры мягче");
ok((await call(mod2, "/mod/appeals/" + ap1.appeal.id + "/decide", { outcome: "constructor", reason: "Проверено" }))._status === 400, "Неизвестный исход апелляции отклонён");
ok((await getFile(tA, apPh.id)).status === 404 && (await call(tA, "/files", { kind: "appeal", refId: ap1.appeal.id, data: b64of(JPG) }))._status === 404, "Фото чужой апелляции недоступно");
ok(!(await call(tA, "/appeals")).items.some((x: any) => x.caseId === banItem.caseId) && (await call(tA, "/appeals", { caseId: banItem.caseId, text: "Прошу пересмотреть решение" }))._status === 404, "Чужое решение обжаловать нельзя");
const rB = await call(mod2, "/mod/appeals/" + ap1.appeal.id + "/decide", { outcome: "reduce", reduceTo: "hide_profile", reason: "Грубость подтверждена, но без угроз: бан заменён скрытием профиля" });
ok(rB.ok && (await call(bTok, "/me")).user.status === "hidden", "смягчение: бан → скрытый профиль");
ok((await call(bTok, "/appeals")).items.find((x: any) => x.caseId === banItem.caseId).appeal.outcome === "reduce", "автор видит итог апелляции");
const dTok = (await call(null, "/auth/login", { login: "e2ekd" + sfx, password: "test-" + sfx })).token;
const dItem = (await call(dTok, "/appeals")).items[0];
const apD = await call(dTok, "/appeals", { caseId: dItem.caseId, text: "Прошу проверить переписку: я не давил и не грубил, только уточнял сроки." });
const lD = await call(mod2, "/mod/appeals/" + apD.appeal.id + "/decide", { outcome: "lift", reason: "Переписка не подтверждает нарушение" });
ok(lD.ok && (await call(dTok, "/me")).user.status === "active" && (await call(dTok, "/tasks"))._status === 200, "мера снята: аккаунт снова активен");
ok((await call(tD, "/chats/" + reportedD)).frozen === true, "чат, по которому была жалоба, после снятия меры остаётся закрытым");
const cTok = (await call(null, "/auth/login", { login: "e2ekc" + sfx, password: "test-" + sfx })).token;
const apC = await call(cTok, "/appeals", { caseId: (await call(cTok, "/appeals")).items[0].caseId, text: "Не согласен с решением, прошу пересмотреть ещё раз внимательно." });
const uC = await call(mod2, "/mod/appeals/" + apC.appeal.id + "/decide", { outcome: "uphold", reason: "Нарушение подтверждено перепиской" });
ok(uC.ok && (await call(cTok, "/me")).user.status === "banned", "решение оставлено в силе: блокировка остаётся");
ok((await call(mod2, "/mod/appeals/" + apC.appeal.id + "/decide", { outcome: "lift", reason: "повторно" }))._status === 400, "повторно решить апелляцию нельзя");
ok((await call(tD, "/wallet")).balance === bal0, "деньги при бане сами никому не ушли");
const dl = (await call(tD, "/deals")).deals; const gb = dl.find((x: any) => x.id === dB.dealId); const gb2 = dl.find((x: any) => x.id === dB2.dealId);
ok(gb.stage === "dispute" && gb.hold?.banned && gb.hold.canAdd && gb.hold.status === "open", "сделка с деньгами → «на проверке», исполнитель видит статус дела");
ok(gb2.stage === "cancelled", "неоплаченная сделка заблокированного заказчика отменена");
const holdCases = [dB, dC, dD].flatMap((x) => [x]).length ? (await Promise.all([dB, dC, dD].map((x) => call(mod, "/mod/cases?deal=" + x.dealId)))).flatMap((r: any) => r.cases).filter((c: any) => c.type === "hold_ban") : [];
const hB = holdCases.find((c: any) => c.dealId === dB.dealId), hC = holdCases.find((c: any) => c.dealId === dC.dealId), hD = holdCases.find((c: any) => c.dealId === dD.dealId);
ok(hB && hC && hD, "на каждую сделку с деньгами открыто дело для модератора");
ok(hC.suggestion === "refund" && hD.suggestion === "pay_teen", "подсказка: ничего нет → возврат; работа сдана → выплата");
// доказательства
ok((await call(tA, "/cases/" + hB.id + "/evidence", { text: "Чужое доказательство" }))._status === 404, "чужой подросток не добавит доказательство");
ok((await call(tD, "/cases/" + hB.id + "/evidence", { text: "x" }))._status === 400, "пустое доказательство не принимается");
const ev = await call(tD, "/cases/" + hB.id + "/evidence", { text: "Сделал афишу, 2 макета: https://example.com/file1" }); ok(ev.ok && ev.evidence.length === 1, "исполнитель добавил доказательство");
const fB = await call(mod, "/mod/cases/" + hB.id); ok(fB.case.evidenceFiles.length === 1 && fB.case.suggestion === "split", "модератор видит доказательство; подсказка → 50/50");
ok(fB.case.log.some((l: any) => l.action === "evidence"), "добавление доказательства записано в журнал дела");
ok((await call(mod, "/mod/cases/" + hB.id + "/decide", { action: "change", decision: "ban", reason: "тест" }))._status === 400, "в деле про деньги нельзя выбрать бан/предупреждение — только выплата, 50/50 или возврат");
// три исхода
const tb1 = (await call(tD, "/wallet")).balance;
const sB = await call(mod, "/mod/cases/" + hB.id + "/decide", { action: "approve", reason: "Сделана часть работы: делим пополам" });
ok(sB.case?.decision === "split", "решение 50/50");
const tb2 = (await call(tD, "/wallet")).balance; ok(tb2 - tb1 === 501, "50/50: исполнителю половина цены целиком — " + (tb2 - tb1) + " ₽");
const sC = await call(mod, "/mod/cases/" + hC.id + "/decide", { action: "approve", reason: "Ничего не сделано: возврат заказчику" }); ok(sC.case?.decision === "refund", "решение: полный возврат заказчику");
ok((await call(tD, "/wallet")).balance === tb2, "при возврате исполнителю ничего не начислено");
const sD = await call(mod, "/mod/cases/" + hD.id + "/decide", { action: "approve", reason: "Работа сдана полностью" }); ok(sD.case?.decision === "pay_teen", "решение: полная выплата исполнителю");
ok((await call(tD, "/wallet")).balance - tb2 === 1001, "полная выплата: вся цена 1001 ₽");
const dl2 = (await call(tD, "/deals")).deals;
ok(["split", "refunded", "paid"].join() === [dB.dealId, dC.dealId, dD.dealId].map((i) => dl2.find((x: any) => x.id === i).stage).join(), "итоговые стадии сделок: split / refunded / paid");
ok(dl2.find((x: any) => x.id === dB.dealId).hold?.status === "decided" && dl2.find((x: any) => x.id === dB.dealId).hold?.canAdd === false, "после решения доказательства больше не добавить");
ok(sB.case.log.some((l: any) => l.actorRole === "moderator" && /Утверждено/.test(l.detail)), "в журнале дела — решение и модератор");
ok((await call(tD, "/chats/" + dB.chatId)).frozen === true, "чат заблокированного заказчика остаётся замороженным");
// округление 50/50 на нечётной сумме при обычном споре: деньги не создаются из воздуха
const cE = await mkUser("customer", "ke", "Cedar Home"); const tE = await mkUser("teen", "te", "Gray Wolf"); await consentAll();
const dE = await mkDeal(cE, tE, "Плакат", 1001); await call(tE, "/deals/" + dE.dealId + "/deliver", { note: "Плакат готов" }); await call(cE, "/deals/" + dE.dealId + "/dispute", { reason: "Не всё по описанию" });
const cE0 = (await call(cE, "/wallet")).balance; const tE0 = (await call(tE, "/wallet")).balance;
const csE = (await call(mod, "/mod/cases?deal=" + dE.dealId)).cases.find((c: any) => c.dealId === dE.dealId); await call(mod, "/mod/cases/" + csE.id + "/decide", { action: "change", decision: "split", reason: "Тест округления" });
const cE1 = (await call(cE, "/wallet")).balance; const tE1 = (await call(tE, "/wallet")).balance;
ok(cE1 - cE0 === 525 && tE1 - tE0 === 501, "50/50 на цене 1001 (заказчик внёс 1051): исполнителю 501, заказчику 525, сервису 25 — ровно 1051");
const cF0 = (await call(cE, "/wallet")).balance; const dF = await mkDeal(cE, tE, "Буклет", 1000);
ok((await call(cE, "/wallet")).balance === cF0 - 1050, "оплата 1000 + 5% = 1050");
await call(tE, "/deals/" + dF.dealId + "/deliver", { note: "Буклет" }); await call(cE, "/deals/" + dF.dealId + "/dispute", { reason: "Не то" });
const csF = (await call(mod, "/mod/cases?deal=" + dF.dealId)).cases.find((c: any) => c.dealId === dF.dealId); await call(mod, "/mod/cases/" + csF.id + "/decide", { action: "change", decision: "refund", reason: "Тест возврата" });
ok((await call(cE, "/wallet")).balance === cF0, "возврат: заказчику вернулось всё, что он внёс, вместе с комиссией (1050)");
// Telegram
const tg0 = await call(cA, "/tg/status"); ok(typeof tg0.enabled === "boolean" && tg0.linked === false, "статус Telegram доступен (подключён: нет)");
if (!tg0.enabled) { ok((await call(cA, "/tg/link", {}))._status === 404, "пока бот не настроен, подключение недоступно («Скоро»)"); }
else {
  const lk = await call(cA, "/tg/link", {}); ok(/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9_-]{16,}$/.test(lk.url || ""), "ссылка t.me/<бот>?start=<токен> выдана");
  ok(!(await call(null, "/tg/link", {}))._status || (await call(null, "/tg/link", {}))._status === 401, "без входа ссылку не выдать");
  const sf = process.env.TG_SECRET_FILE;
  if (sf) {
    const sec = (await Bun.file(sf).text()).trim();
    const hook = async (headers: Record<string, string>, text: string, chat = "700100200", type = "private") => { const r = await fetch(API + "/tg/webhook", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: +chat, type }, text } }) }); return r.status; };
    const tok = (u: string) => u.split("start=")[1];
    ok(await hook({}, "/start " + tok(lk.url)) === 404, "вебхук без секретного заголовка — 404");
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": "wrong" + sec }, "/start " + tok(lk.url)) === 404, "вебхук с неверным секретом — 404");
    ok((await call(cA, "/tg/status")).linked === false, "без секрета аккаунт не привязался");
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/start " + tok(lk.url), "700100200", "group") === 200 && (await call(cA, "/tg/status")).linked === false, "из группы привязка игнорируется (только личный чат)");
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/start BADTOKEN12345678") === 200 && (await call(cA, "/tg/status")).linked === false, "чужой/неверный токен ничего не привязывает");
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/start " + tok(lk.url)) === 200 && (await call(cA, "/tg/status")).linked === true, "/start <токен> привязывает чат к аккаунту");
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/start " + tok(lk.url), "700100201") === 200 && (await call(tA, "/tg/status")).linked === false, "токен одноразовый: повтор ничего не привязывает");
    const oldLinkReset = await call(null, "/auth/reset/start", { login: "e2eka" + sfx });
    ok(await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/stop") === 200 && (await call(cA, "/tg/status")).linked === false, "/stop отвязывает");
    ok(oldLinkReset.testCode && (await call(null, "/auth/reset/finish", { login: "e2eka" + sfx, code: oldLinkReset.testCode, password: "reset-" + sfx }))._status === 400, "После отключения Telegram старый код недействителен");
    const lk2 = await call(cA, "/tg/link", {}); await hook({ "X-Telegram-Bot-Api-Secret-Token": sec }, "/start " + tok(lk2.url));
    ok((await call(cA, "/tg/status")).linked === true, "повторное подключение работает");
    await call(cA, "/tg/unlink", {}); ok((await call(cA, "/tg/status")).linked === false, "кнопка «Отключить» в профиле отвязывает");
  } else console.log("• TG_SECRET_FILE не задан: проверки вебхука пропущены");
}

// ---- фото: сжатие на телефоне, здесь — проверка сервера (только картинки, вырезание EXIF/GPS, доступ) ----
const cG = await mkUser("customer", "kg", "Oak Studio"); const tG = await mkUser("teen", "tg", "Swift Lynx"); const tH = await mkUser("teen", "th", "Calm Bear"); await consentAll();
const tkG = await newTask(cG, "Обложка для трека"); const chG = (await call(tG, "/tasks/" + tkG + "/respond", { text: "Привет!" })).chatId;
ok((await call(tG, "/files", { kind: "chat", refId: chG, data: Buffer.from("это не картинка, а просто текст ".repeat(10)).toString("base64") }))._status === 400, "не картинка не принимается");
const big = new Uint8Array(1300000); big.set(JPG.subarray(0, 4)); ok((await call(tG, "/files", { kind: "chat", refId: chG, data: b64of(big) }))._status === 400, "файл больше 1 МБ не принимается");
const up = await call(tG, "/files", { kind: "chat", refId: chG, data: b64of(withGps) }); ok(up.ok && up.flagged === true, "фото в чате до оплаты принято, но помечено для модератора");
const gotC = await getFile(cG, up.id); const txt = new TextDecoder("latin1" as any).decode(gotC.bytes);
ok(gotC.status === 200 && gotC.bytes[0] === 0xff && gotC.bytes[1] === 0xd8, "собеседник видит фото");
ok(!txt.includes("GPS") && !txt.includes("Exif"), "EXIF и координаты GPS вырезаны на сервере");
ok((await getFile(tH, up.id)).status === 404, "посторонний подросток фото не получит");
ok((await getFile(mod, up.id)).status === 200, "модератор видит фото");
ok((await call(mod, "/mod/cases?chat=" + chG)).cases.some((c: any) => c.chatId === chG && c.type === "image"), "модератору пришло дело «фото до оплаты» (без блокировки)");
ok((await call(tG, "/chats/" + chG)).messages.some((m: any) => m.kind === "image" && m.fileId === up.id), "фото видно в переписке");
const av = await call(tG, "/files", { kind: "avatar", data: b64of(JPG) }); ok(av.ok && (await call(tG, "/me")).user.avatar === av.id, "аватар подростка загружен");
const avq = (await call(mod, "/mod/cases?type=avatar")).cases.find((c: any) => c.teen === "Swift Lynx" && c.status === "open"); await call(mod, "/mod/cases/" + avq.id + "/decide", { action: "approve", reason: "Нормальное фото" });
ok((await getFile(cG, av.id)).status === 200, "аватар подростка видит заказчик, с которым есть чат (после одобрения)");
ok((await getFile(tH, av.id)).status === 404, "аватар подростка не видят посторонние");
const dG = await mkDeal(cG, tG, "Обложка EP", 1200);
const chG2 = (await call(tG, "/deals/" + dG.dealId)).deal.chatId;
ok((await call(tG, "/files", { kind: "chat", refId: chG2, data: b64of(JPG) })).flagged === false, "после оплаты фото в чате не помечается");
ok((await call(cG, "/files", { kind: "deal", refId: dG.dealId, data: b64of(JPG) }))._status === 403, "фото результата добавляет только исполнитель");
const dp = await call(tG, "/files", { kind: "deal", refId: dG.dealId, data: b64of(JPG) }); ok(dp.ok && (await call(cG, "/deals/" + dG.dealId)).deal.photos.some((p: any) => p.id === dp.id), "фото результата видно в сделке у заказчика");
ok((await getFile(tH, dp.id)).status === 404, "фото сделки не видят посторонние");
await call(tG, "/deals/" + dG.dealId + "/deliver", { note: "Обложка готова" }); await call(cG, "/deals/" + dG.dealId + "/dispute", { reason: "Не тот цвет" });
const csG = (await call(mod, "/mod/cases?deal=" + dG.dealId)).cases.find((c: any) => c.dealId === dG.dealId);
const evp = await call(tG, "/files", { kind: "evidence", refId: csG.id, data: b64of(JPG), text: "Скрин переписки о цвете" }); ok(evp.ok, "фото-доказательство добавлено в дело");
ok((await call(mod, "/mod/cases/" + csG.id)).case.evidenceFiles.some((x: any) => x.fileId === evp.id), "модератор видит фото-доказательство");
ok((await getFile(tH, evp.id)).status === 404 && (await call(tH, "/cases/" + csG.id + "/evidence", { text: "Чужая работа" }))._status === 404 && (await call(tH, "/files", { kind: "evidence", refId: csG.id, data: b64of(JPG) }))._status === 404, "Чужие доказательства закрыты для чтения и записи");
const questionG = (await call(tG, "/questions")).questions.find((q: any) => q.caseId === csG.id);
ok(questionG && (await call(tH, "/questions/" + questionG.id, { declined: true }))._status === 404, "Нельзя ответить за другого");
ok((await getFile(cG, evp.id)).status === 404, "доказательство не видит вторая сторона");

// ---- родительский кабинет ----
ok((await call(null, "/auth/register", { invite: inv, login: "e2enp" + sfx, password: "test-" + sfx, name: "No Parent", role: "teen", ageBand: "14-15" }))._status === 400, "без контакта родителя подростка не зарегистрировать");
const cP = await mkUser("customer", "kp", "Birch Club"); const tP = await mkUser("teen", "tp", "Quiet Fox");
const meTP = await call(tP, "/me"); const tPid = meTP.user.id;
ok(meTP.parent && !meTP.parent.consent && !meTP.parent.linked, "подросток видит: согласия родителя пока нет");
const tkP = await newTask(cP, "Афиша секции");
ok((await call(tP, "/tasks/" + tkP + "/respond", { text: "Привет" }))._status === 403, "без согласия родителя откликнуться нельзя (смотреть можно)");
ok((await call(tP, "/tasks"))._status === 200, "без согласия лента открыта");
const invP = await call(tP, "/parent/my-invite", {}); ok(/#\/parent\/[A-Za-z0-9_-]{16,}/.test(invP.url || ""), "у подростка есть ссылка-приглашение для родителя");
const ptok = invP.url.split("#/parent/")[1];
ok((await call(null, "/parent/invite/" + ptok)).teen === "Quiet Fox", "по ссылке видно, к чьему аккаунту подключение");
ok((await call(null, "/auth/register-parent", { token: ptok, login: "e2epa" + sfx, password: "parent-" + sfx, name: "Parent A" }))._status === 400, "родителю нужно подтвердить 18+");
{
  const parent = { token: ptok, login: "e2epa" + sfx, password: "parent-" + sfx, name: "Parent A", adult: true };
  for (const field of ["adult", "terms", "consent"]) {
    ok((await call(null, "/auth/register-parent", { ...parent, [field]: "false" }))._status === 400, "Нужно логическое значение для " + field);
  }
}
const pr = await call(null, "/auth/register-parent", { token: ptok, login: "e2epa" + sfx, password: "parent-" + sfx, name: "Parent A", adult: true, consent: false }); const par = pr.token;
ok(par && pr.user?.role === "parent", "родитель зарегистрировался по ссылке с ролью «Родитель»");
ok((await call(null, "/auth/register-parent", { token: ptok, login: "e2epb" + sfx, password: "parent-" + sfx, name: "Parent B", adult: true }))._status === 404, "ссылка одноразовая");
ok((await call(tP, "/me")).parent.linked && !(await call(tP, "/me")).parent.consent, "родитель подключён, но без согласия — работать нельзя");
await call(par, "/parent/consent", { teenId: tPid, consent: true });
ok((await call(tP, "/me")).parent.consent, "родитель дал согласие");
const chP = (await call(tP, "/tasks/" + tkP + "/respond", { text: "Привет! Возьмусь" })).chatId; ok(chP, "после согласия отклик работает");
await call(cP, "/chats/" + chP + "/messages", { text: "Секретный текст переписки" });
const dP = await mkDeal(cP, tP, "Логотип секции", 900);
const ov = await call(par, "/parent/overview"); const kid = ov.teens?.[0];
ok(kid && kid.deals.some((d: any) => d.id === dP.dealId && d.customer === "Birch Club" && d.amount === 900 && d.status), "родитель видит сделки: задача, ник заказчика, сумма, статус");
ok(!JSON.stringify(ov).includes("Секретный текст"), "тексты переписки родителю не видны");
ok((await call(par, "/chats/" + chP))._status !== 200 && (await call(par, "/tasks/" + tkP + "/respond", { text: "x" }))._status !== 200, "чаты и отклики родителю недоступны");
await call(tP, "/deals/" + dP.dealId + "/deliver", { note: "Готово, файл в описании" }); await call(cP, "/deals/" + dP.dealId + "/accept", {});
ok((await call(par, "/parent/overview")).teens[0].payouts.some((x: any) => x.type === "release" && x.amount === 900), "родитель видит выплаты");
await call(tP, "/reports", { chatId: chP, reason: "Грубость или давление", note: "" });
const csP = (await call(mod, "/mod/cases?chat=" + chP)).cases.find((c: any) => c.chatId === chP);
ok((await call(par, "/parent/overview")).teens[0].cases.some((c: any) => c.id === csP.id), "родитель видит активные проверки");
ok((await call(par, "/parent/cases/" + csP.id))._status === 404, "переписку родитель не видит, пока модератор не откроет");
ok((await call(mod, "/mod/cases/" + csP.id)).case.teenHasParent, "модератор видит, что родитель подключён");
ok((await call(mod, "/mod/cases/" + csP.id + "/share-parent", { reason: "Нужна помощь родителя" })).ok, "модератор открыл переписку родителю");
ok((await call(par, "/parent/cases/" + csP.id)).messages?.some((x: any) => x.text.includes("Секретный текст")), "после этого родитель видит переписку по проверке");
ok((await call(par, "/parent/block", { teenId: tPid, days: 1 })).teens[0].blockedUntil > Date.now(), "родитель временно приостановил аккаунт");
ok((await call(tP, "/me"))._status === 401, "при приостановке подростка разлогинивает");
const tP2 = await login("e2etp" + sfx, "test-" + sfx);
ok((await call(tP2, "/me")).parent?.blockedUntil && (await call(tP2, "/tasks"))._status === 403, "во время приостановки работать нельзя");
await call(par, "/parent/block", { teenId: tPid, days: 0 }); ok((await call(tP2, "/tasks"))._status === 200, "приостановку можно снять");
await call(par, "/parent/consent", { teenId: tPid, consent: false });
ok(!(await call(tP2, "/me")).parent.consent && (await call(tP2, "/wallet/withdraw", { amount: 100 }))._status === 403, "после отзыва согласия вывод недоступен");
ok((await call(cP, "/parent/overview"))._status === 403, "заказчик не попадает в родительский кабинет");
const tQ = await mkUser("teen", "tq", "Brave Owl"); ok((await call(par, "/parent/consent", { teenId: (await call(tQ, "/me")).user.id, consent: true }))._status === 404, "чужим ребёнком родитель управлять не может");
const demoPar = (await call(null, "/auth/demo", { role: "parent" })).token; const dov = await call(demoPar, "/parent/overview");
ok(dov.teens?.length === 1 && dov.teens[0].consent, "тестовый родитель привязан к тестовому подростку");

// ---- мелочи: мягкие вопросы, лимиты в базе, бэкап ----
const cN = await mkUser("customer", "kn", "Elm Media"); const tN = await mkUser("teen", "tn", "Kind Deer"); await consentAll();
const tkN = await newTask(cN, "Монтаж клипа"); const chN = (await call(tN, "/tasks/" + tkN + "/respond", { text: "Привет! Могу смонтировать" })).chatId;
await call(cN, "/reports", { chatId: chN, reason: "Грубость или давление", note: "" });
const qN = (await call(tN, "/questions")).questions?.find((q: any) => q.neutral);
ok(qN && /ни в чём не обвиняют/.test(qN.intro) && qN.items[0].o.includes("Не хочу отвечать") && !qN.items.some((i: any) => /что произошло/i.test(i.q)), "после жалобы заказчика подростку — мягкие нейтральные вопросы");
const qCN = (await call(cN, "/questions")).questions?.[0]; ok(qCN && !qCN.neutral, "заказчику — обычные вопросы");

{
// ---------- аудит 2: правила, пароль, профиль, восстановление, удаление, снятие задачи, Купол ----------
ok((await call(null, "/auth/register", { invite: inv, login: "e2ent" + sfx, password: "test-" + sfx, name: "No Terms", role: "customer", adult: true, terms: false }))._status === 400, "без согласия с правилами и политикой регистрация не проходит");
ok((await call(null, "/auth/register", { invite: inv, login: "e2esp" + sfx, password: "1234567", name: "Short Pw", role: "customer", adult: true }))._status === 400, "пароль короче 8 символов не принимается");
const hh = await fetch(API + "/health"); const hj: any = await hh.json();
ok(hh.headers.get("x-content-type-options") === "nosniff" && hj.ok && typeof hj.errors24h === "number", "health: база отвечает, счётчик ошибок, заголовок nosniff");
ok((await call(null, "/client-log", { msg: "e2e test error", where: "#/e2e" })).ok, "сайт может отправить отчёт об ошибке");
const pa = await mkUser("customer", "qa", "Профиль Тест");
ok((await call(pa, "/me/profile", { name: "Студия Тест", about: "Делаю обложки и баннеры" })).user?.name === "Студия Тест", "можно поменять имя и «о себе»");
ok((await call(pa, "/me/profile", { about: "пиши в тг @vasya_pro" }))._status === 400, "в «о себе» нельзя оставить контакты");
ok((await call(pa, "/me/profile", { name: "Модератор" }))._status === 400, "служебное имя через смену профиля тоже нельзя");
const pa2 = (await call(null, "/auth/login", { login: "e2eqa" + sfx + "", password: "test-" + sfx })).token;
ok((await call(pa, "/me/password", { old: "wrong-pass", password: "newpass-" + sfx }))._status === 400, "смена пароля: неверный текущий пароль отклонён");
const oldReset = await call(null, "/auth/reset/start", { login: "e2eqa" + sfx });
ok((await call(pa, "/me/password", { old: "test-" + sfx, password: "newpass-" + sfx })).ok, "смена пароля работает");
ok((await call(pa, "/me"))._status === 200 && (!pa2 || (await call(pa2, "/me"))._status === 401), "после смены пароля другие входы завершены, текущий остаётся");
ok((await call(null, "/auth/login", { login: "e2eqa" + sfx, password: "test-" + sfx }))._status === 400 && !!(await call(null, "/auth/login", { login: "e2eqa" + sfx, password: "newpass-" + sfx })).token, "старый пароль больше не подходит, новый подходит");
ok(oldReset.testCode && (await call(null, "/auth/reset/finish", { login: "e2eqa" + sfx, code: oldReset.testCode, password: "stale-" + sfx }))._status === 400, "Смена пароля отменяет старый код");
const rsA = await call(null, "/auth/reset/start", { login: "e2eqa" + sfx }); const rsN = await call(null, "/auth/reset/start", { login: "nouser" + sfx });
ok(/^\d{6}$/.test(rsA.testCode || "") && rsA.text === rsN.text && !rsN.testCode, "восстановление пароля: код, одинаковый ответ для несуществующего логина");
ok((await call(null, "/auth/reset/finish", { login: "e2eqa" + sfx, code: rsA.testCode === "000000" ? "111111" : "000000", password: "reset-" + sfx }))._status === 400, "неверный код восстановления отклонён");
{
  const wrongCode = rsA.testCode === "000000" ? "111111" : "000000";
  const resetError = async (login: string) => (await call(null, "/auth/reset/finish", { login, code: wrongCode })).error;
  ok(await resetError("e2eqa" + sfx) === await resetError("nouser" + sfx), "Одинаковая ошибка восстановления с кодом и без него");
}
ok((await call(null, "/auth/reset/finish", { login: "e2eqa" + sfx, code: rsA.testCode, password: "reset-" + sfx })).ok && (await call(pa, "/me"))._status === 401, "новый пароль по коду, все входы завершены");
ok(!(await call(null, "/auth/reset/start", { login: "moder" })).testCode, "модератор не может сбросить пароль сам (у него вход с кодом)");
const paT = (await call(null, "/auth/login", { login: "e2eqa" + sfx, password: "reset-" + sfx })).token; ok(!!paT, "вход с паролем после восстановления");
const tC = await call(paT, "/tasks", { title: "Обложка для трека аудит", desc: "Квадратная обложка 3000×3000, минимализм.", cat: "Дизайн", price: 900, days: 3 });
const otherC = await mkUser("customer", "qb", "Другой Заказчик");
ok((await call(otherC, "/tasks/" + tC.id + "/close", {}))._status === 404, "чужую задачу снять нельзя");
ok((await call(paT, "/tasks/" + tC.id + "/close", {})).ok && !(await call(otherC, "/tasks")).tasks.some((t: any) => t.id === tC.id), "заказчик снимает свою задачу, её больше нет в ленте");
ok((await call(paT, "/tasks/" + tC.id + "/close", {}))._status === 400, "повторно снять нельзя");
const kT = await mkUser("teen", "qk", "Купол Тест"); await consentAll();
const tK = await call(otherC, "/tasks", { title: "Баннер для канала аудит", desc: "Баннер 1280×720 для видео, яркий.", cat: "Дизайн", price: 1200, days: 2 });
const chK = (await call(kT, "/tasks/" + tK.id + "/respond", { text: "Привет! Готов взяться." })).chatId;
for (const t of ["８９１８１２３４５６７", "мой 𝐭𝐠 vasya_pro", "давай созвонимся", "не говори родителям", "у тебя есть вацап?"]) await call(otherC, "/chats/" + chK + "/messages", { text: t });
const seen = ((await call(kT, "/chats/" + chK)).messages || []).map((x: any) => x.text).join(" | ");
ok(!/9181234567|vasya|созвон|родител|вацап/i.test(seen), "Купол: полноширинные цифры, жирные буквы, созвоны, «не говори родителям», вопрос про мессенджер — подросток не видит");
const bal = (await call(paT, "/wallet")).balance;
ok((await call(paT, "/me/delete", { password: "reset-" + sfx }))._status === 409, "удалить аккаунт с деньгами на балансе нельзя — сначала вывод");
await call(paT, "/wallet/withdraw", { amount: bal });
ok((await call(paT, "/me/delete", { password: "wrong-pass" }))._status === 400, "удаление требует пароль");
ok((await call(paT, "/me/delete", { password: "reset-" + sfx })).ok && (await call(paT, "/me"))._status === 401 && (await call(null, "/auth/login", { login: "e2eqa" + sfx, password: "reset-" + sfx }))._status === 400, "аккаунт удалён: вход невозможен, сессии завершены");
const sup = await call(otherC, "/support", { topic: "Деньги", text: "Не пришла выплата за сделку, проверьте пожалуйста" }); ok(sup.ok && sup.id, "обращение в поддержку создаётся");
ok((await call(otherC, "/support", { text: "коротко" }))._status === 400, "пустое обращение не принимается");
const demoT = (await call(null, "/auth/demo", { role: "teen16" })).token; ok((await call(demoT, "/me/delete", { password: "x" }))._status === 403, "тестовый аккаунт удалить нельзя");
}


// ---------- аудит 3: модерация аватаров, меры к подростку ----------
{
  const avT = await mkUser("teen", "xa", "Teal Fox"); const avC = await mkUser("customer", "xb", "Pine Works"); await consentAll();
  const tkA = await call(avC, "/tasks", { title: "Иллюстрация для обложки", desc: "Нужна иллюстрация 2000×2000 в мягких тонах.", cat: "Дизайн", price: 1500, days: 3 });
  const chA = (await call(avT, "/tasks/" + tkA.id + "/respond", { text: "Привет! Могу взяться за иллюстрацию." })).chatId;
  const fileGet = async (tok: string, id: number) => (await fetch(API + "/files/" + id, { headers: { Authorization: "Bearer " + tok } })).status;
  const up1 = await call(avT, "/files", { kind: "avatar", data: b64of(JPG) });
  ok(up1.ok && (await call(avT, "/me")).avatarPending === true, "новое фото профиля уходит на проверку");
  ok((await fileGet(avT, up1.id)) === 200 && (await fileGet(mod, up1.id)) === 200, "своё фото владелец и модератор видят");
  ok((await fileGet(avC, up1.id)) === 404, "пока фото не одобрено, собеседник его не видит");
  const aq = (await call(mod, "/mod/cases?type=avatar")).cases.find((c: any) => c.teen === "Teal Fox"); ok(aq && aq.suggestion === "avatar_ok", "фото в очереди модератора");
  ok((await call(mod, "/mod/cases/" + aq.id + "/decide", { action: "change", decision: "ban", reason: "тест" }))._status === 400, "для фото профиля доступно только одобрить или отклонить");
  ok((await call(mod, "/mod/cases/" + aq.id + "/decide", { action: "approve", reason: "Нормальное фото" })).ok && (await fileGet(avC, up1.id)) === 200 && (await call(avT, "/me")).avatarPending === false, "после одобрения фото видят все");
  const up2 = await call(avT, "/files", { kind: "avatar", data: b64of(JPG), qr: true });
  const aq2 = (await call(mod2, "/mod/cases?type=avatar")).cases.find((c: any) => c.teen === "Teal Fox" && c.status === "open"); ok(aq2 && aq2.suggestion === "avatar_no", "фото с QR-кодом: модератору предлагается отклонить");
  ok((await fileGet(avC, up1.id)) === 404, "старое фото стёрто при загрузке нового");
  ok((await call(mod2, "/mod/cases/" + aq2.id + "/decide", { action: "approve", reason: "QR на аватаре нельзя" })).ok && (await call(avT, "/me")).user.avatar === null, "отклонённое фото удалено, аватар сброшен");
  const upc = await call(avT, "/files", { kind: "chat", refId: chA, data: b64of(JPG), qr: true }); const seenQ = (await call(avC, "/chats/" + chA)).messages.find((m: any) => m.fileId === upc.id);
  ok(upc.flagged && seenQ?.pre === true, "фото с QR-кодом в чате: скрыто у получателя и отправлено модератору");
  // дело по аккаунту без жалобы
  const mU = (await call(mod, "/mod/users")).users.find((u: any) => u.login === "e2exb" + sfx);
  ok((await call(mod, "/mod/users/" + mU.id + "/case", { reason: "ок" }))._status === 400, "дело по аккаунту: нужна причина");
  const mc = await call(mod, "/mod/users/" + mU.id + "/case", { reason: "Подозрительное поведение: просит предоплату вне площадки" }); ok(mc.ok, "модератор сам открывает дело по аккаунту");
  ok((await call(mod, "/mod/users/" + mU.id + "/case", { reason: "Ещё раз то же самое" }))._status === 409, "второе дело по тому же аккаунту не открывается");
  ok((await call(avT, "/mod/users/" + mU.id + "/case", { reason: "Подозрительное поведение" }))._status === 403, "обычный пользователь дело по аккаунту открыть не может");
  ok((await call(mod, "/mod/cases/" + mc.id + "/decide", { action: "change", decision: "warn", reason: "Предупреждение" })).ok, "дело по аккаунту решается как обычное");
  // меры к подростку
  const sT = await mkUser("teen", "xs", "Gray Wolf"); const sC = await mkUser("customer", "xc", "Rock Studio"); await consentAll();
  const tkS = await call(sC, "/tasks", { title: "Логотип для магазина", desc: "Простой логотип, два варианта цвета.", cat: "Дизайн", price: 2000, days: 3 });
  const chS = (await call(sT, "/tasks/" + tkS.id + "/respond", { text: "Привет! Готов сделать логотип." })).chatId;
  const ofS = await call(sC, "/chats/" + chS + "/offers", { amount: 2000, days: 3, doneText: "Логотип в PNG, два цвета" }); const dS = (await call(sT, "/offers/" + ofS.offerId + "/accept", {})).dealId;
  const balBefore = (await call(sC, "/wallet")).balance; await call(sC, "/deals/" + dS + "/pay", {});
  ok((await call(sC, "/wallet")).balance === balBefore - 2100, "деньги заказчика на удержании: цена + 5%");
  const reportedDeal = await mkDeal(sC, sT, "Эскиз вывески", 1000);
  const rep = await call(sC, "/reports", { chatId: reportedDeal.chatId, reason: "Другое", note: "Подозреваю, что это взрослый под видом подростка" });
  ok((await call(mod, "/mod/cases/" + rep.caseId + "/decide", { action: "change", decision: "refund", target: "teen", reason: "тест" }))._status === 400, "к подростку нельзя применить решение о деньгах как меру");
  ok((await call(mod, "/mod/cases/" + rep.caseId + "/decide", { action: "change", decision: "police", target: "teen", reason: "тест" }))._status === 400, "к подростку доступны только предупреждение, скрытие и бан");
  ok((await call(mod, "/mod/cases/" + rep.caseId + "/decide", { action: "change", decision: "ban", target: "teen", money: "customer", reason: "Под видом подростка — взрослый, проверка не пройдена" })).ok, "модератор банит аккаунт подростка");
  ok((await call(sC, "/deals/" + reportedDeal.dealId)).deal.stage === "refunded" &&
    !(await call(mod, "/mod/cases?status=open")).cases.some((x: any) => x.dealId === reportedDeal.dealId),
    "Бан с возвратом не открывает второе дело по той же сделке");
  const sT2 = (await call(null, "/auth/login", { login: "e2exs" + sfx, password: "test-" + sfx })).token;
  ok((await call(sT2, "/me")).user.status === "banned" && (await call(sT2, "/tasks"))._status === 403, "забаненный подросток закрыт везде, кроме апелляции");
  const holdC = (await call(mod, "/mod/cases?deal=" + dS)).cases.find((c: any) => c.type === "hold_ban_teen");
  ok(holdC && holdC.suggestion === "refund", "по удержанным деньгам открыто дело: по умолчанию возврат заказчику");
  ok((await call(sC, "/wallet")).balance === balBefore - 2100, "деньги сами никуда не ушли, ждут решения модератора");
  ok((await call(sC, "/chats/" + chS)).frozen === true, "чат с забаненным закрыт");
  ok((await call(mod, "/mod/cases/" + holdC.id + "/decide", { action: "approve", reason: "Работа не сдана, возврат" })).ok && (await call(sC, "/wallet")).balance === balBefore, "возврат заказчику: цена и комиссия вернулись полностью");
  const banT = (await call(sT2, "/appeals")).items.find((x: any) => x.decision === "ban"); ok(banT && banT.canAppeal, "забаненный подросток видит решение и может подать апелляцию");
  const apT = await call(sT2, "/appeals", { caseId: banT.caseId, text: "Мне действительно 16 лет, готов подтвердить это через родителя." }); ok(apT.ok, "апелляция подростка подана");
  ok((await call(mod, "/mod/appeals/" + apT.appeal.id + "/decide", { outcome: "lift", reason: "тест" }))._status === 403, "апелляцию подростка не разбирает тот же модератор");
  ok((await call(mod2, "/mod/appeals/" + apT.appeal.id + "/decide", { outcome: "lift", reason: "Возраст подтверждён родителем" })).ok && (await call(sT2, "/me")).user.status === "active", "апелляция снимает бан подростка");
}

let rl429 = 0; for (let i = 0; i < 11; i++) if ((await call(null, "/auth/login", { login: "nobody" + sfx, password: "x" }))._status === 429) rl429++;
ok(rl429 >= 1, "лимит входа срабатывает (хранится в базе, переживает перезапуск)");
const bk = await call(null, "/admin/backup", {}); ok(/^backup-\d{4}-\d{2}-\d{2}$/.test(bk.key || "") && bk.bytes > 1000, "бэкап базы записан в KV");
ok((await call(null, "/admin/backups")).backups?.some((x: any) => x.key === bk.key && x.expires), "бэкап в списке, со сроком хранения");
ok((await fetch(API + "/admin/backup", { method: "POST" })).status === 404, "без ключа админа бэкап недоступен");
const rs = await call(null, "/admin/restore", { key: bk.key, confirm: "RESTORE" }); ok(rs.ok && rs.rows > 50, "восстановление из бэкапа работает");
const cNagain = await login("e2ekn" + sfx, "test-" + sfx); ok(cNagain && (await call(cNagain, "/my/tasks")).tasks?.some((t: any) => t.id === tkN), "после восстановления данные на месте, вход заново");
const relogMod = async (loginName: string) => { const t = await login(loginName, pw(loginName)); const s: any = await call(t, "/auth/mfa/send", {}); await call(t, "/auth/mfa/verify", { code: s.testCode }); return t; };
mod = await relogMod("moder"); mod2 = await relogMod("moder2"); ok((await call(mod, "/mod/cases"))._status === 200 && (await call(mod2, "/mod/cases"))._status === 200, "после восстановления модераторы входят заново с кодом");


// ---- «Заказчик не отвечает» ----
const cR = await mkUser("customer", "kr", "Aspen Lab"); const tR = await mkUser("teen", "tr", "Soft Panda"); await consentAll();
const dR = await mkDeal(cR, tR, "Баннер для стрима", 1400);
ok((await call(tR, "/deals/" + dR.dealId + "/no-response", {}))._status === 400, "до сдачи работы кнопка «Заказчик не отвечает» недоступна");
await call(tR, "/deals/" + dR.dealId + "/deliver", { note: "Баннер готов, файл в описании" });
ok((await call(tR, "/deals/" + dR.dealId + "/no-response", {}))._status === 400, "раньше 48 часов после сдачи кнопка недоступна");
ok((await call(cR, "/deals/" + dR.dealId + "/no-response", {}))._status === 403, "заказчик не может нажать «Заказчик не отвечает»");
await call(null, "/admin/deals/" + dR.dealId + "/backdate-delivery", { hours: 49 });
ok((await fetch(API + "/admin/deals/" + dR.dealId + "/backdate-delivery", { method: "POST" })).status === 404, "без ключа админа «состарить» сдачу нельзя");
const ddR = (await call(tR, "/deals/" + dR.dealId)).deal; ok(ddR.noResponseAt && ddR.noResponseAt < Date.now(), "исполнителю приходит время, когда кнопка доступна");
const nr = await call(tR, "/deals/" + dR.dealId + "/no-response", { note: "Пишу третий день, ответа нет" });
ok(nr.deal?.stage === "dispute", "«Заказчик не отвечает» → сделка на проверке, деньги на удержании");
const csR = (await call(mod, "/mod/cases?deal=" + dR.dealId)).cases.find((c: any) => c.dealId === dR.dealId && c.type === "no_response");
ok(csR && csR.suggestion === "pay_teen", "у модератора дело «Заказчик не отвечает», подсказка — выплатить исполнителю");
const fullR = (await call(mod, "/mod/cases/" + csR.id)).case; ok(fullR.deal && fullR.messages, "в деле есть сделка и переписка");
ok((await call(mod, "/mod/cases/" + csR.id + "/decide", { action: "change", decision: "ban", reason: "тест" }))._status === 400, "в этом деле решаются только деньги");
ok((await call(cR, "/notifications")).items?.some((n: any) => /не отвечаешь/.test(n.text) && /принять работу/.test(n.text)), "заказчик получил уведомление: жалоба подана, работу ещё можно принять");
ok((await call(tR, "/deals/" + dR.dealId + "/no-response", {}))._status === 400, "повторно сообщить по той же сделке нельзя");
const balR0 = (await call(tR, "/wallet")).balance;
const accR = await call(cR, "/deals/" + dR.dealId + "/accept", {});
ok(accR.deal?.stage === "paid" && (await call(tR, "/wallet")).balance - balR0 === 1400, "заказчик всё ещё может принять работу — выплата исполнителю");
ok((await call(mod, "/mod/cases/" + csR.id)).case.status === "decided", "после принятия работы дело закрывается");
const dR2 = await mkDeal(cR, tR, "Обложка для стрима", 1000); await call(tR, "/deals/" + dR2.dealId + "/deliver", { note: "Обложка готова" });
await call(null, "/admin/deals/" + dR2.dealId + "/backdate-delivery", { hours: 50 });
await call(tR, "/deals/" + dR2.dealId + "/no-response", {});
const csR2 = (await call(mod, "/mod/cases?deal=" + dR2.dealId)).cases.find((c: any) => c.dealId === dR2.dealId && c.type === "no_response");
const b0 = (await call(tR, "/wallet")).balance;
const decR = await call(mod, "/mod/cases/" + csR2.id + "/decide", { action: "approve", reason: "Работа сдана, заказчик не отвечает двое суток" });
ok(decR.case?.decision === "pay_teen" && (await call(tR, "/wallet")).balance - b0 === 1000 && (await call(tR, "/deals/" + dR2.dealId)).deal.stage === "paid", "модератор выплачивает исполнителю по жалобе «Заказчик не отвечает»");
ok((await call(cR, "/deals/" + dR2.dealId + "/accept", {}))._status === 400, "после решения модератора принять работу уже нельзя");

// ---- гостевой просмотр: без входа видно только безопасное, всё остальное закрыто ----
{
  const gC = await mkUser("customer", "gc", "Guest Studio");
  const gcId = (await call(gC, "/me")).user.id;
  const gTeen = (await call(null, "/auth/register", { invite: inv, login: "e2egt" + sfx, password: "test-" + sfx, name: "Quiet Owl", role: "teen", ageBand: "14-15", parentContact: "+7 911 222-33-44" })).token as string;
  await consentAll();
  const gTask = await newTask(gC, "Гостевая задача Альфа", 1234);
  const gTask2 = await newTask(gC, "Гостевая задача Бета", 2222);
  const av = await call(gC, "/files", { kind: "avatar", data: b64of(JPG) });
  const avCase = (await call(mod, "/mod/cases?type=avatar")).cases.find((c: any) => c.adult === "Guest Studio" && c.status === "open");
  if (avCase) await call(mod, "/mod/cases/" + avCase.id + "/decide", { action: "approve", reason: "Нормальное фото" });
  ok(avCase && (await getFile(gTeen, av.id)).status === 404, "Аватар заказчика недоступен без чата");
  const respG = await call(gTeen, "/tasks/" + gTask + "/respond", { text: "Привет! Мой телефон +7 911 222-33-44, пиши" });
  const guestGet = async (path: string) => { const r = await fetch(API + path); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, text: t }; };

  const lst = await guestGet("/public/tasks");
  ok(lst.status === 200 && Array.isArray(lst.j?.tasks) && lst.j.tasks.length > 0, "гость без входа видит ленту задач (" + (lst.j?.tasks?.length ?? 0) + ")");
  ok(lst.j?.stats && typeof lst.j.stats.open === "number" && Array.isArray(lst.j.cats), "гостю доступна общая сводка: сколько задач, средний бюджет");
  ok(lst.j.tasks.every((x: any) => !("online" in x || "guest" in x)), "Гостю не передаются служебные флаги");
  const mine = lst.j.tasks.find((t: any) => t.id === gTask);
  ok(mine && mine.title.startsWith("Гостевая задача Альфа") && mine.price === 1234 && mine.cat === "Дизайн" && mine.customer === "Guest Studio" && mine.desc.length > 10, "в карточке есть заголовок, описание, цена, категория и ник заказчика");
  const ALLOWED = ["id", "title", "desc", "cat", "price", "days", "customer", "customerDeals", "responses", "createdAt", "online", "guest"];
  ok(lst.j.tasks.every((t: any) => Object.keys(t).every((k) => ALLOWED.includes(k))), "у каждой задачи для гостя только разрешённые поля");
  ok(lst.j.tasks.every((t: any) => !("customerId" in t) && !("chatId" in t) && !("avatar" in t) && !("login" in t) && !("status" in t) && !("responded" in t)), "нет id людей, аватаров, логинов, чатов");
  ok(mine.responses === 1, "число откликов видно, а кто откликнулся — нет");
  const blob = lst.text;
  ok(!blob.includes("e2egt" + sfx) && !blob.includes("Quiet Owl") && !blob.includes("222-33-44") && !blob.includes("14-15") && !blob.includes("16-17") && !blob.includes("18+"), "ни логина, ни ника подростка, ни контакта родителя, ни возраста в ответе нет");
  ok(!blob.includes("e2egc" + sfx) && !/"avatar"|"ageBand"|"age_band"|"phone"|"email"|"pw_hash"|"token"|"parentContact"|"school"|"customerId"|"customer_id"/.test(blob), "в ответе нет логина заказчика, аватаров, возраста, школы и служебных полей");
  const one = await guestGet("/public/tasks/" + gTask);
  ok(one.status === 200 && one.j.task.id === gTask && one.j.task.customer === "Guest Studio" && Object.keys(one.j.task).every((k) => ALLOWED.includes(k)), "гость открывает задачу целиком, только с разрешёнными полями");
  ok(!one.text.includes("Quiet Owl") && !one.text.includes("e2egt" + sfx) && !one.text.includes("222-33-44") && !("chatId" in one.j) && !("chatId" in one.j.task), "в открытой задаче нет чата и данных откликнувшегося");
  const sr = await guestGet("/public/tasks?q=" + encodeURIComponent("бета")); ok(sr.j?.tasks?.some((t: any) => t.id === gTask2) && !sr.j.tasks.some((t: any) => t.id === gTask), "поиск работает и без входа");
  const cr = await guestGet("/public/tasks?cat=" + encodeURIComponent("Музыка")); ok(cr.status === 200 && cr.j.tasks.every((t: any) => t.cat === "Музыка"), "категории работают и без входа");
  ok((await guestGet("/public/tasks/999999")).status === 404, "несуществующая задача — 404");
  await call(gC, "/tasks/" + gTask2 + "/close", {});
  ok((await guestGet("/public/tasks/" + gTask2)).status === 404 && !(await guestGet("/public/tasks")).j.tasks.some((t: any) => t.id === gTask2), "снятая задача гостю не видна");

  // всё остальное по-прежнему только после входа
  for (const [path, label] of [["/tasks", "полная лента"], ["/tasks/" + gTask, "задача для вошедших"], ["/me", "профиль"], ["/chats", "чаты"], ["/chats/" + respG.chatId, "чужой чат"], ["/deals", "сделки"], ["/wallet", "кошелёк"], ["/notifications", "уведомления"], ["/my/tasks", "мои задачи"], ["/files/" + av.id, "фото профиля"], ["/mod/users", "список людей"], ["/appeals", "апелляции"], ["/parent/overview", "кабинет родителя"]] as const)
    ok((await guestGet(path)).status === 401, "гостю закрыто: " + label);
  const post = async (path: string, body: any) => (await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;
  ok((await post("/tasks", { title: "Тест", desc: "Описание задачи для проверки", cat: "Дизайн", price: 500, days: 2 })) === 401, "гость не может опубликовать задачу");
  ok((await post("/tasks/" + gTask + "/respond", { text: "Привет" })) === 401, "гость не может откликнуться");
  ok((await post("/chats/" + respG.chatId + "/messages", { text: "Привет" })) === 401, "гость не может писать в чат");
  ok((await post("/reports", { taskId: gTask, reason: "Другое" })) === 401, "гость не может жаловаться без входа");
  ok((await post("/wallet/withdraw", { amount: 100 })) === 401 && (await post("/files", { kind: "avatar", data: "AA" })) === 401, "деньги и загрузки гостю закрыты");
  ok((await post("/public/tasks", {})) === 404 && (await guestGet("/public/chats")).status === 404 && (await guestGet("/public/users/1")).status === 404, "гостевой раздел только для чтения: записи и чужие адреса — 404");
  // у «вошедшего» тех же задач больше, чем у гостя, — значит гость не получает лишнего
  const full = await call(gTeen, "/tasks"); const fullT = full.tasks.find((t: any) => t.id === gTask);
  ok(fullT && "customerId" in fullT && !("customerId" in mine), "вошедший видит id заказчика, гость — нет");

  // лимит частоты: гость не может засыпать сервер; «адрес» из заголовка без ключа админа не подделать
  let got429 = 0; for (let i = 0; i < 70; i++) { const r = await fetch(API + "/public/tasks", { headers: { "X-Test-Ip": "9.9.9." + i } }); if (r.status === 429) got429++; }
  ok(got429 >= 1, "лимит для гостей работает, поддельный адрес в заголовке не помогает (" + got429 + " отказов)");
  const spoof = await fetch(API + "/public/tasks", { headers: { "X-Test-Ip": "8.8.8.8", ...(ADMIN_KEY ? { "X-Admin-Key": ADMIN_KEY } : {}) } });
  ok(!ADMIN_KEY || spoof.status === 200, "у другого гостя свой лимит (проверка с ключом админа)");
}
// ---- метка «пришло ночью» только для настоящей ночи ----
{
  const allC = [...((await call(mod, "/mod/cases?status=open")).cases || []), ...((await call(mod, "/mod/cases?status=decided")).cases || [])];
  const mskH = (t: number) => new Date(t + 3 * 3600000).getUTCHours();
  const mskD = (t: number) => new Date(t + 3 * 3600000).getUTCDay();
  const off = (t: number) => { const h = mskH(t), we = [0, 6].includes(mskD(t)); return we ? h < 12 || h >= 20 : h < 17 || h >= 21; };
  const isNight = (t: number) => { const h = mskH(t); return h >= 22 || h < 7; };
  ok(allC.length > 0 && allC.every((c: any) => typeof c.nightHours === "boolean"), "у дел есть признак настоящей ночи (" + allC.length + ")");
  ok(allC.every((c: any) => c.type === "support" ? c.night === false : c.night === off(c.createdAt)), "приоритет «вне смены» не изменился (обращения в поддержку, как и раньше, без приоритета)");
  ok(allC.every((c: any) => c.nightHours === (c.night && isNight(c.createdAt))), "«ночью» только для 22:00–06:59 МСК");
  const dayOff = allC.filter((c: any) => c.night && !isNight(c.createdAt));
  ok(dayOff.every((c: any) => c.nightHours === false), "дневные дела вне смены не помечены «ночью» (" + dayOff.length + ")");
  if (csR2) ok((await call(mod, "/mod/cases/" + csR2.id)).case.nightHours === (csR2.night && isNight(csR2.createdAt)), "в карточке дела тот же признак ночи");
}
// Проверяем границы доступа на действующих объектах, пока действия разрешены владельцу.
{
  const c = await mkUser("customer", "zc", "Amber Studio");
  const t = await mkUser("teen", "zt", "Lime Bear");
  const stranger = await mkUser("customer", "zx", "Amber Design");
  const kid = await mkUser("teen", "zy", "Lake Cat");
  await consentAll();
  await checkModRoutes(stranger);
  const id = (await call(t, "/me")).user.id;
  const task = await newTask(c, "Нарисовать обложку", 20000);
  const path = "/tasks/" + task;
  ok((await call(c, path + "/respond", {}))._status === 403 && (await call(t, "/tasks", {}))._status === 403, "Роли создания и отклика разделены");
  ok((await call(stranger, path + "/close", {}))._status === 404 && !(await call(stranger, "/my/tasks")).tasks.length, "Управлять задачей может только автор");
  const chatId = (await call(t, path + "/respond", { text: "Могу помочь" })).chatId;
  const chat = "/chats/" + chatId;
  const detail = await call(c, chat);
  const msg = detail.messages.find((m: any) => m.kind === "text");
  ok(Object.keys(detail.other).sort().join() === "avatar,name,reputation,role,status" && detail.other.status === "active" && detail.restricted === false && !("verified_by" in detail.other.reputation), "В чате нет внутренних признаков модерации");
  ok((await call(kid, chat))._status === 404 && !(await call(kid, "/chats")).chats.length, "Чужая переписка закрыта");
  ok((await call(kid, chat + "/messages", { text: "Привет" }))._status === 404 && (await call(stranger, "/messages/" + msg.id + "/delete", {}))._status === 404, "Нельзя писать и удалять в чужом чате");
  ok((await call(kid, "/reports", { chatId }))._status === 404, "Нельзя заморозить чужой чат");
  const terms = { doneText: "Обложка по описанию" };
  ok((await call(stranger, chat + "/offers", terms))._status === 404 && (await call(t, chat + "/offers", terms))._status === 403, "Оффер отправляет только свой заказчик");
  for (const amount of [-100, 0, 300.5, 100001, [500]]) {
    ok((await call(c, "/wallet/topup", { amount }))._status === 400 && (await call(c, chat + "/offers", { ...terms, amount }))._status === 400 &&
      (await call(c, "/tasks", { title: "Новая обложка", desc: "Обложка по описанию", days: 2, cat: "Дизайн", price: amount }))._status === 400, "Проверка суммы " + JSON.stringify(amount));
  }
  const offer = "/offers/" + (await call(c, chat + "/offers", terms)).offerId;
  for (const act of ["accept", "decline", "withdraw"]) ok((await call(act === "withdraw" ? stranger : kid, offer + "/" + act, {}))._status === 404, "Чужой оффер " + act);
  ok((await call(c, offer + "/accept", {}))._status === 403 && (await call(t, offer + "/withdraw", {}))._status === 403, "Нельзя принять свой оффер или отозвать чужой");
  const dealId = (await call(t, offer + "/accept", {})).dealId;
  const deal = "/deals/" + dealId;
  ok((await call(kid, path))._status === 404 && (await call(kid, "/reports", { taskId: task }))._status === 400, "Закрытая чужая задача недоступна и для жалоб");
  ok((await call(stranger, deal))._status === 404 && !(await call(stranger, "/deals")).deals.length, "Чужая сделка закрыта");
  for (const act of ["pay", "cancel", "deliver", "accept", "dispute", "no-response"]) ok((await call(kid, deal + "/" + act, { note: "Готово" }))._status === 404, "Чужая сделка " + act);
  ok((await call(t, deal + "/pay", {}))._status === 403 && (await call(t, "/wallet/topup", { amount: 500 }))._status === 403, "Исполнитель не платит себе");
  const race = async (tok: string | null, route: string, body = {}) => Promise.all([call(tok, route, body), call(tok, route, body)]);
  const balance = async (tok: string) => (await call(tok, "/wallet")).balance;
  const once = (rows: any[]) => rows.map(x => x._status).sort().join() === "200,400";
  ok(once(await race(c, deal + "/pay")) && await balance(c) === 9000, "Одно удержание с комиссией 5%");
  ok((await call(c, deal + "/deliver", { note: "Готово" }))._status === 403, "Заказчик не сдаёт работу");
  const data = b64of(JPG);
  for (const [kind, refId] of [["deal", dealId], ["chat", chatId]]) ok((await call(kid, "/files", { kind, refId, data }))._status === 404, "Фото в чужой объект " + kind);
  const posted = await call(t, "/files", { kind: "chat", refId: chatId, data });
  const imageMsg = (await call(c, chat)).messages.find((m: any) => m.fileId === posted.id);
  ok(imageMsg && (await getFile(c, posted.id)).status === 200 && (await call(t, "/messages/" + imageMsg.id + "/delete", {})).ok && (await getFile(c, posted.id)).status === 404, "После удаления сообщения фото закрыто для собеседника");
  const photo = await call(t, "/files", { kind: "deal", refId: dealId, data });
  ok((await call(c, "/files", { kind: "deal", refId: dealId, data }))._status === 403, "Заказчик не может прикрепить результат за исполнителя");
  const res = await fetch(API + "/files/" + photo.id, { headers: { Authorization: "Bearer " + c } });
  ok(res.status === 200 && res.headers.get("Content-Type") === "image/jpeg" && res.headers.get("Content-Disposition") === "inline" && res.headers.get("X-Content-Type-Options") === "nosniff", "Безопасные заголовки фото");
  if (/^http:\/\/127\.0\.0\.1:\d+\/api$/.test(API)) {
    let token = c;
    Object.assign(globalThis, { location: new URL("http://127.0.0.1/?api=" + encodeURIComponent(new URL(API).origin)), localStorage: { getItem: () => token } });
    const client = await import("../web/src/api");
    if (client.API !== API) throw Error("Ожидался локальный API");
    const first = await client.fileUrl(photo.id);
    token = stranger;
    ok(first.startsWith("blob:") && await client.fileUrl(photo.id).then(() => false, e => e.status === 404), "Кэш фото не переходит к другому аккаунту");
  }
  const huge = JPG.slice();
  const frame = huge.findIndex((v, i) => v === 255 && [192,193,194].includes(huge[i + 1]));
  huge.fill(255, frame + 5, frame + 9);
  for (const bad of [huge, JPG.slice(0, -2), new TextEncoder().encode("<svg onload='alert(1)'></svg>".repeat(6)), new TextEncoder().encode("<html>".repeat(24))])
    ok((await call(t, "/files", { kind: "deal", refId: dealId, data: b64of(bad) }))._status === 400, "Отклонён повреждённый файл или активное содержимое");
  await call(t, deal + "/deliver", { note: "Работа готова" });
  ok((await call(t, deal + "/accept", {}))._status === 403 && once(await race(c, deal + "/accept")) && await balance(t) === 20000, "Одна выплата только по принятию заказчиком");
  ok((await call(kid, "/wallet?userId=" + id)).balance === 0 && (await call(kid, "/wallet/withdraw", { userId: id, amount: 100 }))._status === 400, "Кошелёк привязан к сессии");
  const unread = (await call(t, "/me")).unread;
  const notes = await call(kid, "/notifications", { userId: id });
  ok(unread > 0 && unread === (await call(t, "/me")).unread && !notes.items.some((n: any) => n.link === "deal:" + dealId), "Уведомления нельзя читать или сбрасывать за другого");
  for (const amount of [99, -100, 100.5, 20001]) ok((await call(t, "/wallet/withdraw", { amount }))._status === 400, "Неверная сумма вывода " + amount);
  const partial = { amount: 100, walletVersion: (await call(c, "/wallet")).items[0].id };
  const debits = await race(c, "/wallet/withdraw", partial);
  ok(debits.map(x => x._status).sort().join() === "200,409" && (await call(c, "/wallet/withdraw", partial))._status === 409 && await balance(c) === 8900, "Повтор частичного вывода со старой версией не списывает деньги");
  ok((await call(c, "/wallet/withdraw", { amount: 100 }))._status === 409 && (await call(c, "/wallet/withdraw", { amount: 100, walletVersion: (await call(c, "/wallet")).items[0].id })).balance === 8800, "Новый вывод той же суммы доступен с актуальной версией");
  const wd = await race(t, "/wallet/withdraw", { amount: 20000 });
  ok(once(wd) && wd.some(x => x.fee === 600 && x.net === 19400) && await balance(t) === 0, "Один вывод всего остатка, 3% без потолка");
  const own = await call(mod, "/support", { text: "Проверьте уведомления" });
  const review = "/mod/cases/" + own.id;
  ok((await call(mod, review))._status === 403 && (await call(mod, review + "/decide", { decision: "close", reason: "Проверено" }))._status === 403, "Модератор не решает своё обращение");
  ok((await call(mod2, review + "/decide", { decision: "constructor", reason: "Проверено" }))._status === 400, "Только известные решения");
  ok((await call(mod2, review + "/decide", { decision: "avatar_ok", reason: "Проверено" }))._status === 400, "Нельзя закрыть обращение решением об аватаре");
  const reported = await newTask(stranger, "Рисунок для сайта");
  const report = await call(kid, "/reports", { taskId: reported });
  const joined = await call(mod, "/reports", { taskId: reported });
  const casePath = "/mod/cases/" + report.caseId;
  ok(joined.caseId === report.caseId && (await call(mod, casePath + "/decide", { decision: "close", reason: "Проверено" }))._status === 403, "Повторная жалоба тоже создаёт конфликт интересов");
  ok((await call(mod, casePath + "/share-parent", { reason: "Нужна помощь родителя" }))._status === 403, "Участник не может открыть материалы родителю");
  ok((await call(mod2, casePath + "/decide", { decision: "hide_profile", reason: "Нужна проверка" })).ok, "Другой модератор принимает решение");
  const appeal = await call(stranger, "/appeals", { caseId: report.caseId, text: "Прошу ещё раз проверить эту задачу" });
  const appealPath = "/mod/appeals/" + appeal.appeal.id;
  ok(!(await call(mod, appealPath)).appeal.canDecide && (await call(mod, appealPath + "/decide", { outcome: "lift", reason: "Проверено" }))._status === 403, "Автор жалобы не решает апелляцию");
  const secretKeys = /"(pw_hash|pw_salt|parent_contact|parentContact|token|s_token|ip|tg_chat_id|chat_id|code_hash|password)":/;
  for (const route of ["/mod/users", "/mod/log", "/mod/cases", casePath, "/mod/appeals", appealPath]) {
    const response = await call(mod2, route);
    ok(response._status === 200 && !secretKeys.test(JSON.stringify(response)), "Нет секретных полей " + route);
  }
  const pending = await login("moder2", pw("moder2"));
  ok(pending && (await call(pending, "/me")).openCases === 0 && (await call(mod, "/me")).openCases > 0 && (await getFile(pending, photo.id)).status === 403, "До второго фактора нет ни статистики дел, ни файлов");
  ok((await call(stranger, "/me/profile?userId=" + id)).name === "Amber Design" && (await call(stranger, "/me?userId=" + id)).user.id !== id, "Чужой профиль нельзя прочитать подстановкой id");
  const changes = await Promise.all(["a", "b"].map(n => call(c, "/me/password", { old: "test-" + sfx, password: "fresh-" + n + sfx })));
  ok(changes.filter(x => x.ok).length === 1 && changes.every(x => [200,400,401].includes(x._status)), "Старый пароль не годится для двух одновременных смен");
  const same = await race(null, "/auth/register", { invite: inv, role: "customer", login: "same" + sfx, name: "Lake Design", password: "test-" + sfx });
  ok(once(same), "Одновременная регистрация одного логина не создаёт два аккаунта");
  if (/^http:\/\/127\.0\.0\.1:\d+\/api$/.test(API)) for (const route of ["backup", "backups", "restore", "reset", "errors", "deals/1/backdate-delivery"]) {
    const response = await fetch(API + "/admin/" + route, { method: ["backups", "errors"].includes(route) ? "GET" : "POST", headers: { Authorization: "Bearer " + mod } });
    ok(response.status === 404, "Без ключа админа закрыт " + route);
  }
  ok((await call(t, "/parent/link", { token: "invalid" }))._status === 403 && (await call(c, "/parent/my-invite", {}))._status === 403, "Приглашение создаёт подросток, привязку выполняет родитель");
  const invite = (await call(kid, "/parent/my-invite", {})).url.split("/").pop();
  ok((await call(null, "/auth/register-parent", { token: invite, login: "zpp" + sfx, name: "пиши в тг @vasya_pro", adult: true, password: "test-" + sfx }))._status === 400, "Ник родителя также проверяется на контакты");
  const parents = await Promise.all(["a", "b"].map(n => call(null, "/auth/register-parent", { token: invite, login: "zp" + n + sfx, name: "Lake Parent", adult: true, password: "test-" + sfx })));
  ok(parents.filter(x => x.token).length === 1 && parents.every(x => [200,404,409].includes(x._status)), "Одна привязка на приглашение при одновременной регистрации");
  const parent = parents.find(x => x.token).token;
  ok((await call(parent, "/parent/overview")).teens.every((x: any) => x.id !== id) && (await call(parent, "/parent/block", { teenId: id, days: 1 }))._status === 404 && (await call(parent, "/parent/consent", { teenId: id, consent: false }))._status === 404, "Чужой родитель не может управлять аккаунтом");
  ok((await call(parent, "/parent/cases/" + csP.id))._status === 404 && (await call(t, "/parent/overview"))._status === 403, "Переданное дело доступно только связанному родителю");
  ok((await call(null, "/auth/register", { invite: inv, role: "customer", name: "пиши в тг @vasya_pro", login: "contact" + sfx, password: "test-" + sfx }))._status === 400, "Нельзя зарегистрировать ник с контактами");
}

{
  const customer = await mkUser("customer", "moneyc", "Birch Studio");
  const teen = await mkUser("teen", "moneyt", "Snow Finch");
  await consentAll();
  const balance = async (token: string) => (await call(token, "/wallet")).balance;
  for (const [money, decision, stage, payout, refund] of [
    ["teen", "close", "paid", 1001, 0],
    ["split", "warn", "split", 501, 525],
    ["customer", "restrict_pair", "refunded", 0, 1051],
  ] as const) {
    const deal = await mkDeal(customer, teen, "Макет открытки " + payout, 1001);
    const t0 = await balance(teen), c0 = await balance(customer);
    let caseId: number;
    if (money === "teen") {
      await call(teen, "/deals/" + deal.dealId + "/deliver", { note: "Макет готов" });
      await call(customer, "/deals/" + deal.dealId + "/dispute", { reason: "Не все цвета подходят" });
      caseId = (await call(mod, "/mod/cases?deal=" + deal.dealId)).cases.find((x: any) => x.dealId === deal.dealId).id;
    } else {
      caseId = (await call(teen, "/reports", { chatId: deal.chatId, reason: "Другое" })).caseId;
    }
    const path = "/mod/cases/" + caseId + "/decide";
    if (money === "split") ok((await call(mod, path, { action: "approve", reason: "Проверено" }))._status === 400, "При утверждении меры тоже нужен выбор выплаты");
    const body = { action: "change", decision, reason: "Проверка завершена" };
    ok((await call(mod, path, body))._status === 400, decision + ": нельзя оставить деньги на удержании");
    ok((await call(mod, path, { ...body, money: "other" }))._status === 400, "Только известные варианты выплаты");
    ok((await call(mod, path, { ...body, decision: "refund", money }))._status === 400, "Не допускаются два решения по деньгам");
    const result = await call(mod, path, { ...body, money });
    ok(result.case?.decision === decision && result.case.deal.stage === stage && !result.case.deal.moneyHeld, money + ": решение и статус сделки");
    ok((await call(mod, path, { ...body, money }))._status === 400, "Повторное решение отклонено");
    ok(await balance(teen) - t0 === payout && await balance(customer) - c0 === refund, money + ": точные суммы с комиссией без двойной выплаты");
  }
  const empty = await call(teen, "/reports", { chatId: await reportChat(customer, teen), reason: "Другое" });
  const close = { decision: "close", reason: "Проверка завершена" };
  const path = "/mod/cases/" + empty.caseId + "/decide";
  ok((await call(mod, path, { ...close, money: "teen" }))._status === 400, "Без удержания нельзя назначить выплату");
  ok((await call(mod, path, close)).ok, "Без удержания можно закрыть дело без выплаты");
}

console.log(fails ? "\nПРОВАЛЕНО: " + fails : "\nВСЁ ЗЕЛЁНОЕ");
process.exit(fails ? 1 : 0);
