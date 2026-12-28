// Operator-only comparison with an existing test deal. Never imported by the API.
// https://yookassa.ru/developers/solutions-for-platforms/safe-deal/integration/deals
export async function compareDeal(env: Record<string,string|undefined>, transport=fetch) {
  const {YK_TEST_SHOP_ID:shop,YK_TEST_SECRET:key,YK_TEST_DEAL_ID:id,YK_EXPECT_STATUS:status,
    YK_EXPECT_BALANCE:balance,YK_EXPECT_PAYOUT_BALANCE:payout}=env;
  const amount=(s?:string)=>!!s && /^(0|[1-9]\d*)\.\d{2}$/.test(s);
  if (!shop || !/^\d+$/.test(shop) || !key || !/^test_\S+$/.test(key) ||
    !id || !/^dl-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
    !["opened","closed"].includes(status||"") || !amount(balance) || !amount(payout)) return false;
  const res=await transport("https://api.yookassa.ru/v3/deals/"+id,{
    method:"GET",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{Authorization:"Basic "+btoa(shop+":"+key)}
  });
  if(res.status!==200)return false;
  const deal=await res.json();
  return deal?.test===true && deal.type==="safe_deal" && deal.id===id && deal.status===status &&
    deal.balance?.currency==="RUB" && deal.balance.value===balance &&
    deal.payout_balance?.currency==="RUB" && deal.payout_balance.value===payout;
}
if(import.meta.main) {
  const ok=await compareDeal(process.env).catch(()=>false);
  console.log(ok?"Test deal matches":"Test deal not verified");
  if(!ok)process.exitCode=1;
}
