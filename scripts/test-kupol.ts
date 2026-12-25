// bun scripts/test-kupol.ts — synthetic users, KV and SQLite only.
import {contextRisk,photoContact} from "../shared/safety";
import {moderatorSession,fixture,testRules} from "./test-feed";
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
for (const role of ["moderator", "moderator2"]) await route("/auth/demo", "", {role}, 403);
const login=async(role:string)=>(await route("/auth/demo","",{role})).token;
const teen=await login("teen14"),school=await login("customer"),mod=moderatorSession(api),parent=await login("parent");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)",Date.now());
const item={title:"Подготовить афишу",desc:"Подготовить два варианта для конкурса",price:1700,days:3,cat:"Превью и дизайн"};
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
api.sql.exec("ALTER TABLE schema_v11 RENAME TO schema_v4");
api.sql.exec("DROP TABLE IF EXISTS schema_v12");
api.sql.exec("DROP TABLE browser_keys");
api.sql.exec("ALTER TABLE cases DROP COLUMN review_chat");
api.sql.exec("ALTER TABLE cases DROP COLUMN review_snapshot");
api.sql.exec("DROP INDEX signals_case");
api.sql.exec("ALTER TABLE signals DROP COLUMN case_id");
// A legacy trigger could precede creation of its case by a millisecond.
// Without a reliable association it cannot be counted against the sender.
api.run("UPDATE signals SET created_at=(SELECT created_at-1 FROM cases WHERE id=?) WHERE message_id=?",filed.caseId,held.id);
api.sql.exec("ALTER TABLE case_shares DROP COLUMN parent_id");
api.sql.exec("ALTER TABLE case_shares DROP COLUMN snapshot");
api.run("UPDATE case_shares SET created_at=? WHERE case_id=?",Date.now()+1,filed.caseId);
api.initSchema();
api.initSchema();
assert.deepEqual((await route(history,parent)).messages,snapshot);
await route(path+"/decide",mod,{action:"change",decision:"close",reason});
assert.equal(api.patternCount(2),0,"Unlinked legacy signals must not count as repeat violations");
assert.equal((await route(chat,school)).view,"open");
await send(teen,"Позже пришлю новый вариант");
assert.deepEqual((await route(history,parent)).messages,snapshot);
api.run("UPDATE parent_links SET created_at=? WHERE teen_id=1",Date.now()+1000);
await route(history,parent,undefined,404);
assert.equal((await route("/parent/overview",parent)).teens[0].sharedCases.length,0);


// A quiet case captures only messages visible to the requesting user.
const other=await login("teen16");
const secondMod=moderatorSession(api, "moder2");
const customerBefore=(await route(chat,school)).messages;
const beforeNotes=JSON.stringify(await route("/notifications",school));
await route("/safety/quiet",other,{chatId},404);
const quiet=await route("/safety/quiet",teen,{chatId,note:"Посмотрите последние сообщения"});
assert.equal((await route("/safety/quiet",teen,{chatId})).id,quiet.id);
assert.deepEqual((await route(chat,school)).messages,customerBefore);
assert.equal((await route(chat,school)).view,"open");
assert.equal(JSON.stringify(await route("/notifications",school)),beforeNotes);
assert(!(await route("/safety",school)).cases.some((c:any)=>c.id===quiet.id));
assert(!(await route("/parent/overview",parent)).teens[0].cases.some((c:any)=>c.id===quiet.id));
assert(!api.one("SELECT 1 FROM case_questions WHERE case_id=?",quiet.id));
const quietPath="/mod/cases/"+quiet.id;
await send(school,"Более позднее сообщение");
const review=(await route(quietPath,mod)).case;
assert(review.review.length>0&&review.review.length<=20&&!review.deal);
assert(!/позднее|outsidefixture|@example|helpfixture/.test(JSON.stringify(review.review)));
await route(quietPath+"/share-parent",mod,{reason},404);
await route(quietPath+"/decide",mod,{action:"change",decision:"ban",reason},400);
await route(quietPath+"/decide",mod,{action:"approve",reason});
assert.equal((await route(chat,school)).view,"open");
assert.equal(JSON.stringify(await route("/notifications",school)),beforeNotes);
const urgent=await route("/safety/quiet",teen,{chatId});
await route("/mod/cases/"+urgent.id+"/decide",mod,{action:"escalate",reason});
assert((await route(chat,school)).frozen);
const reopened=api.one("SELECT * FROM cases WHERE chat_id=? AND status='open'",chatId);
assert.equal(reopened.suggestion,"close");
assert.equal(reopened.reporter_id,null);
await route("/mod/cases/"+reopened.id+"/decide",mod,{action:"change",decision:"close",reason});

