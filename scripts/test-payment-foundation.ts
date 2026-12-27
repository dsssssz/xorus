import {randomBytes} from "node:crypto";
import {buildChunkedBackup} from "../worker/src/backup-chunks";
import assert from "node:assert/strict";
import {fixture, moderatorSession} from "./test-feed";
import {LiveMoneyProvider,computeWebhookHmac,verifyWebhookHmac} from "../worker/src/payments";

const original=globalThis.fetch;
try {
  const calls:{path:string,init:RequestInit,body:any}[]=[];
  let response="redirect";
  globalThis.fetch=async(url,init={})=>{
    calls.push({path:String(url),init,body:JSON.parse(String(init.body))});
    if(response==="redirect") return new Response(null,{status:302});
    if(response==="error") throw Error("offline");
    return Response.json({id:"ref-"+calls.length,status:response});
  };
  const db=await fixture();
  const owner=moderatorSession(db), arbiter=moderatorSession(db,"moder2");
  db.env.XORUS_OWNER_ID="4";
  function session(user:number){
    const token=randomBytes(24).toString("hex");
    db.run("INSERT INTO sessions(token,user_id,created_at,expires_at,mfa) VALUES(?,?,?,?,1)",token,user,Date.now(),Date.now()+3600000);
    return token;
  }
  let customer=session(2),teen=session(1);
  db.run("UPDATE sessions SET confirmed=1");
  function deal(stage="accepted"){
    const task=db.run("INSERT INTO tasks(customer_id,title,status) VALUES(2,'Макет','closed')");
    const chat=db.run("INSERT INTO chats(task_id,customer_id,teen_id) VALUES(?,2,1)",task);
    return db.run("INSERT INTO deals(task_id,chat_id,customer_id,teen_id,amount,fee,payout,days,stage,terms_version) VALUES(?,?,2,1,1000,50,1000,2,?,7)",task,chat,stage);
  }
  async function req(path:string,token="",body?:unknown,status=200,headers:Record<string,string>={}){
    const res=await db.fetch(new Request("http://localhost/api"+path,{
      method:body===undefined?"GET":"POST",headers:{...headers,Authorization:"Bearer "+token},
      body:typeof body==="string"?body:JSON.stringify(body)
    }));
    const data:any=await res.json();
    assert.equal(res.status,status,path+" "+(data.error||""));
    return data;
  }
  const pay=(id:number,status=200)=>req("/deals/"+id+"/pay",customer,{},status);
  const stage=(id:number)=>db.one("SELECT stage FROM deals WHERE id=?",id).stage;
  const op=(ref:string)=>db.one("SELECT * FROM payment_ops WHERE provider_ref=?",ref);
  const entries=()=>db.one("SELECT COUNT(*) n FROM ledger").n;
  const hook="/payments/webhook",secret="sandbox";
  async function event(type:string,ref:string,id:string){
    const raw=JSON.stringify({event_id:id,event:type,object:{id:ref},error_code:"bank_declined"},null,2);
    return req(hook,"",raw,200,{"X-Payment-Signature":"sha256="+await computeWebhookHmac(raw,secret)});
  }
  assert.equal((await req("/health")).payments,"test");
  assert.equal((await req("/health")).paymentsConfigured,true);
  const first=deal("awaiting_pay");
  db.env.PAYMENTS_MODE="live";
  assert.equal((await req("/health")).payments,"live");
  assert.equal((await req("/health")).paymentsConfigured,false);
  await pay(first,503);
  await req("/wallet/withdraw",teen,{amount:500},503);
  assert.equal(entries(),0);
  assert.equal(calls.length,0);
  await req(hook,"","{",401);
  Object.assign(db.env,{PAY_PROVIDER_URL:"https://sandbox.invalid",PAY_SHOP_ID:"fixture",PAY_SECRET_KEY:"fixture",PAY_WEBHOOK_SECRET:secret});
  assert.equal((await req("/health")).paymentsConfigured,true);
  assert.equal(await verifyWebhookHmac("x",await computeWebhookHmac("y",secret),secret),false);
  await assert.rejects(new LiveMoneyProvider(db.env).createHold({idempotencyKey:"first",amount:1000,fee:50,dealId:first}),/redirect/);
  assert.equal(new Headers(calls[0].init.headers).get("Idempotency-Key"),"first");
  assert.equal(calls[0].init.redirect,"manual");
  assert.ok(calls[0].init.signal);
  response="pending";
  const [a,replay]=await Promise.all([pay(first),pay(first)]);
  assert.equal(a.paymentOpId,replay.paymentOpId);
  assert.equal((await pay(first)).providerRef,a.providerRef);
  assert.equal(calls.length,2);
  assert.equal(a.pending,true);
  assert.equal(op(a.providerRef).terms_version,7);
  assert.equal(op(a.providerRef).status,"pending");
  assert.equal(stage(first),"awaiting_pay");
  await req(hook,"","{}",401);
  await req(hook,"","{",401,{"X-Signature":"0".repeat(64)});
  assert.equal(db.one("SELECT count(*) n FROM ops_events WHERE category='payments' AND event='webhook_invalid_signature'").n,3);
  assert.equal((await event("payment.succeeded",a.providerRef,"1")).duplicate,false);
  assert.equal(stage(first),"in_progress");
  assert.equal(op(a.providerRef).status,"succeeded");
  assert.equal(db.balance(0),1050);
  assert.equal((await event("payment.succeeded",a.providerRef,"1")).duplicate,true);
  await event("payment.succeeded",a.providerRef,"2");
  assert.equal(entries(),1);
  const second=deal(),b=await pay(second);
  await req("/deals/"+second+"/cancel",customer,{},409);
  await event("payment.canceled",b.providerRef,"3");
  assert.equal(op(b.providerRef).status,"canceled");
  assert.equal(op(b.providerRef).error_code,"bank_declined");
  assert.equal(stage(second),"accepted");
  assert.equal(entries(),1);
  response="succeeded";
  const third=deal(),c=await pay(third);
  assert.equal(stage(third),"held");
  response="pending";
  const mutual="/deals/"+third+"/mutual-cancel";
  await req(mutual,customer,{action:"propose",teenAmount:500,reason:"Завершили половину"});
  await req(mutual,teen,{action:"accept"});
  assert.equal(calls.at(-1)?.body.providerRef,c.providerRef);
  const refund=db.one("SELECT * FROM payment_ops WHERE kind='refund'");
  assert.equal(refund.amount,525);
  const before=entries();
  await event("refund.succeeded",refund.provider_ref,"4");
  assert.equal(op(refund.provider_ref).status,"succeeded");
  assert.equal(entries(),before);
  assert.equal(db.balance(2),0);
  const withdraw=(key:string,status=200)=>req("/wallet/withdraw",teen,{amount:500},status,{"Idempotency-Key":key});
  const payout=await withdraw("one");
  assert.equal(db.balance(1),0);
  assert.equal((await withdraw("one")).paymentOpId,payout.paymentOpId);
  assert.equal(op(payout.providerRef).amount,500);
  for(const id of ["5","5","6"]) await event("payout.canceled",payout.providerRef,id);
  assert.equal(db.balance(1),500);
  assert.equal(db.balance(-1),25);
  response="error";
  await withdraw("two",502);
  assert.equal(db.balance(1),500);
  response="pending";
  const success=await withdraw("three");
  await event("payout.succeeded",success.providerRef,"7");
  await event("payout.canceled",success.providerRef,"8");
  assert.equal(op(success.providerRef).status,"succeeded");
  assert.equal(db.balance(1),0);
  await pay(deal());
  const path="/mod/finance/reconcile";
  db.run("UPDATE users SET mod_role='support' WHERE id=5");
  for(const token of [customer,arbiter]){
    await req(path,token,undefined,403);
    await req(path,token,{records:[]},403);
  }
  db.run("UPDATE users SET mod_role='arbiter' WHERE id=5");
  const records=db.q("SELECT provider_ref providerRef,kind,status,amount FROM payment_ops WHERE provider_ref<>''");
  for(const token of [owner,arbiter]){
    const summary=await req(path,token);
    assert.equal(summary.mode,"live");
    assert.equal(summary.activeEscrowRub,1050);
    assert.equal(summary.escrowDiffRub,0);
    assert.equal(summary.pendingOps.count,1);
    assert.equal(summary.failedOrCanceledCount,3);
    assert.equal(summary.recommendedReserveRub,5000);
    const match=await req(path,token,{records});
    assert.equal(match.ok,true);
    assert.equal(match.matchedCount,records.length);
  }
  records.pop();
  records[0].amount++;
  records[1].status="failed";
  records.push({providerRef:"extra",amount:10,status:"pending",kind:"refund"});
  const mismatch=await req(path,owner,{records});
  assert.equal(mismatch.ok,false);
  for(const key of ["amountMismatch","statusMismatch","missingInLocal","missingInProvider"]) assert.equal(mismatch[key].length,1);
  await req(path,owner,{records:{}},400);
  assert.ok(db.backupTables().includes("payment_ops") && db.backupTables().includes("payment_webhooks"));
  db.run("UPDATE sessions SET confirmed=0 WHERE token=?",owner);
  await req(path,owner,undefined,403);
  db.run("UPDATE sessions SET mfa=0 WHERE token=?",arbiter);
  await req(path,arbiter,{records:[]},403);

  response="error";
  const failed=deal();
  await pay(failed,502);
  const attempt=db.one("SELECT * FROM payment_ops WHERE deal_id=?",failed);
  assert.equal(attempt.status,"failed");
  assert.equal(stage(failed),"accepted");
  response="pending";
  const retry=await pay(failed);
  assert.equal(retry.paymentOpId,attempt.id);
  assert.equal(calls.at(-1)?.body.idempotencyKey,attempt.idempotency_key);
  const raw=JSON.stringify({id:"9",event_type:"payment.succeeded",deal_id:failed,amount:1000});
  await req(hook,"",raw,200,{"X-Signature":await computeWebhookHmac(raw,secret)});
  assert.equal(stage(failed),"held");
  assert.equal((await pay(failed)).pending,false);
  assert.ok(calls.every(call=>call.path.startsWith("https://sandbox.invalid/") && call.init.redirect==="manual" && call.init.signal));

  db.env.ISOLATED_TEST="1";
  const bundle=await buildChunkedBackup(db,{schemaVersion:12});
  db.run("DELETE FROM payment_ops");
  db.run("DELETE FROM payment_webhooks");
  await db.restoreChunked(bundle);
  customer=session(2);
  teen=session(1);
  assert.equal(op(retry.providerRef).status,"succeeded");
  assert.equal((await event("payout.canceled",payout.providerRef,"5")).duplicate,true);
  assert.equal(db.balance(1),0);

  db.env.PAYMENTS_MODE="test";
  db.ledgerAdd(2,null,"topup",1050,"sandbox");
  const local=deal();
  await pay(local);
  await pay(local,409);
  const testHold=db.one("SELECT * FROM payment_ops WHERE deal_id=?",local);
  assert.match(testHold.provider_ref,/^test-hold-/);
  assert.equal(testHold.status,"succeeded");
  assert.equal(db.balance(2),0);
  db.ledgerAdd(1,null,"topup",1000,"sandbox");
  await withdraw("sandbox");
  await withdraw("sandbox");
  assert.equal(db.balance(1),500);
  assert.equal(db.one("SELECT COUNT(*) n FROM payment_ops WHERE provider_ref LIKE 'test-payout-%'").n,1);
  db.env.PAYMENTS_MODE="live";
  assert.equal(db.balance(1),0);
  await withdraw("no-test-funds",400);
  console.log("Payment foundation passed");
} finally { globalThis.fetch=original; }
