import { seedConsult } from "./consult-seed";
// Temporary in-memory isolated test stand. Run from the repo after bun run build.
import { fixture, testRules } from "./test-feed";
import { join } from "node:path";
import { pbkdf2Sync, randomBytes } from "node:crypto";

const api = await fixture();
const _kv = new Map<string, any>([["backup-status", { ok: true, at: Date.now() }]]);
api.storage.get = async (k: string) => _kv.get(k);
api.storage.put = async (k: string, val: any) => { _kv.set(k, val); };
api.env.XORUS_TEST_STAND = "1";
api.env.XORUS_TEST_MAIL = "1";
api.env.XORUS_EMAIL_CODE_SECRET = "local-test-stand-email-hmac-secret-32chars";
api.env.XORUS_SUPPORT_EMAIL = "support@xorus.local";

// Exercise basic masking without fetching any real moderation rules or tokens.
const devKvStore = new Map<string, { value: string; metadata?: any; expiration?: number }>();
api.env.PRIV.put = async (key: string, value: string, opts?: { expirationTtl?: number; metadata?: any }) => {
  devKvStore.set(key, { value: String(value), metadata: opts?.metadata, expiration: opts?.expirationTtl ? Math.floor(Date.now() / 1000) + opts.expirationTtl : undefined });
};
api.env.PRIV.list = async (opts?: { prefix?: string }) => {
  const prefix = opts?.prefix || "";
  const keys: any[] = [];
  for (const [name, entry] of devKvStore.entries()) if (name.startsWith(prefix)) keys.push({ name, metadata: entry.metadata, expiration: entry.expiration });
  return { keys };
};
api.env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify({
  ...testRules,
  contact: [String.raw`@[a-z_0-9]{3,}`, String.raw`(?:[0-9][ ().+-]*){10,}`],
  link: [String.raw`https?://[^\s]+`],
}) : (devKvStore.get(key)?.value ?? null);

const now = Date.now();
function makeHash(pw: string) {
  const salt = randomBytes(16).toString("base64");
  const hash = "pbkdf2:100000:" + pbkdf2Sync(pw, Buffer.from(salt, "base64"), 100000, 32, "sha256").toString("base64");
  return { hash, salt };
}

// Single personal owner admin account on isolated test stand (no public/demo moderator access)
const ownerPw = process.env.XORUS_STAND_ADMIN_PW || "XorusOwner#2026";
const ownerH = makeHash(ownerPw);
const ownerId = api.run(
  "INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,created_at,terms_at,age_verified_at) VALUES('owner','Владелец XORUS','moderator','18+',?,?,1,0,?,?,?)",
  ownerH.hash, ownerH.salt, now, now, now
);
api.env.XORUS_OWNER_ID = String(ownerId);

// Non-demo verified-email user for live 6-digit email code login & unified account mode switch
const userH = makeHash("XorusUser#2026");
const alexId = api.run(
  "INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,verified_email,created_at,terms_at,age_verified_at) VALUES('alex_pro','Алексей','teen','18+',?,?,1,0,'alex@xorus.local',?,?,?)",
  userH.hash, userH.salt, now, now, now
);
api.ledgerAdd(alexId, null, "topup", 12000, "Тестовый баланс");

api.run("UPDATE users SET verified_by=4 WHERE id=2");
const job = api.run("INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at,status) VALUES('Превью для YouTube-ролика','Постер',2,'Превью и дизайн',990,2,?,'closed')", now);
const c = api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,1,2,?,?)", job, now, now);
const o = api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at,deal_id) VALUES(?,?,2,1,990,2,'Макет постера','accepted',?,1)", c, job, now);
api.run("INSERT INTO deals(id,chat_id,offer_id,task_id,customer_id,teen_id,stage,amount,payout,fee,days,done_text,created_at,updated_at,due_at) VALUES(1,?,?,?,2,1,'paid',990,990,50,2,'Макет постера',?,?,?)", c, o, job, now, now, now);
api.run("INSERT INTO reviews VALUES(1,2,1,5,'Всё по договорённости',?)", now);
api.run("UPDATE users SET age_band=? WHERE id=1", "14-15");
api.ledgerAdd(2, null, "topup", 30000, "Начальный баланс");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)", now);
api.run("INSERT INTO showcase VALUES(1,1,?)", now);
api.run("UPDATE users SET age_band='16-17' WHERE id=3");
api.run("UPDATE users SET name='Ирина' WHERE id=6");
for (const [i, days] of [0, 2, 4, 9, 24, 44].entries()) {
  api.run("INSERT INTO ledger(user_id,deal_id,type,amount,note,created_at) VALUES(1,?,?,?,?,?)", i ? null : 1, "release", 990 + i * 100, "Тестовая выплата", now - days * 86400000);
}

