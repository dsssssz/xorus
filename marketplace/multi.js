import { validate } from "./receipt.js";
import { library } from "./library.js";
import { operate } from "./operator.js";
import { members } from "./accounts.js";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  statSync,
  appendFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Database } from "bun:sqlite";
import { backup, restore, generate, verify } from "./storage.js";
import { hash } from "./fixtures.js";
const root = mkdtempSync(join(tmpdir(), "market-dr-"));
const live = join(root, "test"),
  snapshot = join(root, "copy"),
  restored = join(root, "restored");
mkdirSync(live);
const origin = "http://127.0.0.1:3824";
let child,
  tokens = {};
async function request(user, action, p = {}, raw = tokens[user]) {
  return fetch(origin + "/api", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: raw,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, ...p }),
  });
}
async function call(user, action, p = {}, status = 200) {
  const r = await request(user, action, p);
  assert.equal(r.status, status, user + " " + action);
  if (status === 200) return r.json();
}
async function start(dir) {
  child = Bun.spawn([process.execPath, "server.js"], {
    env: { ...process.env, PILOT_DIR: dir, PORT: "3824", TEST_MEMORY: "0" },
    stdout: "pipe",
    stderr: "inherit",
  });
  const reader = child.stdout.getReader();
  const first = await reader.read();
  assert(
    !first.done && new TextDecoder().decode(first.value).includes("ready"),
  );
  assert.deepEqual(await (await fetch(origin + "/health")).json(), {
    ok: true,
  });
  const path = join(dir, "operator.sqlite");
  for (const f of [path, join(dir, "pilot.sqlite")])
    assert.equal(statSync(f).mode & 0o777, 0o600);
  const old = tokens;
  tokens = {};
  for (const [name] of members) {
    const code = operate(dir, "issue", name).split("#")[1];
    const r = await request(name, "login", {}, code);
    assert.equal(r.status, 200);
    tokens[name] = (await r.json()).token;
    assert.equal((await request(name, "login", {}, code)).status, 403);
    if (old[name])
      assert.equal((await request(name, "list", {}, old[name])).status, 403);
  }
}
async function stop() {
  child.kill();
  await child.exited;
  child = null;
}
const find = async (user, id, mode) =>
  (await call(user, "list", { mode })).items.find((x) => x.id === id);
