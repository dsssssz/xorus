import {Database} from "bun:sqlite";
import assert from "node:assert/strict";
import {totp} from "../worker/src/totp";
const db=new Database(process.env.XORUS_DATA_DIR+"/xorus.sqlite");
const url="http://127.0.0.1:18787/api/";
async function request(path:string,body?:unknown,token="") {
  return fetch(url+path,{method:body?"POST":"GET",headers:{Origin:"https://localhost:18443",
    Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
}
const count=(table:string)=>db.query("SELECT COUNT(*) AS n FROM "+table).get().n;
assert.equal(count("users"),3);
assert.equal(count("ledger"),1);
if(process.argv[2]){
  assert.equal(count("sessions")===0,process.argv[2]==="restored");
  assert.equal(db.query("SELECT hex(data) AS bytes FROM file_chunks WHERE file_id=1").get().bytes,"010203FF");
  assert.equal(count("tasks"),1);
} else {
  for(const path of ["auth/register","auth/register-parent","auth/demo","auth/owner-login","admin/reset","payments/webhook","mod/2fa/disable"])
    assert.equal((await request(path,{})).status,404);
  const login=async (name:string)=> (await request("auth/login",{login:name,password:process.env["TEST_"+name.toUpperCase()]})).json();
  const {token}=await login("operator");
  assert(token);
  assert.equal((await request("mod/users",undefined,token)).status,403);
  const code=await totp(process.env.TEST_TOTP!);
  assert.equal((await request("auth/mfa/verify",{code},token)).status,200);
  assert.equal((await request("mod/users",undefined,token)).status,200);
  const buyer=await login("buyer"),artist=await login("artist");
  assert(buyer.token && artist.token && buyer.user.id!==artist.user.id);
  assert.equal((await request("tasks",{title:"Монтаж короткого видео",desc:"Собрать ролик о полёте",cat:"Монтаж",price:1500,days:2},buyer.token)).status,200);
  db.run("INSERT INTO files(id,owner_id,kind,size,created_at) VALUES(1,1,'test',4,?)",[Date.now()]);
  db.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(1,0,X'010203FF')");
}
db.close();
console.log("API and SQLite OK",process.argv[2]||"initial");