// Synthetic dispute for owner arbitration testing (100% fictional accounts & history)
const dTask = api.run(
  "INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at,status) VALUES('Монтаж промо-ролика 30 сек','Нужен динамичный монтаж 30 сек с титрами и цветокоррекцией по референсу',2,'Монтаж',4500,3,?,'closed')",
  now - 3 * 86400000
);
const dChat = api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,3,2,?,?)", dTask, now - 3 * 86400000, now - 3600000);
const dOffer = api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at) VALUES(?,?,2,3,4500,3,'Готовый ролик 30 сек с титрами и цветокоррекцией','accepted',?)", dChat, dTask, now - 3 * 86400000);
const dDeal = api.run(
  "INSERT INTO deals(chat_id,offer_id,task_id,customer_id,teen_id,stage,amount,payout,fee,days,done_text,delivery_note,delivered_at,created_at,updated_at,due_at) VALUES(?,?,?,2,3,'dispute',4500,4500,225,3,'Готовый ролик 30 сек с титрами и цветокоррекцией','Сдал финальный монтаж с титрами и цветокоррекцией по брифу.',?,?,?,?)",
  dChat, dOffer, dTask, now - 12 * 3600000, now - 3 * 86400000, now - 2 * 3600000, now + 86400000
);
api.run("UPDATE offers SET deal_id=? WHERE id=?", dDeal, dOffer);
api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,2,'text','Нужен ролик ровно 30 секунд с мягкой цветокоррекцией и крупными субтитрами.','Нужен ролик ровно 30 секунд с мягкой цветокоррекцией и крупными субтитрами.',?)", dChat, now - 70 * 3600000);
api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,3,'text','Принял задачу, соберу монтаж и титры, отправлю на проверку.','Принял задачу, соберу монтаж и титры, отправлю на проверку.',?)", dChat, now - 68 * 3600000);
api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,2,'text','Титры отличные, но цветокоррекция темнее референса. Прошу проверить в арбитраже.','Титры отличные, но цветокоррекция темнее референса. Прошу проверить в арбитраже.',?)", dChat, now - 3 * 3600000);
const dCase = api.run(
  "INSERT INTO cases(level,type,status,chat_id,deal_id,teen_id,adult_id,reporter_id,reason,summary,suggestion,suggestion_why,created_at,updated_at) VALUES('high','dispute','open',?,?,?,?,2,'Заказчик считает, что цветокоррекция темнее референса; исполнитель выполнил монтаж и титры в срок','Синтетический спор по сделке №' || ? || ' (4 500 ₽)','split','Обе стороны выполнили часть договорённостей: монтаж и титры готовы, есть расхождение по цветокоррекции',?,?)",
  dChat, dDeal, 3, 2, dDeal, now - 2 * 3600000, now - 2 * 3600000
);
api.run("UPDATE deals SET case_id=? WHERE id=?", dCase, dDeal);
api.run("INSERT INTO case_evidence(case_id,user_id,text,created_at) VALUES(?,3,'Приложил таймкоды субтитров (00:00–00:30) и подтверждение сдачи в срок. Все правки по тексту внесены.',?)", dCase, now - 90 * 60000);
api.run("INSERT INTO case_evidence(case_id,user_id,text,created_at) VALUES(?,2,'В брифе просили светлую студийную гамму, на выходе ролик заметно темнее.',?)", dCase, now - 60 * 60000);
api.run("INSERT INTO case_log(case_id,actor_id,action,detail,created_at) VALUES(?,2,'opened','Заказчик открыл синтетический спор для проверки арбитража',?)", dCase, now - 2 * 3600000);
api.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,2,'dispute','Открыт спор по цветокоррекции (тестовый сценарий)',?)", dDeal, now - 2 * 3600000);

