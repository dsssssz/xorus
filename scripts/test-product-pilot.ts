import assert from "node:assert/strict";
import {fixture, moderatorSession} from "./test-feed";

const db=await fixture();
async function request(path:string,token="",body?:object,expected=200) {
  const res=await db.fetch(new Request("http://local"+path,{
    method:body?"POST":"GET",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:body?JSON.stringify(body):undefined,
  }));
  const raw=await res.text();
  assert.equal(res.status,expected,path+" "+raw.slice(0,200));
  return res.headers.get("Content-Type")?.includes("json") ? JSON.parse(raw) : raw;
}
const old=db.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(2,?,?,?,?,?,?)",
  "Ёлочный баннер", "Сделай описание баннера <пример>", "Превью и дизайн",600,1,1);
for(let index=0;index<225;index++)db.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(2,?,?,?,?,?,?)","Задача "+index,"Короткое пояснение задачи","Тексты",1500,3,index+2);
const matched=await request("/api/public/task-feed?"+new URLSearchParams({q:"ЕЛОЧНЫЙ БАННЕР",days:"1",budget:"lt1"}));
assert.deepEqual(matched.tasks.map((t:any)=>t.id),[old]);
assert.equal(matched.tasks[0].customerId,undefined);
const p1=await request("/api/public/task-feed");
const p2=await request("/api/public/task-feed?page=2");
assert.equal(p1.size,24);
assert(p2.total>225);
assert(!p1.tasks.some((x:any)=>p2.tasks.some((y:any)=>y.id===x.id)));
const seo=await request("/task/"+old);
assert.match(seo,/Ёлочный баннер/);
assert.match(seo,/&lt;пример&gt;/);
db.run("UPDATE tasks SET expires_at=? WHERE id=?",Date.now()-1,old);
await request("/task/"+old,"",undefined,404);
db.run("UPDATE tasks SET expires_at=NULL WHERE id=?",old);
db.run("UPDATE tasks SET status='closed' WHERE id=?",old);
await request("/task/"+old,"",undefined,404);

const signup=(login:string,role:string,ageBand="18+")=>request("/api/auth/register","",{login,role,ageBand,name:"Участник "+login,password:"local-test-strong",terms:true});
const customer=await signup("pilot-customer","customer");
assert.equal(db.balance(customer.user.id),0);
db.ledgerAdd(customer.user.id,null,"topup",1000,"Оплата брифа");
const teen=await signup("pilot-teen","teen","under18");
const staff=moderatorSession(db);
const payload={requestId:crypto.randomUUID(),title:"Тестовый бриф",desc:"Подготовить текст для карточки товара",cat:"Тексты",price:600,days:2};
await request("/api/tasks",customer.token,payload,400);
const task=await request("/api/tasks",customer.token,{...payload,deliveryFormat:"txt"});
assert.equal((await request("/api/tasks",customer.token,{...payload,deliveryFormat:"txt"})).id,task.id);
await request("/api/public/product-event","",{event:"task_opened"});
await request("/api/public/product-event","",{event:"unlisted"},400);
assert.equal(db.one("SELECT n FROM product_counts WHERE event='task_published'").n,1);
assert.equal((await request("/api/public/tasks/"+task.id)).task.deliveryFormat,"txt");
db.env.XORUS_PILOT="1";
await request("/api/tasks",customer.token,{...payload,requestId:crypto.randomUUID(),deliveryFormat:"txt"},403);
await request("/api/tasks/"+task.id+"/respond",teen.token,{text:"Могу написать текст"},403);
await request("/api/profile/email/start",customer.token,{email:"test@xor.test",password:"local-test-strong"},404);

