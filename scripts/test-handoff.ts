// bun scripts/test-handoff.ts - isolated SQLite with the production request handlers.
import {fixture} from "./test-feed";
import assert from "node:assert/strict";
const api=await fixture();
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
  const login=async (role:string)=>(await route("/auth/demo","",{role})).token;
  const teen=await login("teen14"), other=await login("teen16"), school=await login("customer");
const item={title:"Подготовить афишу",desc:"Подготовить два варианта для конкурса",price:1700,days:3,cat:"Превью и дизайн"};
const task=(await route("/tasks",school,item)).id;
const serviceId=(await route("/services",teen,item)).id;
await route("/me/mode",school,{mode:"teen"});
await route("/public/tasks/"+task);
assert((await route("/public/task-feed")).tasks.some((t:any)=>t.id===task));
await route("/tasks/"+task+"/respond",school,{text:"Сделаю"},403);
const bid=await route("/tasks/"+task+"/respond",other,{text:"Подготовлю в срок"});
assert.equal((await route("/chats/"+bid.chatId,other)).other.role,"customer");
await route("/tasks/"+task+"/candidates",school);
const {offerId}=await route("/chats/"+bid.chatId+"/offers",school,{amount:1300,days:2,doneText:"Два макета"});
const modes=await route("/me/mode",other,{mode:"customer"});
assert(modes.dualReputation.teen&&modes.dualReputation.customer);
const {dealId}=await route("/offers/"+offerId+"/accept",other,{});
api.ledgerAdd(2,null,"topup",3000,"Тест");
await route("/deals/"+dealId+"/pay",school,{});
await route("/deals/"+dealId+"/deliver",other,{note:"Готово, два варианта"});
await route("/deals/"+dealId+"/accept",school,{});
assert.equal(api.balance(3),1300);
assert.equal((await route("/deals/"+dealId,school)).deal.otherRole,"teen");
await route("/me/mode",teen,{mode:"customer"});
await route("/service-orders",teen,{serviceId},403);
await route("/me/mode",school,{mode:"customer"});
const order=await route("/service-orders",school,{serviceId});
await route("/service-orders/"+order.id+"/accept",teen,{});
api.run("UPDATE users SET age_band='under18',consent=0 WHERE id=1");
api.env.ISOLATED_TEST="1";
api.ledgerAdd(1,null,"topup",1000,"Тест");
for(const mode of ["customer","teen"]){
 await route("/me/mode",teen,{mode});
 await route("/wallet/withdraw",teen,{amount:500},403);
}
console.log("OK mode changes, self-order, self-response, consent");
const sync=await route("/me/sync",school,{expectedAt:0,favorites:[1],interests:["Монтаж"]});
await route("/me/sync",school,{expectedAt:sync.updatedAt,favorites:[]});
await route("/me/sync",school,{expectedAt:sync.updatedAt,favorites:[1]},409);
assert.deepEqual((await route("/me/sync",school)).favorites,[]);
assert.deepEqual((await route("/me/sync",other)).interests,[]);
api.run("DELETE FROM tasks");api.run("DELETE FROM services");
let n=0;
for(const size of [0,1,100,101,300,301,1000]){
 while(n<size){
   const name=++n===1?"Редкая афиша":"Задание "+n;
   api.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(2,?,'Тест','Монтаж',500,2,?)",name,n);
   api.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(3,?,'Тест','Монтаж',500,2,?)",name,n);
   api.run("INSERT INTO radar_companies(user_id,name,city,niche,created_at,updated_at) VALUES(2,?,'Омск','Кафе',?,?)",name,n,n);
 }
 for(const prefix of ["/public/tasks","/public/services","/public/task-feed"]){
   assert.equal((await route(prefix+"?page=1")).total,n);
   assert.equal((await route(prefix+"?q=редкая")).total,+!!n);
 }
 assert.equal((await route("/radar/companies?q=редкая",school)).companies.length,+!!n);
}
const first=await route("/radar/companies",school);
api.run("DELETE FROM radar_companies WHERE id=?",first.companies.at(-1).id);
const next=await route("/radar/companies?cursor="+first.next,school);
assert.equal(next.companies.length,40);
assert.equal(next.companies[0].id,960);
console.log("OK stale writes, catalog sizes 0–1000 and cursor deletion");

import {callAiJson} from "../worker/src/ai-provider";
const aiEnv={ISOLATED_TEST:"1",AI_ENABLED:"1",AI_API_KEY:"fixture"};
const originalFetch=globalThis.fetch;
let sent=0;
try{
 globalThis.fetch=Object.assign(async()=>{
   sent++;
   return Response.json({choices:[{message:{content:JSON.stringify({answer:"Тест"})}}]});
 },{preconnect:originalFetch.preconnect}) as typeof fetch;
 for(const text of ["Иванов Иван Иванович","ул. Тестовая, дом 5","пароль: макет","код 654321","test@example.org"]){
   const user=JSON.stringify({history:[{text}],query:"Как работает приёмка?"});
   assert.equal((await callAiJson(aiEnv,{system:"FAQ",user})).ok,false);
 }
 const faq={system:"FAQ",user:"Как работает приёмка?"};
 assert.equal((await callAiJson({...aiEnv,ISOLATED_TEST:"0"},faq)).ok,false);
 assert.equal(sent,0);
 assert.equal((await callAiJson(aiEnv,faq)).ok,true);
 assert.equal(sent,1);
}finally{ globalThis.fetch=originalFetch }
console.log("OK local mock only, synthetic sensitive history blocked, ordinary FAQ allowed");

for(const table of ["tasks","services"]){
 api.run("UPDATE "+table+" SET price=2500 WHERE title='Редкая афиша'");
}
for(const mode of ["hire","work"]){
 const match=await route("/ai/consult","",{mode,query:"Монтаж от 2000 рублей за 2 дня"});
 assert.equal(match.items.length,1);
 assert.equal(match.items[0].title,"Редкая афиша");
}
console.log("OK consult applies budget and deadline before sampling tasks and services");

// Check release defaults without the historical fixture access override.
const gated=await fixture(false,true);
assert.equal(gated.strictAccess,true);
assert.equal(gated.registrationOpen,false);
const signup=await gated.fetch(new Request("http://localhost/api/auth/register",{method:"POST",body:JSON.stringify({name:"Новый",login:"sample",role:"customer",terms:true,ageBand:"18+"})}));
assert.equal(signup.status,403);
for(const role of ["teen","customer"]){
 const account={id:999,role,status:"active",verified_email:"test@xor.test",age_band:"18+",age_verified_at:42,consent:1};
 assert.equal(gated.workEligibility(account).orderAllowed,true);
 for(const change of [{age_band:"under18"},{age_band:null},{age_verified_at:null},{verified_email:null},{demo:1},{status:"banned"}]){
   assert.equal(gated.workEligibility({...account,...change}).orderAllowed,false);
 }
}
console.log("OK production access policy, closed registration, age and contact gates in both modes");
