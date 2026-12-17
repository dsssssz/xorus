// bun scripts/test-kupol.ts — synthetic users, KV and SQLite only.
import {fixture,testRules} from "./test-feed";
import {check,validRules} from "../worker/src/kupol";
import {listingWarning} from "../shared/listing";
import assert from "node:assert/strict";

const raw=JSON.stringify(testRules);
assert(validRules(raw));
for(const bad of [null,"","{}",'{"bad"',JSON.stringify({...testRules,contact:["["]}),
    JSON.stringify({...testRules,link:[".*"]}),JSON.stringify({...testRules,spamTeens:0})])assert(!validRules(bad));
for(const value of ["@example и @ ex am ple","＋７ (９９９) ０００-０１-０２","https://example.test","текст @ни\u200bкнейм"]){
  const v=check(value,raw);
  assert.equal(v.severity,"low");
  assert(!/ple|никнейм|999|https/.test(v.masked));
}
for(const value of ["Внеси залог","Пришли фото паспорта","Переведи предоплату","Код из С\u200bМС"]){
  assert(listingWarning(value));assert.equal(check(value,raw).severity,"high");
}
for(const value of ["1920 × 1080 пикселей","Нужно 10 постов за 15 000 ₽","Срок до 25.12.2026","Исправь код на Python"])assert(!listingWarning(value));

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
const login=async(role:string)=>(await route("/auth/demo","",{role})).token;
const teen=await login("teen14"),school=await login("customer"),mod=await login("moderator"),parent=await login("parent");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)",Date.now());
const item={title:"Подготовить афишу",desc:"Подготовить два варианта для конкурса",price:1700,days:3,cat:"Дизайн"};
const task="/tasks/"+(await route("/tasks",school,item)).id;
const respond=task+"/respond";
await route(respond,teen,{text:"outsidefixture"},400);
assert((await route(respond,teen,{text:"helpfixture dangerfixture @example"})).privateHelp);
assert.equal(api.one("SELECT count(*) n FROM chats").n,0);
const {chatId}=await route(respond,teen,{text:"Сделаю в срок"});
const chat="/chats/"+chatId;
const send=(token:string,text:string)=>route(chat+"/messages",token,{text});
const help=await send(teen,"helpfixture");
assert.equal(help.kupol,"help");
assert.equal(help.chat.view,"open");
assert(!JSON.stringify(await route(chat,school)).includes("helpfixture"));
assert(!JSON.stringify(await route("/chats",school)).includes("helpfixture"));
assert(!JSON.stringify(await route("/parent/overview",parent)).includes("helpfixture"));
const privateCase=api.one("SELECT * FROM cases WHERE type='selfharm'");
assert(!privateCase.chat_id&&!privateCase.adult_id&&!privateCase.deal_id);
const helpPath="/mod/cases/"+privateCase.id;
const evidence=(await route(helpPath,mod)).case.evidenceFiles;
assert.equal(evidence.length,2);
assert(!JSON.stringify(evidence).includes("@example"));
const reason="Переписка проверена вручную";
await route(helpPath+"/share-parent",mod,{reason},400);
await route(helpPath+"/decide",mod,{action:"change",decision:"ban",reason},400);
await route(helpPath+"/decide",mod,{action:"approve",reason});
assert.equal(api.one("SELECT status FROM users WHERE id=2").status,"active");

