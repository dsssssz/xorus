import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {startRfServer} from "../server/rf-server";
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
const app=await startRfServer({host:"127.0.0.1",port:0,dataDir:root+"/db",backupDir:root+"/kv",
  env:{XORUS_PILOT:"1",XORUS_KUPOL_RULES_FILE:root+"/rules",PAYMENTS_MODE:"test"}});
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
  console.log("PASS RF readiness, 64 pending, 503 + Retry-After, recovery, no dropped admitted requests");
}finally{
  release();
  await app.stop();
  rmSync(root,{recursive:true,force:true});
}
