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
  function list(uid) {
    const names = Object.fromEntries(
      db
        .query("SELECT uid,name FROM accounts")
        .all()
        .map((r) => [r.uid, r.name]),
    );
    const messages = db
      .query(
        `SELECT mid,item,sender,recipient,body,stamp,seen,version FROM mail
 WHERE recipient=? OR sender=? ORDER BY mid DESC LIMIT 250`,
      )
      .all(uid, uid);
    return messages.map((m) => {
      const x = read(m.item);
      const peer = m.sender === uid ? m.recipient : m.sender;
      const buyer = x.owner === uid ? peer : uid;
      return {
        ...m,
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
            x.buyer === buyer),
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
        x.buyer === customer,
    );
    check(
      typeof p.message === "string" &&
        p.message.trim().length > 0 &&
        p.message.length <= 700 &&
        !/[\x00-\x09\x0b-\x1f]/.test(p.message),
    );
    check(typeof p.nonce === "string" && /^[a-f0-9-]{36}$/.test(p.nonce));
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
      return { mid: prev.mid };
    }
    return {
      mid: Number(
        put.run(
          p.id,
          uid,
          p.peer,
          p.message,
          new Date().toISOString(),
          p.nonce,
          x.version,
        ).lastInsertRowid,
      ),
    };
  });
  return { list, notify, act };
}
