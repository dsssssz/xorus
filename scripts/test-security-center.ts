import assert from "node:assert/strict";
import {fixture,moderatorSession} from "./test-feed";
import {earlyWorkRequest} from "../shared/safety";

const db=await fixture(false);
const phone="Mozilla/5.0 (iPhone) Safari/605.1";
async function route(path:string,token="",body?:object,status=200,agent=phone){
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"User-Agent":agent},
    body:body?JSON.stringify(body):undefined
  }));
  const result:any=await res.json();
  assert.equal(res.status,status,path+" "+(result.error??""));
  return result;
}
const credentials={login:"fixture-user",password:"local-only-test"};
const {token,user}=await route("/auth/register","",{...credentials,name:"Профиль",role:"customer",terms:true});
const second=await route("/auth/login","",credentials,200,"Mozilla/5.0 (Windows) Chrome/120");
const history=await route("/security",token);
assert.equal(history.sessions.length,2);
assert.equal(history.sessions[0].current,1);
assert.equal(history.sessions[0].device,"Safari · iPhone");
assert.equal(history.history[0].device,"Chrome · Windows");
assert(!JSON.stringify(history).includes(token));
assert(!JSON.stringify(history).includes(second.token));
const admin=moderatorSession(db);
const otherId=history.sessions[1].id;
await route("/security/revoke",admin,{id:otherId},404);
await route("/security/revoke",token,{id:history.sessions[0].id},404);
await route("/security/revoke",token,{id:otherId});
await route("/me",second.token,undefined,401);
assert.equal((await route("/security",token)).sessions.length,1);
for(let n=0;n<3;n++)await route("/auth/login","",{...credentials,password:"wrong"},400);
const notices=db.q("SELECT text FROM notifications WHERE user_id=?",user.id);
assert(notices.some(n=>n.text.includes("Новый вход")));
assert(notices.some(n=>n.text.includes("Три неудачные")));
await route("/tg/unlink",token,{},403);
await route("/security/freeze",token,{password:"wrong"},403);
const {until}=await route("/security/freeze",token,{password:credentials.password});
assert(until>Date.now()+23*3600000);
await route("/me",token,undefined,401);
await route("/auth/login","",credentials,423);
db.run("UPDATE users SET locked_until=? WHERE id=?",Date.now()-1,user.id);
const fresh=await route("/auth/login","",credentials);
assert((await route("/security",fresh.token)).history.some((x:any)=>x.event==="freeze"));
await route("/mod/release",fresh.token,undefined,403);
await route("/mod/release",admin,undefined,403);
db.run("UPDATE sessions SET confirmed=1 WHERE token=?",admin);
await route("/mod/release",admin,undefined,403);
db.env.XORUS_OWNER_ID=String(db.one("SELECT user_id FROM sessions WHERE token=?",admin).user_id);
db.storage.get=async()=>null;
const state=await route("/mod/release",admin);
assert.equal(state.checks,null);
assert.equal(state.backup,null);
assert.equal(state.rules,true);
assert(earlyWorkRequest("Приступай к работе, я оплачу потом"));
assert(earlyWorkRequest("Сначала сделай сайт, деньги потом"));
assert(!earlyWorkRequest("Не начинай работу до оплаты"));
assert(!earlyWorkRequest("Сколько времени займёт монтаж?"));


const demo=await fixture();
const signIn=await demo.fetch(new Request("http://localhost/api/auth/demo",{
  method:"POST",body:JSON.stringify({role:"teen14"})
}));
const guest:any=await signIn.json();
assert(guest.token);
for(const path of ["security","security/revoke","security/freeze"]){
  const res=await demo.fetch(new Request("http://localhost/api/"+path,{
    method:path==="security"?"GET":"POST",headers:{Authorization:"Bearer "+guest.token}
  }));
  assert.equal(res.status,403);
}
assert.equal(demo.q("SELECT * FROM security_events").length,0);

// Capture only the test transport. No bot credentials, traffic or fixed OTP.
let delivered="";
db.tgOn=()=>true;
db.tgRaw=async(_chat,text)=>{
  if(text.includes("Код для нового пароля"))delivered=text.match(/\d{6}/)?.[0]||"";
  return 200;
};
db.run("INSERT INTO tg_links(user_id,chat_id,linked_at) VALUES(?,?,?)",user.id,"local",Date.now());
assert((await route("/security",fresh.token)).recovery);
await route("/security/freeze",fresh.token,{password:credentials.password});
const reset=await route("/auth/reset/start","",{login:credentials.login});
assert(delivered && !reset.testCode);
const changed={login:credentials.login,password:"local-changed-password"};
await route("/auth/reset/finish","",{...changed,code:delivered});
const unlocked=await route("/auth/login","",changed);
assert((await route("/security",unlocked.token)).history.some((x:any)=>x.event==="reset"));
console.log("OK — sessions, alerts, emergency lock, owner controls, demo isolation, recovery, payment guidance");

// A v8 upgrade keeps existing demo sessions and consent intact.
const before=demo.q("SELECT id,consent FROM users ORDER BY id");
for(const stmt of [
  "ALTER TABLE schema_v11 RENAME TO schema_v8", "DROP TABLE IF EXISTS schema_v12",
  "DROP TABLE security_events","DROP INDEX session_revoke",
  "ALTER TABLE sessions DROP COLUMN revoke_id","ALTER TABLE sessions DROP COLUMN device",
  "ALTER TABLE users DROP COLUMN locked_until"
]) demo.sql.exec(stmt);
demo.initSchema();
demo.initSchema();
assert.deepEqual(demo.q("SELECT id,consent FROM users ORDER BY id"),before);
const existing=await demo.fetch(new Request("http://localhost/api/me",{headers:{Authorization:"Bearer "+guest.token}}));
assert.equal(existing.status,200);
console.log("OK — v8 upgrade retained demo session and consent");
