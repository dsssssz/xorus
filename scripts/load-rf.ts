// Linux + Bun. No remote target, credential, data directory or proxy is accepted.
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,statSync,mkdirSync} from "node:fs";
import {availableParallelism,totalmem,tmpdir} from "node:os";
import {randomBytes,pbkdf2Sync} from "node:crypto";
import {openRfDatabase,startRfServer} from "../server/rf-server";
import {testRules} from "./test-feed";

const origin="http://127.0.0.1";
const config={XORUS_PILOT:"1",DEMO_LOGIN:"0",XORUS_ALLOW_PUBLIC_REGISTRATION:"0",PAYMENTS_MODE:"test",
  ALLOWED_ORIGINS:origin,XORUS_MAIL_PROVIDER:"off"};
if(process.argv[2]==="--serve"){
  // Fail closed even if a new provider becomes enabled by default.
  globalThis.fetch=async()=>{throw Error("Offline load fixture")};
  const root=process.cwd();
  assert(root.split("/").pop()!.startsWith("xorus-bench-"));
  const {server,stop}=await startRfServer({host:"127.0.0.1",port:0,env:{...config,XORUS_KUPOL_RULES_FILE:root+"/rules"},
    dataDir:root+"/db",backupDir:root+"/kv"});
  process.once("SIGTERM",()=>void stop().then(()=>process.exit(0)));
  console.log("PORT",server.port);
  await new Promise(()=>{});
}

