import { Database } from "bun:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { join } from "node:path";
import { chmodSync } from "node:fs";

// Separate from application data: a restored snapshot never restores access.
const path = (dir) => join(dir, "operator.sqlite");
export function initialize(dir, origin, members) {
  const db = new Database(path(dir));
  chmodSync(path(dir), 0o600);
  db.run(
    "CREATE TABLE IF NOT EXISTS gates(uid TEXT PRIMARY KEY, origin TEXT, generation TEXT, hash TEXT, expires INTEGER)",
  );
  db.transaction(() => {
    db.run("DELETE FROM gates");
    for (const [uid] of members)
      db.query("INSERT INTO gates VALUES(?,?,?,NULL,0)").run(
        uid,
        origin,
        crypto.randomUUID(),
      );
  }).immediate();
  return db;
}
export function operate(dir, action, uid) {
  const db = new Database(path(dir), { create: false });
  try {
    if (action === "revoke") {
      if (
        !db
          .query(
            "UPDATE gates SET generation=?,hash=NULL,expires=0 WHERE uid=?",
          )
          .run(crypto.randomUUID(), uid).changes
      )
        throw Error("Unknown user");
      return;
    }
    const enroll = action === "enroll";
    if (enroll && !/^pilot([1-9]|1[0-9]|20)$/.test(uid))
      throw Error("Use pilot1 through pilot20");
    if (!enroll && action !== "issue")
      throw Error("Use issue, enroll or revoke");
    const code = randomBytes(32).toString("base64url");
    const row = db
      .query("UPDATE gates SET hash=?,expires=? WHERE uid=? RETURNING origin")
      .get(
        createHash("sha256")
          .update((enroll ? "new." : "") + code)
          .digest("hex"),
        Date.now() + 1800000,
        uid,
      );
    if (!row) throw Error("Unknown user");
    return row.origin + "/#" + (enroll ? "new." : "") + code;
  } finally {
    db.close();
  }
}
if (import.meta.main) {
  const url = operate(
    process.env.PILOT_DIR || ".local",
    ...process.argv.slice(2),
  );
  if (url) {
    // Never put a bearer link in stdout, server logs or a persistent file.
    const { writeFileSync } = await import("node:fs");
    writeFileSync("/dev/tty", url + "\n");
  }
}
