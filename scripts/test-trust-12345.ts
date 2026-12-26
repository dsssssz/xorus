import assert from "node:assert/strict";
import { fixture, testRules } from "./test-feed";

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
async function makeTask(title: string, price = 2000, token = C) {
  return (await req("/tasks", token, { title, desc: "Подробное описание задачи для проверки этапа три", cat: "Превью и дизайн", price, days: 3, deliveryFormat: "text" })).id as number;
}
async function completeDeal(taskId: number, teenTok = T) {
  const chatId = (await req("/tasks/" + taskId + "/respond", teenTok, { text: "Могу выполнить задачу в срок." })).chatId;
  const offerId = (await req("/chats/" + chatId + "/offers", C, { amount: 2000, days: 3, doneText: "Готовый макет в PNG" })).offerId;
  const dealId = (await req("/offers/" + offerId + "/accept", teenTok, {})).dealId;
  await req("/deals/" + dealId + "/pay", C, {});
  await req("/deals/" + dealId + "/deliver", teenTok, { note: "Работа сдана, проверь результат" });
  await req("/deals/" + dealId + "/accept", C, {});
  const d = (await req("/deals/" + dealId, C)).deal;
  assert.equal(d.stage, "paid", "deal should be paid, got " + d.stage);
  return { chatId, offerId, dealId };
}

const id = await makeTask("Макет для обложки книги");
const path = "/tasks/"+id;
const respond = path+"/respond";
for (const field of ["plan","experience","sample","question","clarifyingQuestion"]) {
  for (const value of ["пиши @example","<script>alert(1)</script>","я".repeat(301)])
    await req(respond,T,{[field]:value},400);
}
const inquiry=await req(respond,T,{question:true,text:"Какой формат нужен?"});
assert.equal((await req(path,T)).task.responsesCount,0);
assert.equal((await req("/chats/"+inquiry.chatId,T)).responseStatus,null);
const body = {sample:"Обложка сборника",question:"Подойдёт PNG?",text:"Сделаю макет", amount:2000, days:3, plan:"Начну с эскиза", experience:"Оформление книг"};
const {chatId} = await req(respond,T,body);
const chat = "/chats/"+chatId;
const initial = await req(chat,T);
assert.equal(chatId,inquiry.chatId);
assert.equal(initial.responseSample,body.sample);
assert.equal(initial.responseQuestion,body.question);
assert.equal(initial.pairCompletedDeals,0);
assert.equal(initial.isRepeatPair,false);
for(const line of ["Пример похожей работы: "+body.sample,"Уточняющий вопрос: "+body.question])
  assert.ok(initial.messages.some((m:any)=>m.kind==="system" && m.text===line));
assert.equal(initial.responsePlan,body.plan);
assert.equal(initial.responseExperience,body.experience);
assert.equal(initial.responseStatus,"new");
assert.equal((await req(chat,C)).responseStatus,"viewed");
for (const token of [T,C2]) await req(chat+"/response-status",token,{status:"declined"},403);
for (const status of ["declined","shortlisted"]) {
  await req(chat+"/response-status",C,{status});
  assert.equal((await req("/chats",T)).chats.find((c:any)=>c.id===chatId).responseStatus,status);
}
const other = await req(respond,T2,{text:"Сделаю обложку",amount:2000,days:3,clarifyingQuestion:"Нужен исходник?"});
assert.equal((await req("/chats/"+other.chatId,T2)).responseQuestion,"Нужен исходник?");
const tokens:string[]=[];
for (let i=0;i<14;i++) {
  const uid=db.run("INSERT INTO users(login,name,role,age_band,consent,created_at) VALUES(?,?,'teen','18+',1,?)","trust"+i,"Участник "+i,Date.now());
  const token=crypto.randomUUID().replaceAll("-","")+"abcd".repeat(4);
  db.run("INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)",token,uid,Date.now(),Date.now()+3600000);
  tokens.push(token);
  if(i<13) await req(respond,token,{});
}
assert.match(JSON.stringify(await req(respond,tokens[13],{},409)),/Отклики на эту задачу уже набраны/);
assert.equal((await req(respond,T,body)).chatId,chatId);
for(const task of [(await req(path,T)).task,(await req("/tasks",T)).tasks.find((t:any)=>t.id===id)]) {
  assert.equal(task.responsesCount,15);
  assert.equal(task.responsesLimit,15);
  assert.equal(task.responsesFull,true);
  assert.equal(task.customerPaidDeals,0);
  assert.equal(task.customerAvgReplyMin,null);
}
await req(respond+"/withdraw",tokens[0],{});
assert.equal((await req(path,T)).task.responsesCount,14);
await req(respond,tokens[13],{});
const terms={scope:"Готовый макет в PNG",price:2000,days:3,revisions:2};
for(const invalid of [{scope:"пиши @example"},{scope:"<script>"},{scope:"а".repeat(601)},{scope:"мало"},{price:499},{price:50001},{price:550.5},{days:91},{days:0},{revisions:-1},{revisions:21}])
  await req(chat+"/terms",T,{...terms,...invalid},400);
