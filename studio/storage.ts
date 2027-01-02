import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Database } from "bun:sqlite";
import {
  mkdirSync,
  realpathSync,
  statSync,
  lstatSync,
  renameSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, isAbsolute } from "node:path";
import { openRfDatabase } from "../server/rf-server";
import type { XorusDB } from "../worker/src/index";

const migrations = [
  [
    "CREATE TABLE pilot_jobs(id INTEGER PRIMARY KEY, manager INTEGER NOT NULL, client INTEGER NOT NULL, state TEXT NOT NULL CHECK(json_valid(state)), CHECK(manager<>client))",
    "CREATE TABLE pilot_requests(actor INTEGER NOT NULL,key TEXT NOT NULL,request TEXT NOT NULL,PRIMARY KEY(actor,key))",
    "CREATE TABLE pilot_members(uid INTEGER PRIMARY KEY,role TEXT NOT NULL CHECK(role IN ('manager','client','maker','admin')),active INTEGER NOT NULL DEFAULT 1)",
    "CREATE TABLE pilot_audit(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor INTEGER NOT NULL,project INTEGER NOT NULL,action TEXT NOT NULL,object INTEGER)",
    "CREATE TRIGGER pilot_audit_no_update BEFORE UPDATE ON pilot_audit BEGIN SELECT RAISE(ABORT,'append only'); END",
    "CREATE TRIGGER pilot_audit_no_delete BEFORE DELETE ON pilot_audit BEGIN SELECT RAISE(ABORT,'append only'); END",
    "CREATE INDEX pilot_history ON pilot_audit(project,id)",
  ],
  [
    "CREATE TABLE pilot_files(id INTEGER PRIMARY KEY,project INTEGER NOT NULL,owner INTEGER NOT NULL,version INTEGER NOT NULL,mime TEXT NOT NULL CHECK(mime IN ('text/plain','image/png','image/jpeg')),bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 2097152),payload BLOB NOT NULL CHECK(length(payload)=bytes),expires INTEGER NOT NULL DEFAULT 0,revoked INTEGER NOT NULL DEFAULT 0)",
    "CREATE INDEX pilot_file_project ON pilot_files(project,id)",
  ],
  [
    "CREATE TABLE pilot_repositories(project INTEGER NOT NULL,version INTEGER NOT NULL,manager INTEGER NOT NULL,client INTEGER NOT NULL,digest TEXT NOT NULL,source TEXT NOT NULL,expires INTEGER NOT NULL,downloaded INTEGER NOT NULL DEFAULT 0,accepted INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(project,version))",
    "CREATE TRIGGER pilot_repository_pin BEFORE UPDATE OF project,version,manager,client,digest,source ON pilot_repositories BEGIN SELECT RAISE(ABORT,'pinned version'); END",
  ],
];
export function migrate(db: XorusDB) {
  db.tx(() => {
    const version = db.one(
      "SELECT version FROM studio_private WHERE id=1",
    )?.version;
    if (
      !Number.isInteger(version) ||
      version < 0 ||
      version > migrations.length
    )
      throw Error("Unsupported Studio schema");
    for (let i = version; i < migrations.length; i++) {
      for (const statement of migrations[i]) db.sql.exec(statement);
      db.run("UPDATE studio_private SET version=? WHERE id=1", i + 1);
    }
  });
}

function checkDir(dir: string) {
  if (
    !dir ||
    !isAbsolute(dir) ||
    dir !== resolve(dir) ||
    realpathSync(dir) !== dir
  )
    throw Error("Set STUDIO_DIR to a private absolute path");
  const st = statSync(dir);
  if (!st.isDirectory() || st.uid !== process.getuid!() || st.mode & 0o077)
    throw Error("Expected a private directory owned by this user");
}
function fresh(dir: string) {
  if (
    !isAbsolute(dir) ||
    dir !== resolve(dir) ||
    realpathSync(resolve(dir, "..")) !== resolve(dir, "..")
  )
    throw Error("Expected a new absolute directory");
  mkdirSync(dir, { mode: 0o700 });
  checkDir(dir);
}
function inspect(dir: string) {
  checkDir(dir);
  for (const name of [
    "xorus.sqlite",
    "runtime.sqlite",
    "xorus.sqlite-wal",
    "xorus.sqlite-shm",
    "runtime.sqlite-wal",
    "runtime.sqlite-shm",
    "kv",
  ]) {
    const p = join(dir, name);
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Unexpected symlink");
  }
  const file = join(dir, "xorus.sqlite");
  if (!lstatSync(file).isFile()) throw Error("No persistent Studio database");
  const db = new Database(file, { readonly: true });
  try {
    const row = db
      .query("SELECT version FROM studio_private WHERE id=1 AND purpose=?")
      .get("synthetic-rf-staging") as {
      version: number;
    } | null;
    if (!row || row.version < 1 || row.version > migrations.length)
      throw Error("Not a supported isolated Studio database");
  } finally {
    db.close();
  }
  return file;
}
function connect(dir: string) {
  return openRfDatabase({
    dataDir: dir,
    backupDir: join(dir, "kv"),
    env: {
      PAYMENTS_MODE: "test",
      XORUS_PILOT: "1",
      XORUS_ALLOW_PUBLIC_REGISTRATION: "0",
      DEMO_LOGIN: "0",
      XORUS_MAIL_PROVIDER: "off",
    },
  });
}
export async function initStorage(dir: string) {
  fresh(dir);
  const runtime = await connect(dir);
  try {
    const db = runtime.api;
    db.sql.exec(
      "CREATE TABLE studio_private(id INTEGER PRIMARY KEY CHECK(id=1),purpose TEXT NOT NULL,version INTEGER NOT NULL)",
    );
    db.run("INSERT INTO studio_private VALUES(1,'initializing',0)");
    migrate(db);
    return runtime;
  } catch (e) {
    await runtime.close();
    throw e;
  }
}
export async function openStorage(dir: string) {
  inspect(dir);
  const runtime = await connect(dir);
  try {
    const db = runtime.api;
    if (
      !db.one("PRAGMA database_list")?.file ||
      !db.strictAccess ||
      db.registrationOpen
    )
      throw Error("Unsafe Studio runtime");
    db.sql.exec("PRAGMA synchronous=FULL");
    migrate(db);
    return runtime;
  } catch (e) {
    await runtime.close();
    throw e;
  }
}

