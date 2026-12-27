import assert from "node:assert/strict";
import {fixture, moderatorSession, testRules} from "./test-feed";

const db=await fixture();
const meta=new Map<string,any>(), kv=new Map<string,string>();
let alarmAt=Infinity;
Object.assign(db.storage,{
  get:async(k:string)=>meta.get(k),put:async(k:string,v:any)=>meta.set(k,v),
  getAlarm:async()=>alarmAt,setAlarm:async(at:number)=>{alarmAt=at;}
});
Object.assign(db.env.PRIV,{
  get:async(k:string)=>k==="kupol-rules"?JSON.stringify(testRules):kv.get(k)??null,
  put:async(k:string,v:string)=>kv.set(k,v)
});
async function req(path:string,token="",body?:object,status=200,method=body?"POST":"GET"){
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method,headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)
  }));
  const data:any=await res.json();
  assert.equal(res.status,status,path+" "+JSON.stringify(data).slice(0,200));
  if(path==="/me/export" && status===200){
    assert.equal(res.headers.get("content-disposition"),'attachment; filename="xorus-my-data.json"');
    assert.equal(res.headers.get("content-type"),"application/json; charset=utf-8");
  }
  return data;
}
const login=async(role:string)=>(await req("/auth/demo","",{role})).token;
const teen=await login("teen14"), customer=await login("customer"),mod=moderatorSession(db);
db.env.XORUS_OWNER_ID=String(db.one("SELECT user_id FROM sessions WHERE token=?",mod).user_id);
db.run("UPDATE sessions SET confirmed=1 WHERE token=?",mod);
db.ledgerAdd(2,null,"topup",30000,"Тест");
const item={title:"Подготовить афишу",desc:"Подготовить два варианта для конкурса",price:1700,days:3,cat:"Превью и дизайн"};
const offer={amount:1300,days:2,doneText:"Два макета"};
async function create(title:string){
  const task=(await req("/tasks",customer,{...item,title})).id;
  const chat=(await req("/tasks/"+task+"/respond",teen,{text:"Подготовлю в срок"})).chatId;
  const id=(await req("/chats/"+chat+"/offers",customer,offer)).offerId;
  const deal=(await req("/offers/"+id+"/accept",teen,{})).dealId;
  return {task,chat,id,deal,path:"/deals/"+deal};
}
db.env.XORUS_PAY_WINDOW_MIN="5";
const active=await create("Подготовить афишу конкурса");
await req(active.path+"/pay",customer,{});
alarmAt=Infinity;
const waiting=await create("Подготовить афишу выставки");
const due=db.one("SELECT pay_due_at FROM deals WHERE id=?",waiting.deal).pay_due_at;
assert.equal(db.nextAlarm(Date.now(),due+10000),due);
assert.equal(alarmAt,Math.min(due,new Date(due-5*60000).setUTCHours(24,0,0,0)));
const platform=await req("/platform");
assert.equal(platform.new_deals_paused,false);
await req("/mod/platform",mod,{revision:platform.revision,new_deals_paused:true},200,"PATCH");
assert.equal((await req("/platform")).new_deals_paused,true);
for(const [path,user] of [
  ["/tasks/1/respond",teen],["/chats/"+waiting.chat+"/offers",customer],
  ["/offers/"+waiting.id+"/accept",teen],[waiting.path+"/pay",customer],
  ["/service-orders",customer],["/sites/bookings/1/confirm",customer]
])assert.match((await req(path,user,{},503)).error,/на паузе/);
await req("/chats/"+active.chat+"/messages",teen,{text:"Готовлю варианты"});
await req(active.path+"/deliver",teen,{note:"Готово, два варианта"});
await req(active.path+"/accept",customer,{});
assert.equal(db.balance(1),1300);
db.run("INSERT INTO reviews VALUES(?,?,?,?,?,?)",active.deal,2,1,5,"Хорошая работа",Date.now());