const alias=(await req(chat+"/terms",T,{result:terms.scope,amount:terms.price,days:90,revisions:0})).terms;
assert.equal(alias.scope,terms.scope);
assert.equal(alias.price,terms.price);
await req(chat+"/terms",T,terms);
await req(chat+"/terms/confirm",T,{},403);
await req(chat+"/terms/confirm",C,{proposedAt:0},409);
const confirmed=(await req(chat+"/terms/confirm",C,{})).terms;
assert.deepEqual(confirmed,{...terms,proposedBy:teen.user.id,proposedAt:confirmed.proposedAt,confirmedBy:cust.user.id,confirmedAt:confirmed.confirmedAt});
assert.ok(confirmed.proposedAt && confirmed.confirmedAt);
assert.equal(confirmed.confirmedBy,cust.user.id);
assert.deepEqual((await req(chat,T)).terms,confirmed);
db.run("UPDATE messages SET created_at=created_at-420000 WHERE chat_id=? AND sender_id=?",chatId,teen.user.id);
const first=await completeDeal(id);
assert.deepEqual((await req("/deals/"+first.dealId,T)).deal.terms,confirmed);
assert.equal((await req("/chats/"+other.chatId,T2)).responseStatus,"closed");
const next=await makeTask("Оформление второй книги");
const task=(await req("/tasks/"+next,T)).task;
assert.equal(task.customerPaidDeals,1);
assert.equal(task.customerAvgReplyMin,7);
assert.equal((await req("/public/tasks/"+next)).task.customerAvgReplyMin,7);
const second=await completeDeal(next);
const history=await req("/chats/"+second.chatId,C);
assert.equal(history.pairCompletedDeals,2);
assert.equal(history.isRepeatPair,true);
assert.equal((await req("/public/users/"+teen.user.id)).repeatDealsCount,1);
assert.equal((await req("/me",T)).reputation.repeatDeals,1);
const listed=(await req("/chats",C)).chats.find((c:any)=>c.id===second.chatId);
assert.equal(listed.pairCompletedDeals,2);
assert.equal(listed.isRepeatPair,true);
const third=await makeTask("Иллюстрации для следующей книги");
const longChat="/chats/"+(await req("/tasks/"+third+"/respond",T,{})).chatId;
const scope="Макет ".repeat(99)+"в PNG.";
assert.equal(scope.length,600);
await req(longChat+"/terms",C,{scope,price:2000,days:90,revisions:20});
await req(longChat+"/terms/confirm",T,{});
const offer=await req(longChat+"/offers",C,{amount:2000,days:90,doneText:scope});
const longDeal=(await req("/offers/"+offer.offerId+"/accept",T,{})).dealId;
const snapshot=(await req("/deals/"+longDeal,C)).deal;
assert.equal(snapshot.terms.scope,scope);
assert.equal(snapshot.doneText,scope);
console.log("OK — отклики, статусы, надёжность, условия и повторные заказы");
