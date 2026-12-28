import {compareDeal} from "./yookassa-check";
import assert from "node:assert/strict";
const id="dl-"+crypto.randomUUID();
const env={YK_TEST_SHOP_ID:"123",YK_TEST_SECRET:"test_"+crypto.randomUUID(),YK_TEST_DEAL_ID:id,
  YK_EXPECT_STATUS:"opened",YK_EXPECT_BALANCE:"500.00",YK_EXPECT_PAYOUT_BALANCE:"500.00"};
const money={currency:"RUB",value:"500.00"};
const deal={id,status:"opened",test:true,type:"safe_deal",balance:money,payout_balance:money};
let calls=0;
function local(response:unknown) {
  return (async (url:string,opts:RequestInit)=>{
    calls++;
    assert.equal(url,"https://api.yookassa.ru/v3/deals/"+id);
    assert.equal(opts.method,"GET");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.body,undefined);
    assert(new Headers(opts.headers).get("Authorization")==="Basic "+btoa(env.YK_TEST_SHOP_ID+":"+env.YK_TEST_SECRET));
    return Response.json(response);
  }) as typeof fetch;
}
for(const change of [{YK_TEST_SECRET:"live_forbidden"},{YK_TEST_DEAL_ID:"../"},{YK_EXPECT_BALANCE:"500"}])
  assert(!await compareDeal({...env,...change},local(deal)));
assert.equal(calls,0);
for(const change of [{test:false},{test:undefined},{status:"closed"},{id:"other"},{balance:null},
  {payout_balance:{...money,value:"0.00"}},{balance:{...money,currency:"USD"}}])
  assert(!await compareDeal(env,local({...deal,...change})));
for(let i=0;i<2;i++)assert(await compareDeal(env,local(deal)));
console.log("Read-only YooKassa comparison contract OK (offline)");
