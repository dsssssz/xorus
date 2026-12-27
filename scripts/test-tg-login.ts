import assert from "node:assert/strict";
import {fixture} from "./test-feed";

const db=await fixture(false);
const send = db.tgRaw;
let message="", mode="";
db.tgRaw=async (_chat:string,text:string,_button:unknown,format:string)=>{
  message=text; mode=format;
  return 200;
};
async function request(path:string,body?:object,token="",expected=200) {
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token},body:body?JSON.stringify(body):undefined
  }));
  const data=await res.json();
  assert.equal(res.status,expected,path+" "+data.error);
  return data;
}
await request("/auth/tg/start",{},"",503);
Object.assign(db.env,{XORUS_TG_TOKEN:"local",XORUS_TG_SECRET:"local"});
async function issue(id=98765){
  const ch=await request("/auth/tg/start",{});
  assert.deepEqual(Object.keys(ch).sort(),["expiresAt","token","url"]);
  assert.equal(ch.url,"https://t.me/xoruswork_bot?start=login_"+ch.token);
  assert(ch.token.length+6<=64);
  const token=ch.token;
  assert.equal((await request("/auth/tg/status",{token})).ready,false);
  const update={message:{from:{id,first_name:"Алиса"},chat:{type:"private",id},text:"/start login_"+token}};
  const webhook=(headers:Record<string,string>)=>db.fetch(new Request("http://localhost/api/tg/webhook",{
    method:"POST", headers, body:JSON.stringify(update)
  }));
  message=mode="";
  assert.equal((await webhook({})).status,404);
  assert.equal(message,"");
  const response=await webhook({"X-Telegram-Bot-Api-Secret-Token":"local"});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true});
  assert.equal(mode,"HTML");
  const code=message.match(/<code>(\d{6})<\/code>/)![1];
  assert.equal((await request("/auth/tg/status",{token})).ready,true);
  assert.notEqual(db.one("SELECT digest FROM tg_auth WHERE token=?",token).digest,code);
  await db.tgUpdate(update);
  assert.match(message,/устарела/);
  return {token,code};
}
const verify="/auth/tg/verify", complete="/auth/tg/complete", cloud="/auth/tg/cloud-password", profile="/profile/cloud-password";
const first=await issue();
const join=await request(verify,first);
assert(join.needOnboarding && join.suggestedName==="Алиса");
await request(verify,first,"",400);
const fields={onboardingToken:join.onboardingToken,role:"customer",ageBand:"14-17",name:"Алиса",terms:true};
await request(complete,{...fields,terms:false},"",400);
const {token,user}=await request(complete,fields);
assert.equal(user.ageBand,"under18");
assert.equal(user.consent,false);
assert.equal(db.balance(user.id),0);
await request(complete,fields,"",400);
await request("/wallet/topup",{amount:5000},token,403);
assert.equal(db.balance(user.id),0);
assert.equal((await request(verify,await issue())).user.id,user.id);
assert.equal((await request(profile,undefined,token)).enabled,false);
const password="abcdefg";
await request(profile+"/set",{password,hint:"буквы"},token);
await request(profile+"/set",{password},token,400);
await request(profile+"/disable",{currentPassword:"bad"},token,400);
const second=await request(verify,await issue());
assert(second.needCloudPassword && !second.token && second.hint==="буквы");
const challengeId=second.challengeId;
await request(cloud,{challengeId,password:"bad"},"",400);
assert.equal((await request(cloud,{challengeId,password})).user.id,user.id);
await request(cloud,{challengeId,password},"",400);
const locked=await request(verify,await issue());
for(let i=0;i<5;i++) await request(cloud,{challengeId:locked.challengeId,password:"bad"},"",400);
await request(cloud,{challengeId:locked.challengeId,password},"",400);
await request(profile+"/set",{currentPassword:password,password:"newpassword"},token);
await request(profile+"/disable",{currentPassword:"newpassword"},token);
const attempts=await issue();
for(let i=0;i<5;i++) await request(verify,{token:attempts.token,code:attempts.code==="111111"?"222222":"111111"},"",400);
await request(verify,attempts,"",400);
const old=await issue();
db.run("UPDATE tg_auth SET expires_at=1 WHERE token=?",old.token);
await request(verify,old,"",400);
await request("/tg/unlink",{},token);
assert.equal((await request("/tg/status",undefined,token)).linked,false);
const link=await request("/tg/link",{},token);
const payload=new URL(link.url).searchParams.get("start");
for (const id of [65432,98765]) {
  await db.tgUpdate({message:{chat:{type:"private",id},from:{id},text:"/start "+payload}});
  assert.equal((await request("/tg/status",undefined,token)).linked,false);
}
const newLink=await request("/tg/link",{},token);
await db.tgUpdate({message:{chat:{type:"private",id:98765},from:{id:98765},text:"/start "+new URL(newLink.url).searchParams.get("start")}});
assert.equal((await request("/tg/status",undefined,token)).linked,true);
await request("/tg/unlink",{},token);
assert.equal((await request(verify,await issue())).user.id,user.id);
for(const status of ["deleted","banned","active"]){
  db.run("UPDATE users SET status=?,locked_until=? WHERE id=?",status,status==="active"?Date.now()+60000:0,user.id);
  await request(verify,await issue(),"",403);
}
const legacy=await request("/auth/register",{login:"legacy",password:"legacy-password",name:"Борис",terms:true,role:"teen",ageBand:"18+"});
db.run("INSERT INTO tg_links(user_id,chat_id,linked_at) VALUES(?,?,?)",legacy.user.id,"12345",Date.now());
const race=await issue(12345);
const results=await Promise.all([1,2].map(()=>db.fetch(new Request("http://localhost/api"+verify,{method:"POST",body:JSON.stringify(race)}))));
assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
assert.equal((await results.find(r=>r.ok)!.json()).user.id,legacy.user.id);
db.run("INSERT INTO tg_links(user_id,chat_id,linked_at) VALUES(4,'12346',?)",Date.now());
await request(verify,await issue(12346),"",400);
// Exercise the real status handling with a local fetch stub.
const failed = await request("/auth/tg/start",{});
const originalFetch = globalThis.fetch, warn = console.warn;
const warnings: unknown[][] = [];
try {
  globalThis.fetch = (async () => new Response(null,{status:503})) as typeof fetch;
  console.warn = (...args) => { warnings.push(args); };
  db.tgRaw = send;
  const response = await db.fetch(new Request("http://localhost/api/tg/webhook", {
    method:"POST", headers:{"X-Telegram-Bot-Api-Secret-Token":"local"},
    body:JSON.stringify({message:{chat:{type:"private",id:76543},from:{id:76543},text:"/start login_"+failed.token}})
  }));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true});
  assert.deepEqual(warnings,[["Telegram sendMessage failed",503]]);
} finally {
  globalThis.fetch = originalFetch;
  console.warn = warn;
}
console.log("OK — Telegram, onboarding, linked accounts, cloud password, attempts, expiry and blocked access");
