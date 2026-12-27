// A repeatable in-process HTTP handler burst. This does not measure network or host capacity.
import {fixture} from "./test-feed";
import {blank} from "../shared/studio";
import {randomPreviewToken} from "../worker/src/radar-sites";
import assert from "node:assert/strict";
const db=await fixture();db.env.XORUS_STUDIO="1";
async function route(path:string,token:string,body?:object,ip="127.0.0.1"){
 const res=await db.fetch(new Request("http://localhost"+path,{method:body?"POST":"GET",
   headers:{Authorization:"Bearer "+token,"CF-Connecting-IP":ip},body:body?JSON.stringify(body):undefined}));
 assert.equal(res.status,200,path.startsWith("/preview/")?"read":path);
 return res;
}
const cases=[];
for(let i=0;i<100;i++){
 const owner=db.run("INSERT INTO users(name,login,role,consent,created_at) VALUES(?,?,'customer',1,1)","Тест "+i,"burst"+i);
 const token=randomPreviewToken();
 db.run("INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)",token,owner,Date.now()+3600000);
 const id=db.run("INSERT INTO radar_companies(user_id,name,city,niche,created_at,updated_at) VALUES(?,'Тест','Омск','Кафе',1,1)",owner);
 const path="/api/radar/companies/"+id+"/studio";
 await route(path,token,{});
 const document={...blank("Пример"),title:"Проект №"+i+"."};
 await route(path+"/save",token,{revision:0,document});
 const link:any=await (await route(path+"/publish",token,{key:crypto.randomUUID(),ttl:24,revision:1})).json();
 cases.push({token,path,document,url:"/preview/"+link.links[0].token});
}
const reads:number[]=[],writes:number[]=[];
await Promise.all(Array.from({length:1100},async(_,i)=>{
 const {token,path,document,url}=cases[i%100],start=performance.now();
 if(i%11===0){
   const resp:any=await (await route(path+"/save",token,{revision:1,document:{...document,title:"Версия "+i}})).json();
   assert.equal(resp.revision,2);writes.push(performance.now()-start);
 }else{
   const text=await (await route(url,"",undefined,"192.0.2."+i%240)).text();
   assert(text.includes(document.title)&&!text.includes("Версия "));reads.push(performance.now()-start);
 }
}));
assert.equal(db.one("SELECT count(*) n FROM studio_projects WHERE revision=2").n,100);
for(const times of [reads,writes]){
 times.sort((a,b)=>a-b);
 console.log(times===reads?"read":"write",times.length,"p95 ms",times[Math.ceil(times.length*.95)-1].toFixed(1));
}
