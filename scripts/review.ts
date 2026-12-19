// Ephemeral demo. Run sh scripts/review-build.sh before bun scripts/review.ts.
import {fixture,testRules} from "./test-feed";
import {join} from "node:path";
const api=await fixture();
// Exercise basic masking without fetching any real moderation rules or tokens.
api.env.PRIV.get=async(key:string)=>key==="kupol-rules"?JSON.stringify({
  ...testRules,contact:[String.raw`@[a-z_0-9]{3,}`,String.raw`(?:[0-9][ ().+-]*){10,}`],
  link:[String.raw`https?://[^\s]+`]
}):null;
const now=Date.now();

api.run("UPDATE users SET verified_by=4 WHERE id=2");
const job=api.run("INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at,status) VALUES('Превью для YouTube-ролика','Постер',2,'Превью и дизайн',990,2,?,'closed')",now);
const c=api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,1,2,?,?)",job,now,now);
const o=api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at,deal_id) VALUES(?,?,2,1,990,2,'Макет постера','accepted',?,1)",c,job,now);
api.run("INSERT INTO deals(id,chat_id,offer_id,task_id,customer_id,teen_id,stage,amount,payout,fee,days,done_text,created_at,updated_at,due_at) VALUES(1,?,?,?,2,1,'paid',990,990,50,2,'Макет постера',?,?,?)",c,o,job,now,now,now);
api.run("INSERT INTO reviews VALUES(1,2,1,5,'Всё по договорённости',?)",now);
api.run("UPDATE users SET age_band=? WHERE id=1","14-15");
api.ledgerAdd(2,null,"topup",30000,"Начальный баланс");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)",now);
api.run("INSERT INTO showcase VALUES(1,1,?)",now);
api.run("UPDATE users SET age_band='16-17' WHERE id=3");
api.run("UPDATE users SET name='Ирина' WHERE id=6");
for(const [i,days] of [0,2,4,9,24,44].entries())api.run("INSERT INTO ledger(user_id,deal_id,type,amount,note,created_at) VALUES(1,?,?,?,?,?)",i?null:1,"release",990+i*100,"Тестовая выплата",now-days*86400000);
const account=async(path:string,body:any,token="")=>{
 const res=await api.fetch(new Request("http://localhost/api"+path,{method:"POST",headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)}));
 const data:any=await res.json();
 if(!res.ok)throw Error(data.error);
 return data;
};
const teen=(await account("/auth/demo",{role:"teen14"})).token;
const other=(await account("/auth/demo",{role:"teen16"})).token;
const customer=(await account("/auth/demo",{role:"customer"})).token;
const task=await account("/tasks",{title:"Обложка для нового подкаста",cat:"Превью и дизайн",price:2400,days:4,desc:"Нужна квадратная обложка для YouTube-подкаста про авто и игры. Подготовить два цветовых варианта."},customer);
for(const [token,title,desc,cat,price,days] of [
 [teen,"Нарисую афишу","Сделаю два эскиза и подготовлю макет в формате JPG.","Превью и дизайн",1600,3],
 [other,"Добавлю субтитры к видео","Расставлю таймкоды и оформлю титры для ролика до пяти минут.","Монтаж",900,1],
 [teen,"Соберу презентацию","Оформлю до десяти слайдов по готовому тексту. Включена одна правка.","Превью и дизайн",2100,4],
 [other,"Смонтирую короткий ролик","Соберу видео до минуты, подберу переходы и выровняю громкость.","Монтаж",1800,2],
 [teen,"Проверю текст статьи","Исправлю опечатки и пунктуацию в тексте до трёх страниц.","Тексты",600,1],
 [other,"Соберу Telegram-бота для канала","Бот приёма заявок, меню и автоответы на Python или Node.js.","ТГ-боты",3500,4]
] as const) await account("/services",{title,desc,cat,price,days},token);
await account("/tasks/"+task.id+"/respond",{text:"Подготовлю два эскиза и финальный макет.",amount:2100,days:3},teen);
await account("/tasks/"+task.id+"/respond",{text:"Могу сделать завтра.",amount:2500,days:1},other);
await account("/support",{topic:"Деньги",text:"Как посмотреть историю выплат?"},teen);
await account("/favorites",{chatId:c,save:true},customer);

