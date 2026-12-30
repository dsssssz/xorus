import { inspectBundle } from "./bundle.js";
import { validate } from "./receipt.js";
import { Database } from "bun:sqlite";
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  fstatSync,
  constants,
} from "node:fs";
import { join } from "node:path";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import assert from "node:assert/strict";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
// All paths are operator-selected local directories, never request parameters.
// Each operation requires a fresh destination and never overwrites an existing DB.
export function verify(file) {
  const db = new Database(file, { readonly: true });
  try {
    assert.equal(
      db.query("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    assert.equal(db.query("PRAGMA user_version").get().user_version, 2);
    const counts = {};
    for (const t of ["items", "accounts", "mail", "attachments"])
      counts[t] = db.query("SELECT count(*) AS n FROM " + t).get().n;
    for (const row of db.query("SELECT sha,payload FROM attachments").all()) {
      assert.equal(sha(row.payload), row.sha);
      if (row.payload[0] === 123) {
        const { manifest } = JSON.parse(
          Buffer.from(row.payload).toString("utf8"),
        );
        inspectBundle(row.payload, sha(JSON.stringify(manifest)));
      }
    }
    const exists = (t) =>
      db
        .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
        .get(t);
    if (exists("notes"))
      for (const row of db
        .query(
          "SELECT notes.*,mail.sender FROM notes LEFT JOIN mail USING(mid)",
        )
        .all())
        assert(
          row.sender && row.bytes.length <= 8192 && sha(row.bytes) === row.sha,
        );
    const account = (id) =>
      db.query("SELECT uid FROM accounts WHERE uid=?").get(id);
    for (const row of db
      .query("SELECT item,sender,recipient FROM mail")
      .all()) {
      assert(
        account(row.recipient) &&
          (row.sender === "system" || account(row.sender)),
      );
      assert(db.query("SELECT 1 FROM items WHERE id=?").get(row.item));
    }
    for (const { id, data } of db.query("SELECT id,data FROM items").all()) {
      const x = JSON.parse(data);
      assert(account(x.owner) && (!x.buyer || account(x.buyer)));
      if (x.contract?.order) {
        const order = db
          .query("SELECT * FROM orders WHERE listing=? AND oid=? AND buyer=?")
          .get(id, x.contract.order, x.buyer);
        assert(
          order &&
            order.contract === JSON.stringify(x.contract) &&
            order.passport === JSON.stringify(x.reports.at(-1)) &&
            sha(order.bytes) === x.contract.sha,
        );
        if (x.state === "done")
          assert(
            db
              .query("SELECT 1 FROM purchases WHERE id=? AND buyer=?")
              .get(id, x.buyer),
          );
      }
      if (x.upload?.manifest) {
        const b = inspectBundle(
          db
            .query("SELECT payload FROM attachments WHERE key=?")
            .get(x.upload.key).payload,
          x.upload.manifestSha,
        );
        assert.deepEqual(b.manifest, x.upload.manifest);
        if (x.contract) assert.deepEqual(x.contract.manifest, b.manifest);
      }
      if (x.upload)
        assert(
          db
            .query(
              "SELECT 1 FROM attachments WHERE key=? AND version=? AND owner=? AND sha=?",
            )
            .get(x.upload.key, x.version, x.owner, x.upload.sha),
        );
    }
    if (
      db
        .query(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='purchases'",
        )
        .get()
    ) {
      for (const row of db.query("SELECT * FROM purchases").all()) {
        const proof = JSON.parse(row.proof);
        const m = validate(proof, row.bytes, proof.manifest.issuer);
        const sale = JSON.parse(
          db.query("SELECT data FROM items WHERE id=?").get(row.id).data,
        );
        assert(
          m.purchase === row.id &&
            m.buyer === row.buyer &&
            sale.buyer === m.buyer &&
            sale.state === "done" &&
            m.sha256 === sale.contract.sha,
        );
        assert.deepEqual(m.terms, sale.contract);
      }
    }
    return counts;
  } finally {
    db.close();
  }
}
const header = Buffer.from("XORUS-SQLITE-1\n");
const privateFile = { flag: "wx", mode: 0o600 };
export function generate(path) {
  writeFileSync(path, randomBytes(32), privateFile);
}
function key(path) {
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.uid !== process.getuid() ||
      stat.nlink !== 1 ||
      stat.mode & 0o077 ||
      stat.size !== 32
    )
      throw Error("Need a private 32-byte key");
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}
export function backup(file, dir, keyfile) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(keyfile), nonce, {
    authTagLength: 16,
  });
  cipher.setAAD(header);
  const db = new Database(file, { readonly: true });
  let bytes;
  try {
    bytes = db.serialize();
  } finally {
    db.close();
  }
  const payload = Buffer.concat([
    header,
    nonce,
    cipher.update(bytes),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  mkdirSync(dir, { mode: 0o700 });
  writeFileSync(join(dir, "pilot.gcm"), payload, privateFile);
}
export function restore(dir, destination, keyfile) {
  const payload = readFileSync(join(dir, "pilot.gcm"));
  const n = header.length;
  if (payload.length <= n + 28 || !payload.subarray(0, n).equals(header))
    throw Error("Invalid archive");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key(keyfile),
    payload.subarray(n, n + 12),
    { authTagLength: 16 },
  );
  cipher.setAAD(header);
  cipher.setAuthTag(payload.subarray(-16));
  const bytes = Buffer.concat([
    cipher.update(payload.subarray(n + 12, -16)),
    cipher.final(),
  ]);
  // Only write authenticated bytes. Publish the database after SQLite and artifact checks.
  mkdirSync(destination, { mode: 0o700 });
  const file = join(destination, "pending.sqlite");
  writeFileSync(file, bytes, privateFile);
  assert.equal(sha(readFileSync(file)), sha(bytes));
  const counts = verify(file);
  const { linkSync, unlinkSync } = require("node:fs");
  linkSync(file, join(destination, "pilot.sqlite"));
  unlinkSync(file);
  return counts;
}
if (import.meta.main) {
  process.umask(0o077);
  const [cmd, src, dst, k] = process.argv.slice(2);
  if (cmd === "keygen" && src && !dst) generate(src);
  else if (cmd === "backup" && k) backup(src, dst, k);
  else if (cmd === "restore" && k) restore(src, dst, k);
  else
    throw Error(
      "keygen KEY | backup FILE NEW_DIR KEY | restore DIR NEW_DIR KEY",
    );
  console.log("OK");
}
