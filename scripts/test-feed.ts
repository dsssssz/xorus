// bun scripts/test-feed.ts — run the real Worker routes against disposable SQLite.
import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import { XorusDB } from "../worker/src/index";
import { SEED_TASKS } from "../worker/src/seed-tasks";
import { feedback } from "../shared/reviews";

export async function fixture() {
  const db = new Database(":memory:");
  const storage = {
    sql: {exec(sql:string, ...args:any[]) {
      const rows = db.query(sql).all(...args);
      return {toArray: () => rows};
    }},
    transactionSync: (fn:()=>unknown) => db.transaction(fn)(),
    getAlarm: async () => 1,
  };
  const api = new XorusDB({storage, blockConcurrencyWhile:(fn:()=>unknown) => fn()},
    {PRIV:{get:async()=>null},DB:{}, DEMO_LOGIN:"1"});
  await api.ready;
  api.migrate();
  const now=Date.now();
  function user(login:string,name:string,role:string) {
    return api.run("INSERT INTO users(login,name,role,consent,demo,created_at) VALUES(?,?,?,1,1,?)",login,name,role,now);
  }
  user("dasha","Даша","teen");
  user("school","Школа №14","customer");
  user("kirill","Кирилл","teen");
  user("moder","Модератор","moderator");
  user("moder2","Модератор 2","moderator");
  user("parent","Родитель","parent");
  for (const t of SEED_TASKS) {
    const id = api.one("SELECT id FROM users WHERE name=?", t.cust)?.id || user(crypto.randomUUID(),t.cust,"customer");
    api.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",id,t.title,t.desc,t.cat,t.price,t.days,now-t.ago*60000);
  }
  return api;
}

if (import.meta.main) {
  const api=await fixture();
  const route=async (path:string, token="", body?:unknown, expected=200) => {
    const res=await api.fetch(new Request("http://localhost/api"+path, {
      method: body ? "POST":"GET",headers:{Authorization:"Bearer "+token},
      body:body ? JSON.stringify(body):undefined,
    }));
    const data:any=await res.json();
    if(res.status===500) console.error(api.q("SELECT msg FROM errlog"));
    assert.equal(res.status,expected,path+" "+JSON.stringify(data).slice(0,200));
    return data;
  };
  const login=async (role:string)=>(await route("/auth/demo","",{role})).token;
  const teen=await login("teen14"), other=await login("teen16"), school=await login("customer"), mod=await login("moderator");
  api.run("UPDATE users SET status='hidden' WHERE id>6");
  const guest=await route("/public/tasks");
  assert(guest.tasks.length>0 && guest.tasks.length<SEED_TASKS.length);
  assert.equal(guest.stats.open,guest.tasks.length);
  assert.equal(guest.stats.avg,Math.round(guest.tasks.reduce((s:number,t:any)=>s+t.price,0)/guest.tasks.length));
  const task=guest.tasks[0].id, url="/tasks/"+task;
  await route("/mod/users/2/verify",teen,{verified:true},403);
  await route("/mod/users/2/verify",mod,{verified:true});
  assert.equal((await route(url,teen)).task.reputation.verified,true);
  const {chatId}=await route(url+"/respond",teen,{question:true,text:"В каком формате нужен результат?"});
  assert.equal((await route(url,teen)).task.responses,0);
  assert.equal((await route(url,teen)).inquiry,true);
  for(let i=0;i<2;++i)assert.equal((await route(url+"/respond",teen,{text:"Сделаю к пятнице"})).chatId,chatId);
  assert.equal((await route(url,teen)).task.responses,1);
  api.run("INSERT INTO deals(id,chat_id,task_id,customer_id,teen_id,stage,delivery_note) VALUES(1,?,?,2,1,'held','private')",chatId,task);
  const review={score:5,note:feedback[0]};
  await route("/deals/1/review",teen,review,400);
  api.run("UPDATE deals SET stage='paid'");
  await route("/deals/1/review",other,review,404);
  await route("/deals/1/review",teen,{score:6,note:feedback[0]},400);
  await route("/deals/1/review",teen,{score:5,note:"custom text"},400);
  await route("/deals/1/review",teen,review);
  await route("/deals/1/review",teen,review,409);
  await route("/deals/1/review",school,review);
  assert.equal((await route(url,teen)).task.rating,5);
  assert.equal((await route("/me",teen)).reputation.rating,5);
  assert.deepEqual((await route("/deals/1",teen)).deal.review,review);
  await route("/deals/1/portfolio",school,{visible:true},403);
  await route("/deals/1/portfolio",teen,{visible:true});
  const profile=async ()=>(await route("/chats/"+chatId,school)).other.reputation;
  assert.deepEqual((await profile()).portfolio,[{title:guest.tasks[0].title,cat:guest.tasks[0].cat}]);
  await route("/deals/1/portfolio",teen,{visible:false});
  assert.deepEqual((await profile()).portfolio,[]);
  const pub=(await route("/public"+url)).task;
  for(const key of ["customerAvatar","customerId","reputation","verified","rating"]) assert(!(key in pub));
  console.log("OK — visible totals, moderation, questions, reviews, portfolio and privacy");
}
