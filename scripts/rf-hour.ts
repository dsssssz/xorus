// Linux only. One locally generated CA per run. No host, port or key inputs.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync,readdirSync,statSync} from "node:fs";
import {Database} from "bun:sqlite";

export function lab(root:string){
  assert(root.startsWith(process.cwd()+"/.wbuild/xorus-bench-"));
  const origin="https://localhost:19443",local="http://127.0.0.1:19787";
  const path=process.env.PATH!;
  const env={PATH:path,HOME:root,TMPDIR:root,STAGE_HOST:"localhost",STAGE_BIND:"127.0.0.1",
    STAGE_PORT:"19443",STAGE_API_PORT:"19787",STAGE_WEB:root+"/web",STAGE_CERT:root+"/server.pem",
    STAGE_KEY:root+"/server.key",STAGE_CLIENT_CA:root+"/ca.pem",XORUS_DATA_DIR:root+"/db",
    XORUS_BACKUP_DIR:root+"/kv",XORUS_KUPOL_RULES_FILE:root+"/rules",XORUS_PILOT:"1",PAYMENTS_MODE:"test",
    XORUS_ALLOW_PUBLIC_REGISTRATION:"0",DEMO_LOGIN:"0",XORUS_MAIL_PROVIDER:"off"};
  const stage=(action:string)=>[process.execPath,"--no-env-file","--preload",root+"/offline.ts","server/staging.ts",action];
  const cpu=["taskset","-c","0,1"];
  const run=(cmd:string[],extra={})=>{
    const child=Bun.spawnSync(cmd,{env:{...env,...extra},stdout:"pipe",stderr:"pipe"});
    assert.equal(child.exitCode,0,cmd[0]+" failed");
  };
  const cert=(n:string)=>readFileSync(root+"/"+n+".pem","utf8");
  function init(){
    for(const dir of ["web","db","kv","vault"])mkdirSync(root+"/"+dir,{mode:0o700});
    // This traffic generator uses only the API. Browser tests build the full assets separately.
    writeFileSync(root+"/web/stage-origin.txt",origin);
    writeFileSync(root+"/offline.ts",'globalThis.fetch=async()=>{throw Error("Offline fixture")};');
    for(const n of ["ca","vault","server","client"]){
      const base=root+"/"+n;
      const self=n==="ca"||n==="vault";
      run(["openssl","req","-new","-nodes","-newkey","rsa:2048","-subj","/CN="+n,"-keyout",base+".key",
        ...(self?["-x509","-days","1"]:[]),"-out",base+(self?".pem":".csr")]);
      if(!self){
        writeFileSync(root+"/ext",n==="server"?"subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n":"extendedKeyUsage=clientAuth\n");
        run(["openssl","x509","-req","-days","1","-in",base+".csr","-CA",root+"/ca.pem","-CAkey",
          root+"/ca.key","-CAcreateserial","-extfile",root+"/ext","-out",base+".pem"]);
      }
    }
    const password=()=>randomBytes(20).toString("hex");
    run(stage("init"),{BOOT_BUYER:password(),BOOT_ARTIST:password(),BOOT_OPERATOR:password(),
      BOOT_TOTP:Array.from(randomBytes(32),v=>"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[v%32]).join("")});
    return {ca:cert("ca"),cert:cert("client"),key:readFileSync(root+"/client.key","utf8")};
  }
  // Reserve/check both loopback addresses before starting either side of the test.
  for(const port of [19443,19787]){
    const listener=Bun.listen({hostname:"127.0.0.1",port,socket:{data(){}}});
    listener.stop(true);
  }
  const tls=init();
  let api:Bun.Subprocess|undefined,edge:Bun.Subprocess|undefined;
  const sockets:WebSocket[]=[];
  const keepAlive=setInterval(()=>{
    for(const ws of sockets)if(ws.readyState===1)ws.ping?.();
  },30000);
  let sync=0;
  const spawn=(cmd:string[])=>Bun.spawn([...cpu,...cmd],{env,stdout:"ignore",stderr:"ignore"});
  async function start(){
    api=spawn(stage("serve"));
    edge=spawn(["caddy","run","--config","deploy/staging/Caddyfile"]);
    for(let i=0;i<80;i++){
      await Bun.sleep(75);
      assert(api.exitCode===null && edge.exitCode===null,"Local stage startup failed");
      try{
        const res=await fetch(origin+"/api/health",{tls,redirect:"error",signal:AbortSignal.timeout(1000)});
        if(!res.ok)continue;
        const h=await res.json();
        assert(h.ok&&h.kupolRules&&!h.registrationOpen&&!h.demoLogin&&!h.emailLoginEnabled&&!h.ai.active&&h.payments==="test");
        assert.equal((await fetch(origin+"/_rf/metrics",{tls,redirect:"error"})).status,404);
        await assert.rejects(fetch(origin+"/api/health",{tls:{ca:tls.ca},redirect:"error",keepalive:false,signal:AbortSignal.timeout(2000)}));
        return api;
      }catch(e){if(i===79||e instanceof assert.AssertionError)throw e}
    }
    throw Error("No ready local stage");
  }
  async function connect(token:string){
    const res=await fetch(origin+"/api/live-ticket",{tls,redirect:"error",method:"POST",
      headers:{Origin:origin,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:"{}"});
    assert(res.ok);
    const {ticket}=await res.json();
    const ws=new WebSocket("wss://localhost:19443/api/live",{tls,protocols:["xorus",ticket],headers:{Origin:origin}});
    sockets.push(ws);
    ws.onmessage=e=>{if(e.data==="sync")sync++};
    for(let i=0;i<100&&ws.readyState===0;i++)await Bun.sleep(25);
    assert.equal(ws.readyState,1,"mTLS live channel");
  }
  const live=()=>({open:sockets.filter(ws=>ws.readyState===1).length,sync});
  async function stop(){
    clearInterval(keepAlive);
    for(const socket of sockets)socket.close();
    for(const child of [edge,api])if(child&&child.exitCode===null){
      child.kill("SIGTERM");
      const timeout=setTimeout(()=>child.kill("SIGKILL"),6000);
      try{await child.exited}finally{clearTimeout(timeout)}
    }
  }
  const archives:{window:number,ms:number,bytes:number}[]=[];
  async function backup(window:number){
    const start=performance.now();
    const child=spawn(["python3","deploy/staging/archive.py","backup",root+"/db",root+"/vault",root+"/vault.pem"]);
    assert.equal(await child.exited,0,"staging archive failed");
    archives.push({window,ms:Math.round(performance.now()-start),bytes:statSync(latest()).size});
  }
  function latest(){
    const files=readdirSync(root+"/vault").filter(x=>x.endsWith(".cms")).sort();
    assert(files.length>0);
    return root+"/vault/"+files.at(-1);
  }
  function restore(first:Uint8Array){
    const start=performance.now();
    run([...cpu,"python3","deploy/staging/archive.py","restore",latest(),root+"/restored",root+"/vault.key"]);
    mkdirSync(root+"/fresh-kv",{mode:0o700});
    run(stage("check"),{XORUS_DATA_DIR:root+"/restored",XORUS_BACKUP_DIR:root+"/fresh-kv"});
    const db=new Database(root+"/restored/xorus.sqlite",{readonly:true});
    try{
      const count=(sql:string)=>(db.query(sql).get() as any).n;
      assert.equal(count("SELECT COUNT(*) n FROM sessions"),0);
      const data=db.query("SELECT data FROM file_chunks WHERE file_id=1 AND idx=0").get() as any;
      assert.deepEqual(new Uint8Array(data.data),first);
      assert.equal(count("SELECT COUNT(*) n FROM (SELECT deal_id,type FROM ledger WHERE type IN ('hold','release') GROUP BY 1,2 HAVING COUNT(*)>1)"),0);
      assert.equal(count("SELECT COUNT(*) n FROM deals d WHERE stage='paid' AND (SELECT COUNT(*) FROM ledger WHERE deal_id=d.id AND type='release')<>1"),0);
      return {ms:Math.round(performance.now()-start),paid:count("SELECT COUNT(*) n FROM deals WHERE stage='paid'"),
        files:count("SELECT COUNT(*) n FROM files"),sessions:0,firstFileVerified:true};
    }finally{db.close()}
  }
  return {origin,local,tls,start,stop,connect,live,archives,backup,restore,edgePid:()=>edge!.pid};
}
