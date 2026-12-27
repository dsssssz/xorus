import assert from "node:assert/strict";
import {fixture,moderatorSession} from "./test-feed";

const db=await fixture();
const owner=moderatorSession(db), staff=moderatorSession(db,"moder2");
db.env.XORUS_OWNER_ID="4";
db.env.XORUS_SUPPORT_EMAIL="help@example.org";
db.run("UPDATE sessions SET confirmed=1");
async function req(path:string,token="",body?:object,status=200,ip="192.0.2.1"){
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",headers:{"CF-Connecting-IP":ip,Authorization:"Bearer "+token},body:JSON.stringify(body)
  }));
  const data:any=await res.json();
  assert.equal(res.status,status,path+" "+JSON.stringify(data).slice(0,200));
  return data;
}
const dashboard=async(token=owner)=>req("/mod/dashboard",token);
assert.equal((await dashboard()).mod_role,"owner");
assert.equal((await dashboard(staff)).mod_role,"arbiter");
assert.equal((await dashboard()).pilot_metrics.avg_first_response_min,null);

const user=(login:string,role:string)=>db.run("INSERT INTO users(login,role,name,demo) VALUES(?,?,?,0)",login,role,login);
const client=user("client","customer"),other=user("other","customer"),teen=user("teen","teen");
db.run("UPDATE users SET age_band='16-17' WHERE id=?",teen);
const now=Date.now()-86400000;
function task(customer:number,minutes:number){
  const id=db.run("INSERT INTO tasks(customer_id,title,created_at) VALUES(?,'Макет',?)",customer,now);
  db.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at) VALUES(?,?,?,?)",id,customer,teen,now+minutes*60000);
  return id;
}
const a=task(client,10),b=task(client,20),c=task(other,90);
db.run("UPDATE chats SET first_response_at=?,created_at=? WHERE task_id=?",now+1200000,now+1,b);
db.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at,inquiry) VALUES(?,?,?,?,1)",c,other,1,now);
function deal(id:number,stage:string,test=0){
  const d=db.run("INSERT INTO deals(task_id,customer_id,teen_id,chat_id,stage,amount,fee,payout) SELECT id,customer_id,?,(SELECT id FROM chats WHERE task_id=? LIMIT 1),?,1000,50,1000 FROM tasks WHERE id=?",teen,id,stage,id);
  db.run("INSERT INTO ledger(deal_id,type,test) VALUES(?,'hold',?)",d,test);
  return d;
}
deal(a,"paid");deal(b,"paid");deal(c,"paid");deal(c,"refunded");deal(c,"split");
db.run("INSERT INTO cases(type,task_id,reporter_id) VALUES('task_report',?,?)",a,teen);
const expected={
  avg_first_response_min:40,median_first_response_min:20,avg_first_response_hours:0.67,median_first_response_hours:0.33,
  total_deals:5,completed_deals:3,completion_rate_pct:60,refunds_count:1,refunds_rate_pct:20,
  repeat_orders_count:1,repeat_orders_rate_pct:33.3,repeat_clients_count:1,repeat_clients_rate_pct:50,complaints_count:1
};
assert.deepEqual((await dashboard()).pilot_metrics,expected);
db.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at) SELECT id,customer_id,?,created_at+3600000 FROM tasks WHERE id=1",teen);
db.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at) VALUES(?,?,1,?)",a,client,now);
db.run("INSERT INTO cases(type,task_id,reporter_id) VALUES('report',1,1)");
deal(1,"paid");deal(c,"paid",1);
assert.equal((await dashboard()).pilot_metrics.total_deals,7);
assert.equal((await dashboard()).pilot_metrics.median_first_response_min,40);
db.env.DEMO_LOGIN="0";
assert.deepEqual((await dashboard()).pilot_metrics,expected);