const profile=process.argv[2]||"smoke";
assert(["smoke","full","race","sustain"].includes(profile));
const out=".wbuild/rf-"+profile;
mkdirSync(out,{recursive:true});
const root=mkdtempSync(tmpdir()+"/xorus-bench-");
const env={...config,XORUS_KUPOL_RULES_FILE:root+"/rules"};
writeFileSync(env.XORUS_KUPOL_RULES_FILE,JSON.stringify(testRules));
const options={dataDir:root+"/db",backupDir:root+"/kv",env};
const password=randomBytes(18).toString("hex");
const tokens=Array.from({length:1000},()=>randomBytes(24).toString("hex"));
const task={title:"Подготовить сценарий ролика",desc:"Написать сценарий о путешествии для короткого видео",cat:"Тексты",price:1500,days:3,deliveryFormat:"text"};
const file=new TextEncoder().encode("A short synthetic script for the sample scene.\n".repeat(64));
const now=()=>performance.now();
const round=(x:number)=>Math.round(x*10)/10;
let proc:Bun.Subprocess|undefined, base="";
async function inspectMoney(){
  const db=await openRfDatabase(options);
  try{
    const a=db.api;
    const counts=a.one(`SELECT COUNT(*) deals, SUM(stage='paid') paid, COUNT(DISTINCT task_id) tasks FROM deals`);
    const invalid=a.one(`SELECT COUNT(*) n FROM deals d WHERE
      (SELECT COUNT(*) FROM ledger WHERE deal_id=d.id AND type='hold')<>1 OR
      (SELECT COUNT(*) FROM ledger WHERE deal_id=d.id AND type='release')<>1 OR
      (SELECT COUNT(*) FROM ledger WHERE deal_id=d.id AND type='refund')<>0`);
    const negative=a.one("SELECT COUNT(*) n FROM (SELECT user_id FROM ledger GROUP BY user_id HAVING sum(amount)<0)");
    const duplicates=a.one("SELECT count(*) n FROM (SELECT chat_id,sender_id,client_msg_id FROM messages WHERE client_msg_id IS NOT NULL GROUP BY 1,2,3 HAVING count(*)>1)");
    report.checks={...counts,invalid:invalid.n,negative:negative.n,duplicateMessages:duplicates.n};
    assert.equal(counts.paid,counts.deals);
    assert.equal(counts.tasks,counts.deals);
    assert.equal(invalid.n+negative.n+duplicates.n,0);
  }finally{await db.close()}
}
const dbSize=()=>statSync(root+"/db/xorus.sqlite").size;
async function seed(){
  const db=await openRfDatabase(options);
  try{
    const a=db.api,ts=Date.now(),salt=randomBytes(16);
    const hash="pbkdf2:100000:"+pbkdf2Sync(password,salt,100000,32,"sha256").toString("base64");
    a.tx(()=>{
      for(let i=0;i<1000;i++){
        const id=a.run(`INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,created_at,
          terms_at,age_verified_at,verified_email) VALUES(?,?,?,'18+',?,?,1,0,?,?,?,?)`,
          "fixture"+i,i%2?"Автор":"Студия",i%2?"teen":"customer",hash,salt.toString("base64"),ts,ts,ts,i+"@example.invalid");
        assert.equal(id,i+1);
        a.run("INSERT INTO sessions(token,user_id,created_at,expires_at,mfa) VALUES(?,?,?,?,1)",tokens[i],id,ts,ts+3600000);
        if(i%2===0)a.ledgerAdd(id,null,"topup",30000,"Синтетический баланс");
        else if(i%4===1)a.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",
          id,"Напишу сценарий",task.desc,task.cat,1200,2,ts-i);
      }
      for(let i=0;i<1500;i++){
        const buyer=1+(i%500)*2;
        a.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)",
          buyer,i%3?"Текст для канала":"Сценарий о маяке",task.desc,["Тексты","Монтаж","Оформление"][i%3],
          800+i*2,2,ts-i*1000,ts+86400000);
        if(i<500){
          const ch=a.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at) VALUES(?,?,?,?)",i+1,buyer,buyer+1,ts);
          for(let j=0;j<6;j++)a.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,?,'text',?,?,?)",
            ch,buyer+j%2,"Обсудим сроки","Обсудим сроки",ts+j);
        }
      }
    });
  }finally{await db.close()}
}
async function start(){
  const child=Bun.spawn([process.execPath,"--no-env-file",import.meta.path,"--serve"],{
    cwd:root,env:{},stdout:"pipe",stderr:"inherit"});
  proc=child;
  let log="";
  void(async()=>{for await(const part of child.stdout)log+=new TextDecoder().decode(part)})();
  for(let n=0;n<500&&!/PORT (\d+)\n/.test(log)&&child.exitCode===null;n++)await Bun.sleep(10);
  const port=log.match(/PORT (\d+)\n/)?.[1];
  assert(port,"No loopback process");
  base=origin+":"+port+"/api/";
  const h=await (await fetch(base+"health",{redirect:"error",signal:AbortSignal.timeout(3000)})).json();
  assert(h.ok&&h.kupolRules&&!h.registrationOpen&&!h.demoLogin&&!h.emailLoginEnabled&&!h.ai.active&&h.payments==="test");
}
async function stop(signal:"SIGTERM"|"SIGKILL"="SIGTERM"){
  if(!proc)return;
  const p=proc;
  p.kill(signal);
  const timer=setTimeout(()=>p.kill("SIGKILL"),5000);
  try{const code=await p.exited;if(signal==="SIGTERM")assert.equal(code,0)}finally{clearTimeout(timer);proc=undefined}
}
let active=0,peak=0,begin=0;
type Sample=[number,string,number,number,number];
let samples:Sample[]=[];
async function request(tag:string,i:number,path:string,body?:any,expected=true){
  const t=now(),binary=body instanceof Uint8Array;
  let status=0,bytes=0,data:any;
  peak=Math.max(peak,++active);
  try{
    const res=await fetch(base+path,{redirect:"error",method:body?"POST":"GET",signal:AbortSignal.timeout(5000),
      headers:{Origin:origin,Authorization:"Bearer "+tokens[i],"Content-Type":binary?"text/plain":"application/json"},
      body:binary?body:JSON.stringify(body)});
    const buf=await res.arrayBuffer();
    bytes=buf.byteLength;
    data=res.headers.get("content-type")?.includes("json")?JSON.parse(new TextDecoder().decode(buf)):new Uint8Array(buf);
    status=res.status;
    if(status===200&&data.ok===false)status=-2;
  }catch(e:any){status=e.name==="TimeoutError"?-1:0}
  finally{active--;samples.push([Math.round(t-begin),tag,status,Math.round((now()-t)*1000),bytes])}
  if(!expected)return {status,data};
  if(status!==200)throw Error(tag+" "+status+" "+(data?.error||data?.reason||""));
  return data;
}
const publish=(i:number,id=crypto.randomUUID())=>request("publish",i,"tasks",{...task,requestId:id});
const respond=(i:number,t:number)=>request("respond",i,"tasks/"+t+"/respond",{text:"Предложу два варианта"});
const offer=(i:number,c:number)=>request("offer",i,"chats/"+c+"/offers",{amount:1500,days:3,doneText:"Сценарий для видео"});
const upload=(i:number,d:number,expected=true)=>request("upload",i,"deals/"+d+"/files?role=delivery&name=scene.txt",file,expected);
const pay=(i:number,d:number)=>request("reserve",i,"deals/"+d+"/pay",{});
async function lifecycle(i:number){
  const t=await publish(i),c=await respond(i+1,t.id),o=await offer(i,c.chatId);
  const d=(await request("choose",i+1,"offers/"+o.offerId+"/accept",{})).dealId;
  assert.equal((await pay(i,d)).deal.stage,"held");
  const f=(await upload(i+1,d)).file.id;
  assert.deepEqual(await request("file",i,"files/"+f),file);
  await request("deliver",i+1,"deals/"+d+"/deliver",{note:"Готовый сценарий"});
  assert.equal((await request("accept",i,"deals/"+d+"/accept",{})).deal.stage,"paid");
  return {d,c:c.chatId,f};
}

