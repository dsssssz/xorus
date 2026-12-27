import assert from "node:assert/strict";
import {createHash,pbkdf2Sync} from "node:crypto";
import {fixture,moderatorSession} from "./test-feed";
import worker from "../worker/src/index";
import {totp} from "../worker/src/totp";

const db=await fixture(false);
async function request(path:string,status=200,token="",body?:object,ip="local"){
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",body:JSON.stringify(body),
    headers:{Authorization:"Bearer "+token,"CF-Connecting-IP":ip}
  }));
  const data=await res.json() as any;
  assert.equal(res.status,status,path+" "+JSON.stringify(data).slice(0,200));
  return data;
}
const credentials={login:"director",password:"long-secret"};
const login=(status=200,fields={},ip="local")=>request("/auth/owner-login",status,"",{...credentials,...fields},ip);
const missing=await login(503);
assert.equal(missing.error,"Вход владельца не настроен на сервере");
const edge=await worker.fetch(new Request("http://localhost/api/auth/owner-login",{method:"POST",body:"{}"}),
  {...db.env,DB:{idFromName:()=>"local",get:()=>db}});
assert.equal(edge.status,503);
assert.deepEqual(await edge.json(),missing);
const salt="тест-42";
Object.assign(db.env,{XORUS_OWNER_LOGIN:credentials.login,XORUS_OWNER_ID:"4",
  XORUS_OWNER_PASSWORD_HASH:"pbkdf2$"+salt+"$"+pbkdf2Sync(credentials.password,salt,100000,32,"sha256").toString("hex")});
db.run("UPDATE users SET demo=0 WHERE id IN (1,2,4,5)");
for(let i=0;i<5;i++) await login(401,{password:"wrong"},"blocked");
await login(429,{},"blocked");
await login(401,{login:"wrong"},"another");
const first=await login();
db.env.XORUS_OWNER_PASSWORD_HASH="sha256$"+salt+"$"+createHash("sha256").update(salt+":"+credentials.password).digest("hex");
const second=await login();
for(const result of [first,second]){
  assert.equal(result.user.id,4);
  assert.equal(db.one("SELECT mod_verified FROM sessions WHERE token=? AND confirmed=1 AND mfa=1",result.token).mod_verified,1);
}
assert.equal(db.one("SELECT count(*) n FROM case_log WHERE action='owner_login' AND actor_id=4").n,2);
assert.equal(db.one("SELECT count(*) n FROM ops_events WHERE event='owner_login' AND level='info'").n,2);
const {secret}=await request("/mod/2fa/setup",200,first.token,{});
const {recoveryCodes}=await request("/mod/2fa/confirm",200,first.token,{code:await totp(secret)});
assert.deepEqual(await login(),{ok:false,needsTotp:true});
await login(401,{totpCode:"invalid"});
const {token}=await login(200,{totpCode:await totp(secret)});
assert.ok(token);
assert.ok((await login(200,{totpCode:recoveryCodes[0]},"recovery")).token);
await login(401,{totpCode:recoveryCodes[0]},"recovery");
for(let i=0;i<4;i++) await login(i===3?429:401,{totpCode:"bad"},"lockout");
await login(429,{totpCode:await totp(secret)},"different-ip");
const overview="/mod/owner/overview";
await request(overview,403);
for(const id of [1,2]) await request(overview,403,db.startSession(new Request("http://localhost"),id,60000));
const staff=moderatorSession(db,"moder2");
for(const role of ["support","arbiter"]){
  db.run("UPDATE users SET mod_role=? WHERE id=5",role);
  await request(overview,403,staff);
}
const now=Date.now();
const task=db.run("INSERT INTO tasks(customer_id,title,created_at) VALUES(2,'Видео',?)",now-600000);
db.run("INSERT INTO chats(task_id,teen_id,customer_id,inquiry,created_at) VALUES(?,1,2,0,?)",task,now);
for(const stage of ["paid","held","refunded","dispute"]){
  const id=db.run("INSERT INTO deals(task_id,customer_id,teen_id,stage,amount,fee,created_at) VALUES(?,2,1,?,1000,50,?)",task,stage,now);
  db.ledgerAdd(2,id,"hold",-1050,"Оплата",stage==="dispute");
  if(stage==="paid") db.ledgerAdd(-1,id,"fee",50,"Комиссия",false);
  if(stage==="refunded"){
    db.ledgerAdd(2,id,"refund",1050,"Возврат",false);
    db.run("INSERT INTO payment_ops(idempotency_key,kind,user_id,deal_id,amount,status,created_at,updated_at) VALUES('r','refund',2,?,1050,'succeeded',?,?)",id,now,now);
  }
}
db.ledgerAdd(-1,null,"withdraw_fee",30,"Вывод",false);
db.ledgerAdd(-1,null,"fee",999,"Тест",true);
for(const status of ["pending","succeeded"]){
  db.run("INSERT INTO payment_ops(idempotency_key,kind,user_id,amount,status,created_at,updated_at) VALUES(?,'payout',1,970,?,?,?)",status,status,now,now);
}
for(const days of [7,14,30,99]){
  const {money:m,deals:d,users:u,control:c}=await request(overview+"?days="+days,200,token);
  assert.equal(m.dailySeries.length,days===99?14:days);
  assert.equal(m.gmvTotal,3000);
  assert.equal(m.gmv24h,3000);
  assert.equal(m.inEscrowNow,1050);
  assert.equal(m.recommendedReserve,105);
  assert.equal(m.platformRevenueTotal,80);
  assert.equal(m.refundsTotal,1050);
  assert.equal(m.dailySeries.at(-1).revenue,80);
  assert.equal(m.dailySeries.at(-1).deals,3);
  assert.equal(m.transactions.length,9);
  assert.equal(m.payoutsTotal,970);
  assert.equal(m.payoutsPendingCount,1);
  assert.equal(m.payoutsPendingAmount,970);
  assert.ok(m.transactions.every((t:any)=>!t.isTest));
  assert.equal(d.funnel.completed,1);
  assert.equal(d.funnel.activeInWork,1);
  assert.equal(d.pilotMetrics.completionRatePct,50);
  assert.equal(d.pilotMetrics.avgFirstResponseMin,10);
  assert.equal(u.recentUsers.length,4);
  assert.equal(u.total,4);
  assert.ok(c.totpEnabled && c.recentEvents.ops.length && c.recentEvents.cases.length);
}
db.env.DEMO_LOGIN="1";
await login(401,{login:"owner",password:"xorus-owner-demo"},"demo");
delete db.env.XORUS_OWNER_LOGIN;
delete db.env.XORUS_OWNER_PASSWORD_HASH;
delete db.env.XORUS_OWNER_ID;
db.run("DELETE FROM users WHERE role='moderator'");
const demo=await login(200,{login:"owner",password:"xorus-owner-demo"},"demo");
assert.equal((await request(overview,200,demo.token)).money.dailySeries.length,14);
console.log("Кабинет владельца · OK");