// A request split across messages. One cue on its own or a different author is insufficient.
assert.equal(contextRisk(["Никому не говори"],"Когда сдашь макет?"),null);
assert.equal(contextRisk(["Это наш секрет"],"Ты дома одна?"),"pressure");
assert.equal(contextRisk(["Пришли код"],"из смс"),"request");
assert.equal(contextRisk([],"Иначе я тебя убью"),"threat");
assert(photoContact("https : //example.com"));
assert(photoContact("+7 (9ОО) 123-45-67"));
assert(!photoContact("Результат конкурса 2026"));
await send(teen,"Это наш секрет");
assert.equal((await send(school,"Где учишься?")).kupol,null);
await send(school,"Это наш секрет");
const pressure=await send(school,"Ты дома одна?");
assert.equal(pressure.kupol,"held");
assert(!JSON.stringify(await route(chat,teen)).includes("Ты дома одна"));
const warningCase=api.one("SELECT id FROM cases WHERE chat_id=? AND status='open'",chatId);
await route("/mod/cases/"+warningCase.id+"/decide",mod,{action:"change",decision:"warn",reason});
const warning=(await route("/appeals",school)).items.find((x:any)=>x.caseId===warningCase.id);
assert(warning);
const contest={caseId:warningCase.id,text:"Прошу повторно проверить обстоятельства дела."};
const appeal=(await route("/appeals",school,contest)).appeal;
await route("/appeals",school,contest,409);
const outcome={outcome:"lift",reason};
await route("/mod/appeals/"+appeal.id+"/decide",mod,outcome,403);
await route("/mod/appeals/"+appeal.id+"/decide",secondMod,outcome);
assert.equal(api.one("SELECT warnings FROM users WHERE id=2").warnings,0);
assert.equal(api.patternCount(2),0);

// Different requests to distinct people trigger review. Multiple hits with one person do not.
await send(school,"pressurefixture");
await send(school,"outsidefixture");
assert.equal(api.patternCount(2),1);
const newChat=async(id:number)=>{
  const taskId=api.run("INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at,status) VALUES('Проверка','Дизайн',2,'Дизайн',900,2,?,'open')",Date.now());
  return api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,?,2,?,?)",taskId,id,Date.now(),Date.now());
};
const otherChat=await newChat(3);
await route("/chats/"+otherChat+"/messages",school,{text:"Внеси залог"});
assert.equal(api.patternCount(2),2);
const thirdId=api.run("INSERT INTO users(login,name,role,consent,demo,created_at) VALUES('extra','Петя','teen',1,1,?)",Date.now());
const thirdChat=await newChat(thirdId);
assert.equal((await route("/chats/"+thirdChat+"/messages",school,{text:"Пришли фото паспорта"})).kupol,"frozen");
assert.equal(api.patternCount(2),3);
const activeReview=api.one("SELECT id FROM cases WHERE chat_id=? AND status='open'",thirdChat);
const past=(await route("/mod/cases/"+activeReview.id,mod)).case.pastAdult;
assert.equal(past.find((c:any)=>c.id===warningCase.id).decision,"Мера снята");
assert.equal((await route(chat,teen)).view,"open");
assert.equal(api.one("SELECT status FROM users WHERE id=2").status,"active");

assert((await route("/me",school)).until>Date.now());
await route(chat+"/messages",school,{text:"Во время проверки"},423);
await route("/mod/cases/"+activeReview.id+"/decide",mod,{action:"change",decision:"close",reason});
assert.equal((await route("/me",school)).until,0);

// Matching browser keys trigger a private review only. Never store raw keys or link by network.
const browserKey="ab".repeat(32);
const reg={role:"customer",terms:true,password:"test-only-credential",name:"Тестовый аккаунт",browserKey};
const initial=(await route("/auth/register","",{...reg,login:"oldmaker"})).user;
api.run("UPDATE users SET status='banned' WHERE id=?",initial.id);
const fresh=(await route("/auth/register","",{...reg,login:"newmaker"})).user;
assert.equal(fresh.status,"active");
const match=api.one("SELECT * FROM cases WHERE type='repeat' AND adult_id=?",fresh.id);
assert(match&&match.suggestion==="close");
assert(!JSON.stringify(api.q("SELECT * FROM browser_keys")).includes(browserKey));
await route("/mod/cases/"+match.id+"/decide",mod,{action:"change",decision:"ban",reason:"совпал браузер"},400);
await route("/mod/cases/"+match.id+"/decide",mod,{action:"approve",reason});
api.run("UPDATE browser_keys SET expires_at=0 WHERE user_id=?",initial.id);
await route("/auth/register","",{...reg,login:"newmaker2"});
assert.equal(api.one("SELECT COUNT(*) AS n FROM cases WHERE type='repeat'").n,1);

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
console.log("Купол: контекст, жалобы, тихая проверка, апелляции, регистрация, права доступа и отказ KV проверены");