const masked=await send(school,"текст @example");
assert.equal(masked.kupol,"masked");
assert(!JSON.stringify(await route("/chats",teen)).includes("@example"));
const held=await send(school,"outsidefixture");
assert.equal(held.kupol,"held");
assert(!JSON.stringify(await route(chat,teen)).includes("outsidefixture"));
assert(!JSON.stringify(await route("/chats",teen)).includes("outsidefixture"));
await route(chat+"/messages",teen,{text:"ответ",replyId:held.id},400);
await route("/reports",teen,{chatId,messageId:held.id},400);
await route("/reports",school,{chatId,messageId:masked.id},400);
const report={chatId,messageId:masked.id,reason:"Угрозы или шантаж"};
const filed=await route("/reports",teen,report);
assert(filed.frozen);
assert.equal((await route("/reports",teen,report)).caseId,filed.caseId);
assert.equal(api.one("SELECT reports_made FROM users WHERE id=1").reports_made,1);
assert.equal((await route(chat,teen)).view,"help");
assert.equal((await route(chat,school)).view,"review");
assert.equal((await route("/safety",teen)).cases[0].id,filed.caseId);
assert.equal((await route("/safety",school)).cases.length,0);
const path="/mod/cases/"+filed.caseId;
const c=(await route(path,mod)).case;
assert.equal(c.level,"critical");
assert(c.log.some((x:any)=>x.detail.includes("Сообщение № "+masked.id)));
const history="/parent/cases/"+filed.caseId;
await route(history,parent,undefined,404);
await route(path+"/share-parent",mod,{reason});
await route(path+"/share-parent",mod,{reason},400);
const snapshot=(await route(history,parent)).messages;
assert(snapshot.some((m:any)=>m.text==="Сделаю в срок"));
assert(!/outsidefixture|@example|helpfixture/.test(JSON.stringify(snapshot)));
// Upgrade an older grant. Messages not present at the time must never appear.
api.sql.exec("ALTER TABLE schema_v5 RENAME TO schema_v4");
api.sql.exec("DROP INDEX signals_case");
api.sql.exec("ALTER TABLE signals DROP COLUMN case_id");
api.sql.exec("ALTER TABLE case_shares DROP COLUMN parent_id");
api.sql.exec("ALTER TABLE case_shares DROP COLUMN snapshot");
api.run("UPDATE case_shares SET created_at=? WHERE case_id=?",Date.now()+1,filed.caseId);
api.initSchema();
api.initSchema();
assert.deepEqual((await route(history,parent)).messages,snapshot);
await route(path+"/decide",mod,{action:"change",decision:"close",reason});
assert.equal((await route(chat,school)).view,"open");
await send(teen,"Позже пришлю новый вариант");
assert.deepEqual((await route(history,parent)).messages,snapshot);
api.run("UPDATE parent_links SET created_at=? WHERE teen_id=1",Date.now()+1000);
await route(history,parent,undefined,404);
assert.equal((await route("/parent/overview",parent)).teens[0].sharedCases.length,0);

let digit;
for(const d of "9001122334")digit=await send(teen,d);
assert.equal(digit.kupol,"masked");
const flagged=await send(school,"dangerfixture");
assert.equal(flagged.kupol,"frozen");
assert.equal((await route(chat,teen)).view,"help");
assert(!JSON.stringify(await route(chat,teen)).includes("dangerfixture"));
const critical=api.one("SELECT id FROM cases WHERE status='open' AND chat_id=?",chatId);
await route("/mod/cases/"+critical.id+"/decide",mod,{decision:"close",reason});

api.rulesAt=0;
api.env.PRIV.get=async()=>"{}";
assert((await route("/health")).kupolRules);
assert.equal((await send(teen,"@example")).kupol,"masked");
api.rules="";api.rulesAt=0;
api.env.PRIV.get=async()=>{throw Error("KV unavailable");};
assert(!(await route("/health")).kupolRules);
await route(chat+"/messages",school,{text:"Не должно отправиться"},503);
await route("/tasks",school,item,503);
assert(!JSON.stringify(await route(chat,teen)).includes("Не должно отправиться"));
await route("/support",teen,{text:"Нужна помощь с задачей"});
const customerReport=await route("/reports",school,{chatId,reason:"Угрозы или шантаж"});
assert.equal(api.one("SELECT status FROM users WHERE id=2").status,"active");
assert.equal((await route("/mod/cases/"+customerReport.caseId,mod)).case.suggestion,"close");
assert.equal((await route(chat,teen)).view,"paused");
assert.equal(api.one("SELECT COUNT(*) n FROM errlog").n,0);
console.log("Купол: проверки сообщений, обращений, доступа и отказа KV пройдены");
