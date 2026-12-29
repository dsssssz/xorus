import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {openRfDatabase,startRfServer} from "../server/rf-server";
import {rfMetrics} from "../server/rf-metrics";
import {testRules} from "./test-feed";

const m=rfMetrics();
const finish=[m.enter(true)!,m.enter(true)!,m.enter(true)!];
assert.equal(m.enter(true),null);
m.enter(false)!(429);
finish.forEach(done=>done(200));
m.alarm(false);
assert(!m.snapshot(true).ready);
m.alarm(true);
assert(m.snapshot(true).ready && m.snapshot(true).limited===1);

const root=mkdtempSync(tmpdir()+"/rf-pressure-");
writeFileSync(root+"/rules",JSON.stringify(testRules));
const opts={host:"127.0.0.1",port:0,dataDir:root+"/db",backupDir:root+"/kv",
  env:{XORUS_PILOT:"1",XORUS_KUPOL_RULES_FILE:root+"/rules",PAYMENTS_MODE:"test"}};
// Recreate the previous v22 schema only in this disposable directory.
const old=await openRfDatabase(opts);
const indexes=["artist_history","deals_by_chat","offers_by_chat","events_by_deal","versions_by_deal","visible_turns","attachment_history"];
for(const name of indexes)old.api.sql.exec("DROP INDEX "+name);
old.api.sql.exec("DROP INDEX deal_upload_key");
old.api.sql.exec("ALTER TABLE files DROP COLUMN upload_key");
old.api.sql.exec("INSERT INTO consult_profiles(user_id,query) VALUES(987654,'synthetic')");
const owner=old.api.run("INSERT INTO users(login,name,role,consent,created_at) VALUES('local','Test','customer',1,?)",Date.now());
const fid=old.api.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,created_at) VALUES(?,'avatar',?,'image/png',3,?)",owner,owner,Date.now());
old.api.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,0,?)",fid,new Uint8Array([1,2,3]));
const legacy=await old.api.backup();
const chunked=await old.api.exportChunkedBackup();
await old.close();
for(let i=0;i<2;i++){
  const upgrade=await openRfDatabase(opts);
  try{
    for(const name of indexes)assert(upgrade.api.one("SELECT 1 FROM sqlite_master WHERE type='index' AND name=?",name));
    assert(upgrade.api.one("SELECT 1 FROM pragma_table_info('files') WHERE name='upload_key'"));
    assert(upgrade.api.one("SELECT 1 FROM sqlite_master WHERE type='index' AND name='deal_upload_key'"));
    assert(upgrade.api.one("SELECT 1 FROM consult_profiles WHERE user_id=987654 AND query='synthetic'"));
  }finally{await upgrade.close()}
}
console.log("PASS existing v22 database and repeated startup without historical data migrations");
for(const version of [2,3]){
  const db=await openRfDatabase({...opts,dataDir:root+"/restore-"+version,env:{...opts.env,ISOLATED_TEST:"1"}});
  try{
    if(version===2)await db.api.restore(legacy.key);
    else await db.api.restoreChunked({backupId:chunked.manifest.backupId});
    assert.equal(db.api.one("SELECT upload_key FROM files WHERE id=?",fid).upload_key,null);
    assert.equal(db.api.one("SELECT hex(data) AS bytes FROM file_chunks WHERE file_id=?",fid).bytes,"010203");
  }finally{await db.close()}
}
console.log("PASS previous v2 and v3 attachment archives");
const app=await startRfServer(opts);
const base="http://127.0.0.1:"+app.server.port;
const get=(p:string)=>fetch(base+p,{redirect:"error",signal:AbortSignal.timeout(5000)});
let release!:()=>void;
const gate=new Promise<void>(resolve=>release=resolve);
try {
  const health="/api/health",ready="/_rf/ready",stats="/_rf/metrics";
  assert((await get(health)).ok && (await get(ready)).ok);
  assert.equal((await fetch(base+stats,{headers:{Origin:base}})).status,404);
  const original=app.api.fetch.bind(app.api);
  // Delay only the test object's handler, never hold sockets on an external service.
  app.api.fetch=async req=>{await gate;return original(req)};
  const calls=Array.from({length:64},()=>get(health));
  for(let i=0;i<100 && (await (await get(stats)).json()).active<64;i++)await Bun.sleep(10);
  const saturated=await (await get(stats)).json();
  assert.equal(saturated.active,64);
  assert.equal((await get(ready)).status,503);
  const busy=await get(health);
  assert.equal(busy.status,503);
  assert.equal(busy.headers.get("Retry-After"),"2");
  assert.equal(busy.headers.get("X-Xorus-Busy"),"1");
  release();
  assert((await Promise.all(calls)).every(x=>x.ok));
  assert((await get(ready)).ok);
  const result=await (await get(stats)).json();
  assert(result.rejected===1 && result.active===0 && result.peak===64);
  assert(!/password|token|fixture|127\.0\.0\.1|@/.test(JSON.stringify(result)));
  // A disconnected probe must not hold an admission slot after its handler returns.
  let entered=false;
  app.api.fetch=async req=>{entered=true;await Bun.sleep(150);return original(req)};
  await assert.rejects(fetch(base+health,{signal:AbortSignal.timeout(50),redirect:"error"}),{name:"TimeoutError"});
  assert(entered);
  for(let i=0;i<100 && (await (await get(stats)).json()).active;i++)await Bun.sleep(10);
  assert.equal((await (await get(stats)).json()).active,0);
  app.api.fetch=original;
  assert((await get(health)).ok && (await get(ready)).ok);
  console.log("PASS client deadline, slot release and retry");
  console.log("PASS RF readiness, 64 pending, 503 + Retry-After, recovery, no dropped admitted requests");
}finally{
  release();
  await app.stop();
  rmSync(root,{recursive:true,force:true});
}
