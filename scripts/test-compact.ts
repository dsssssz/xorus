import assert from "node:assert/strict";
import {settledPayout} from "../web/src/dealOutcome";

// A split leaves the original payout in the deal record. The decision wins.
const split = {
  stage:"split", role:"teen", amount:9100, payout:9100,
  events:[{type:"split", note:"Решение модератора: исполнителю 3 725 ₽, возврат 5 375 ₽", at:1}]
};
assert.equal(settledPayout(split),3725);
assert.equal(settledPayout({...split,events:[]}),null);
assert.equal(settledPayout({...split,events:[],payout:3100}),3100);
assert.equal(settledPayout({...split,stage:"paid"}),9100);
for(const stage of ["held","accepted","dispute","refunded","cancelled"]){
  assert.equal(settledPayout({...split,stage}),null);
}
console.log("OK — split decision, missing data, full payout, refund, open deal");
