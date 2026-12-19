import assert from "node:assert/strict";

// Only run with the ephemeral review database. No network or real identities.
export async function checkReview(api:any,post:Function,customer:string,teen:string,other:string) {
  const get=(path:string,token:string)=>api.fetch(new Request("http://localhost/api"+path,{headers:{Authorization:"Bearer "+token}}));
  async function deal(id:number,token=customer) {
    const res=await get("/deals/"+id,token);
    assert.equal(res.status,200);
    return (await res.json()).deal;
  }
  assert.deepEqual((await deal(3)).settlement,{paid:1300,refunded:1365,fee:65});
  assert.deepEqual((await deal(4,teen)).settlement,{paid:0,refunded:2730,fee:0});
  assert.equal((await deal(1)).settlement.paid,990);
  assert.equal(api.settlement({id:9000,stage:"split"}),null);
  api.ledgerAdd(1,9000,"release",1277,"Пример");
  api.ledgerAdd(2,9000,"refund",1200,"Пример");
  assert.equal(api.settlement({id:9000,stage:"split"}).paid,1277);
  const review=await deal(2);
  assert.equal(review.autoAcceptAt-review.deliveredAt,72*3600000);
  await post("/deals/2/dispute",{reason:"Неверные таймкоды"},customer);
  api.run("UPDATE deals SET delivered_at=? WHERE id=2",Date.now()-75*3600000);
  for(const token of [customer,teen]) {
    const d=await deal(2,token);
    assert.equal(d.stage,"dispute");
    assert.equal(d.autoAcceptAt,null);
  }
  const text="1\n00:00:01,000 --> 00:00:03,000\nСубтитры к видео";
  const send=(files:unknown,token=teen)=>post("/deals/5/deliver",{note:"Субтитры готовы",files},token);
  for(const file of [{ext:"exe",text},{ext:"txt",text:"https://example.com"},{ext:"txt",text:"а".repeat(33000)},{ext:"json",text:"not JSON"}])
    await assert.rejects(send([{ext:"txt",text:"Пример"},file]));
  await assert.rejects(send([{ext:"srt",text}],customer));
  assert.equal((await deal(5)).results.length,0);
  assert.equal((await deal(5)).stage,"held");
  await send([{ext:"srt",text}]);
  const {results,stage}=await deal(5);
  assert.equal(stage,"delivered");
  assert.equal(results.length,1);
  const path="/files/"+results[0].id;
  assert.equal((await get(path,other)).status,404);
  const file=await get(path,customer);
  assert.match(file.headers.get("Content-Disposition"),/^attachment/);
  assert.equal(await file.text(),text);
  await assert.rejects(send([{ext:"srt",text:"Другая версия"}]));
  await post("/deals/5/accept",{},customer);
  assert.deepEqual((await deal(5)).settlement,{paid:2600,fee:130,refunded:0});
  console.log("OK — dispute, auto-accept deadline, ledger, result integrity, access and file limits");
}
