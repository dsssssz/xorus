import { signer, validate } from "./receipt.js";
import { randomUUID } from "node:crypto";
export function library(db, dir, read, check, clock = Date.now) {
  const issue = signer(dir),
    tickets = new Map();
  db.run(
    "CREATE TABLE IF NOT EXISTS purchases(id INTEGER PRIMARY KEY,buyer TEXT NOT NULL,proof TEXT NOT NULL,bytes BLOB NOT NULL)",
  );
  function freeze(id, x, bytes) {
    const proof = issue(id, x);
    validate(proof, bytes, proof.manifest.issuer);
    db.query("INSERT INTO purchases VALUES(?,?,?,?)").run(
      id,
      x.buyer,
      JSON.stringify(proof),
      Buffer.from(bytes),
    );
  }
  function access(user, p) {
    const x = read(p.id);
    check(
      user.kind === "member" &&
        x?.state === "done" &&
        x.buyer === user.uid &&
        x.rev === p.rev,
    );
    const row = db
      .query("SELECT proof,bytes FROM purchases WHERE id=? AND buyer=?")
      .get(p.id, user.uid);
    check(row);
    const proof = JSON.parse(row.proof);
    const m = validate(proof, row.bytes, proof.manifest.issuer);
    check(
      m.purchase === p.id &&
        m.buyer === user.uid &&
        m.sha256 === x.contract.sha &&
        m.version === x.contract.version,
    );
    if (p.action === "proof") return proof;
    const now = clock();
    for (const [key, t] of tickets) if (t.end <= now) tickets.delete(key);
    if (p.action === "copyTicket") {
      for (const [key, t] of tickets) if (t.id === p.id) tickets.delete(key);
      const key = randomUUID();
      tickets.set(key, {
        session: user.key,
        id: p.id,
        rev: p.rev,
        end: now + 60000,
      });
      return { key };
    }
    const t = tickets.get(p.key);
    check(
      p.action === "copyFile" &&
        t &&
        t.session === user.key &&
        t.id === p.id &&
        t.rev === p.rev,
    );
    tickets.delete(p.key);
    return row.bytes;
  }
  return {
    freeze,
    access,
    has: (id) => !!db.query("SELECT 1 FROM purchases WHERE id=?").get(id),
  };
}
