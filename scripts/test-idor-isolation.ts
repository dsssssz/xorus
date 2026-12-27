import {pbkdf2Sync,randomBytes} from "node:crypto";
import assert from "node:assert/strict";
import {fixture,moderatorSession} from "./test-feed";
import {totp,verifyTotp,recoveryHash} from "../worker/src/totp";

const db=await fixture();
const owner=moderatorSession(db), support=moderatorSession(db,"moder2");
db.env.XORUS_OWNER_ID="4";
db.run("UPDATE users SET mod_role='support' WHERE id=5");
db.run("UPDATE sessions SET confirmed=1");
function session(id:number,mfa=true){
  return db.startSession(new Request("http://localhost"),id,3600000,mfa);
}
async function req(path:string,token="",body?:object,status:number|number[]=200){
  const res=await db.fetch(new Request("http://localhost/api"+path,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"X-Admin-Key":"local-test"},
    body:JSON.stringify(body)
  }));
  assert([status].flat().includes(res.status),path+" HTTP "+res.status+" expected "+status);
  return res.json() as Promise<any>;
}
assert.deepEqual((await req("/health")).legal,{name:"",inn:"",ogrn:"",address:"",supportEmail:""});
Object.assign(db.env,{XORUS_OPERATOR_NAME:" Test ",XORUS_OPERATOR_INN:" 01 ",XORUS_OPERATOR_OGRN:" 02 ",
  XORUS_OPERATOR_ADDRESS:" City ",XORUS_SUPPORT_EMAIL:" help@example.org ",ADMIN_KEY:"local-test"});
assert.deepEqual((await req("/health")).legal,{name:"Test",inn:"01",ogrn:"02",address:"City",supportEmail:"help@example.org"});

const victim=session(1), stranger=session(3), parent=session(6);
const guardian=db.run("INSERT INTO users(role,name,login,demo) VALUES('parent','guardian','guardian',1)");
db.run("INSERT INTO parent_links(parent_id,teen_id,consent) VALUES(?,1,1)",guardian);
const chat=db.run("INSERT INTO chats(task_id,customer_id,teen_id,created_at) VALUES(1,2,1,?)",Date.now());
const deal=db.run("INSERT INTO deals(task_id,chat_id,customer_id,teen_id,amount,stage) VALUES(1,?,2,1,700,'held')",chat);
const offer=db.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount) VALUES(?,1,2,1,700)",chat);
const receipt=db.run("INSERT INTO ledger(user_id,deal_id,type,amount,created_at) VALUES(1,?,'payout',700,?)",deal,Date.now());
const files=["chat","chat_file","deal","deal_file","result-image"].map(kind=>{
  const id=db.run("INSERT INTO files(owner_id,kind,ref_id,mime,size) VALUES(1,?,?,'image/png',1)",kind,kind.startsWith("chat")?chat:deal);
  db.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,0,?)",id,new Uint8Array([42]));
  return id;
});
db.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown) VALUES(?,1,'text','private','private')",chat);
await req("/me/sync",victim,{drafts:{task:"private"}});
await req("/wallet/receipt/"+receipt,victim);
await req("/chats/"+chat,victim);
await req("/deals/"+deal+"/files",victim);
for(const token of ["",stranger,parent,support]){
  const deny=(path:string,body?:object)=>req(path,token,body,token?[403,404]:401);
  await deny("/chats/"+chat);
  await deny("/chats/"+chat+"/messages");
  await deny("/chats/"+chat+"/messages",{text:"test"});
  await deny("/chats/"+chat+"/read",{});
  for(const id of files) for(const query of ["?inline=1","?download=1"]) await deny("/files/"+id+query);
  await deny("/deals/"+deal);
  await deny("/deals/"+deal+"/files");
  await deny("/deals/"+deal+"/files",{name:"test.txt"});
  await deny("/offers/"+offer);
  for(const action of ["edit","accept","decline","withdraw"]) await deny("/offers/"+offer+"/"+action,{});
  await deny("/wallet/receipt/"+receipt);
  if(token===parent) assert.deepEqual((await req("/parent/overview?teenId=1",token)).teens,[]);
  else await deny("/parent/overview?teenId=1");
  for(const consent of [false,true]){
    await deny("/parent/consent",{teenId:1,consent});
    assert.equal(db.one("SELECT consent FROM parent_links WHERE teen_id=1").consent,1);
  }
  const spoof={user_id:1,task_id:1,replaceDrafts:true,drafts:{task:"changed","reply:1":{reply:"changed",updatedAt:Date.now()}}};
  if(token){
    const uid=token===parent?6:token===support?5:3;
    assert.equal((await req("/me/export?user_id=1",token)).profile.id,uid);
    assert.equal((await req("/me/sync?user_id=1&task_id=1",token)).drafts.task,undefined);
    await req("/me/sync",token,spoof);
  }else{
    await deny("/me/export");await deny("/me/sync");await deny("/me/sync",spoof);
  }
  assert.deepEqual((await req("/me/sync",victim)).drafts,{task:"private"});
  for(const path of ["/mod/platform","/mod/finance/reconcile"]){
    await req(path,token,undefined,token?403:401);
    await req(path,token,{records:[]},token?403:401);
  }
  if(token!==support) for(const action of ["status","setup","confirm","disable"])
    await req("/mod/2fa/"+action,token,action==="status"?undefined:{code:"123456"},token?403:401);
}
assert.equal(db.one("SELECT count(*) n FROM messages WHERE chat_id=?",chat).n,1);
assert.equal(db.one("SELECT status FROM offers WHERE id=?",offer).status,"sent");

