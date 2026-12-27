import assert from "node:assert/strict";
import { fixture, moderatorSession, testRules } from "./test-feed";

const db = await fixture(false);
db.env.ADMIN_KEY = "local-disposable-test-key";

async function request(path: string, method: "GET" | "POST" = "GET", token = "", body = {}) {
  return db.fetch(new Request("http://localhost/api" + path, {
    method,
    headers: { Authorization: "Bearer " + token, "X-Admin-Key": db.env.ADMIN_KEY! },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  }));
}
async function route(path: string, { token = "", body, status = 200 }: {
  token?: string; body?: object; status?: number;
} = {}) {
  const response = await request(path, body ? "POST" : "GET", token, body);
  const data = await response.json() as any;
  assert.equal(response.status, status, path + " " + JSON.stringify(data));
  return data;
}

assert.equal((await route("/health")).demoLogin, false);
await route("/auth/demo", { body: { role: "teen14" }, status: 404 });
await route("/admin/restore", { body: { confirm: "RESTORE" }, status: 404 });
assert.equal((await route("/public/tasks")).tasks.length,0);
const signup = (login: string, role: string, ageBand: string) => route("/auth/register", {
  body: { login, role, ageBand, password: "local-fixture-password", terms: true, name: "Профиль " + login },
});
const adult = await signup("adult", "customer", "18+");
db.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",adult.user.id,"Афиша конкурса","Два варианта","Дизайн",800,2,Date.now());
assert((await route("/public/tasks")).tasks.length > 0);
const peer = await signup("peer", "customer", "18+");

const me = (account:any)=>route("/me",{token:account.token});
const task=db.one("SELECT id FROM tasks LIMIT 1");
const storedBytes=[1,2,3,4];
const file=db.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,created_at) VALUES(?,?,?,?,?,?,?,?)",adult.user.id,"avatar",adult.user.id,"image/png",storedBytes.length,1,1,Date.now());
db.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)",file,0,new Uint8Array(storedBytes));
const second = await route("/auth/login",{body:{login:"adult",password:"local-fixture-password"}});
await route("/auth/logout-all",{token:adult.token,body:{}});
await route("/me",{token:adult.token,status:401});
await route("/me",{token:second.token,status:401});
assert.equal((await me(peer)).user.id,peer.user.id);

const kv = new Map<string,string>();
let failWrite = false;
db.env.PRIV = {
  get: async (key: string) => key === "kupol-rules" ? JSON.stringify(testRules) : kv.get(key) ?? null,
  put: async (key: string, value: string) => {
    if (failWrite && key.startsWith("snapshot-")) throw new Error("Isolated KV write failure");
    kv.set(key,value);
  },
};
await assert.rejects(() => db.restore("backup-2000-01-01"), /отдельной среде/);
db.env.ISOLATED_TEST = "1";
const {key,withFiles} = await db.backup();
assert.equal(withFiles,true);
const manifest = kv.get(key)!;
const parts = JSON.parse(manifest).chunks;
failWrite = true;
await assert.rejects(() => db.backup(), /Isolated KV write failure/);
failWrite = false;
assert.equal(kv.get(key),manifest);
const attachment = parts.find((p: any) => p.table === "file_chunks").key;
const saved = kv.get(attachment)!;
kv.delete(attachment);
await assert.rejects(() => db.restore(key),/неполный/);
assert.equal(db.one("SELECT id FROM tasks WHERE id=?",task.id).id,task.id);
kv.set(attachment,saved);
db.run("DELETE FROM file_chunks WHERE file_id=?",file);
await assert.rejects(() => db.backup(), /не хватает вложений/);
assert.equal(kv.get(key),manifest);
await db.restore(key);
assert.deepEqual(Array.from(new Uint8Array(db.one("SELECT data FROM file_chunks WHERE file_id=?",file).data)),storedBytes);
assert.equal(db.one("SELECT COUNT(*) AS n FROM sessions").n,0);
// Exercise rollback after schema replacement has begun.
const sql = db.sql.exec.bind(db.sql);
db.sql.exec = (statement: string, ...args: unknown[]) => {
  if (statement.startsWith("INSERT INTO tasks(")) throw new Error("Isolated SQLite write failure");
  return sql(statement,...args);
};
try {
  await assert.rejects(() => db.restore(key),/Isolated SQLite write failure/);
} finally {
  db.sql.exec = sql;
}
assert.equal(db.one("SELECT id FROM tasks WHERE id=?",task.id).id,task.id);
assert.deepEqual(Array.from(new Uint8Array(db.one("SELECT data FROM file_chunks WHERE file_id=?",file).data)),storedBytes);
kv.set(key,JSON.stringify({...JSON.parse(manifest),chunks:JSON.parse(manifest).chunks.filter((p:any)=>p.table !== "users")}));
await assert.rejects(() => db.restore(key), /не хватает таблиц/);

// A backup from v10 has neither the version stamp nor the new optional columns.
const legacyManifest=JSON.parse(manifest);
delete legacyManifest.schema;
const optional:Record<string,string[]>={users:["verified_email","age_verified_at"],parent_links:["guardian_verified_at"],tasks:["delivery_format","request_id"]};
for(const part of legacyManifest.chunks){
  if(!optional[part.table])continue;
  const rows=JSON.parse(kv.get(part.key)!);
  for(const row of rows)for(const column of optional[part.table])delete row[column];
  const body=JSON.stringify(rows);
  kv.set(part.key,body);
  part.hash=new Bun.CryptoHasher("sha256").update(body).digest("hex");
}
kv.set(key,JSON.stringify(legacyManifest));
await db.restore(key);
assert.equal(db.one("SELECT delivery_format FROM tasks WHERE id=?",task.id).delivery_format,null);
assert.deepEqual(Array.from(new Uint8Array(db.one("SELECT data FROM file_chunks WHERE file_id=?",file).data)),storedBytes);
kv.set(key,JSON.stringify({...legacyManifest,schema:11}));
await assert.rejects(() => db.restore(key),/Колонки снимка не совпадают/);
assert.equal(db.one("SELECT id FROM tasks WHERE id=?",task.id).id,task.id);

console.log("OK — guest access, session revocation, snapshot integrity and v10 recovery");
