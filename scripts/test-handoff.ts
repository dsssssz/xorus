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
await route("/chats/"+bid.chatId,school);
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
