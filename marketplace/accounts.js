import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, writeFileSync, renameSync, chmodSync } from "node:fs";
import { join } from "node:path";
const secret = () => randomBytes(32).toString("base64url");
const digest = (s) => createHash("sha256").update(s).digest("hex");
export const members = [
  ["buyer", "Астра", "member"],
  ["seller", "Студия", "member"],
  ["third", "Вега", "member"],
  ["reviewer", "Эксперт", "reviewer"],
  ["admin", "Куратор", "admin"],
];
export function migrate(db) {
  db.transaction(() => {
    const v = db.query("PRAGMA user_version").get().user_version;
    if (v > 2) throw Error("Unsupported database");
    if (v === 0) {
      db.run(
        "CREATE TABLE accounts(uid TEXT PRIMARY KEY,name TEXT,kind TEXT,active INTEGER DEFAULT 1,adult INTEGER DEFAULT 1)",
      );
      for (const row of members)
        db.query("INSERT INTO accounts(uid,name,kind) VALUES(?,?,?)").run(
          ...row,
        );
      // Original single-customer pilot had exactly one possible buyer.
      db.run(
        `UPDATE items SET data=json_set(data,'$.buyer','buyer') WHERE json_extract(data,'$.state') IN ('reserved','sent','revision','dispute','done')`,
      );
      db.run("PRAGMA user_version=1");
    }
  }).immediate();
}
export function accounts(db, origin, dir) {
  const invites = new Map(),
    sessions = new Map();
  const lines = [];
  for (const [uid, name] of members) {
    const code = secret();
    invites.set(digest(code), { uid, end: Date.now() + 1800000 });
    lines.push(uid + " " + origin + "/#" + code + " " + name);
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "access.txt"),
    temp = file + "." + secret();
  writeFileSync(temp, lines.join("\n"), { flag: "wx", mode: 0o600 });
  renameSync(temp, file);
  chmodSync(file, 0o600);
  let failures = 0,
    until = 0;
  function authenticate(raw, login) {
    const now = Date.now();
    if (now >= until) {
      until = now + 60000;
      failures = 0;
    }
    const key = digest(raw || "");
    const entry = (login ? invites : sessions).get(key);
    if (!entry || entry.end <= now || (login && failures >= 12)) {
      failures++;
      throw Error("access");
    }
    const user = db
      .query(
        "SELECT uid,name,kind FROM accounts WHERE uid=? AND active=1 AND adult=1",
      )
      .get(entry.uid);
    if (!user) throw Error("inactive");
    if (login) {
      invites.delete(key);
      const token = secret();
      sessions.set(digest(token), {
        uid: user.uid,
        end: now + 7200000,
        window: now,
        count: 0,
      });
      return { token, mode: user.uid === "seller" ? "seller" : "buyer" };
    }
    if (now - entry.window >= 60000) {
      entry.count = 0;
      entry.window = now;
    }
    if (++entry.count > 240) throw Error("limit");
    return { ...user, key };
  }
  return {
    authenticate,
    revoke: (key) => sessions.delete(key),
    active: (key) => sessions.get(key)?.end > Date.now(),
  };
}
