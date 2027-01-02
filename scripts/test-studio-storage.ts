import { randomBytes } from "node:crypto";
const backupKey = randomBytes(32);
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { resolve } from "node:path";
import { openStorage, snapshot, migrate } from "../studio/storage";
import { provision } from "./studio-init";
process.umask(0o077);
mkdirSync(".wbuild", { recursive: true });
const root = mkdtempSync(resolve(".wbuild/storage-")),
  dir = root + "/stage";
for (const bad of ["", ":memory:", dir, root])
  await assert.rejects(openStorage(bad));
await provision(dir);
await assert.rejects(provision(dir));
let r = await openStorage(dir);
const db = r.api;
// Recreate a v1 Studio database and run the actual incremental upgrade twice.
db.sql.exec("DROP TABLE pilot_repositories");
db.sql.exec("DROP TABLE pilot_files");
db.run("UPDATE studio_private SET version=1");
migrate(db);
migrate(db);
assert.equal(db.one("SELECT version FROM studio_private").version, 3);
assert.equal(db.q("SELECT * FROM pilot_repositories").length, 0);
assert.equal(db.q("SELECT * FROM pilot_files").length, 0);
assert.throws(() =>
  db.tx(() => {
    db.run("UPDATE pilot_jobs SET state='{}'");
    db.run("INSERT INTO pilot_members VALUES(1,'bad',1)");
  }),
);
assert.equal(
  JSON.parse(db.one("SELECT state FROM pilot_jobs WHERE id=1").state).stage,
  "lead",
);
db.run(
  "INSERT INTO pilot_audit(at,actor,project,action) VALUES(1,1,1,'probe')",
);
assert.throws(() => db.run("DELETE FROM pilot_audit"));
db.startSession(new Request("http://localhost"), 1, 60000);
assert.throws(() => snapshot(dir, root + "/missing-key", Buffer.alloc(0)));
snapshot(dir, root + "/backup", backupKey);
assert.deepEqual(readdirSync(root + "/backup"), ["studio.xsb"]);
const file = root + "/backup/studio.xsb";
const encrypted = readFileSync(file);
assert(
  !encrypted.includes("SQLite format 3") &&
    !encrypted.includes(backupKey) &&
    !encrypted.includes("pilot_jobs"),
);
assert.throws(
  () => snapshot(root + "/backup", root + "/reject", randomBytes(32), true),
  /authentication/,
);
for (const pos of [0, 16, 100, encrypted.length - 1]) {
  const corrupted = Buffer.from(encrypted);
  corrupted[pos] ^= 1;
  writeFileSync(file, corrupted);
  assert.throws(() =>
    snapshot(root + "/backup", root + "/reject", backupKey, true),
  );
}
writeFileSync(file, encrypted.subarray(0, encrypted.length - 8));
assert.throws(() =>
  snapshot(root + "/backup", root + "/reject", backupKey, true),
);
assert(!existsSync(root + "/reject"));
writeFileSync(file, encrypted);
await r.close();
await assert.rejects(openStorage(root + "/backup"));
snapshot(root + "/backup", root + "/restored", backupKey, true);
assert.throws(() => snapshot(root + "/backup", dir, backupKey, true));
r = await openStorage(root + "/restored");
assert.equal(r.api.q("SELECT * FROM sessions").length, 0);
assert.deepEqual(
  r.api.q("SELECT action FROM pilot_audit ORDER BY id").map((x) => x.action),
  ["probe", "restore"],
);
r.api.run("UPDATE studio_private SET version=9999");
await r.close();
await assert.rejects(openStorage(root + "/restored"));
console.log(
  "PASS storage · required disk, migration, rollback, encrypted WAL, wrong key, corruption, restore, session purge, audit, version fence",
);