// Only snapshot processing uses a transient SQLite copy. The live DB remains on disk.
// Bound memory for the local adapter. Never write an unencrypted backup or pass
// unauthenticated bytes to SQLite, including during failed restores.
const header = Buffer.from("XORUS-STUDIO-01");
const maxSnapshot = 256 * 1024 * 1024;
const backupFile = "studio.xsb";
function seal(plain: Uint8Array, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(header);
  return Buffer.concat([
    header,
    iv,
    cipher.update(plain),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
function unseal(dir: string, key: Buffer) {
  checkDir(dir);
  const file = join(dir, backupFile);
  const stat = lstatSync(file);
  const start = header.length + 12;
  if (
    !stat.isFile() ||
    stat.size <= start + 16 ||
    stat.size > maxSnapshot + start + 16
  )
    throw Error("Invalid Studio snapshot");
  const bytes = readFileSync(file);
  if (!bytes.subarray(0, header.length).equals(header))
    throw Error("Invalid Studio snapshot");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key,
    bytes.subarray(header.length, start),
    { authTagLength: 16 },
  );
  cipher.setAAD(header);
  cipher.setAuthTag(bytes.subarray(-16));
  try {
    return Buffer.concat([
      cipher.update(bytes.subarray(start, -16)),
      cipher.final(),
    ]);
  } catch {
    throw Error("Snapshot authentication failed");
  }
}
function readMain(dir: string) {
  const db = new Database(inspect(dir), { readonly: true });
  try {
    return db.transaction(() => {
      const { size } = db
        .query(
          "SELECT page_count * page_size AS size FROM pragma_page_count(),pragma_page_size()",
        )
        .get() as { size: number };
      if (size > maxSnapshot) throw Error("Studio database exceeds 256 MiB");
      return db.serialize();
    })();
  } finally {
    db.close();
  }
}
export function snapshot(
  dir: string,
  target: string,
  key: Buffer,
  restore = false,
) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw Error("Expected a separate 32-byte backup key");
  const copy = Database.deserialize(restore ? unseal(dir, key) : readMain(dir));
  try {
    copy.exec("PRAGMA temp_store=MEMORY");
    const marker = copy
      .query("SELECT version FROM studio_private WHERE id=1 AND purpose=?")
      .get(restore ? "synthetic-rf-backup" : "synthetic-rf-staging") as {
      version: number;
    } | null;
    if (!marker || marker.version < 1 || marker.version > migrations.length)
      throw Error("Unsupported Studio snapshot");
    if (
      (copy.query("PRAGMA integrity_check").get() as any)?.integrity_check !==
      "ok"
    )
      throw Error("Snapshot integrity failed");
    copy.transaction(() => {
      copy.exec("DELETE FROM sessions");
      copy
        .query("UPDATE studio_private SET purpose=?")
        .run(restore ? "synthetic-rf-staging" : "synthetic-rf-backup");
      if (restore) {
        if (
          copy
            .query(
              "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pilot_files'",
            )
            .get()
        )
          copy.exec("UPDATE pilot_files SET expires=0");
        if (marker.version >= 3)
          copy.exec(
            "UPDATE pilot_repositories SET expires=0,downloaded=0 WHERE accepted=0",
          );
        copy.exec(
          "INSERT INTO pilot_audit(at,actor,project,action) VALUES(unixepoch()*1000,0,0,'restore')",
        );
      }
    })();
    copy.exec("VACUUM");

    const bytes = copy.serialize();
    if (bytes.length > maxSnapshot)
      throw Error("Studio database exceeds 256 MiB");
    const output = restore ? bytes : seal(bytes, key);
    fresh(target);
    const name = restore ? "xorus.sqlite" : backupFile;
    const partial = join(target, name + ".partial");
    writeFileSync(partial, output, { flag: "wx", mode: 0o600 });
    renameSync(partial, join(target, name));
    if (restore) inspect(target);
  } finally {
    copy.close();
  }
}
