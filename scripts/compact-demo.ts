// Isolated review server. Always use in-memory fixtures, never the deployed API.
import {fixture} from "./test-feed";
import {join} from "node:path";
const api=await fixture();
const now=Date.now(),day=86400000;
api.run("UPDATE users SET cover='orbit',age_band='14-15' WHERE id=1");
api.run("INSERT INTO parent_links(parent_id,teen_id,consent,created_at) VALUES(6,1,1,?)",now);
api.run("UPDATE users SET verified_by=4 WHERE id=2");
api.run("INSERT INTO tasks(title,descr,customer_id,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",
  "Подготовить интерактивную презентацию для конференции школьных театров и студий","Десять слайдов с диаграммами и фотографиями.",2,"Дизайн",12500,14,now-157*60000);
for(const [title,cat,price,days] of [["Нарисую афишу","Дизайн",2100,3],["Проверю текст статьи","Тексты",600,1],["Смонтирую короткий ролик","Монтаж",3200,2],["Соберу бота на Python","Боты",4200,5]]){
  api.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(3,?,?,?,?,?,?)",title,"Подготовлю два варианта по вашему заданию.",cat,price,days,now);
}
function proposal(taskId:number,result:string,accepted:boolean){
  const t=api.one("SELECT * FROM tasks WHERE id=?",taskId);
  const at=accepted?now-4*day:now-1200000;
  const chat=api.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,1,?,?,?)",taskId,t.customer_id,at,at+50000);
  api.run("UPDATE tasks SET status=?,responses=1 WHERE id=?",accepted?"closed":"open",taskId);
  const offer=api.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at,decided_at,deal_id) VALUES(?,?,?,1,?,?,?,?,?,?,?)",chat,taskId,t.customer_id,t.price,t.days,result,accepted?"accepted":"sent",at+50000,accepted?at+60000:null,accepted?1:null);
  api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,1,'text',?,?,?)",chat,"Могу начать сегодня.","Могу начать сегодня.",at);
  api.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,offer_id,created_at) VALUES(?,?,'offer','Предложение','Предложение',?,?)",chat,t.customer_id,offer,at+50000);
  return {chat,offer,t,at};
}
proposal(4,"Пять текстов по 600–800 знаков в одном документе. У каждого экспоната свой заголовок.",false);
const {chat,offer,t,at}=proposal(3,"Три файла SRT. Таймкоды совпадают с речью, имена и пунктуация проверены.",true);
// Snapshot of the API shape after a split. The original amount is still in the offer.
const caseId=api.run("INSERT INTO cases(type,level,status,decision,teen_id,adult_id,chat_id,deal_id,created_at) VALUES('dispute','normal','decided','split',1,?,?,1,?)",t.customer_id,chat,at+day);
api.run("INSERT INTO deals(id,chat_id,offer_id,task_id,customer_id,teen_id,stage,amount,payout,fee,days,done_text,created_at,updated_at,due_at,case_id) SELECT 1,chat_id,id,task_id,customer_id,teen_id,'split',amount,amount,130,days,done_text,?,?,?,? FROM offers WHERE id=?",at,now,at+day,caseId,offer);
for(const [i,[kind,note]] of [
  ["accepted","Предложение принято"],["held","Тестовые деньги на удержании"],["delivered","Субтитры переданы заказчику"],
  ["dispute","Заказчик открыл спор"],["split","Решение модератора: исполнителю 1300 ₽, возврат 1365 ₽"]
].entries())api.run("INSERT INTO deal_events(deal_id,type,note,created_at) VALUES(1,?,?,?)",kind,note,at+[60000,600000,day-600000,day,day*2][i]);
api.ledgerAdd(1,1,"release",1300,"Выплата за сделку");
const before=process.env.BEFORE==="1";
const root=join(import.meta.dir,"..",before?"docs":".wbuild/docs");
const prefix=before?"before":"compact";
Bun.serve({hostname:process.env.DEMO_HOST||"127.0.0.1",port:Number(process.env.DEMO_PORT||3494),async fetch(req){
 const path=new URL(req.url).pathname;
 if(path.startsWith("/api/")){
   if(path==="/api/tg/status")return Response.json({enabled:false,linked:false});
   if(/^\/api\/(admin|mod|tg|push|auth\/(?!demo|login|logout))/.test(path))return new Response("{}",{status:403});
   const res=await api.fetch(req);
   if(res.ok&&req.method==="GET"&&/^\/api\/(public\/)?tasks$/.test(path)){
     const feed:any=await res.json();
     // Only this fixture owns a playbill. No title inference in the client.
     for(const task of feed.tasks)if(task.id===1)task.coverUrl="/playbill.svg";
     return Response.json(feed);
   }
   return res;
 }
 if(path==="/review/" || path==="/review")return new Response(Bun.file(join(import.meta.dir,"../review/index.html")));
 if(/^\/review\/(phone|desktop)-(before|after)-[a-z]+\.png$/.test(path))return new Response(Bun.file(join(import.meta.dir,"..",path)));
 if(/^\/review\/inter-(latin|cyrillic)\.woff2$/.test(path))return new Response(Bun.file(join(import.meta.dir,"../web/fonts",path.slice(8,-6)+"-wght-normal.woff2")));
 if(path==="/playbill.svg")return new Response(Bun.file(join(import.meta.dir,"fixtures/playbill.svg")));
 if(before&&/^\/onest-(latin|cyrillic)-wght-normal.woff2$/.test(path))return new Response(Bun.file(join(import.meta.dir,"../.wbuild/fonts",path)));
 if(path==="/healthz")return new Response("XORUS "+prefix);
 const name=path==="/"?"index.html":path.slice(1);
 if(!/^(index\.html|version\.json|manifest\.webmanifest|icons\/[\w.-]+\.png|assets\/[\w.-]+\.(js|css|woff2))$/.test(name))return new Response("404",{status:404});
 const file=Bun.file(join(root,name));
 if(name.endsWith(".html")){
   let html=(await file.text()).replace(/<script>if\("serviceWorker".*?<\/script>/,"").replace(/<link rel="preconnect".*>/,"");
   if(!req.headers.get("cookie")?.includes(prefix+"-demo="+now)){
     const session:any=await (await api.fetch(new Request("http://localhost/api/auth/demo",{method:"POST",body:JSON.stringify({role:"teen14"})}))).json();
     if(session.token)html=html.replace("<body>",'<body><script>localStorage.setItem("xorus-'+prefix+'",'+JSON.stringify(session.token)+');document.cookie="'+prefix+'-demo='+now+';path=/;SameSite=Lax"</script>');
   }
   return new Response(html,{headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"}});
 }
 if(name.endsWith(".js"))return new Response((await file.text()).replaceAll("https://xorus-api.pitlane-taksimaga.workers.dev","").replaceAll("xorus-token-v1","xorus-"+prefix),{headers:{"Content-Type":"text/javascript;charset=utf-8"}});
 if(name.endsWith(".css"))return new Response((await file.text()).replaceAll("https://cdn.jsdelivr.net/npm/@fontsource-variable/onest@5/files/","/"),{headers:{"Content-Type":"text/css;charset=utf-8"}});
 return new Response(file);
}});
