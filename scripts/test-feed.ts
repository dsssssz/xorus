// bun scripts/test-feed.ts - run the real Worker routes against disposable SQLite.
import { Database } from "bun:sqlite";
import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import assert from "node:assert/strict";
import { XorusDB } from "../worker/src/index";
import { SEED_TASKS } from "../worker/src/seed-tasks";
import { feedback } from "../shared/reviews";

// Synthetic rules for isolated tests. Never load the private deployment rules.
export const testRules={
  contact:["@example"],link:["https?://[^\\s]+"],critical:["dangerfixture"],
  selfharm:["helpfixture"],offplatform:["outsidefixture"],grooming:["pressurefixture"],
  task:[{re:"blockedfixture",reason:"Задача отклонена"}]
};

export async function fixture(demo=true, productionAccess=false) {
  // Bun lacks the Workers extension to SubtleCrypto.
  Object.assign(crypto.subtle, {timingSafeEqual});
  const db = new Database(":memory:");
  const storage = {
    sql: {exec(sql:string, ...args:any[]) {
      const rows = db.query(sql).all(...args);
      return {toArray: () => rows};
    }},
    transactionSync: (fn:()=>unknown) => db.transaction(fn)(),
    getAlarm: async () => 1,
  };
  class FixtureDB extends XorusDB { override get strictAccess(){return this.env.XORUS_PILOT==="1"} }
  const DB=productionAccess?XorusDB:FixtureDB;
  const api = new DB({storage, blockConcurrencyWhile:(fn:()=>unknown) => fn()},
    {PRIV:{get:async(key:string)=>key==="kupol-rules"?JSON.stringify(testRules):null},DB:{}, DEMO_LOGIN:demo?"1":"0"});
  await api.ready;
  api.migrate();
  const now=Date.now();
  function user(login:string,name:string,role:string) {
    return api.run("INSERT INTO users(login,name,role,consent,demo,created_at) VALUES(?,?,?,1,1,?)",login,name,role,now);
  }
  user("dasha","Даша","teen");
  user("school","Канал «Трек и газ»","customer");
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
  // Simulate an existing v1 database with users and tasks.
  for (const stmt of [
    "ALTER TABLE schema_v11 RENAME TO schema_v1", "DROP TABLE IF EXISTS schema_v12", "DROP INDEX session_activity", "ALTER TABLE sessions DROP COLUMN active_at",
    "ALTER TABLE users DROP COLUMN last_logout", "DROP TABLE reviews", "DROP TABLE showcase",
    "ALTER TABLE users DROP COLUMN verified_by", "ALTER TABLE users DROP COLUMN card_skin", "DROP INDEX real_release_by_user", "ALTER TABLE chats DROP COLUMN inquiry",
    "DROP TABLE services","DROP TABLE profile_style","DROP TABLE favorite_people","DROP TABLE service_orders",
    "DROP TABLE reactions","DROP TABLE my_reports","DROP INDEX task_open_catalog","ALTER TABLE tasks DROP COLUMN private_teen",
    "ALTER TABLE chats DROP COLUMN bid_price","ALTER TABLE chats DROP COLUMN bid_days","ALTER TABLE messages DROP COLUMN reply_id",
  ]) api.sql.exec(stmt);
  api.initSchema();
  api.initSchema();
  assert(api.one("SELECT 1 FROM sqlite_master WHERE name='recipient_reviews'"));
  assert(api.one("SELECT 1 FROM sqlite_master WHERE name='schema_v11'"));
  const route=async (path:string, token="", body?:unknown, expected=200) => {
    const res=await api.fetch(new Request("http://localhost/api"+path, {
      method: body ? "POST":"GET",headers:{Authorization:"Bearer "+token},
      body:body ? JSON.stringify(body):undefined,
    }));
    const data:any=await res.json();
    if(res.status>=500) console.error(api.q("SELECT msg FROM errlog"));
    assert.equal(res.status,expected,path+" "+JSON.stringify(data).slice(0,200));
    return data;
  };
  const publicId = api.run("INSERT INTO users(name,about,login,role) VALUES(?,?,?,?)", "<Test>", '"><script>','private@example.org','customer');
  api.run("INSERT INTO portfolio_items(user_id,title,deal_id,client_consent) VALUES(?,?,1,0)",publicId,"Private work");
  api.run("INSERT INTO portfolio_items(user_id,title,file_id) VALUES(?,?,123)",publicId,"Public work");
  api.run("INSERT INTO reviews(deal_id,author,recipient,score,note,created_at) VALUES(42,1,?,5,?,123)",publicId,feedback[0]);
  const publicPath = "/public/users/" + publicId;
  const preview = () => api.fetch(new Request("http://localhost/u/"+publicId));
  assert.deepEqual(await route(publicPath), {
    id:publicId, name:"<Test>", bio:'"><script>', verified:false, badges:[], cardTier:"Obsidian",
    rating:5, completedDeals:0, repeatDealsCount:0, reviewsCount:1,
    portfolio:[{title:"Public work",description:""}],
    reviews:[{name:"Даша",rating:5,comment:feedback[0],date:123}]
  });
  const html = await (await preview()).text();
  assert(html.includes("&lt;Test&gt;") && html.includes("&lt;script&gt;") && html.includes("#/u/"+publicId));
  assert(!html.includes("<script>") && !html.includes("private@example.org"));
  for (const status of ["banned","deleted"]) {
    api.run("UPDATE users SET status=? WHERE id=?",status,publicId);
    await route(publicPath,"",undefined,404);
    assert.equal((await preview()).status,404);
  }
  api.run("DELETE FROM reviews WHERE recipient=?",publicId);
  api.run("DELETE FROM portfolio_items WHERE user_id=?",publicId);
  api.run("DELETE FROM users WHERE id=?",publicId);
  await route(publicPath,"",undefined,404);
  for (const role of ["moderator", "moderator2"]) await route("/auth/demo", "", {role}, 403);
  const login=async (role:string)=>(await route("/auth/demo","",{role})).token;
  const teen=await login("teen14"), other=await login("teen16"), school=await login("customer"), mod=moderatorSession(api);
  api.run("UPDATE users SET status='hidden' WHERE id>6");
  assert.equal((await route("/health")).registrationOpen,true);
  const account = {role:"customer",name:"Студия",login:"studio",password:"demo-signup",terms:true};
  const signup = (fields:object, status=200) => route("/auth/register","",{...account,...fields},status);
  await signup({role:"moderator"},400);
  await signup({terms:false},400);
  const customer = await signup({});
  const newProfile = await route("/me",customer.token);
  assert.equal(newProfile.user.role,"customer");
  assert.equal(newProfile.hasActivity,false);
  assert.equal(newProfile.hasBio,false);
  await signup({},400);
  assert.equal((await route("/auth/login","",{login:account.login,password:account.password})).user.id,customer.user.id);
  const credentials = api.one("SELECT pw_hash,pw_salt FROM users WHERE id=?",customer.user.id);
  const salt = Buffer.from(credentials.pw_salt, "base64");
  const derived = (iterations:number) => pbkdf2Sync(account.password, salt, iterations, 32, "sha256").toString("base64");
  assert.equal(credentials.pw_hash, "pbkdf2:100000:" + derived(100000));
  api.run("UPDATE users SET pw_hash=? WHERE id=?",derived(20000),customer.user.id);
  await route("/auth/login","",{login:account.login,password:"incorrect"},400);
  await route("/auth/login","",{login:account.login,password:account.password});
  await route("/me/password", customer.token, {old:account.password,password:"updated-password"});
  await route("/auth/login","",{login:account.login,password:"updated-password"});
  const junior={role:"teen",login:"junior",ageBand:"under18"};
  const performer = await signup(junior);
  assert.equal(performer.user.role,"teen");
  assert.equal(performer.user.ageBand,"under18");
  assert.equal(api.one("SELECT consent FROM users WHERE id=?",performer.user.id).consent,0);
  const adultExec = await signup({role:"teen",login:"adultexec",ageBand:"18+"});
  assert.equal(adultExec.user.role,"teen");
  assert.equal(adultExec.user.ageBand,"18+");
  assert.equal(api.one("SELECT consent FROM users WHERE id=?",adultExec.user.id).consent,1);
  await signup({role:"teen",login:"badage",ageBand:"invalid"},400);
  await route("/tasks",customer.token,{title:"Слишком дёшево",desc:"Проверка минимального бюджета задачи",cat:"Монтаж",price:499,days:1},400);
  const guest=await route("/public/tasks");
  assert(guest.tasks.length>0 && guest.tasks.length<SEED_TASKS.length);
  assert.equal(guest.stats.open,guest.tasks.length);
  assert.equal(guest.stats.avg,Math.round(guest.tasks.reduce((s:number,t:any)=>s+t.price,0)/guest.tasks.length));
  const task=guest.tasks[0].id, url="/tasks/"+task;
  // Visibility is reported by the authenticated customer. Guest reads must never refresh it.
  const status = async () => (await route("/public" + url)).task.customerPresence;
  await route("/me?visible=1",teen);
  await route("/me",school);
  assert.equal(await status(),null);
  await route("/me?visible=1",school);
  assert.deepEqual(await status(),{online:true});
  assert.deepEqual((await route(url,teen)).task.customerPresence,{online:true});
  assert.deepEqual((await route("/public/tasks")).tasks[0].customerPresence,{online:true});
  assert.equal(api.one("SELECT active_at FROM sessions WHERE token=?",teen).active_at,null);
  api.run("UPDATE sessions SET active_at=? WHERE token=?",Date.now()-16*60000,school);
  assert.deepEqual(await status(),{online:false,minutes:15});
  await route("/me?visible=1",school);
  const second=await login("customer");
  await route("/me?visible=1",second);
  await route("/auth/logout",second,{});
  assert.deepEqual(await status(),{online:true});
  api.run("UPDATE sessions SET active_at=? WHERE token=?",Date.now()-120000,school);
  assert.deepEqual(await status(),{online:false,minutes:0});
  api.run("UPDATE users SET status='review' WHERE id=2");
  assert.equal((await route(url,teen)).task.customerPresence,null);
  api.run("UPDATE users SET status='active' WHERE id=2");
  await route("/mod/users/2/verify",teen,{verified:true},403);
  await route("/mod/users/2/verify",mod,{verified:true});
  await route("/mod/users/2/verify",mod,{verified:true});
  assert.equal(api.one("SELECT COUNT(*) AS n FROM case_log WHERE action='verify_customer'").n,1);
  assert.equal((await route(url,teen)).task.reputation.verified,true);
  for (const text of ["\u200b","а".repeat(501),{}])
    await route(url+"/respond",teen,{question:true,text},400);
  assert.equal(api.one("SELECT COUNT(*) AS n FROM chats").n,0);
  const {chatId}=await route(url+"/respond",teen,{question:true,text:"В каком формате нужен результат?"});
  assert.equal((await route(url,teen)).task.responses,0);
  assert.equal((await route(url,teen)).inquiry,true);
  api.run("UPDATE tasks SET status='closed' WHERE id=?",task);
  assert.equal((await route(url,teen)).chatId,chatId);
  await route(url,other,undefined,404);
  api.run("UPDATE tasks SET status='open' WHERE id=?",task);
  for(let i=0;i<2;++i)assert.equal((await route(url+"/respond",teen,{text:"Сделаю к пятнице"})).chatId,chatId);
  assert.equal((await route(url,teen)).task.responses,1);
  assert.equal((await route("/me",teen)).hasActivity,true);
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
  await route("/deals/1/portfolio",other,{visible:false},404);
  api.run("UPDATE chats SET restricted=1 WHERE id=?",chatId);
  const restricted=await route("/chats/"+chatId,school);
  assert(restricted.restricted && !("status" in restricted.other) && !("reputation" in restricted.other));
  await route("/deals/1/portfolio",teen,{visible:true},423);
  await route("/deals/1/review",school,review,423);
  await route("/deals/1/portfolio",teen,{visible:false});
  api.run("UPDATE chats SET restricted=0 WHERE id=?",chatId);
  for (const status of ["review","banned"]) {
    api.run("UPDATE users SET status=? WHERE id=1",status);
    const participant=(await route("/chats/"+chatId,school)).other;
    assert.equal(participant.status,"active");
    assert(!("reputation" in participant));
  }
  api.run("UPDATE users SET status='active' WHERE id=1");
  assert.deepEqual((await profile()).portfolio,[]);
  const pub=(await route("/public"+url)).task;
  for(const key of ["customerAvatar","customerId","reputation","verified","rating"]) assert(!(key in pub));
  console.log("OK — visible totals, presence, moderation, questions, reviews, portfolio and privacy");
}

export function moderatorSession(api: XorusDB, login: "moder" | "moder2" = "moder") {
  const token = randomBytes(24).toString("hex");
  const user = api.one("SELECT id FROM users WHERE login=? AND role='moderator'", login);
  const now = Date.now();
  api.run("INSERT INTO sessions(token,user_id,created_at,expires_at,mfa) VALUES(?,?,?,?,1)", token, user.id, now, now + 3600000);
  return token;
}
