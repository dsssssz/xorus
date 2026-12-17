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
