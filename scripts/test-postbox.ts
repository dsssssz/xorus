import assert from "node:assert/strict";
import {fixture} from "./test-feed";
import {sendMail, mailAvailable} from "../worker/src/email";

const api = await fixture(false,true);
const email = "artist@example.invalid";
api.run("UPDATE users SET demo=0, verified_email=?,pw_hash='fixture' WHERE id=1",email);
const mail = {XORUS_EMAIL_FROM:"codes@example.invalid",XORUS_MAIL_PROVIDER:"postbox",
  XORUS_POSTBOX_IAM_TOKEN:crypto.randomUUID(),XORUS_EMAIL_CODE_SECRET:crypto.randomUUID()};
Object.assign(api.env,mail);
assert(!mailAvailable({...mail,XORUS_POSTBOX_IAM_TOKEN:"",XORUS_EMAIL_KEY:"test"}));
const calls:Request[] = [];
const codes:string[]=[];
const destinations:string[]=[];
let mode="ok";
let release!:()=>void;
const gate=new Promise<void>(resolve=>{release=resolve});
const original = globalThis.fetch;
// Never forward any request. Use real Request/Response and AbortSignal objects.
globalThis.fetch = (async (input:RequestInfo,init:RequestInit)=>{
  const req = new Request(input,init);
  calls.push(req);
  const message = await req.json();
  destinations.push(message.Destination.ToAddresses[0]);
  codes.push(message.Content.Simple.Body.Text.Data.match(/\d{6}/)?.[0]);
  if(mode==="delay"){await gate;return new Response(null,{status:503});}
  if(mode==="offline")throw Error("transport");
  if(mode==="timeout")await new Promise((_,reject)=>init.signal!.addEventListener("abort",()=>reject(Error("timeout"))));
  if(mode==="redirect")return Response.redirect("https://example.invalid/");
  return Response.json(mode==="bad"?{}:{MessageId:"test"});
}) as typeof fetch;
async function post(path:string,body:unknown,status=200){
  const res=await api.fetch(new Request("http://localhost/api/auth/"+path,{method:"POST",body:JSON.stringify(body)}));
  assert.equal(res.status,status,path);
  const value=await res.json();
  assert(!("testCode" in value));
  return value;
}
const start=()=>post("email/start",{email});
const verify=(id:string,code=codes.at(-1))=>post("email/verify",{id,code});
try {
  const first=await start();
  const old=codes[0];
  assert.equal(destinations[0],email);
  const req=calls[0];
  assert.equal(req.url,"https://postbox.cloud.yandex.net/v2/email/outbound-emails");
  assert.equal(req.method,"POST");
  assert.equal(req.redirect,"manual");
  assert(req.headers.get("X-YaCloud-SubjectToken")===mail.XORUS_POSTBOX_IAM_TOKEN);
  const second=await start();
  assert.equal((await verify(first.id,old)).result,"expired");
  const results=await Promise.all([verify(second.id),verify(second.id)]);
  assert.deepEqual(results.map(r=>r.result).sort(),["expired","verified"]);
  const third=await start();
  api.run("UPDATE email_challenges SET expires_at=0");
  assert.equal((await verify(third.id)).result,"expired");
  mode="offline";
  await post("email/start",{email},503);
  assert(!api.one("SELECT 1 FROM email_challenges"));
  mode="delay";
  const delayed=post("reset/start",{login:email});
  for(let i=0;i<1000 && codes.length<5;i++)await Bun.sleep(2);
  assert.equal(codes.length,5);
  mode="ok";
  await post("reset/start",{login:email});
  release();
  await delayed;
  assert.equal((await post("reset/verify",{login:email,code:codes.at(-1)})).result,"verified");
  const changed=await start();
  api.run("UPDATE users SET verified_email=NULL WHERE id=1");
  assert.equal((await verify(changed.id)).result,"expired","revoked mailbox");
  for(mode of ["redirect","bad","timeout"]){
    const count=calls.length;
    assert.equal(await sendMail(mail,email,"test","test"),false);
    assert.equal(calls.length,count+1);
  }
  console.log("Postbox local transport, OTP expiry, replay, timeout and out-of-order reset OK");
} finally {globalThis.fetch=original;}