const key="reply:123";
const draft={reply:"Текст\u0000 отклика",sample:"Афиша",updatedAt:Date.now()};
await req("/me/sync",teen,{drafts:{[key]:{...draft,unknown:true}}});
await req("/me/sync",teen,{drafts:{[key]:{reply:"старый",updatedAt:draft.updatedAt-1}}});
const sync=await req("/me/sync",teen);
assert.equal(sync.drafts[key].reply,"Текст отклика");
assert.equal(sync.drafts[key].unknown,undefined);
await req("/me/sync",teen,{drafts:{[key]:{...draft,updatedAt:draft.updatedAt+1,reply:"я".repeat(501)}}},400);
await req("/me/export","",undefined,401);
db.run("UPDATE users SET verified_email='foreign@example.org',parent_contact='79991234567' WHERE id=2");
db.run("UPDATE users SET pw_hash='SECRET',pw_salt='SECRET' WHERE id=1");
const mine=await req("/me/export",teen);
assert.equal(mine.profile.id,1);
assert.deepEqual(mine.sync,sync);
assert.equal(mine.deals.length,2);
assert.equal(mine.tasks.length,0);
assert.ok(mine.offers.some((o:any)=>o.task_id===active.task));
assert.equal(mine.wallet.operations.length,1);
assert.equal(mine.reviews[0].score,5);
assert.doesNotMatch(JSON.stringify(mine),/pw_hash|pw_salt|pass_hash|pass_salt|SECRET|token|totp|recovery_codes|foreign@|79991234567/);
assert.ok((await req("/me/export",customer)).tasks.some((t:any)=>t.id===active.task));

db.run("UPDATE deals SET pay_due_at=? WHERE id=?",Date.now()-1,waiting.deal);
const file=db.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,created_at) VALUES(1,'avatar',1,'image/png',4,?)",Date.now());
db.run("INSERT INTO file_chunks VALUES(?,?,?)",file,0,new Uint8Array([0,2,128,255]));
await db.alarm();
assert.equal(db.one("SELECT stage FROM deals WHERE id=?",waiting.deal).stage,"cancelled");
const status=meta.get("backup-status");
assert.equal(status.mode,"chunked-v3");
const manifest=JSON.parse(kv.get("cbk-manifest-"+status.backupId)!);
assert.equal(manifest.format,"xorus-chunked-v3");
assert.ok(manifest.chunks.every((c:any)=>/^[a-f0-9]{64}$/.test(c.sha256)));
const fresh=await fixture(false);
fresh.recreateSchema();
fresh.env.ISOLATED_TEST="1";
fresh.env.PRIV=db.env.PRIV;
await fresh.restoreChunked({backupId:status.backupId});
assert.deepEqual(fresh.q("SELECT * FROM deals"),db.q("SELECT * FROM deals"));
assert.deepEqual(fresh.getUserSync(1),sync);
assert.equal(fresh.one("SELECT hex(data) bytes FROM file_chunks WHERE file_id=?",file).bytes,"000280FF");

assert.equal((await req("/public/tasks")).stats.paid,1300);
db.env.DEMO_LOGIN="0";
assert.equal((await req("/public/tasks")).tasks.length,0);
assert.equal((await req("/public/task-feed?q=афиша")).total,0);
assert.deepEqual((await req("/ai/search","",{query:"афиша"})).items,[]);
db.run("UPDATE users SET demo=0 WHERE id IN (1,2)");
assert.equal((await req("/public/tasks")).stats.paid,0);
const visible=(await req("/public/tasks?q=афиш")).tasks;
assert.ok(visible.length>0);
assert.ok(visible.every((task:any)=>!task.customerPaidDeals && !task.customerDeals));

const original=globalThis.fetch;
const alerts:RequestInit[]=[];
try{
  Object.assign(db.env,{XORUS_OWNER_ID:"123",XORUS_TG_TOKEN:"local"});
  globalThis.fetch=async(_,opts)=>{
    alerts.push(opts!);
    if(alerts.length===1)return new Response(null,{status:302});
    throw Error("offline");
  };
  meta.delete("last-backup-day");
  db.env.PRIV.put=async()=>{throw Error("synthetic outage");};
  const log=console.log;
  let failures=0;
  try {
    console.log=(...args)=>{if(args[0]==="backup failed")failures++;else log(...args);};
    await db.alarm();
    await db.alarm();
  } finally {console.log=log;}
  assert.equal(failures,2);
  assert.equal(alerts.length,1);
  db.route=async()=>{throw Error("SECRET");};
  await Promise.all([1,2].map(()=>req("/failure/SECRET","",undefined,503)));
  assert.equal(alerts.length,2);
  assert.ok(alerts.every(a=>a.redirect==="manual" && !String(a.body).includes("SECRET")));
  assert.match(String(alerts[0].body),/backup_failed/);
  assert.match(String(alerts[1].body),/http_5xx/);
  db.run("UPDATE rl SET start=start-300001 WHERE k='alert:http_5xx'");
  await req("/failure/SECRET","",undefined,503);
  assert.equal(alerts.length,3);
}finally{globalThis.fetch=original;}
console.log("OK — таймер оплаты, пауза, выплата, синхронизация, экспорт, ночное восстановление, демо и алерты");