const assign=(role:string)=>req("/mod/role",owner,{userId:5,role});
await assign("support");
assert.match(db.one("SELECT detail FROM case_log WHERE action='mod_role' AND actor_id=4").detail,/support/);
assert.equal((await dashboard(staff)).mod_role,"support");
const guest={contact:" guest@example.org ",message:"Не получается войти в аккаунт"};
const send=(data:object,status=200,ip?:string)=>req("/public/support","",data,status,ip);
const queue=async()=>(await req("/mod/support",staff)).tickets;
let notices=0;
const original=globalThis.fetch;
db.env.XORUS_TG_TOKEN="local";
db.env.XORUS_TG_SECRET="local";
db.run("INSERT INTO tg_links(user_id,chat_id) VALUES(4,'123')");
const sends:RequestInit[]=[];
globalThis.fetch=async (_url,init)=>{
  sends.push(init!);
  notices++;
  return new Response("ok");
};
for(const invalid of [{contact:"bad"},{contact:"@ab"},{contact:"a..b@mail.ru"},{message:"123"},{message:"x".repeat(2001)},{topic:"x".repeat(121)},{website:"bot"},{hp:"bot"}])
  await send({...guest,...invalid},400);
assert.equal(notices,0);
assert.equal((await queue()).length,0);
const {ticketId}=await send(guest);
await send({contact:"@abc",body:guest.message});
const tickets=await queue();
assert.deepEqual(tickets.map((t:any)=>t.guest_contact).sort(),["@abc","guest@example.org"]);
assert(tickets.every((t:any)=>t.is_guest && t.userId===null && t.lastMessage===guest.message));
await req("/mod/support/"+ticketId+"/reply",staff,{text:"Ответ отправлен",status:"closed"});
assert.equal((await req("/mod/support?guest=1",staff)).tickets.length,1);
await send(guest);
await send(guest,429);
assert.equal(notices,3);
for (let i=3;i<10;i++){
  db.run("UPDATE rl SET start=start-3600001 WHERE k LIKE 'guest-support:%'");
  await send(guest);
}
await send(guest,429);
await send(guest,200,"192.0.2.2");
assert.equal(sends.length,11);
assert(sends.every(init=>init.redirect==="manual" && !String(init.body).includes("guest@example.org")));
globalThis.fetch=original;
db.env.XORUS_TG_TOKEN="0";

const disputed=deal(a,"dispute");
const caseId=db.run("INSERT INTO cases(type,deal_id,adult_id,teen_id,suggestion) VALUES('dispute',?,?,?,'refund')",disputed,client,teen);
const reason="Проверены материалы дела";
const complaint=db.run("INSERT INTO cases(type,adult_id,reporter_id) VALUES('report',?,?)",client,teen);
const primary="/mod/cases/"+complaint+"/decide";
await req(primary,staff,{decision:"ban",reason},403);
await req(primary,staff,{decision:"refund",reason},403);
await req(primary,staff,{decision:"close",reason});
const decision="/mod/cases/"+caseId+"/decide";
const originalCase=db.run("INSERT INTO cases(type,status,decision,decided_by,adult_id) VALUES('report','decided','warn',4,?)",client);
const appealId=db.run("INSERT INTO appeals(case_id,user_id,text) VALUES(?,?,?)",originalCase,client,reason);
const appeal="/mod/appeals/"+appealId+"/decide";
const outcome={outcome:"uphold",reason};
await req(appeal,owner,outcome,403);
await req(appeal,staff,outcome,403);
for(const body of [{decision:"refund"},{action:"approve"},{decision:"close",money:"customer"}])
  await req(decision,staff,{...body,reason},403);
assert.equal(db.one("SELECT stage FROM deals WHERE id=?",disputed).stage,"dispute");
const settings={...(await dashboard()).platform,fee:8,new_deals_paused:true};
const age="/mod/users/"+teen+"/review-age";
for(const role of ["support","arbiter"]){
  if(role==="arbiter") await assign(role);
  await req("/mod/platform",staff,settings,403);
  await req(age,staff,{approved:true},403);
  await req("/mod/role",staff,{userId:5,role:"owner"},403);
}
await req(decision,staff,{decision:"refund",reason});
assert.equal(db.one("SELECT stage FROM deals WHERE id=?",disputed).stage,"refunded");
await req(appeal,staff,outcome);
await req(age,owner,{approved:true});
await assign("owner");
assert.equal((await dashboard(staff)).owner,true);

