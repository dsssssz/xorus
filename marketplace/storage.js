import { Database } from "bun:sqlite";
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  constants,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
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
    for (const row of db.query("SELECT sha,payload FROM attachments").all())
      assert.equal(sha(row.payload), row.sha);
    for (const { data } of db.query("SELECT data FROM items").all()) {
      const x = JSON.parse(data);
      if (x.upload)
        assert(
          db
            .query(
              "SELECT 1 FROM attachments WHERE key=? AND version=? AND owner=? AND sha=?",
            )
            .get(x.upload.key, x.version, x.owner, x.upload.sha),
        );
    }
    return counts;
  } finally {
    db.close();
  }
}
export function backup(file, dir) {
  mkdirSync(dir, { mode: 0o700 });
  const target = join(dir, "pilot.sqlite");
  const db = new Database(file, { readonly: true });
  try {
    db.query("VACUUM INTO ?").run(target);
  } finally {
    db.close();
  }
  chmodSync(target, 0o600);
  const manifest = { sha: sha(readFileSync(target)), counts: verify(target) };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest), {
    flag: "wx",
    mode: 0o600,
  });
  return manifest.counts;
}
export function restore(dir, destination) {
  const source = join(dir, "pilot.sqlite");
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  assert.equal(sha(readFileSync(source)), manifest.sha);
  assert.deepEqual(verify(source), manifest.counts);
  mkdirSync(destination, { mode: 0o700 });
  const file = join(destination, "pilot.sqlite");
  copyFileSync(source, file, constants.COPYFILE_EXCL);
  chmodSync(file, 0o600);
  assert.equal(sha(readFileSync(file)), manifest.sha);
  return verify(file);
}
if (import.meta.main) {
  process.umask(0o077);
  const [cmd, src, dst] = process.argv.slice(2);
  if (!src || !dst || !["backup", "restore"].includes(cmd))
    throw Error("Use backup FILE NEW_DIR or restore DIR NEW_DIR");
  console.log(cmd, cmd === "backup" ? backup(src, dst) : restore(src, dst));
}