db.env.XORUS_EMAIL_KEY="fixture-key";
db.env.XORUS_EMAIL_FROM="XORUS <fixture@xor.test>";
db.env.XORUS_EMAIL_CODE_SECRET="local-only-fixture-key-for-signing-challenges";
db.env.XORUS_SUPPORT_EMAIL="support@xor.test";
db.env.XORUS_OWNER_ID=String(db.one("SELECT user_id FROM sessions WHERE token=?",staff).user_id);
db.run("UPDATE sessions SET confirmed=1 WHERE token=?",staff);
const actualFetch=globalThis.fetch;
let sent="";
Object.assign(globalThis,{fetch:async(url:string,options:RequestInit)=>{
  assert.equal(url,"https://api.resend.com/emails");
  sent=JSON.parse(String(options.body)).text;
  return new Response("{}");
}});
try {
  const {id}=await request("/api/profile/email/start",customer.token,{email:"test@xor.test",password:"local-test-strong"});
  const code=sent.match(/\d{6}/)![0];
  const incorrect=code==="111111"?"222222":"111111";
  assert.equal((await request("/api/profile/email/verify",customer.token,{id,code:incorrect})).result,"incorrect");
  assert.equal((await request("/api/profile/email/verify",customer.token,{id,code})).result,"verified");
  assert.equal((await request("/api/profile/email/verify",customer.token,{id,code})).result,"expired");
  const user=await request("/api/me",customer.token);
  assert.equal(user.eligibility.emailVerified,true);
  assert.equal(user.eligibility.ageVerified,false);
  assert.equal(user.eligibility.orderAllowed,false);
  await request("/api/mod/users/"+customer.user.id+"/review-age",teen.token,{approved:true},403);
  await request("/api/mod/users/"+customer.user.id+"/review-age",staff,{approved:true});
  assert.equal((await request("/api/me",customer.token)).eligibility.orderAllowed,true);
  await request("/api/tasks",customer.token,{...payload,requestId:crypto.randomUUID(),deliveryFormat:"txt"});
  const childMail=await request("/api/profile/email/start",teen.token,{email:"child@xor.test",password:"local-test-strong"});
  const childCode=sent.match(/\d{6}/)![0];
  await request("/api/profile/email/verify",teen.token,{id:childMail.id,code:childCode});
  await request("/api/mod/users/"+teen.user.id+"/review-age",staff,{approved:true});
  assert.equal((await request("/api/me",teen.token)).eligibility.orderAllowed,false);
  const invite=await request("/api/parent/my-invite",teen.token,{});
  const parent=await request("/api/auth/register-parent","",{
    token:invite.url.split("/").pop(),login:"pilot-parent",password:"local-test-strong",name:"Тестовый родитель",terms:true,adult:true,consent:true
  });
  await request("/api/mod/users/"+teen.user.id+"/review-guardian",staff,{approved:true},400);
  await request("/api/mod/users/"+parent.user.id+"/review-age",staff,{approved:true});
  await request("/api/mod/users/"+teen.user.id+"/review-guardian",staff,{approved:true});
  const ready=await request("/api/me",teen.token);
  assert(ready.eligibility.guardianVerified && ready.eligibility.orderAllowed);
  const reply=await request("/api/tasks/"+task.id+"/respond",teen.token,{text:"Сделаю текст"});
  const chat="/api/chats/"+reply.chatId;
  await request(chat+"/terms",teen.token,{scope:"Готовый текст в файле",price:600,days:2,revisions:1});
  await request(chat+"/terms/confirm",customer.token,{});
  const offer=await request("/api/chats/"+reply.chatId+"/offers",customer.token,{amount:600,days:2,doneText:"Готовый текст в файле"});
  const {dealId}=await request("/api/offers/"+offer.offerId+"/accept",teen.token,{});
  await request("/api/deals/"+dealId+"/pay",customer.token,{});
  const deal="/api/deals/"+dealId;
  const deliver=()=>request(deal+"/deliver",teen.token,{note:"Материал готов"},400);
  const revise={note:"Добавь название главы"};
  await deliver();
  // A file of another type, or a previous version, cannot start the acceptance timer.
  const upload=(name:string,text:string)=>request(deal+"/files",teen.token,{role:"delivery",name,data:btoa(text)});
  await upload("brief.pdf","%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
  await deliver();
  await upload("draft.txt","Test result v1");
  await request(deal+"/deliver",teen.token,{note:"Материал готов"});
  await request(deal+"/revision",customer.token,revise);
  await deliver();
  const held=(await request(deal,customer.token)).deal;
  assert.equal(held.stage,"held");
  assert.equal(held.deliveryVersion,1);
  assert.equal(held.autoAcceptAt,null);
  await request(deal+"/deliver",teen.token,{note:"Материал исправлен",files:[{ext:"txt",text:"Тестовый результат"}]});
  await request(deal+"/revision",customer.token,revise,409);
  assert.equal((await request(deal,customer.token)).deal.maxRevisions,1);
  await request("/api/mod/users/"+teen.user.id+"/review-guardian",staff,{approved:false});
  assert.equal((await request("/api/me",teen.token)).eligibility.orderAllowed,false);
  db.run("UPDATE deals SET delivered_at=? WHERE id=?",Date.now()-73*3600000,dealId);
  const storage=new Map<string,any>([["last-backup-day",Math.floor(Date.now()/86400000)]]);
  db.storage.get=async(k:string)=>storage.get(k);
  db.storage.put=async(k:string,v:any)=>storage.set(k,v);
  db.storage.setAlarm=async(at:number)=>storage.set("alarm",at);
  await db.alarm();
  assert.equal(db.one("SELECT stage FROM deals WHERE id=?",dealId).stage,"paid");
  assert(Number.isFinite(storage.get("alarm")));
  await request("/api/auth/reset/start","",{login:"pilot-customer"});
  const recoveryCode=sent.match(/\d{6}/)![0];
  await request("/api/auth/reset/finish","",{login:"pilot-customer",code:recoveryCode,password:"local-test-new-password"});
  await request("/api/me",customer.token,undefined,401);
  assert((await request("/api/auth/login","",{login:"pilot-customer",password:"local-test-new-password"})).token);
} finally {
  globalThis.fetch=actualFetch;
}
console.log("OK — catalog paging, old tasks, safe previews, publishing, event counters, verified email and pilot access");