const config=Bun.TOML.parse(await Bun.file("wrangler.toml").text()) as any;
const stage=config.env.staging;
assert.equal(stage.name,"xorus-api-staging");
assert.equal(stage.main,"worker/src/index.ts");
assert.equal(stage.compatibility_date,"2026-09-01");
assert.equal(stage.durable_objects.bindings[0].class_name,"XorusDB");
assert.equal(stage.vars.XORUS_ENV,"staging");
assert.equal(stage.vars.PAYMENTS_MODE,"test");
assert.equal(stage.vars.DEMO_LOGIN,"1");
assert.equal(stage.vars.XORUS_TEST_STAND,"1");
assert(!stage.vars.ALLOWED_ORIGINS.includes("xoruswork.ru"));
const {scripts}=await Bun.file("package.json").json();
assert.match(scripts["deploy:api:staging"],/--env staging --name xorus-api-staging$/);
assert(scripts["dev:staging"]);
assert.equal(scripts["deploy:api"],"bun run scripts/deploy-worker.ts");
assert.match(await Bun.file("scripts/deploy-worker.ts").text(),/const NAME = "xorus-api"/);
assert.equal((await dashboard()).platform.terms_version,1);
db.env.DEMO_LOGIN="1";
const buyer=(await req("/auth/demo","",{role:"customer"})).token;
const seller=(await req("/auth/demo","",{role:"teen16"})).token;
async function makeOffer(title:string,feePercent:number){
  const item={title,desc:"Подготовлю два варианта для конкурса",price:"1000",days:"3",cat:"Превью и дизайн"};
  const {id}=await req("/tasks",buyer,item);
  const {chatId}=await req("/tasks/"+id+"/respond",seller,{text:"Подготовлю в срок"});
  const chat="/chats/"+chatId;
  const {offerId}=await req(chat+"/offers",buyer,{amount:1000,days:3,doneText:"Два макета",feePercent});
  return {chat,offerId};
}
const first=await makeOffer("Макет афиши",5);
const {dealId}=await req("/offers/"+first.offerId+"/accept",seller,{});
const changed=await req("/mod/platform",owner,{...settings,new_deals_paused:false});
assert.equal(changed.terms_version,2);
assert.match(db.one("SELECT detail FROM case_log WHERE action='platform' ORDER BY id DESC LIMIT 1").detail,/Версия условий 1 → 2/);
const announced=await req("/mod/platform",owner,{revision:changed.revision,notice:"Обновили категории"});
assert.equal(announced.terms_version,2);
assert.deepEqual(db.one("SELECT terms_version,fee_percent FROM offers WHERE id=?",first.offerId),{terms_version:1,fee_percent:5});
assert.deepEqual(db.one("SELECT terms_version,fee FROM deals WHERE id=?",dealId),{terms_version:1,fee:50});
assert.equal((await req(first.chat,buyer)).offers[0].termsVersion,1);
assert.equal((await req("/deals/"+dealId,buyer)).deal.termsVersion,1);
const second=await makeOffer("Макет обложки",8);
assert.deepEqual(db.one("SELECT terms_version,fee_percent FROM offers WHERE id=?",second.offerId),{terms_version:2,fee_percent:8});
assert.equal((await req(second.chat,buyer)).offers[0].termsVersion,2);
const nextDeal=await req("/offers/"+second.offerId+"/accept",seller,{});
assert.equal((await req("/deals/"+nextDeal.dealId,buyer)).deal.termsVersion,2);
db.ledgerAdd(2,null,"topup",1080,"Тест");
await req("/deals/"+nextDeal.dealId+"/pay",buyer,{});
const hold=db.one("SELECT id FROM ledger WHERE deal_id=? AND type='hold'",nextDeal.dealId);
assert.equal((await req("/wallet/receipt/"+hold.id,buyer)).receipt.termsVersion,2);
console.log("OK — метрики пилота, поддержка гостей, роли и staging");