const account = async (path: string, body: any, token = "") => {
  const res = await api.fetch(new Request("http://localhost/api" + path, { method: "POST", headers: { Authorization: "Bearer " + token }, body: JSON.stringify(body) }));
  const data: any = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
};
const teen = (await account("/auth/demo", { role: "teen14" })).token;
const other = (await account("/auth/demo", { role: "teen16" })).token;
const customer = (await account("/auth/demo", { role: "customer" })).token;
seedConsult(api);
const task = await account("/tasks", { title: "Обложка для нового подкаста", cat: "Превью и дизайн", price: 2400, days: 4, desc: "Нужна квадратная обложка для YouTube-подкаста про авто и игры. Подготовить два цветовых варианта." }, customer);
for (const [token, title, desc, cat, price, days] of [
  [teen, "Нарисую афишу", "Сделаю два эскиза и подготовлю макет в формате JPG.", "Превью и дизайн", 1600, 3],
  [other, "Добавлю субтитры к видео", "Расставлю таймкоды и оформлю титры для ролика до пяти минут.", "Монтаж", 900, 1],
  [teen, "Соберу презентацию", "Оформлю до десяти слайдов по готовому тексту. Включена одна правка.", "Превью и дизайн", 2100, 4],
  [other, "Составлю монтажный план", "Распишу кадры, переходы и звуковые акценты для короткого ролика.", "Монтаж", 1800, 2],
  [teen, "Проверю текст статьи", "Исправлю опечатки и пунктуацию в тексте до трёх страниц.", "Тексты", 600, 1],
  [other, "Напишу сценарий для бота", "Подготовлю тексты меню и автоответов для приёма заявок.", "ТГ-боты", 3500, 4],
] as const) await account("/services", { title, desc, cat, price, days }, token);
await account("/tasks/" + task.id + "/respond", { text: "Подготовлю два эскиза и финальный макет.", amount: 2100, days: 3 }, teen);
await account("/tasks/" + task.id + "/respond", { text: "Могу сделать завтра.", amount: 2500, days: 1 }, other);
await account("/support", { topic: "Деньги", text: "Как посмотреть историю выплат?" }, teen);
await account("/favorites", { chatId: c, save: true }, customer);
for (const token of [teen, other, customer]) await account("/auth/logout", {}, token);

// Второй тестовый арбитр для проверки пересмотра финансовых апелляций другим модератором
{
  const h2 = makeHash("Arbiter2Pass!");
  api.run(
    "INSERT OR IGNORE INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,status,demo,created_at,terms_at) VALUES('arbiter2','Арбитр 2','moderator','18+',?,?,1,'active',0,?,?)",
    h2.hash, h2.salt, now, now
  );
}
console.log("Isolated test stand ready · Demo task:", task.id, "· Synthetic dispute case:", dCase, "· Owner admin id:", ownerId);
// Historical activity for the isolated owner dashboard.
const titles=["Обложка подкаста","Монтаж интервью","Карточки для каталога","Анимация логотипа","Субтитры для курса"];
for(let i=0;i<30;i++){
  const at=now-i*86400000;
  const price=900+((17*i+7)%31)*150, fee=Math.round(price*.05);
  const stage=i===0?(process.env.XORUS_REVIEW==="1"?"held":"in_progress"):i===1?"delivered":i===6?"refunded":"paid";
  const task=api.run("INSERT INTO tasks(customer_id,title,price,days,status,created_at) VALUES(2,?,?,3,'closed',?)",titles[i%5],price,at-3600000);
  const chat=api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,1,2,?,?)",task,at-3000000+i*30000,at);
  const deal=api.run("INSERT INTO deals(task_id,chat_id,customer_id,teen_id,amount,fee,payout,stage,created_at,updated_at,due_at) VALUES(?,?,2,1,?,?,?,?,?,?,?)",task,chat,price,fee,price,stage,at,at,at+3*86400000);
  const offer=api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,status,created_at,deal_id) VALUES(?,?,2,1,?,3,'accepted',?,?)",chat,task,price,at,deal);
  if(process.env.XORUS_REVIEW==="1")api.run("UPDATE deals SET offer_id=? WHERE id=?",offer,deal);
  api.run("INSERT INTO ledger(user_id,deal_id,type,amount,note,created_at) VALUES(?,?,?,?,?,?)",
    stage==="paid"?-1:stage==="refunded"?2:0,deal,stage==="paid"?"fee":stage==="refunded"?"refund":"escrow_in",stage==="paid"?fee:price+fee,titles[i%5],at);
}
api.ledgerAdd(0,dDeal,"escrow_in",4725,"Резерв по спору");
api.ledgerAdd(1,null,"withdraw",-1000,"Вывод через СБП, комиссия 30 ₽");
api.ledgerAdd(-1,null,"withdraw_fee",30,"Комиссия за вывод");
api.newOp("payout:test:1:demo","payout",1,970,30);

const root = join(import.meta.dir, process.env.XORUS_REVIEW==="1"?"../.wbuild/docs":"../docs");
if(process.env.XORUS_REVIEW==="1"){api.env.XORUS_STUDIO="1";api.env.studioImage=(await import("../server/studio-image")).studioImage;}
api.env.XORUS_TG_TOKEN = "local-only";
api.env.XORUS_TG_SECRET = crypto.randomUUID();
const messages = new Map<string,string>();
api.tgRaw = async (chat:string, text:string) => {
  const code=text.match(/<code>([0-9]{6})<\/code>/)?.[1];
  if (code) messages.set(chat,code);
  return 200;
};
const allowedAuth = [
  "/api/auth/owner-login",
  ...["start","status","verify","complete","cloud-password"].map(route=>"/api/auth/tg/"+route),
  "/api/auth/logout", "/api/auth/logout-all", "/api/auth/demo", "/api/auth/login", "/api/auth/register",
  "/api/auth/email/start", "/api/auth/email/verify", "/api/auth/reset/start", "/api/auth/reset/verify", "/api/auth/reset/finish",
];