const ticks=Number(Bun.spawnSync(["getconf","CLK_TCK"]).stdout.toString());
function usage(){
  const fields=readFileSync("/proc/"+proc!.pid+"/stat","utf8").split(" ");
  const mem=readFileSync("/proc/"+proc!.pid+"/status","utf8").match(/VmRSS:\s+(\d+)/);
  return {cpu:(+fields[13]+ +fields[14])/ticks,rss:Number(mem?.[1])/1024};
}
const pct=(a:number[],p:number)=>round(a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]);
const report:any={bun:Bun.version,cpu:availableParallelism(),ram:totalmem(),phases:[]};
async function bench(){
  const first=await lifecycle(0);
  let index=0,deals=0,logins=0;
  const full=profile==="full",long=profile==="sustain";
  const phases:[string,number,number,number][] = long?
    Array.from({length:6},(_,i)=>["window"+(i+1),1000,5000,6] as [string,number,number,number]):full?
    [...[10,50,100,250,500,1000].map(n=>["step"+n,n,5000,1] as [string,number,number,number]),
     ["steady",250,5000,4],["spike",1000,1000,1],["recover",100,5000,2],["soak",100,5000,12]]:
    [["smoke",100,1000,1]];
  for(const [name,vu,interval,cycles] of phases){
    samples=[];peak=0;begin=now();
    const u=usage(),lag:number[]=[];
    let rss=u.rss,failures=0;
    const timer=setInterval(()=>rss=Math.max(rss,usage().rss),100);
    async function run(id:number){
      for(let k=0;k<cycles;k++){
        const due=begin+k*interval+id*interval/vu;
        await Bun.sleep(Math.max(0,due-now()));
        lag.push(now()-due);
        const seq=index++;
        // Rotate actions across sessions for the long run. Stay within the single-IP login quota.
        const op=long?(id*37+Math.floor(seq/1000))%100:seq%100;
        // Independent sessions. Deal workflows explicitly coordinate a buyer and an artist.
        try{
          if(op===0)await lifecycle(2*(++deals));
          else if(long ? (op===1 && id<100) : seq%200===1){
            const i=900+ ++logins;
            const r=await request("login",i,"auth/login",{login:"fixture"+i,password});
            assert.equal(r.user.id,i+1);tokens[i]=r.token;
          }
          else if(op<30)await request("feed",id,"task-feed?page="+(seq%4+1));
          else if(op<45)await request("filter",id,"task-feed?cat="+encodeURIComponent("Тексты")+"&minBudget=1000");
          else if(op<60)await request("search",id,"task-feed?q="+encodeURIComponent("маяк"));
          else if(op<70)await request("services",id,"services?page=1");
          else if(op<80)await request("state",0,"deals/"+first.d);
          else if(op<90)await request("chat",id,"chats/"+(1+(id>>1)));
          else if(op<96)await request("message",id,"chats/"+(1+(id>>1))+"/messages",{text:"Обсудим результат",clientMsgId:"load-"+seq});
          else await request("file",0,"files/"+first.f);
        }catch(e){ if(++failures<=2)console.error(name,String(e).slice(0,140)) }
      }
    }
    await Promise.all([...Array.from({length:vu},(_,i)=>run(i)),Bun.sleep(interval*cycles)]);
    const elapsed=now()-begin;
    clearInterval(timer);
    const end=usage(),lat=samples.map(s=>s[3]/1000);
    const row={name,vu,interval,cycles,ms:Math.round(elapsed),peak,requests:samples.length,
      rps:round(samples.length*1000/elapsed),p50:pct(lat,.5),p95:pct(lat,.95),p99:pct(lat,.99),lag95:pct(lag,.95),
      errors:samples.filter(s=>s[2]!==200).length,timeouts:samples.filter(s=>s[2]===-1).length,failures,
      cpu:round((end.cpu-u.cpu)*1e5/elapsed),rss:round(Math.max(rss,end.rss))};
    report.phases.push(row);
    console.log(JSON.stringify(row));
    writeFileSync(out+"/summary.json",JSON.stringify(report,null,2)+"\n");
    writeFileSync(out+"/"+name+".jsonl",samples.map(s=>JSON.stringify(s)).join("\n")+"\n");
  }
}

