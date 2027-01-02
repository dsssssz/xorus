// Synthetic rows only. Run with bun scripts/check-goal.ts.
import assert from "node:assert/strict";
import {shortlist, taskFromGoal, type Goal} from "../web/src/goal";
const fields={cat:"Тексты",days:"3",price:"1500",title:" Тестовый сценарий ",result:"Текст",acceptance:"Три абзаца"};
const goal:Goal={mode:"earn",fields};
const item={id:71,cat:fields.cat,price:1500,days:2,title:"Тест",desc:"Тестовое описание"};
const invalid=[{demo:true},{paused:true},{mine:true},{responded:true},{responsesFull:true},{expired:true},
  {privateOrder:true},{status:"closed"},{customerId:6},{expiresAt:1},{cat:"Монтаж"},{days:4},{days:0},{price:0}];
const items=invalid.map((patch,i)=>({...item,id:i+1,...patch}));
assert.deepEqual(shortlist([...items,{...item,id:-2},{...item,id:0}],goal,6),[]);
const prices=[1200,2200,1700,2900].map((price,i)=>({...item,price,id:100+i}));
assert.deepEqual(shortlist([...prices,item,item],goal,6).map(i=>i.id),[71,102,101]);
assert.deepEqual(shortlist([...prices,item],{mode:"hire",fields},6).map(i=>i.id),[71,100]);
assert.deepEqual(taskFromGoal(fields),{cat:"Тексты",days:"3",price:"1500",beginner:false,title:"Тестовый сценарий",desc:"Результат — Текст\n\nКритерии приёмки — Три абзаца"});
assert.equal(shortlist([item,{...item,id:81,price:1000,title:"Тестовый сценарий"}],{mode:"hire",fields},6)[0].id,81);
console.log("PASS synthetic goal eligibility, actual IDs, limits, sort, draft");
