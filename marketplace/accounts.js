import { randomBytes, createHash } from "node:crypto";
import { initialize } from "./operator.js";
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
  const gates = initialize(dir, origin, [
    ...members,
    ...Array.from({ length: 20 }, (_, i) => ["pilot" + (i + 1)]),
  ]);
  const sessions = new Map();
  const current = (entry) =>
    entry &&
    entry.end > Date.now() &&
    gates.query("SELECT generation FROM gates WHERE uid=?").get(entry.uid)
      ?.generation === entry.generation;
  let failures = 0,
    until = 0;
  function authenticate(raw, login, profile) {
    const now = Date.now();
    if (now >= until) {
      until = now + 60000;
      failures = 0;
    }
    const key = digest((login && profile ? "new." : "") + (raw || ""));
    const entry = login
      ? failures < 12 &&
        gates
          .query(
            "UPDATE gates SET hash=NULL WHERE hash=? AND expires>? RETURNING uid,generation,expires AS end",
          )
          .get(key, now)
      : sessions.get(key);
    if (!current(entry)) {
      if (login) failures++;
      else sessions.delete(key);
      throw Error("access");
    }
    if (login && profile && /^pilot([1-9]|1[0-9]|20)$/.test(entry.uid)) {
      if (
        profile.adult !== true ||
        !["Ирис", "Маяк", "Кедр", "Луна"].includes(profile.alias)
      )
        throw Error("access");
      db.query("INSERT INTO accounts(uid,name,kind) VALUES(?,?,'member')").run(
        entry.uid,
        profile.alias + " " + entry.uid.slice(5),
      );
    }
    const user = db
      .query(
        "SELECT uid,name,kind FROM accounts WHERE uid=? AND active=1 AND adult=1",
      )
      .get(entry.uid);
    if (!user) throw Error("inactive");
    if (login) {
      for (const [k, v] of sessions) if (!current(v)) sessions.delete(k);
      const token = secret();
      sessions.set(digest(token), {
        uid: user.uid,
        generation: entry.generation,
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
    active: (key) => current(sessions.get(key)),
  };
}