const dispute=db.run("INSERT INTO cases(type,chat_id,deal_id) VALUES('dispute',?,?)",chat,deal);
await req("/mod/cases/"+dispute,support,undefined,403);
const report=db.run("INSERT INTO cases(type,chat_id,deal_id) VALUES('report',?,?)",chat,deal);
const review=(await req("/mod/cases/"+report,support)).case;
assert.equal(review.deal,null);
assert.deepEqual(review.dealOffers,[]);
const vector="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
assert.equal(await totp(vector,59000),"287082");
for(const delta of [-30000,0,30000,60000]) assert.equal(await verifyTotp(vector,"287082",59000+delta),delta!==60000);
const status=()=>req("/mod/2fa/status",owner);
const {secret,otpauthUri}=await req("/mod/2fa/setup",owner,{});
assert.match(secret,/^[A-Z2-7]{32}$/);
assert.equal(otpauthUri,"otpauth://totp/XORUS:moder?secret="+secret+"&issuer=XORUS&algorithm=SHA1&digits=6&period=30");
assert.equal((await status()).totp_enabled,false);
await req("/mod/2fa/confirm",owner,{code:"invalid"},400);
const {recoveryCodes:codes}=await req("/mod/2fa/confirm",owner,{code:await totp(secret)});
assert.equal(codes.length,8);
assert.equal(new Set(codes).size,8);
assert.deepEqual(JSON.parse(db.one("SELECT recovery_hashes_json FROM mod_totp WHERE user_id=4").recovery_hashes_json),await Promise.all(codes.map(recoveryHash)));
assert(!db.backupTables().includes("mod_totp"));
await req("/mod/2fa/confirm",owner,{code:await totp(secret)},400);
await req("/mod/2fa/setup",owner,{},409);
for(const path of ["2fa/status","overview","platform","dashboard"]){
  const state=await req("/mod/"+path,owner);
  assert.equal(state.totp_enabled,true);assert.equal(state.recovery_remaining,8);
}
assert.equal((await req("/mod/2fa/status",support)).totp_enabled,false);
const login=()=>session(4,false);
const verify=(token:string,code:string,http=200)=>req("/auth/mfa/verify",token,{code},http);
const salt=randomBytes(16),password="fixture-local-password";
db.run("UPDATE users SET pw_hash=?,pw_salt=? WHERE id=4","pbkdf2:100000:"+pbkdf2Sync(password,salt,100000,32,"sha256").toString("base64"),salt.toString("base64"));
const passwordLogin=async()=>(await req("/auth/login","",{login:"moder",password})).token;
const first=await passwordLogin();
await req("/mod/dashboard",first,undefined,403);
assert.equal((await req("/me",first)).mfa.totp_enabled,true);
assert.equal((await req("/auth/mfa/send",first,{})).totp_enabled,true);
await verify(first,await totp(secret));
await req("/mod/dashboard",first);
await verify(await passwordLogin(),codes[0]);
assert.equal((await status()).recovery_remaining,7);
await verify(login(),codes[0],400);
await verify(login(),await totp(secret));
for(let i=1;i<=5;i++) await verify(login(),"wrong",i===5?429:400);
await verify(login(),codes[1],429);
await req("/mod/2fa/disable",owner,{code:codes[1]},429);
assert(db.one("SELECT locked_until FROM mod_totp").locked_until>Date.now()+899000);
db.run("UPDATE mod_totp SET locked_until=?",Date.now()-1);
await req("/mod/2fa/disable",owner,{code:codes[1]});
assert.deepEqual(await status(),{totp_enabled:false,recovery_remaining:0});
assert.equal(db.one("SELECT count(*) n FROM case_log WHERE action IN ('totp_enabled','totp_disabled')").n,2);
db.env.ISOLATED_TEST="1";
const fallback=await passwordLogin();
const {testCode}=await req("/auth/mfa/send",fallback,{});
assert.match(testCode,/^\d{6}$/);
await verify(fallback,testCode);
await req("/mod/dashboard",fallback);
const kv=new Map<string,string>();
db.env.PRIV={get:async(key:string)=>kv.get(key)??null,put:async(key:string,value:string)=>{kv.set(key,value);}};
const local=(await req("/mod/2fa/setup",fallback,{})).secret;
await req("/mod/2fa/confirm",fallback,{code:await totp(local)});
const {key}=await db.backup();
assert(!JSON.parse(kv.get(key)!).chunks.some((part:any)=>part.table==="mod_totp"));
await db.restore(key);
assert.equal(db.one("SELECT secret FROM mod_totp WHERE user_id=4").secret,local);
console.log("IDOR, TOTP, legal OK");