const reserve = (x) => ({
  id: x.id,
  rev: x.rev,
  agreed: true,
  digest: x.offer.digest,
});
const reason = "Тестовое решение куратора";
const race = async (requests) => {
  const response = await Promise.all(requests);
  assert.deepEqual(response.map((r) => r.status).sort(), [200, 403]);
  return response.findIndex((r) => r.ok);
};
try {
  // Start from the original single-participant schema.
  const file = join(live, "pilot.sqlite");
  const legacy = new Database(file);
  legacy.run("CREATE TABLE items(id INTEGER PRIMARY KEY,data TEXT)");
  legacy.close();
  await start(live);
  const issue = () => operate(live, "issue", "third").split("#")[1];
  const stale = issue(),
    unused = issue();
  assert.equal((await request("third", "login", {}, stale)).status, 403);
  operate(live, "revoke", "third");
  await call("third", "list", {}, 403);
  assert.equal((await request("third", "login", {}, unused)).status, 403);
  await call("buyer", "list");
  await call("seller", "list");
  tokens.third = (
    await (await request("third", "login", {}, issue())).json()
  ).token;
  await call("third", "list");
  console.log(
    "PASS isolated revocation, invitation replacement, operator recovery without restart",
  );
  const names = ["buyer", "third"];
  const one = await find("buyer", 1);
  await call("seller", "reserve", reserve(one), 403);
  await call("buyer", "reserve", { ...reserve(one), agreed: false }, 403);
  await call("buyer", "reserve", { ...reserve(one), digest: "outdated" }, 403);
  const winner = await race(
    names.map((name) => request(name, "reserve", reserve(one))),
  );
  const buyer = names[winner],
    other = names[1 - winner];
  assert.equal(await find(other, 1), undefined);
  await call(other, "cancel", { id: 1, rev: 1 }, 403);
  await call("seller", "edit", { id: 1, rev: 1, design: 2 }, 403);
  await call(buyer, "cancel", { id: 1, rev: 1 });
  assert.equal((await find(buyer, 1)).state, "cancelled");
  await call(buyer, "copyTicket", { id: 1, rev: 2 }, 403);
  console.log(
    "PASS migration, health, private modes, invite replay, stale terms, reserve race, buyer-only cancellation",
  );
  const two = await find("buyer", 2);
  await call("buyer", "reserve", reserve(two));
  await race([1, 2].map(() => request("seller", "send", { id: 2, rev: 1 })));
  const ticket = await call("buyer", "ticket", { id: 2 });
  await call("third", "download", { id: 2, ...ticket }, 403);
  const downloads = await Promise.all(
    [1, 2].map(() => request("buyer", "download", { id: 2, ...ticket })),
  );
  assert.deepEqual(downloads.map((r) => r.status).sort(), [200, 403]);
  assert.equal(hash(await downloads.find((r) => r.ok).bytes()), two.offer.sha);
  const retry = await call("buyer", "ticket", { id: 2 });
  await call(
    "buyer",
    "accept",
    { id: 2, rev: 2, checked: true, checks: Array(5).fill(true) },
    403,
  );
  const delivered = await request("buyer", "download", { id: 2, ...retry });
  const ack = {
    id: 2,
    rev: 2,
    sha: hash(await delivered.bytes()),
    receipt: delivered.headers.get("X-Receipt"),
  };
  await call(
    "buyer",
    "received",
    { ...ack, receipt: downloads.find((r) => r.ok).headers.get("X-Receipt") },
    403,
  );
  await call("buyer", "received", ack);
  const reissued = await call("buyer", "ticket", { id: 2 });
  assert.equal(
    hash(
      await (
        await request("buyer", "download", { id: 2, ...reissued })
      ).bytes(),
    ),
    two.offer.sha,
  );
  await call("buyer", "received", ack, 403);
  console.log(
    "PASS interrupted delivery, new ticket, stale acknowledgement denied, separate SHA receipt",
  );
  const confirm = { id: 2, rev: 3, checked: true, checks: Array(5).fill(true) };
  await call("third", "accept", confirm, 403);
  await race([1, 2].map(() => request("buyer", "accept", confirm)));
  const staleCopy = await call("buyer", "copyTicket", { id: 2, rev: 4 });
  await call("third", "rate", { id: 2, rev: 4, text: "Чужой", score: 3 }, 403);
  await race(
    [1, 2].map(() =>
      request("buyer", "rate", {
        id: 2,
        rev: 4,
        text: "Есть замечания",
        score: 1,
      }),
    ),
  );
  assert.equal(
    (await call("third", "list")).profiles.find((p) => p.uid === "seller")
      .sales[0].score,
    1,
  );
  console.log(
    "PASS concurrent send, private ticket, byte identity, concurrent download, acceptance and review",
  );
  const bought = { id: 2, rev: 5 };
  await call("buyer", "copyFile", { ...bought, ...staleCopy }, 403);
  await call("seller", "edit", { ...bought, design: 2 }, 403);
  const proof = await call("buyer", "proof", bought);
  assert.equal(proof.manifest.sha256, two.offer.sha);
  for (const u of ["third", "seller", "reviewer", "admin"])
    for (const action of ["proof", "copyTicket"])
      await call(u, action, bought, 403);
  const batch = await Promise.all(
    [1, 2].map(() => call("buyer", "copyTicket", bought)),
  );
  const files = await Promise.all(
    batch.map((ticket) =>
      request("buyer", "copyFile", { ...bought, ...ticket }),
    ),
  );
  assert.deepEqual(files.map((f) => f.status).sort(), [200, 403]);
  const bytes = await files.find((f) => f.ok).bytes();
  const pin = hash(readFileSync(join(live, proof.manifest.issuer + ".pub")));
  assert.equal(statSync(join(live, "issuer.pem")).mode & 0o777, 0o600);
  validate(proof, bytes, pin);
  assert.throws(() => validate(proof, bytes, hash(bytes)));
  assert.throws(() => validate(proof, Buffer.from("changed"), pin));
  assert.throws(() =>
    validate(
      { ...proof, signature: Buffer.alloc(64).toString("base64") },
      bytes,
      pin,
    ),
  );
  const altered = structuredClone(proof);
  altered.manifest.terms.price++;
  assert.throws(() => validate(altered, bytes, pin));
  const again = { ...bought, ...(await call("buyer", "copyTicket", bought)) };
  await call("third", "copyFile", again, 403);
  await race([1, 2].map(() => request("buyer", "copyFile", again)));
  await call("buyer", "copyFile", again, 403);
  // Clock-controlled test of the same gate against the persisted snapshot.
  const testDb = new Database(file);
  let now = 0;
  const version = await find("buyer", 2);
  const access = library(
    testDb,
    live,
    () => version,
    assert,
    () => now,
  ).access;
  const member = { uid: "buyer", kind: "member", key: crypto.randomUUID() };
  const issueCopy = () => ({
    ...bought,
    action: "copyFile",
    ...access(member, { ...bought, action: "copyTicket" }),
  });
  const expired = issueCopy();
  now = 60000;
  assert.throws(() => access(member, expired));
  version.version++;
  version.design = 2;
  assert.equal(hash(access(member, issueCopy())), two.offer.sha);
  const revoked = issueCopy();
  version.state = "refunded";
  assert.throws(() => access(member, revoked));
  testDb.close();
  console.log(
    "PASS frozen bytes, expiry, revocation, parallel tickets, stale and replay denial, signed proof, changed terms, key and file rejected",
  );
  await call("third", "reserve", reserve(await find("third", 3)));
  await call("seller", "send", { id: 3, rev: 1 });
  const editClock = new Database(file);
  editClock.run("UPDATE items SET data=json_set(data,'$.due',1) WHERE id=3");
  editClock.close();
  await call("third", "ticket", { id: 3 }, 403);
  await call("third", "dispute", { id: 3, rev: 2 });
  await call("buyer", "refund", { id: 3, rev: 3, reason }, 403);
  await call("admin", "refund", { id: 3, rev: 3, reason });
  assert.equal((await find("third", 3)).refund.amount, 7200);
  await call("third", "copyTicket", { id: 3, rev: 4 }, 403);
  const html = readFileSync("example.html");
  const create = {
    name: "Передача",
    price: 9000,
    rights: true,
    license: "Один проект",
    external: false,
    design: 4,
    key: crypto.randomUUID(),
    file: {
      name: "case.html",
      type: "text/html",
      bytes: html.toString("base64"),
    },
  };
  const { id } = await call("buyer", "create", create);
  assert.equal((await call("buyer", "create", create)).id, id);
  const act = (u, action, rev, opt = {}, status = 200) =>
    call(u, action, { id, rev, ...opt }, status);
  await act("third", "edit", 0, { design: 2 }, 403);
  await act("buyer", "submit", 0);
  await act("buyer", "review", 1, { checked: true }, 403);
  await act("reviewer", "review", 1, { checked: true });
  await act("admin", "reject", 2, { reason });
  assert.equal((await find("buyer", id, "seller")).rejection, reason);
  await act("buyer", "edit", 3, { ...create, title: "Повтор", amount: 9600 });
  await act("buyer", "submit", 4);
  await act("reviewer", "review", 5, { checked: true });
  await act("admin", "publish", 6);
  const before = await find("seller", id, "buyer");
  assert.equal(before.owner, "buyer");
  assert.equal(before.price, 9600);
  assert.equal(before.reports, undefined);
  await act("buyer", "archive", 7);
  assert.equal(await find("third", id), undefined);
  await act("buyer", "restore", 8);
  await act("buyer", "submit", 9);
  await act("reviewer", "review", 10, { checked: true });
  await act("admin", "publish", 11);
  await call("third", "reserve", reserve(before), 403);
  await call("seller", "reserve", reserve(await find("seller", id, "buyer")));
  await act("buyer", "send", 13);
  await call("seller", "message", {
    id,
    version: 2,
    peer: "buyer",
    message: "Тест восстановления",
    nonce: crypto.randomUUID(),
  });
  console.log(
    "PASS elapsed window, dispute, simulated refund, same profile buys and sells, rejection, edit, archive and stale offer",
  );
  const ext = await call("third", "create", {
    ...create,
    external: true,
    profile: "extended",
  });
  await call("third", "submit", { id: ext.id, rev: 0 });
  await call("reviewer", "review", { id: ext.id, rev: 1, checked: true });
  const partial = await find("third", ext.id, "seller");
  assert(
    !partial.summary &&
      partial.reports[0].controls.filter(
        (c) => c.id.startsWith("E") && c.result === "not tested",
      ).length === 4,
  );
  await call("admin", "publish", { id: ext.id, rev: 2 }, 403);
  const register = async (uid, alias) => {
    const code = operate(live, "enroll", uid).split("#new.")[1];
    const r = await request(
      uid,
      "login",
      { profile: { adult: true, alias, kind: "admin" } },
      code,
    );
    assert.equal(r.status, 200);
    tokens[uid] = (await r.json()).token;
    assert.equal((await request(uid, "login", {}, code)).status, 403);
    assert((await call(uid, "list")).me.member);
  };
  await register("pilot1", "Ирис");
  await register("pilot2", "Кедр");
  const direct = {
    name: "Закрытый пример",
    price: 2500,
    design: 1,
    license: "Один проект",
    external: false,
    rights: true,
    recipient: "pilot2",
    key: crypto.randomUUID(),
  };
  await call("pilot1", "create", { ...direct, recipient: "pilot1" }, 403);
  await call("pilot1", "create", { ...direct, exclusive: true }, 403);
  async function publish(opts) {
    const { id } = await call("pilot1", "create", {
      ...direct,
      ...opts,
      key: crypto.randomUUID(),
    });
    await call("pilot1", "submit", { id, rev: 0 });
    await call("pilot1", "review", { id, rev: 1, checked: true }, 403);
    await call(
      "reviewer",
      "review",
      { id, rev: 1, checked: true, controls: [] },
      403,
    );
    await call("reviewer", "review", { id, rev: 1, checked: true });
    await call("admin", "publish", { id, rev: 2 });
    return id;
  }
  const expiredId = await publish({});
  const shift = new Database(file);
  shift
    .query("UPDATE items SET data=json_set(data,'$.inviteUntil',0) WHERE id=?")
    .run(expiredId);
  await call("pilot2", "join", { id: expiredId, rev: 3 }, 403);
  await call("pilot1", "revokeOffer", { id: expiredId, rev: 3 });
  const withdrawn = await publish({});
  await call("pilot1", "revokeOffer", { id: withdrawn, rev: 3 });
  await call("pilot2", "join", { id: withdrawn, rev: 3 }, 403);
  const privateId = await publish({});
  const invited = { id: privateId, rev: 3 };
  assert.equal(await find("third", privateId), undefined);
  await call("third", "join", invited, 403);
  await call("pilot2", "drive", invited, 403);
  await race([1, 2].map(() => request("pilot2", "join", invited)));
  const deal = await find("pilot2", privateId);
  await call("third", "drive", { id: privateId, rev: 4 }, 403);
  await call(
    "third",
    "message",
    {
      id: privateId,
      version: 1,
      peer: "pilot1",
      message: "Тест",
      nonce: crypto.randomUUID(),
    },
    403,
  );
  await call("third", "reserve", reserve(deal), 403);
  await call("pilot2", "reserve", { ...reserve(deal), price: 1 }, 403);
  await call("pilot1", "edit", { id: privateId, design: 2, rev: 4 }, 403);
  shift.run(
    "CREATE TRIGGER simulate_full BEFORE INSERT ON orders BEGIN SELECT RAISE(ABORT,'storage failed'); END",
  );
  await call("pilot2", "reserve", reserve(deal), 403);
  assert.equal((await find("pilot2", privateId)).state, "live");
  shift.run("DROP TRIGGER simulate_full");
  await race([1, 2].map(() => request("pilot2", "reserve", reserve(deal))));
  const step = (u, action, rev, extra = {}, status = 200) =>
    call(u, action, { id: privateId, rev, ...extra }, status);
  await step("pilot1", "revokeOffer", 5, {}, 403);
  await step("pilot1", "send", 5);
  const token = await step("pilot2", "ticket", 6);
  const response = await request("pilot2", "download", {
    id: privateId,
    ...token,
  });
  const raw = await response.bytes();
  await step("pilot2", "received", 6, {
    receipt: response.headers.get("X-Receipt"),
    sha: hash(raw),
  });
  await step("pilot2", "accept", 7, {
    checks: Array(5).fill(true),
    checked: true,
  });
  await step("pilot2", "rate", 8, { text: "Только внутри", score: 2 });
  await step("pilot1", "help", 9, { reason });
  await step("admin", "resolve", 10, { reason });
  await step("pilot2", "help", 11, { reason });
  assert.equal((await find("pilot2", privateId)).pastHelp.length, 1);
  const outsider = JSON.stringify(await call("third", "list"));
  assert(
    !outsider.includes(direct.name) && !outsider.includes("Только внутри"),
  );
  await step("third", "proof", 12, {}, 403);
  const attachment = Buffer.from("Инструкция к макету");
  const note = {
    name: "guide.txt",
    type: "text/plain",
    bytes: attachment.toString("base64"),
  };
  const msg = {
    id: privateId,
    version: 1,
    peer: "pilot1",
    nonce: crypto.randomUUID(),
    message: "Вложение",
    note,
  };
  for (const invalid of [
    { name: "../guide.txt" },
    { type: "text/html" },
    { bytes: Buffer.alloc(8193).toString("base64") },
    { bytes: "/w==" },
    { bytes: Buffer.from("<html>").toString("base64") },
  ]) {
    await call(
      "pilot2",
      "message",
      { ...msg, note: { ...note, ...invalid } },
      403,
    );
  }
  const { mid } = await call("pilot2", "message", msg);
  assert.equal((await call("pilot2", "message", msg)).mid, mid);
  await call("pilot2", "message", { ...msg, note: null }, 403);
  for (const u of ["third", "reviewer", "admin"])
    await call(u, "note", { id: mid }, 403);
  assert.equal(
    hash(await (await request("pilot1", "note", { id: mid })).bytes()),
    hash(attachment),
  );
  for (let i = 1; i < 30; i++)
    await call("pilot2", "message", {
      ...msg,
      note: null,
      nonce: crypto.randomUUID(),
    });
  await call(
    "pilot2",
    "message",
    { ...msg, note: null, nonce: crypto.randomUUID() },
    403,
  );
  shift.run(
    "INSERT INTO mail(item,sender,recipient,body,stamp,version) SELECT " +
      privateId +
      ",'system','pilot1','review','2026-01-01',1 FROM mail a CROSS JOIN mail b LIMIT 255",
  );
  const inbox = await call("pilot1", "list");
  assert.equal(inbox.mail.length, 250);
  assert(inbox.unread > 250);
  assert(
    (await call("pilot1", "older", { id: inbox.mail.at(-1).mid })).some(
      (m) => m.mid === mid && m.sha === hash(attachment),
    ),
  );
  console.log(
    "PASS inert note ACL, quotas, MIME, UTF8, size, path, duplicate and older mail",
  );
  const beforeExpiry = await publish({ recipient: null, name: "Срок отчёта" });
  const snapshotOffer = await find("third", beforeExpiry);
  shift
    .query(
      "UPDATE items SET data=json_set(data,'$.reports[0].expires',0) WHERE id=?",
    )
    .run(beforeExpiry);
  assert.equal((await find("third", beforeExpiry)).summary, null);
  await call("third", "reserve", reserve(snapshotOffer), 403);
  const publicId = await publish({ recipient: null, name: "Проверка жалобы" });
  const sale = await find("third", publicId);
  await call("third", "complain", { id: publicId, rev: 3, reason });
  await call("buyer", "reserve", reserve(sale), 403);
  await call("admin", "withdraw", { id: publicId, rev: 4, reason });
  assert.equal((await find("pilot1", publicId, "seller")).summary, null);
  const sensitive = await call("pilot1", "create", {
    ...direct,
    recipient: null,
    external: true,
    profile: "sensitive",
    key: crypto.randomUUID(),
  });
  await call("pilot1", "submit", { ...sensitive, rev: 0 });
  await call("reviewer", "review", { ...sensitive, rev: 1, checked: true });
  const report = (await find("pilot1", sensitive.id, "seller")).reports[0];
  assert(
    !report.complete &&
      report.controls.filter(
        (c) => c.profile === "Sensitive" && c.result === "not tested",
      ).length === 3,
  );
  assert(
    report.controls.every(
      (c) =>
        Object.hasOwn(c, "date") && c.source && typeof c.required === "boolean",
    ),
  );
  const pages = ["index.html", "about.html"].map((name) => ({
    name,
    type: "text/html",
    bytes: readFileSync("samples/static/" + name).toString("base64"),
  }));
  const packOpts = { name: "Набор страниц", design: 4, file: pages };
  const packageId = await publish(packOpts);
  const packageCall = (u, action, rev, opt = {}, status = 200) =>
    call(u, action, { id: packageId, rev, ...opt }, status);
  await packageCall("pilot2", "join", 3);
  const pageOffer = await find("pilot2", packageId);
  assert(
    !pageOffer.reports && !JSON.stringify(pageOffer).includes(pages[1].bytes),
  );
  const expected = pageOffer.offer.manifest;
  assert.equal(pageOffer.offer.delivery, "site.json");
  assert.equal(
    expected.files[1].sha256,
    hash(Buffer.from(pages[1].bytes, "base64")),
  );
  await packageCall("pilot2", "drive", 4, {}, 403);
  await packageCall("third", "reserve", 4, reserve(pageOffer), 403);
  await call("pilot2", "reserve", reserve(pageOffer));
  await packageCall("pilot1", "edit", 5, packOpts, 403);
  await packageCall("pilot1", "send", 5);
  const packTicket = await packageCall("pilot2", "ticket", 6);
  await packageCall("third", "download", 6, packTicket, 403);
  const packResponse = await request("pilot2", "download", {
    id: packageId,
    ...packTicket,
  });
  assert.match(packResponse.headers.get("content-disposition"), /site\.json/);
  const packBytes = await packResponse.bytes();
  assert.equal(hash(packBytes), pageOffer.offer.sha);
  assert.deepEqual(
    JSON.parse(Buffer.from(packBytes)).sources,
    pages.map((f) => f.bytes),
  );
  await packageCall("pilot2", "received", 6, {
    receipt: packResponse.headers.get("X-Receipt"),
    sha: hash(packBytes),
  });
  await packageCall("pilot2", "accept", 7, {
    checked: true,
    checks: Array(5).fill(true),
  });
  const signedSet = await packageCall("pilot2", "proof", 8);
  const packagePin = hash(
    readFileSync(join(live, signedSet.manifest.issuer + ".pub")),
  );
  validate(signedSet, packBytes, packagePin);
  const forged = structuredClone(signedSet);
  forged.manifest.terms.manifest.files.reverse();
  assert.throws(() => validate(forged, packBytes, packagePin));
  for (const user of ["third", "pilot1", "reviewer", "admin"])
    await packageCall(user, "copyTicket", 8, {}, 403);
  const revokeId = await publish(packOpts);
  await call("pilot1", "revokeOffer", { id: revokeId, rev: 3 });
  await call("pilot2", "join", { id: revokeId, rev: 3 }, 403);
  await call("pilot2", "ticket", { id: revokeId }, 403);
  console.log(
    "PASS private multi-page offer, no preview, manifest and byte identity, withdrawn offer, mutation and foreign download denied",
  );
  shift.close();
  console.log(
    "PASS closed enrollment, private invite expiry/revoke/race, ACL, rollback, support reopening, hidden review, complaint suspension and incomplete Sensitive",
  );
  await stop();
  await start(live);
  assert.equal((await find("buyer", id, "seller")).contract.sha, hash(html));
  await stop();
  const counts = verify(file),
    secret = join(root, "secret"),
    wrongKey = join(root, "wrong");
  generate(secret);
  generate(wrongKey);
  backup(file, snapshot, secret);
  assert.throws(() => restore(snapshot, restored, wrongKey));
  assert.throws(() => generate(secret));
  console.log("PASS authenticated backup, wrong key rejected before writing");
  assert.deepEqual(restore(snapshot, restored, secret), counts);
  assert.throws(() => restore(snapshot, restored, secret));
  await start(restored);
  const restoredLogin = operate(restored, "issue", "pilot2").split("#")[1];
  tokens.pilot2 = (
    await (await request("pilot2", "login", {}, restoredLogin)).json()
  ).token;
  assert.equal(
    hash(await (await request("pilot2", "note", { id: mid })).bytes()),
    hash(attachment),
  );
  const bundleTicket = await packageCall("pilot2", "copyTicket", 8);
  const restoredSet = await (
    await request("pilot2", "copyFile", {
      id: packageId,
      rev: 8,
      ...bundleTicket,
    })
  ).bytes();
  assert.equal(hash(restoredSet), hash(packBytes));
  validate(await packageCall("pilot2", "proof", 8), restoredSet, packagePin);
  console.log(
    "PASS restored site.json, signed original package and verified both HTML hashes",
  );
  const privateCopy = await step("pilot2", "copyTicket", 12);
  assert.equal(
    hash(
      await (
        await request("pilot2", "copyFile", {
          ...privateCopy,
          id: privateId,
          rev: 12,
        })
      ).bytes(),
    ),
    hash(raw),
  );
  console.log("PASS restored invited account and exact private order bytes");
  assert.deepEqual(await call("buyer", "proof", bought), proof);
  const copy = await call("buyer", "copyTicket", bought);
  validate(
    proof,
    await (await request("buyer", "copyFile", { ...bought, ...copy })).bytes(),
    pin,
  );
  console.log("PASS restored purchase bound to original issuer");
  assert(
    (await call("buyer", "list")).mail.some(
      (m) => m.body === "Тест восстановления",
    ),
  );
  assert(
    !(await call("admin", "list")).mail.some(
      (m) => m.body === "Тест восстановления",
    ),
  );
  const key = await call("seller", "ticket", { id });
  assert.equal(
    hash(await (await request("seller", "download", { id, ...key })).bytes()),
    hash(html),
  );
  await call("third", "diagnostics", {}, 403);
  const ops = await call("admin", "diagnostics");
  assert(ops.errors > 0 && ops.events.some((e) => e.action === "withdraw"));
  const csrf = await fetch(origin + "/api", {
    method: "POST",
    headers: {
      Origin: "http://127.0.0.1:1",
      "Content-Type": "application/json",
      Authorization: tokens.buyer,
    },
    body: JSON.stringify({ action: "list" }),
  });
  assert.equal(csrf.status, 403);
  const invalid = await fetch(origin + "/api", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Authorization: tokens.buyer,
    },
    body: "{",
  });
  assert.equal(invalid.status, 403);
  assert.equal(
    (await request("buyer", "list")).headers.get("cache-control"),
    "no-store",
  );
  console.log(
    "PASS report expiry, role-gated diagnostics, invalid JSON and mismatched Origin denied, no-store",
  );
  await call("buyer", "logout");
  await call("buyer", "list", {}, 403);
  // This trusted application is the only runtime fixture. Never infer an app result from seller uploads.
  await packageCall("third", "copyTicket", 8, {}, 403);
  const recoveredProfile = await find("pilot2", packageId);
  assert.equal(recoveredProfile.contract.totalKopecks, 250000);
  assert.equal(recoveredProfile.contract.feeKopecks, 0);
  assert.equal((await find("third", 3)).state, "refunded");
  assert.equal(await find("third", packageId), undefined);
  const preRevoke = await packageCall("pilot2", "copyTicket", 8);
  operate(restored, "revoke", "pilot2");
  await packageCall("pilot2", "copyFile", 8, preRevoke, 403);
  await call("seller", "list");
  assert(
    report.controls.filter(
      (c) => /^E[1-4]$|^P[2-4]$/.test(c.id) && c.result === "not tested",
    ).length === 7,
  );
  console.log(
    "PASS trusted local XORUS fixture only: E1 session revoked after restore, E2 order isolation, E3 simulated amount and refund, E4 signed recovery, P4 revoked ticket denied; no Extended/Sensitive award",
  );
  appendFileSync(join(snapshot, "pilot.gcm"), "corrupt");
  assert.throws(() => restore(snapshot, join(root, "bad"), secret));
  console.log(
    "PASS incomplete Extended excluded, restart revocation, restore and byte delivery, tamper rejection, logout",
    JSON.stringify(counts),
  );
} finally {
  if (child) await stop();
  rmSync(root, { recursive: true, force: true });
}
