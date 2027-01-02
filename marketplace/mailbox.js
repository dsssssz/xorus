import { createHash } from "node:crypto";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
function note(file, check) {
  check(
    typeof file.name === "string" &&
      /^[a-zA-Z0-9_-]{1,40}\.txt$/.test(file.name) &&
      file.type === "text/plain" &&
      typeof file.bytes === "string" &&
      file.bytes.length <= 10924,
  );
  const bytes = Buffer.from(file.bytes, "base64");
  check(
    bytes.length > 0 &&
      bytes.length <= 8192 &&
      bytes.toString("base64") === file.bytes,
  );
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  check(text.trim().length && /^[\p{L}\p{N} .,!?()№_—\-\n\r]+$/u.test(text));
  return { name: file.name, bytes, sha: sha(bytes) };
}
// Never join conversation bodies into listing, review or moderation payloads.
export function mailbox(db, read, check) {
  db.transaction(() => {
    if (db.query("pragma user_version").get().user_version < 2) {
      db.run(
        `CREATE TABLE mail(mid INTEGER PRIMARY KEY,item INTEGER,sender TEXT,recipient TEXT,body TEXT,stamp TEXT,seen TEXT,nonce TEXT,version INTEGER, UNIQUE(sender,nonce))`,
      );
      db.run("CREATE INDEX recipient_mail ON mail(recipient,mid)");
      db.run("PRAGMA user_version=2");
    }
  }).immediate();
  db.run(
    "CREATE TABLE IF NOT EXISTS notes(mid INTEGER PRIMARY KEY,name TEXT,sha TEXT,bytes BLOB)",
  );
  function download(uid, mid) {
    const row = db
      .query(
        "SELECT notes.* FROM notes JOIN mail USING(mid) WHERE mid=? AND (sender=? OR recipient=?)",
      )
      .get(mid, uid, uid);
    check(row && sha(row.bytes) === row.sha);
    return row.bytes;
  }
  function unread(uid) {
    return db
      .query("SELECT count(*) n FROM mail WHERE recipient=? AND seen IS NULL")
      .get(uid).n;
  }
  const put = db.query(
    "INSERT INTO mail(item,sender,recipient,body,stamp,nonce,version) VALUES(?,?,?,?,?,?,?)",
  );
  function notify(id, x, action) {
    const recipients = new Set([x.owner, x.buyer]);
    if (action === "publish" && x.recipient) recipients.add(x.recipient);
    if (action === "submit") recipients.add("reviewer");
    if (
      ["approved", "dispute"].includes(x.state) ||
      x.flagged ||
      action === "help" ||
      action === "complain"
    )
      recipients.add("admin");
    for (const uid of recipients)
      if (uid)
        put.run(
          id,
          "system",
          uid,
          action,
          new Date().toISOString(),
          null,
          x.version,
        );
  }
  function list(uid, before = Number.MAX_SAFE_INTEGER) {
    check(Number.isSafeInteger(before) && before > 0);
    const names = Object.fromEntries(
      db
        .query("SELECT uid,name FROM accounts")
        .all()
        .map((r) => [r.uid, r.name]),
    );
    const messages = db
      .query(
        `SELECT mid,item,sender,recipient,body,stamp,seen,version,notes.name filename,notes.sha FROM mail LEFT JOIN notes USING(mid)
 WHERE (recipient=? OR sender=?) AND mid<? ORDER BY mid DESC LIMIT 250`,
      )
      .all(uid, uid, before);
    const counts = new Map(
      db
        .query(
          "SELECT item,sender,count(*) n FROM mail WHERE recipient=? AND seen IS NULL GROUP BY item,sender",
        )
        .all(uid)
        .map((r) => [r.item + "/" + r.sender, r.n]),
    );
    const cache = new Map();
    return messages.map((m) => {
      if (!cache.has(m.item)) cache.set(m.item, read(m.item));
      const x = cache.get(m.item);
      const peer = m.sender === uid ? m.recipient : m.sender;
      const buyer = x.owner === uid ? peer : uid;
      return {
        ...m,
        unread: counts.get(m.item + "/" + peer) || 0,
        currentVersion: x.version,
        title:
          x.recipient && uid === x.recipient && !x.buyer
            ? "Приватное приглашение"
            : x.name,
        peer,
        name: names[peer],
        canReply:
          peer !== "system" &&
          ((x.state === "live" &&
            (!x.recipient ||
              (x.recipient === buyer && Date.now() < x.inviteUntil))) ||
            (!["cancelled", "refunded"].includes(x.state) &&
              x.buyer === buyer)),
      };
    });
  }
  const act = db.transaction(({ uid, kind }, p) => {
    if (p.action === "seen") {
      check(Number.isSafeInteger(p.until));
      db.query(
        "UPDATE mail SET seen=? WHERE recipient=? AND mid<=? AND seen IS NULL",
      ).run(new Date().toISOString(), uid, p.until);
      return { ok: true };
    }
    const x = read(p.id);
    check(
      x &&
        kind === "member" &&
        typeof p.peer === "string" &&
        p.peer !== uid &&
        p.peer !== "system" &&
        p.version === x.version,
    );
    const seller = x.owner === uid;
    if (seller)
      check(
        db
          .query(
            "SELECT mid FROM mail WHERE item=? AND sender=? AND recipient=?",
          )
          .get(p.id, p.peer, uid),
      );
    else check(p.peer === x.owner);
    const customer = seller ? p.peer : uid;
    check(
      (x.state === "live" &&
        (!x.recipient ||
          (x.recipient === customer && Date.now() < x.inviteUntil))) ||
        (!["cancelled", "refunded"].includes(x.state) && x.buyer === customer),
    );
    check(
      typeof p.message === "string" &&
        p.message.trim().length > 0 &&
        p.message.length <= 700 &&
        !/[\x00-\x09\x0b-\x1f]/.test(p.message),
    );
    check(typeof p.nonce === "string" && /^[a-f0-9-]{36}$/.test(p.nonce));
    const attachment = p.note ? note(p.note, check) : null;
    const prev = db
      .query("SELECT * FROM mail WHERE sender=? AND nonce=?")
      .get(uid, p.nonce);
    if (prev) {
      check(
        prev.item === p.id &&
          prev.version === p.version &&
          prev.recipient === p.peer &&
          prev.body === p.message,
      );
      const existing = db
        .query("SELECT sha,name FROM notes WHERE mid=?")
        .get(prev.mid);
      check(
        existing?.sha === attachment?.sha &&
          existing?.name === attachment?.name,
      );
      return { mid: prev.mid };
    }
    check(
      db
        .query("SELECT count(*) n FROM mail WHERE sender=? AND stamp>?")
        .get(uid, new Date(Date.now() - 60000).toISOString()).n < 30,
    );
    if (attachment)
      check(
        db
          .query(
            "SELECT count(*) n FROM notes JOIN mail USING(mid) WHERE sender=?",
          )
          .get(uid).n < 32,
      );
    const mid = Number(
      put.run(
        p.id,
        uid,
        p.peer,
        p.message,
        new Date().toISOString(),
        p.nonce,
        x.version,
      ).lastInsertRowid,
    );
    if (attachment)
      db.query("INSERT INTO notes VALUES(?,?,?,?)").run(
        mid,
        attachment.name,
        attachment.sha,
        attachment.bytes,
      );
    return { mid };
  });
  return { list, notify, act, download, unread };
}
