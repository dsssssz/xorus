// Disposable SQLite only. No external notifications or real accounts.
import {moderatorSession,fixture} from "./test-feed";
import {validEndpoint} from "../worker/src/live";
import {listingWarning} from "../shared/listing";
import assert from "node:assert/strict";
const api=await fixture();
async function route(path:string,token="",body?:unknown,status=200){
  const res=await api.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)
  }));
  const data:any=await res.json();
  if(res.status===500)console.error(api.q("SELECT msg FROM errlog"));
  assert.equal(res.status,status,path+" "+JSON.stringify(data).slice(0,200));
  return data;
}
for (const role of ["moderator", "moderator2"]) await route("/auth/demo", "", {role}, 403);
const login=async(role:string)=>(await route("/auth/demo","",{role})).token;
const teen=await login("teen14"),school=await login("customer"),mod=moderatorSession(api),parent=await login("parent");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)",Date.now());
const item={title:"Подготовить афишу",desc:"Подготовить два варианта для конкурса",price:1700,days:3,cat:"Превью и дизайн"};
assert(!validEndpoint("https://example.test/notify"));
assert(validEndpoint("https://web.push.apple.com/example"));
assert(!validEndpoint("https://web.push.apple.com.invalid/example"));
for(const x of ["Аренда аккаунта","Заплати за доступ к работе","Пришли свой пароль"])assert(listingWarning(x),x);
assert(!listingWarning("Дизайн страницы регистрации"));
assert((await route("/tasks/check",school,{...item,desc:"Сначала заплати за доступ к заказам"})).blocked);
await route("/profile/cover",teen,{cover:"orbit"});
assert.equal((await route("/me?visible=1",teen)).reputation.cover,"orbit");
await route("/mod/dashboard",teen,undefined,403);
const d=await route("/mod/dashboard",mod);
assert(!d.editable&&d.online===1);
const config={...d.platform,fee:8,withdraw:0,cats:["Рисование","Дизайн"],notice:"Добро пожаловать!"};
await route("/mod/platform",mod,config,403);
await route("/mod/quarantine",mod,{},403);
// Simulate completed second factor on this isolated session.
api.env.XORUS_OWNER_ID=String(api.one("SELECT user_id FROM sessions WHERE token=?",mod).user_id);
api.run("UPDATE sessions SET confirmed=1 WHERE token=?",mod);
await route("/mod/platform",mod,{...config,fee:-1},400);
await route("/mod/platform",mod,{...config,withdraw:3},400);
const next=await route("/mod/platform",mod,config);
await route("/mod/platform",mod,config,409);
assert.equal((await route("/public/tasks")).platform.notice,config.notice);
const {id}=await route("/tasks",school,{...item,cat:"Рисование"});
const respond="/tasks/"+id+"/respond";
const limits={teenId:1,orders:false,photos:false};
await route("/parent/limits",parent,{...limits,teenId:3},403);
assert.equal((await route("/parent/limits",parent,limits)).teens[0].limits.photos,false);
assert.equal((await route("/me",teen)).limits.no_photos,1);
await route(respond,teen,{text:"Сделаю в срок"},403);
await route("/parent/limits",parent,{...limits,orders:true,photos:true});
const {chatId}=await route(respond,teen,{text:"Сделаю в срок"});
const chat="/chats/"+chatId;
const offer={amount:1500,days:2,doneText:"Два макета"};
await route(chat+"/offers",school,offer,409);
const {offerId}=await route(chat+"/offers",school,{...offer,feePercent:8});
await route("/mod/platform",mod,{...next,fee:5});
const {dealId}=await route("/offers/"+offerId+"/accept",teen,{});
const deal="/deals/"+dealId;
assert.equal((await route(deal,school)).deal.fee,120);
api.ledgerAdd(2,null,"topup",30000,"Тест");
await route(deal+"/pay",school,{});
await route("/blocks",teen,{chatId,block:true});
assert((await route(chat,teen)).blockedByMe);
assert((await route(chat,school)).blocked);
assert.equal((await route("/blocks",teen)).people.length,1);
for(const who of [school,teen])await route(chat+"/messages",who,{text:"Проверка"},423);
await route(deal+"/dispute",school,{reason:"Не можем продолжить"});
assert.equal((await route(deal,school)).deal.stage,"dispute");
await route("/blocks",teen,{chatId,block:false});
assert(!(await route(chat,school)).blocked);
const caseId=api.run("INSERT INTO cases(type,adult_id,level,created_at) VALUES('manual',2,'normal',?)",Date.now());
const hold={caseId,hours:1,reason:"Ручная проверка"};
await route("/mod/quarantine",mod,hold);
assert((await route("/me",school)).until>Date.now());
await route("/tasks",school,item,423);
await route("/mod/quarantine",mod,{...hold,hours:0});
assert.equal((await route("/me",school)).until,0);
console.log("OK — blocks, disputes, settings, fee lock, family, quarantine, dashboard, scam filters");

// Exercise Web Push with a mock provider. No request leaves this process.
const {Live}=await import("../worker/src/live");
const storage=new Map<string,any>();
let sent:RequestInit|undefined;
let pending:Promise<unknown>|undefined;
const live=new Live({
  storage:{get:async k=>storage.get(k),put:async(k,v)=>{storage.set(k,v);}},
  getWebSockets:()=>[],acceptWebSocket:()=>{},waitUntil:p=>{pending=p;}
},api.sql);
const key=await live.publicKey();
assert.equal(key.length,87);
assert.equal(key,await live.publicKey());
const endpoint="https://web.push.apple.com/example";
api.run("UPDATE sessions SET push_url=?,live_id='test' WHERE token=?",endpoint,teen);
const originalFetch=globalThis.fetch;
try{
  globalThis.fetch=async (url,init)=>{
    assert.equal(url,endpoint);
    sent=init;
    return new Response(null,{status:410});
  };
  live.emit(1,true);
  await pending;
}finally{globalThis.fetch=originalFetch;}
assert.equal(sent?.method,"POST");
assert.equal(sent?.body,"");
const headers=new Headers(sent?.headers);
assert(headers.get("authorization")?.endsWith("k="+key));
assert.equal(api.one("SELECT push_url FROM sessions WHERE token=?",teen).push_url,null);

const {runInNewContext}=await import("node:vm");
const listeners:Record<string,Function>={};
let lock:any;
runInNewContext(await Bun.file("web/sw.js").text(),{self:{
  addEventListener:(name:string,handler:Function)=>{listeners[name]=handler;},
  registration:{showNotification:(title:string,data:any)=>{lock={title,...data};}}
}});
listeners.push({waitUntil:()=>{},data:{text:()=>"do not show user data"}});
assert.equal(lock.title,"XORUS");
assert.equal(lock.body,"Есть новые события. Открой приложение, чтобы посмотреть.");
console.log("OK — empty push body, VAPID, expired subscription and lock screen");
