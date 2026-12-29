// Linux + Bun. No remote target, credential, data directory or proxy is accepted.
import {lab} from "./rf-hour";
import {profileReads} from "./profile-rf-reads";
import {Database} from "bun:sqlite";
import assert from "node:assert/strict";
import {getOpsHealthSummary} from "../worker/src/monitoring";
import {renameSync,unlinkSync,mkdtempSync,readFileSync,writeFileSync,rmSync,statSync,mkdirSync} from "node:fs";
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
assert(["smoke","full","race","sustain","endurance","fault","hour","hour-smoke"].includes(profile));
const out=".wbuild/rf-"+profile;
mkdirSync(out,{recursive:true});
const hour=profile==="hour"||profile==="hour-smoke";
const root=mkdtempSync((hour?process.cwd()+"/.wbuild":tmpdir())+"/xorus-bench-");
const env={...config,XORUS_KUPOL_RULES_FILE:root+"/rules"};
writeFileSync(env.XORUS_KUPOL_RULES_FILE,JSON.stringify(testRules));
let stage:ReturnType<typeof lab>|undefined;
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
        assert.equal(id,i+1+(hour?3:0));
        a.run("INSERT INTO sessions(token,user_id,created_at,expires_at,mfa) VALUES(?,?,?,?,1)",tokens[i],id,ts,ts+(hour?7200000:3600000));
        if(i%2===0)a.ledgerAdd(id,null,"topup",30000,"Синтетический баланс");
        else if(i%4===1)a.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",
          id,"Напишу сценарий",task.desc,task.cat,1200,2,ts-i);
      }
      for(let i=0;i<1500;i++){
        const buyer=(hour?4:1)+(i%500)*2;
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
  if(stage){
    proc=await stage.start();
    base=stage.origin+"/api/";
    return;
  }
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
  if(stage){await stage.stop();proc=undefined;return}
  if(!proc)return;
  const p=proc;
  p.kill(signal);
  const timer=setTimeout(()=>p.kill("SIGKILL"),5000);
  try{const code=await p.exited;if(signal==="SIGTERM")assert.equal(code,0)}finally{clearTimeout(timer);proc=undefined}
}
let active=0,peak=0,begin=0;
type Sample=[number,string,number,number,number];
let samples:Sample[]=[];
let attempts:{tag:string;status:number;reason:string;retry:boolean;at:number}[]=[];
async function request(tag:string,i:number,path:string,body?:any,expected=true,retried=false){
  const t=now(),binary=body instanceof Uint8Array;
  let status=0,bytes=0,data:any;
  peak=Math.max(peak,++active);
  try{
    const res=await fetch(base+path,{tls:stage?.tls,redirect:"error",method:body?"POST":"GET",signal:AbortSignal.timeout(5000),
      headers:{Origin:stage?.origin??origin,Authorization:"Bearer "+tokens[i],"Content-Type":binary?"text/plain":"application/json"},
      body:binary?body:JSON.stringify(body)});
    const buf=await res.arrayBuffer();
    bytes=buf.byteLength;
    data=res.headers.get("content-type")?.includes("json")?JSON.parse(new TextDecoder().decode(buf)):new Uint8Array(buf);
    status=res.status;
    if(status===200&&data.ok===false)status=-2;
  }catch(e:any){
    status=e.name==="TimeoutError"?-1:0;
    if(stage){
      // A lost response can follow a committed write. Only replay a read or a keyed submit once.
      const retry=!retried&&(!body||tag==="message"||tag==="publish"||tag==="upload");
      const reason=["TimeoutError","AbortError","SyntaxError","ConnectionClosed","ECONNRESET","EPIPE","ECONNREFUSED","ETIMEDOUT","ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE","TypeError"]
        .find(name=>name===e.code||name===e.name)??"other";
      attempts.push({tag,status,reason,retry,at:Math.round(t-begin)});
    }
  }
  finally{active--;samples.push([Math.round(t-begin),tag,status,Math.round((now()-t)*1000),bytes])}
  if(stage&&!retried&&(status===0||status===-1)&&(!body||tag==="message"||tag==="publish"||tag==="upload")){
    await Bun.sleep(100);
    return request(tag,i,path,body,expected,true);
  }
  if(!expected)return {status,data};
  if(status!==200)throw Error(tag+" "+status+" "+(data?.error||data?.reason||""));
  return data;
}
const publish=(i:number,id=crypto.randomUUID())=>request("publish",i,"tasks",{...task,requestId:id});
const respond=(i:number,t:number)=>request("respond",i,"tasks/"+t+"/respond",{text:"Предложу два варианта"});
const offer=(i:number,c:number)=>request("offer",i,"chats/"+c+"/offers",{amount:1500,days:3,doneText:"Сценарий для видео"});
const upload=(i:number,d:number,expected=true)=>request("upload",i,"deals/"+d+"/files?role=delivery&name=scene.txt"+(stage?"&requestId="+crypto.randomUUID():""),file,expected);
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
function usage(pid=proc!.pid){
  const fields=readFileSync("/proc/"+pid+"/stat","utf8").split(" ");
  const mem=readFileSync("/proc/"+pid+"/status","utf8").match(/VmRSS:\s+(\d+)/);
  return {cpu:(+fields[13]+ +fields[14])/ticks,rss:Number(mem?.[1])/1024};
}
const pct=(a:number[],p:number)=>round(a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]);
const report:any={bun:Bun.version,cpu:availableParallelism(),ram:totalmem(),phases:[]};
const endurance=profile==="endurance";
const snapshots=[1,10,20,29];
async function profileCopies(){
  for(const number of snapshots){
    const dataDir=root+"/copy"+number;
    const copy=await openRfDatabase({...options,dataDir,backupDir:dataDir+"/kv"});
    try{
      const result=await profileReads(copy.api,dataDir+"/xorus.sqlite");
      writeFileSync(out+"/profile"+number+".json",JSON.stringify(result,null,2)+"\n");
    }finally{await copy.close()}
  }
}
async function probe(number=0){
  // A short, read-only connection between windows. Never request a checkpoint.
  const path=root+"/db/xorus.sqlite";
  const db=new Database(path,{readonly:true});
  try{
    const tables=["tasks","messages","ledger","deals","deal_events","chats","offers","files",
      "file_chunks","rl","ops_events","security_events","sessions","notifications"];
    const counts=Object.fromEntries(tables.filter(t=>db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t))
      .map(t=>[t,(db.query("SELECT count(*) n FROM "+t).get() as any).n]));
    if(!hour&&snapshots.includes(number)){
      const dir=root+"/copy"+number;
      mkdirSync(dir);
      writeFileSync(dir+"/xorus.sqlite",db.serialize());
    }
    const metrics=await (await fetch((stage?.local??origin+":"+new URL(base).port)+"/_rf/metrics",
      {redirect:"error",signal:AbortSignal.timeout(3000)})).json();
    return {counts,metrics,bytes:statSync(path).size,wal:statSync(path+"-wal",{throwIfNoEntry:false})?.size??0};
  }finally{db.close()}
}
async function bench(){
  if(stage)for(const token of tokens.slice(0,12))await stage.connect(token);
  const first=await lifecycle(0);
  let index=0,deals=0,logins=0;
  const full=profile==="full",long=profile==="sustain"||endurance;
  if(endurance||hour)report.initial=await probe();
  const phases:[string,number,number,number][] = hour?
    (profile==="hour"?["fixed1","fixed2",...Array.from({length:120},(_,i)=>"mixed"+(i+1)),"grown1","grown2"]:["fixed1","mixed1","grown1"])
      .map(name=>[name,1000,5000,profile==="hour"?6:1] as [string,number,number,number]):long?
    Array.from({length:endurance?30:6},(_,i)=>["window"+(i+1),1000,5000,6] as [string,number,number,number]):full?
    [...[10,50,100,250,500,1000].map(n=>["step"+n,n,5000,1] as [string,number,number,number]),
     ["steady",250,5000,4],["spike",1000,1000,1],["recover",100,5000,2],["soak",100,5000,12]]:
    [["smoke",100,1000,1]];
  for(const [name,vu,interval,cycles] of phases){
    samples=[];attempts=[];peak=0;begin=now();
    const u=usage(),lag:number[]=[];
    const edge=stage?usage(stage.edgePid()):undefined;
    let edgeRss=edge?.rss??0;
    const mixed=name.startsWith("mixed"),fixed=hour&&!mixed;
    const number=Number(name.replace(/^\D+/,""));
    let archive:Promise<void>|undefined;
    if(stage&&mixed&&(profile==="hour-smoke"||[10,60,110].includes(number))){
      const lab=stage;
      archive=Bun.sleep(2000).then(()=>lab.backup(number));
      archive.catch(()=>{}); // awaited after the measured window
    }
    let rss=u.rss,failures=0;
    const timer=setInterval(()=>{
      rss=Math.max(rss,usage().rss);
      if(stage)edgeRss=Math.max(edgeRss,usage(stage.edgePid()).rss);
    },100);
    async function run(id:number){
      for(let k=0;k<cycles;k++){
        const due=begin+k*interval+id*interval/vu;
        await Bun.sleep(Math.max(0,due-now()));
        lag.push(now()-due);
        const seq=index++;
        // Rotate actions across sessions for the long run. Stay within the single-IP login quota.
        const cycle=hour?6*(number-1)+k:endurance?6*report.phases.length+k:Math.floor(seq/1000);
        const op=hour||long?(id*37+cycle)%100:seq%100;
        // Half as many coordinated publications as endurance, within 10 per buyer per hour.
        const workflow=op===0 && (!hour || (mixed&&id<500));
        // Independent sessions. Deal workflows explicitly coordinate a buyer and an artist.
        try{
          if(workflow)await lifecycle(2*(++deals%500));
          else if(hour ? (mixed&&op===1&&id<100&&cycle%4===0) : long ? (op===1 && id<100 && (!endurance||cycle%4===0)) : seq%200===1){
            const i=hour?800+(++logins%200):900+ ++logins;
            const r=await request("login",i,"auth/login",{login:"fixture"+i,password});
            assert.equal(r.user.id,i+1+(hour?3:0));tokens[i]=r.token;
          }
          else if(op<30)await request("feed",id,"task-feed?page="+((hour?id+cycle:seq)%4+1));
          else if(op<45)await request("filter",id,"task-feed?cat="+encodeURIComponent("Тексты")+"&minBudget=1000");
          else if(op<60)await request("search",id,"task-feed?q="+encodeURIComponent("маяк"));
          else if(op<70)await request("services",id,"services?page=1");
          else if(op<80)await request("state",0,"deals/"+first.d);
          else if(op<(fixed?96:90))await request("chat",id,"chats/"+(1+(id>>1)));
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
    if(stage&&edge){
      const last=usage(stage.edgePid());
      await archive;
      Object.assign(row,{attempts,edgeCpu:round((last.cpu-edge.cpu)*1e5/elapsed),edgeRss:round(Math.max(last.rss,edgeRss)),live:stage.live()});
      report.archives=stage.archives;
    }
    if(endurance||hour){
      const byType=Object.fromEntries([...new Set(samples.map(s=>s[1]))].sort().map(tag=>{
        const a=samples.filter(s=>s[1]===tag),ms=a.map(s=>s[3]/1000);
        return [tag,{n:a.length,p50:pct(ms,.5),p95:pct(ms,.95),p99:pct(ms,.99),
          avgBytes:round(a.reduce((n,s)=>n+s[4],0)/a.length)}];
      }));
      Object.assign(row,{byType,...await probe(report.phases.length+1)});
    }
    report.phases.push(row);
    console.log(JSON.stringify({...row,byType:undefined,metrics:undefined}));
    writeFileSync(out+"/summary.json",JSON.stringify(report,null,2)+"\n");
    writeFileSync(out+"/"+name+".jsonl",samples.map(s=>JSON.stringify(s)).join("\n")+"\n");
    if(stage){
      assert(!failures,"Stop on first failed window");
      assert(stage.live().open===12,"Lost live channel");
      if(report.phases.length>=4&&report.phases.slice(-4).every((p:any)=>p.p95>250))throw Error("Latency gate, p95 > 250ms for 2 minutes");
    }
  }
}

async function faults(){
  // Run in-process only for this test so the limit is scoped to the throwaway SQLite connection.
  const app=await startRfServer({...options,host:"127.0.0.1",port:0});
  base=origin+":"+app.server.port+"/api/";
  const a=app.api,kv=root+"/kv";
  try{
    const health=await request("health",0,"health");
    assert(health.payments==="test"&&!health.registrationOpen&&!health.ai.active&&!health.emailLoginEnabled);
    const t=await publish(0),c=await respond(1,t.id),o=await offer(0,c.chatId);
    const d=(await request("choose",1,"offers/"+o.offerId+"/accept",{})).dealId;
    assert.equal((await pay(0,d)).deal.stage,"held");
    const saved=(await upload(1,d)).file.id;
    const key=crypto.randomUUID();
    const path="deals/"+d+"/files?role=delivery&name=chapter.txt&requestId="+key;
    const body=new TextEncoder().encode("A synthetic chapter for the pilot.\n".repeat(30000));
    const retry=()=>request("chapter",1,path,body,false);
    const state=()=>a.one(`SELECT (SELECT COUNT(*) FROM files) files,
      (SELECT COUNT(*) FROM file_chunks) chunks,
      (SELECT COUNT(*) FROM deal_events) events,
      (SELECT COUNT(*) FROM ledger) entries,
      (SELECT COUNT(*) FROM ledger WHERE type='hold') holds`);
    const initial=state();
    assert(initial.files===1 && initial.holds===1);
    const limit=a.one("PRAGMA main.max_page_count").max_page_count;
    const pages=a.one("PRAGMA main.page_count").page_count;
    const cap=pages+16;
    assert.equal(a.one("PRAGMA main.max_page_count="+cap).max_page_count,cap);
    const full=await retry();
    assert.equal(full.status,503);
    assert.deepEqual(state(),initial);
    a.sql.exec("PRAGMA main.max_page_count="+limit);
    a.sql.exec("PRAGMA query_only=ON");
    const readOnly=await retry();
    assert.equal(readOnly.status,503);
    assert.deepEqual(state(),initial);
    a.sql.exec("PRAGMA query_only=OFF");
    assert.deepEqual(await request("preserved",0,"files/"+saved),file);
    const ok=await retry();
    assert.equal(ok.status,200);
    assert.equal((await retry()).data.file.id,ok.data.file.id);
    assert.deepEqual(await request("download",0,"files/"+ok.data.file.id),body);
    assert.deepEqual(state(),{...initial,files:2,chunks:1+Math.ceil(body.length/262144),events:initial.events+1});
    assert.equal(a.one("PRAGMA integrity_check").integrity_check,"ok");
    // Lose only the temporary KV path. The previous manifest must still be readable on recovery.
    const previous=await a.exportChunkedBackup();
    renameSync(kv,kv+".saved");
    writeFileSync(kv,"unavailable");
    try{await assert.rejects(a.exportChunkedBackup())}
    finally{unlinkSync(kv);renameSync(kv+".saved",kv)}
    const restored=await openRfDatabase({...options,dataDir:root+"/restored",env:{...env,ISOLATED_TEST:"1"}});
    try{
      await restored.api.restoreChunked({backupId:previous.manifest.backupId});
      assert.equal(restored.api.one("SELECT COUNT(*) n FROM files").n,2);
      const chunks=restored.api.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx",ok.data.file.id);
      assert.deepEqual(Buffer.concat(chunks.map(x=>Buffer.from(x.data))),Buffer.from(body));
    }finally{await restored.close()}
    // Exercise cleanup and the actual health reader, without issuing an alarm on any other process.
    const ts=Date.now();
    a.tx(()=>{
      for(let i=0;i<1100;i++)a.recordOps({category:"system",level:"info",event:"fixture",message:"sample"+i});
      for(let i=0;i<520;i++)a.run("INSERT INTO rl(k,n,start,win) VALUES(?,1,0,1)","fixture"+i);
      a.run("INSERT INTO rl(k,n,start,win) VALUES('keep',1,?,60000)",ts);
      a.run("INSERT INTO security_events(user_id,event,created_at) VALUES(1,'login',0),(1,'login',?)",ts);
    });
    const journal=getOpsHealthSummary(a,{version:"fixture",backupStatus:null,recentLimit:30});
    assert(journal.recentEvents.length===30 && journal.recentEvents[0].message==="sample1099");
    const retained=a.one("SELECT COUNT(*) n FROM ops_events").n;
    assert(retained<=1001 && retained>=1000);
    const expired=()=>a.one("SELECT COUNT(*) n FROM rl WHERE k GLOB 'fixture*'").n;
    await a.alarm();
    assert.equal(expired(),20);
    await a.alarm();
    assert.equal(expired(),0);
    assert(a.one("SELECT 1 FROM rl WHERE k='keep'"));
    assert.equal(a.one("SELECT COUNT(*) n FROM security_events WHERE created_at=?",ts).n,1);
    assert(!a.one("SELECT 1 FROM security_events WHERE created_at=0"));
    report.fault={full:full.status,readOnly:readOnly.status,retry:ok.status,bytes:body.length,
      before:initial,after:state(),kvRestored:true,journalRows:retained,expiredCleared:520};
    console.log(report.fault);
  }finally{await app.stop()}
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
  if(hour)stage=lab(root);
  await seed();
  report.dbBytes=dbSize();
  if(profile!=="fault")await start();
  if(profile==="fault")await faults();
  else if(profile==="race")await races();
  else {
    await bench();
    const res=await fetch((stage?.local??origin+":"+new URL(base).port)+"/_rf/metrics",{redirect:"error"});
    if(res.ok)report.metrics=await res.json();
    await stop();
    await inspectMoney();
    if(stage){
      assert(stage.live().sync>0);
      assert.equal(report.checks.paid,profile==="hour"?3601:6);
      report.restore=stage.restore(file);
    }
    if(endurance)await profileCopies();
    assert(report.phases.every((p:any)=>p.failures===0),"Failed operations, inspect summary");
  }
}finally{
  await stop();
  report.finalBytes=dbSize();
  writeFileSync(out+"/summary.json",JSON.stringify(report,null,2)+"\n");
  rmSync(root,{recursive:true,force:true});
}