async function races(){
  const parallel=(n:number,f:(i:number)=>Promise<any>)=>Promise.all(Array.from({length:n},(_,i)=>f(i)));
  const key=crypto.randomUUID(),posts=await parallel(6,()=>publish(0,key));
  const t=posts[0].id;
  assert.equal(new Set(posts.map(x=>x.id)).size,1);
  const replies=await parallel(20,i=>request("reply",2*i+1,"tasks/"+t+"/respond",{text:"Сделаю сценарий"},false));
  const ok=replies.map((x,i)=>({...x,i:2*i+1})).filter(x=>x.status===200);
  assert.equal(ok.length,15);
  const offers=await Promise.all(ok.slice(0,8).map(async x=>({...x,...await offer(0,x.data.chatId)})));
  const claims=await Promise.all(offers.map(x=>request("claim",x.i,"offers/"+x.offerId+"/accept",{},false)));
  assert.equal(claims.filter(x=>x.status===200).length,1);
  const j=claims.findIndex(x=>x.status===200),artist=offers[j].i,ch=offers[j].data.chatId;
  const d=claims[j].data.dealId,path="deals/"+d;
  const holds=await parallel(8,()=>request("reserve",0,path+"/pay",{},false));
  assert.equal(holds.filter(x=>x.status===200).length,1);
  const message=(text:string,expected=true)=>request("msg",0,"chats/"+ch+"/messages",{text,clientMsgId:"repeat-one"},expected);
  const msgs=await parallel(8,()=>message("Проверим детали"));
  assert.equal(new Set(msgs.map(x=>x.id)).size,1);
  const clash=await message("Другая версия",false);
  const uploadPath=path+"/files?role=delivery&name=scene.txt&requestId="+crypto.randomUUID();
  const files=await parallel(6,()=>request("upload",artist,uploadPath,file));
  const id=files[0].file.id;
  const wrong=Uint8Array.from(file);
  wrong[0]=66;
  const conflict=await request("conflict",artist,uploadPath,wrong,false);
  console.log("After retries: unique files",new Set(files.map(f=>f.file.id)).size,"conflicts",clash.status,conflict.status);
  assert.equal(new Set(files.map(f=>f.file.id)).size,1);
  assert.equal(clash.status,409);
  assert.equal(conflict.status,409);
  for(const target of [path,"files/"+id,"chats/"+ch]){
    const x=await request("foreign",400,target,undefined,false);
    assert([403,404].includes(x.status));
  }
  assert.deepEqual(await request("download",0,"files/"+id),file);
  await request("deliver",artist,path+"/deliver",{note:"Результат готов"});
  const finish=await parallel(8,n=>request("finish",0,path+(n%2?"/accept":"/dispute"),
    n%2?{}:{reason:"Требования к сценарию не соблюдены"},false));
  assert.equal(finish.filter(x=>x.status===200).length,1);
  const final=(await request("state",0,path)).deal.stage;
  assert(["paid","dispute"].includes(final));
  const crashAt=now();
  await stop("SIGKILL");
  await start();
  assert.deepEqual(await request("download",0,"files/"+id),file);
  assert.equal((await request("state",0,path)).deal.stage,final);
  assert.equal((await message("Проверим детали")).id,msgs[0].id);
  const restartMs=round(now()-crashAt);
  await stop();
  const source=await openRfDatabase(options);
  const a=source.api;
  const verify=(api:typeof a)=>{
    assert.equal(api.one("SELECT COUNT(*) n FROM deals WHERE task_id=?",t).n,1);
    assert.equal(api.one("SELECT COUNT(*) n FROM messages WHERE chat_id=? AND client_msg_id=?",ch,"repeat-one").n,1);
    assert.equal(api.one("SELECT COUNT(*) n FROM deal_events WHERE deal_id=? AND type='file'",d).n,1);
    assert.equal(api.one("SELECT COUNT(*) n FROM ledger WHERE deal_id=? AND type='hold'",d).n,1);
    assert.equal(api.one("SELECT COUNT(*) n FROM ledger WHERE deal_id=? AND type IN ('release','refund')",d).n,final==="paid"?1:0);
    assert.equal(api.one("SELECT stage FROM deals WHERE id=?",d).stage,final);
    assert.deepEqual(new Uint8Array(api.one("SELECT data FROM file_chunks WHERE file_id=?",id).data),file);
  };
  verify(a);
  const backupAt=now();
  const {manifest}=await a.exportChunkedBackup();
  const backupMs=round(now()-backupAt);
  await source.close();
  await start();
  const later=await publish(4);
  await stop("SIGKILL");
  const lostWindowMs=round(now()-backupAt),restoreAt=now();
  const clean=await openRfDatabase({...options,dataDir:root+"/restored",env:{...env,ISOLATED_TEST:"1"}});
  const restored=await clean.api.restoreChunked({backupId:manifest.backupId});
  verify(clean.api);
  assert(!clean.api.one("SELECT id FROM tasks WHERE id=?",later.id));
  await clean.close();
  report.drill={restartMs,backupMs,lostWindowMs,restoreDbMs:round(now()-restoreAt),chunks:restored.verifiedChunks,final};
  console.log(report.drill);
}

try{
  await seed();
  report.dbBytes=dbSize();
  await start();
  if(profile==="race")await races();
  else {
    await bench();
    const res=await fetch(origin+":"+new URL(base).port+"/_rf/metrics",{redirect:"error"});
    if(res.ok)report.metrics=await res.json();
    await stop();
    await inspectMoney();
    assert(report.phases.every((p:any)=>p.failures===0),"Failed operations, inspect summary");
  }
}finally{
  await stop();
  report.finalBytes=dbSize();
  writeFileSync(out+"/summary.json",JSON.stringify(report,null,2)+"\n");
  rmSync(root,{recursive:true,force:true});
}
