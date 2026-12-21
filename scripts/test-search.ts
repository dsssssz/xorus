import assert from "node:assert/strict";
import {searchItems} from "../web/src/taskSearch";

const items=[
  {title:"Постер",desc:"Афиша мероприятия",cat:"Дизайн",customer:"Студия"},
  {title:"Афиша школьного театра",desc:"Для премьеры",cat:"Дизайн",customer:"Школа №14"},
  {title:"Смонтировать ролик",desc:"Съёмка готова",cat:"Монтаж",customer:"Студия"},
];
assert.deepEqual(searchItems(items,"  "),items);
assert.deepEqual(searchItems(items,"  ТЕАТР   афиша  "),[items[1]]);
assert.deepEqual(searchItems(items,"дизайн школа 14"),[items[1]]);
assert.deepEqual(searchItems(items,"[ТЕАТР]"),[items[1]]);
assert.deepEqual(searchItems(items,"съемка"),[items[2]]);
assert.deepEqual(searchItems(items,"афиша"),[items[1],items[0]]);
assert.deepEqual(searchItems(items,"fabif"),[items[1],items[0]]);
assert.deepEqual(searchItems(items,"студия монтаж"),[items[2]]);
assert.deepEqual(searchItems(items,"монтаж афиша"),[]);
console.log("OK — Russian search, category, customer, layout and ranking");

import {recommendations} from "../web/src/recommendations";
const tasks=items.map((item,id)=>({...item,id}));
const searched=recommendations(tasks,[],[],[],false,[],["Монтаж"]);
assert.deepEqual([...searched.keys()],[2,0,1]);
assert(searched.get(2)?.some(s=>s.includes("поиске")));
const personalized=recommendations([...tasks,{...tasks[0],id:3,responded:true}],[],[0],[{cat:"Дизайн",n:2}]);
assert(!personalized.has(3));
for(const signal of ["выполненные","избранном","откликался"])assert(personalized.get(1)?.some(s=>s.includes(signal)));
assert.deepEqual([...recommendations(tasks,["Монтаж"],[]).keys()],[2]);
assert.deepEqual([...recommendations(tasks,[],[]).keys()],[0,1,2]);
console.log("OK — recommendation order, reasons, explicit interests and reset");
