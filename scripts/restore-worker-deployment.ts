const token = process.env.CLOUDFLARE_API_TOKEN;
let account = process.env.CF_ACCOUNT_ID?.trim();
if (!token || /\s/.test(token)) throw new Error("Cloudflare token unavailable");
const headers = {Authorization:"Bearer "+token};
const origin = "https://api.cloudflare.com/client/v4";
async function request(path:string, method="GET", body?:unknown) {
  const res = await fetch(origin+path,{method,headers:body?{...headers,"Content-Type":"application/json"}:headers,
    body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(15000)});
  const data = await res.json() as any;
  if (!res.ok || !data.success) throw new Error("Cloudflare HTTP "+res.status+" code "+(data.errors?.[0]?.code??"unknown"));
  return data.result;
}
if (!account) {
  const accounts = await request("/accounts?per_page=2");
  if (accounts?.length !== 1) throw new Error("Could not identify the XORUS Cloudflare account.");
  account = accounts[0].id;
}
if (!account || !/^[a-f0-9]{32}$/i.test(account)) throw new Error("Invalid Cloudflare account");
const threshold = Date.parse(process.env.XORUS_FAILED_RELEASE_SINCE || "");
if (!Number.isFinite(threshold) || Math.abs(Date.now()-threshold)>3600000) throw new Error("Invalid release time");
const path="/accounts/"+account+"/workers/scripts/xorus-api/deployments";
const health = await fetch("https://xorus-api.pitlane-taksimaga.workers.dev/api/health?recovery="+Date.now(),
  {redirect:"error",signal:AbortSignal.timeout(10000)});
if (health.ok) {
  console.log("The production API is responding. Recovery skipped.");
  process.exit(0);
}
if (health.status!==503) throw new Error("Unexpected production health status "+health.status);
const result = await request(path);
const [current,previous] = [...result.deployments]
  .sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on));
if (!current||!previous||Date.parse(current.created_on)<threshold||
    Date.parse(previous.created_on)>=threshold||current.versions?.length!==1||previous.versions?.length!==1)
  throw new Error("Cannot identify the failed deployment and its predecessor");
const version = previous.versions[0];
if (version.percentage!==100 || !/^[\da-f-]{36}$/i.test(version.version_id))
  throw new Error("Unexpected rollback version");
await request(path,"POST",{strategy:"percentage",versions:[{version_id:version.version_id,percentage:100}],
  annotations:{"workers/message":"Restore prior XORUS API after studio startup outage"}});
console.log("Restored the preceding Worker version. Durable Object storage was not changed.");
