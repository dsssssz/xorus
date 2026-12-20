import assert from "node:assert/strict";
import { fixture } from "./test-feed";
import { clientLogScreen } from "../shared/client-log";

const api = await fixture();
const snapshots = new Map<string, string>();
api.env.PRIV = {
  get: async (key: string) => snapshots.get(key),
  put: async (key: string, value: string) => { snapshots.set(key, value); },
};
const now = Date.now();
const file = api.run("INSERT INTO files(owner_id,kind,size,created_at) VALUES(1,'avatar',3,?)", now);
api.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,0,?)", file, new Uint8Array([1, 2, 3]).buffer);
const {key} = await api.backup();
const backup = snapshots.get(key)!;
const snapshot = JSON.parse(backup);
api.run("UPDATE users SET name='Текущее имя' WHERE id=1");
api.run("INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES('current',1,?,?)", now, now + 60000);

snapshots.set(key, JSON.stringify({...snapshot, withFiles: false}));
await assert.rejects(api.restore(key), /полная копия/);
assert.equal(api.one("SELECT name FROM users WHERE id=1").name, "Текущее имя");

snapshots.set(key, JSON.stringify({...snapshot, tables: {...snapshot.tables, file_chunks: []}}));
await assert.rejects(api.restore(key), /Не все файлы/);
assert.equal(api.one("SELECT name FROM users WHERE id=1").name, "Текущее имя");
assert.equal(api.one("SELECT size FROM files WHERE id=?", file).size, 3);
assert(api.one("SELECT 1 FROM sessions WHERE token='current'"));

snapshots.set(key, backup);
assert((await api.restore(key)).withFiles);
assert.equal(api.one("SELECT name FROM users WHERE id=1").name, "Даша");
assert.equal(api.one("SELECT LENGTH(data) AS size FROM file_chunks WHERE file_id=?", file).size, 3);
assert(!api.one("SELECT 1 FROM sessions WHERE token='current'"));
console.log("OK — full backup restores files and revokes sessions, failed restores preserve both");

const task = api.one("SELECT id, customer_id FROM tasks LIMIT 1");
const chat = api.run("INSERT INTO chats(task_id,teen_id,customer_id) VALUES(?,1,?)", task.id, task.customer_id);
const deal = api.run("INSERT INTO deals(chat_id,task_id,teen_id,customer_id,stage) VALUES(?,?,1,?,'delivered')", chat, task.id, task.customer_id);
const customer = api.one("SELECT * FROM users WHERE id=?", task.customer_id);
const photo = {kind: "deal", owner_id: 1, ref_id: deal};
assert(api.canSee(customer, photo));
api.run("UPDATE chats SET frozen=1 WHERE id=?", chat);
assert(!api.canSee(customer, photo));
assert(api.canSee(api.one("SELECT * FROM users WHERE id=1"), photo));
assert(api.canSee(api.one("SELECT * FROM users WHERE role='moderator'"), photo));
console.log("OK — deal photo visibility follows the review state");

assert.equal(clientLogScreen("#/parent/opaque-invitation"), "parent");
const report = await api.fetch(new Request("http://localhost/api/client-log", {
  method: "POST",
  body: JSON.stringify({
    event: "promise", kind: "TypeError", screen: "parent", build: "202612201350", line: 42, column: 8,
    msg: "private details", where: "#/parent/opaque-invitation",
  }),
}));
assert.equal(report.status, 200);
assert.deepEqual(api.one("SELECT msg,path FROM errlog WHERE src='web'"), {
  msg: "promise TypeError 42:8", path: "parent · 202612201350",
});
console.log("OK — error reports keep build and screen category without the original message or URL");

const storage = {
  values: new Map<string, string>(),
  getItem(key: string) { return this.values.get(key) ?? null; },
  setItem(key: string, value: string) { this.values.set(key, value); },
  removeItem(key: string) { this.values.delete(key); },
};
const windowTarget = new EventTarget();
Object.assign(globalThis, {
  window: windowTarget,
  location: new URL("https://dsssssz.github.io/xorus/"),
  localStorage: storage,
  sessionStorage: {},
});
const {auth, call, fileUrl} = await import("../web/src/api");
const fetchBefore = globalThis.fetch;
let logouts = 0;
windowTarget.addEventListener("xorus-logout", () => { logouts++; });
try {
  auth.set("first-session");
  const expired = Promise.withResolvers<Response>();
  globalThis.fetch = () => expired.promise;
  const previous = call("/me");
  auth.set("new-session");
  expired.resolve(Response.json({error: "Сессия истекла"}, {status: 401}));
  await assert.rejects(previous, /Аккаунт изменился/);
  assert.equal(auth.token, "new-session");
  assert.equal(logouts, 0);

  const incoming = Promise.withResolvers<Response>();
  globalThis.fetch = () => incoming.promise;
  const pendingPhoto = fileUrl(file);
  auth.set("next-session");
  incoming.resolve(new Response(new Uint8Array([1, 2, 3])));
  await assert.rejects(pendingPhoto, /Аккаунт изменился/);

  globalThis.fetch = async () => Response.json({error: "Сессия истекла"}, {status: 401});
  await assert.rejects(call("/me"), /Сессия истекла/);
  assert.equal(auth.token, "");
  assert.equal(logouts, 1);
} finally {
  globalThis.fetch = fetchBefore;
}
console.log("OK — a response from an earlier session cannot clear the current session or display its files");