export async function marketRequest(req: Request) {
  const path = new URL(req.url).pathname;
  if (path.startsWith("/preview/")) return api.fetch(req);
  if (path.startsWith("/api/")) {
    if (path.startsWith("/api/auth/") && !allowedAuth.includes(path)) {
      return Response.json({ error: "Для предпросмотра используй доступный способ входа" }, { status: 403 });
    }
    if (path==="/api/auth/tg/start" || path==="/api/tg/link") {
      const res=await api.fetch(req);
      if (!res.ok) return res;
      const data=await res.json();
      const payload=new URL(data.url).searchParams.get("start");
      return Response.json({...data,url:"/api/dev/tg-login?token="+payload});
    }
    if (path==="/api/dev/tg-login") {
      const token=new URL(req.url).searchParams.get("token");
      if (!token || !/^(?:login_[a-f0-9]{48}|[a-f0-9]{32})$/.test(token)) return new Response("Invalid token",{status:400});
      const headers={"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"};
      if (req.method==="GET") return new Response('<form method="post"><button name="user" value="1">Алиса</button> <button name="user" value="2">Борис</button></form>',{headers});
      const second=(await req.formData()).get("user")==="2";
      const id=second?800002:800001;
      messages.delete(String(id));
      await api.tgUpdate({message:{chat:{type:"private",id},from:{id,first_name:second?"Борис":"Алиса"},text:"/start "+token}});
      if (!token.startsWith("login_")) return new Response("Проверь статус подключения в профиле XORUS");
      const code=messages.get(String(id));
      messages.delete(String(id));
      return new Response(code?"<h1>"+code+"</h1>":"Запроси новую ссылку",{headers});
    }
    return api.fetch(req);
  }
  const name = path === "/" ? "/index.html" : path;
  if (/^\/assets\/ocr\/(worker\.min\.js|core\.js|(?:rus|eng)\.traineddata\.gz)$/.test(name)) return new Response(Bun.file(join(root, name)));
  if (!/^\/(index\.html|version\.json|manifest\.webmanifest|img\/[\w.-]+\.webp|fonts\/(?:inter|onest)-(latin|cyrillic)-wght-normal\.woff2|icons\/[\w.-]+\.png|assets\/[\w.-]+\.(js|css))$/.test(name)) return new Response("404", { status: 404 });
  const file = Bun.file(join(root, name));
  if (!(await file.exists())) return new Response("404", { status: 404 });
  if (name.endsWith(".html")) return new Response((await file.text()).replace(/<script>if\("serviceWorker".*?<\/script>/, "").replace(/<link rel="preconnect".*>/, "").replace("<body>", '<body><style>body:has(.convo) .demo-label{display:none}</style><div class="demo-label" style="background:#181a20;color:#fff;padding:6px;text-align:center;font-size:12px">Изолированный тестовый стенд XORUS · Только вымышленные данные</div>'), { headers: { "Content-Type": "text/html;charset=utf-8" } });
  if (name.endsWith(".js")) return new Response((await file.text()).replaceAll("https://xorus-api.pitlane-taksimaga.workers.dev", "").replaceAll("xorus-token-v1", "xorus-localonly"), { headers: { "Content-Type": "text/javascript;charset=utf-8" } });
  return new Response(file);
}

if (import.meta.main) {
  const pilot = process.env.XORUS_E2E === "1";
  if (pilot) {
    // Fixture-only adult with synthetic verification. Strict eligibility is enabled
    // after demo seeding, before the first browser request. No real mail or gateway.
    api.env.XORUS_PILOT = "1";
    if (process.env.XORUS_E2E_UI==="1") {
      api.env.XORUS_STUDIO="1";
      api.env.XORUS_STUDIO_MEDIA="0";
      api.env.XORUS_TG_TOKEN=undefined;
      api.env.XORUS_TG_SECRET=undefined;
    }
    api.env.PAYMENTS_MODE = "test";
    const pw = makeHash("Pilot-Fixture!42");
    api.run(
      "INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,verified_email,created_at,terms_at,age_verified_at) VALUES('pilot_mayak','Тест Маяк','teen','18+',?,?,1,0,'mayak@example.test',?,?,?)",
      pw.hash, pw.salt, now, now, now
    );
    globalThis.fetch = async () => { throw Error("No outbound requests on pilot fixture"); };
  }
  const server = Bun.serve({
    hostname: pilot ? "127.0.0.1" : process.env.DEMO_HOST || "127.0.0.1",
    port: pilot ? 0 : Number(process.env.DEMO_PORT || 3487),
    fetch: marketRequest,
  });
  if (pilot) console.log("Pilot loopback port", server.port);
}