for (const [i,stage] of ["delivered","split","refunded","held"].entries()) {
 const id=i+2, price=2600, at=now-24*3600000;
 const t=api.run("INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at,status) VALUES(?,?,2,'Монтаж',?,3,?,'closed')","Субтитры для трёх коротких роликов","Привязать текст к таймкодам",price,at);
 const chat=api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,1,2,?,?)",t,at,at+50000);
 const offer=api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at,deal_id) VALUES(?,?,2,1,?,3,'Три файла SRT','accepted',?,?)",chat,t,price,at,id);
 api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,offer_id,created_at) VALUES(?,2,'offer','Предложение','Предложение',?,?)",chat,offer,at);
 const cs=i===1||i===2?api.run("INSERT INTO cases(type,level,status,decision,teen_id,adult_id,chat_id,deal_id,created_at) VALUES('dispute','normal','decided',?,1,2,?,?,?)",i===1?"split":"refund",chat,id,at):null;
 api.run("INSERT INTO deals(id,chat_id,offer_id,task_id,customer_id,teen_id,stage,amount,payout,fee,days,done_text,created_at,updated_at,due_at,case_id,delivered_at) VALUES(?,?,?,?,2,1,?,?,?,130,3,'Три файла SRT',?,?,?,?,?)",id,chat,offer,t,stage,price,price,at,now,at+3*86400000,cs,stage==="held"?null:at+60000);
 api.run("INSERT INTO deal_events(deal_id,type,note,created_at) VALUES(?,?,?,?)",id,stage,i===1?"Решение модератора: исполнителю 1300 ₽, возврат 1365 ₽":i===2?"Возврат заказчику":i===3?"На удержании":"Работа сдана",now);
 const deal=api.one("SELECT * FROM deals WHERE id=?",id);
 api.pay.hold(deal);
 if(stage==="split"){
  const paid=api.pay.release(deal,0.5);
  api.pay.refund(deal,deal.amount+deal.fee-paid.payout-paid.fee);
 }
 if(stage==="refunded")api.pay.refund(deal);
 console.log('Demo case',id,stage,chat);
}
if(process.env.REVIEW_TEST){
 const {checkReview}=await import("./review-check");
 await checkReview(api,account,customer,teen,other);
 process.exit(0);
}
const review=join(import.meta.dir,"../review");
const root=join(import.meta.dir,"../.wbuild/docs");
Bun.serve({hostname:process.env.DEMO_HOST||"127.0.0.1",port:Number(process.env.DEMO_PORT||3487),async fetch(req){
 const path=new URL(req.url).pathname;
 if(path==="/healthz")return new Response("XORUS audit preview");
 if(path==="/review/" || path==="/review")return new Response(Bun.file(join(review,"index.html")));
 if(/^\/review\/(before|after)-(feed|desktop|split|filters|accept|give)\.png$/.test(path))
   return new Response(Bun.file(join(review,path.slice(8))));
 if(path.startsWith('/api/')){
  if(path==="/api/tg/status")return Response.json({enabled:false,linked:false});
  if(/^\/api\/(admin|mod|tg|push)/.test(path))return Response.json({error:"Недоступно в демо"},{status:403});
  if(path.startsWith('/api/auth/') && !['/api/auth/logout','/api/auth/demo'].includes(path))return Response.json({error:'Для предпросмотра используй тестовый вход'},{status:403});
  return api.fetch(req);
 }
 if(path==='/fonts/onest-cyrillic-wght-normal.woff2'||path==='/fonts/onest-latin-wght-normal.woff2')return new Response(Bun.file(join(root,path)));
 const name=path==='/'?'/index.html':path;
 if(/^\/assets\/ocr\/(worker\.min\.js|core\.js|(?:rus|eng)\.traineddata\.gz)$/.test(name))return new Response(Bun.file(join(root,name)));
 if(!/^\/(index\.html|version\.json|manifest\.webmanifest|icons\/[\w.-]+\.png|assets\/[\w.-]+\.(js|css))$/.test(name))return new Response('404',{status:404});
 const file=Bun.file(join(root,name));
 if(!(await file.exists()))return new Response("404",{status:404});
 if(name==="/index.html"){
  const html=(await file.text()).replace(/<link rel="preconnect".*>/,"").replaceAll(/ wss?:\/\/xorus-api[^;" ]+| https:\/\/xorus-api[^;" ]+/g,"");
  return new Response(html,{headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"}});
 }
 if(name.endsWith('.js'))return new Response((await file.text()).replaceAll('https://xorus-api.pitlane-taksimaga.workers.dev','').replaceAll("xorus-token-v1","xorus-audit-"+now).replaceAll("Войти одной кнопкой, без логина и пароля. Аккаунты выдуманные.","Демо. Используй кнопки ниже, реальные данные вводить не нужно."),{headers:{'Content-Type':'text/javascript;charset=utf-8'}});
 return new Response(file);
}});
