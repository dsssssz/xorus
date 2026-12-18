// bun scripts/test-upgrades.ts — private preferences, new task alerts and retry safety.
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
const pref=(key:string,value:unknown,on=true)=>route("/preferences",teen,{key,value,on});
const initial={saved:[1,1,2],skills:["Python","invalid"],interests:["Дизайн"]};
assert.equal((await route("/preferences",teen)).prefs,null);
const imported=await route("/preferences",teen,{initial});
assert.deepEqual(imported.prefs.saved,[1,2]);
assert.deepEqual(imported.prefs.skills,["Python"]);
await pref("saved",1,false);
await pref("hidden",3);
const restored=await route("/preferences",teen,{initial});
assert.deepEqual(restored.prefs.saved,[2]);
assert.deepEqual(restored.prefs.hidden,[3]);
assert.equal((await route("/preferences",other)).prefs,null);
const watch={cat:"Дизайн",q:"афиша",days:3,easy:false,budget:"1-3"};
await route("/preferences",school,{key:"watches",value:watch,on:true},400);
await route("/preferences",teen,{key:"watches",value:{...watch,days:-1},on:true},400);
await pref("watches",watch);
await pref("watches",{...watch,q:""});
await route("/preferences",other,{key:"watches",value:watch,on:true});
api.run("INSERT INTO blocks(owner,peer,chat_id,created_at) VALUES(3,2,1,?)",Date.now());
const task={title:"Афиша для концерта",desc:"Подготовить макет афиши",price:1700,days:2,cat:"Дизайн",requestId:crypto.randomUUID()};
const alerts=()=>api.q("SELECT user_id,link FROM notifications WHERE link LIKE 'task:%'");
await route("/tasks/check",school,task);
await route("/tasks",school,{...task,days:4,requestId:crypto.randomUUID()});
assert.equal(alerts().length,0);
const {id}=await route("/tasks",school,task);
assert.equal((await route("/tasks",school,task)).id,id);
assert.deepEqual(alerts(),[{user_id:1,link:"task:"+id}]);
await pref("watches",watch,false);
await pref("watches",{...watch,q:""},false);
await route("/tasks",school,{...task,requestId:crypto.randomUUID()});
assert.equal(alerts().length,1);
assert.equal((await route("/public/tasks/"+id)).task.customerStats,undefined);
assert.equal((await route("/tasks/"+id,teen)).task.customerStats.replyMinutes,null);
const response={amount:1600,days:1,text:"Подготовлю завтра"};
const {chatId}=await route("/tasks/"+id+"/respond",teen,response);
assert.equal((await route("/tasks/"+id+"/respond",teen,response)).chatId,chatId);
const chat="/chats/"+chatId;
const msg={text:"Хорошо, пришлю эскиз",requestId:crypto.randomUUID()};
const a=await route(chat+"/messages",teen,msg);
assert.equal((await route(chat+"/messages",teen,msg)).id,a.id);
assert.equal(api.one("SELECT count(*) n FROM messages WHERE body=?",msg.text).n,1);
await route(chat+"/bid",teen,{amount:1800,days:3});
const offer={amount:1800,days:3,doneText:"Готовый макет афиши",requestId:crypto.randomUUID()};
const {offerId}=await route(chat+"/offers",school,offer);
assert.equal((await route(chat+"/offers",school,offer)).offerId,offerId);
const detail=await route(chat,teen);
assert.deepEqual(detail.bids.map((b:any)=>b.amount),[1600,1800]);
assert.equal(detail.offers.length,1);
api.run("UPDATE chats SET restricted=1 WHERE id=?",chatId);
assert.deepEqual((await route(chat,teen)).bids,[]);
assert(!JSON.stringify(api.q("SELECT * FROM write_receipts")).includes(msg.text));
for(const [stage,who] of [["paid",1],["paid",1],["refunded",3],["held",1],["cancelled",3]]){
  api.run("INSERT INTO deals(customer_id,teen_id,stage) VALUES(2,?,?)",who,stage);
}
const stats=api.customerStats(2);
assert.deepEqual([stats.closed,stats.paid,stats.repeatOrders],[3,2,1]);
// A small sample must not expose individual reply times.
for(const [i,minutes] of [5,60,20].entries()){
  const chat=api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at) VALUES(?,1,2,?)",800+i,1000);
  api.run("INSERT INTO messages(chat_id,sender_id,kind,created_at) VALUES(?,2,'text',?)",chat,1000+minutes*60000);
  assert.equal(api.customerStats(2).replyMinutes,i<2?null:20);
}
// Existing jobs, chats and the last negotiated amount survive upgrading a v7 database.
const prior=await fixture();
prior.run("INSERT INTO chats(task_id,teen_id,customer_id,bid_price,bid_days) VALUES(1,1,2,1500,2)");
for(const stmt of ["DROP TABLE preferences","DROP TABLE chat_bids","DROP TABLE write_receipts","ALTER TABLE schema_v8 RENAME TO schema_v7"])
  prior.sql.exec(stmt);
prior.initSchema();
prior.initSchema();
assert.deepEqual(prior.q("SELECT amount,days FROM chat_bids"),[{amount:1500,days:2}]);
assert(prior.one("SELECT 1 FROM tasks WHERE id=1"));
console.log("OK — preferences, public task watches, blocking, idempotency, bid privacy and statistics");
