import { createHash, randomBytes } from "node:crypto";
const backupKey = randomBytes(32);
import assert from "node:assert/strict";
import { createStand } from "../studio/stand";
import {
  calculate,
  checks,
  documentText,
  entries,
  extras,
  notes,
  palettes,
  previewTitles,
  questions,
  type Job,
  type Quote,
} from "../studio/contract";
import { snapshot } from "../studio/storage";
import sharp from "sharp";
let now = Date.now();
import { mkdtempSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { provision } from "./studio-init";
import { totp } from "../worker/src/totp";
process.umask(0o077);
mkdirSync(".wbuild", { recursive: true });
const root = mkdtempSync(resolve(".wbuild/pilot-")),
  dir = root + "/stage";
const credentials = await provision(dir);
const { db, handle, close } = await createStand(dir, () => now);
const tokens: Record<string, string> = {};
async function signIn(
  login: string,
  password: string,
  code: string,
  status = 200,
) {
  const res = await handle(
    new Request("http://localhost/api/studio/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password, code }),
    }),
  );
  assert.equal(
    res.status,
    status,
    login + " " + (await res.clone().text()).slice(0, status === 200 ? 0 : 100),
  );
  if (res.ok) tokens[login] = ((await res.json()) as { token: string }).token;
}
await signIn("manager", credentials.manager.password, "", 401);
await signIn("client", "wrong", "", 401);
for (const [login, { password, factor }] of Object.entries(credentials)) {
  await signIn(login, password, factor ? await totp(factor) : "");
}

const totals = () =>
  [
    "tasks",
    "ledger",
    "deals",
    "service_orders",
    "messages",
    "studio_links",
  ].map((k) => db.one("SELECT count(*) n FROM " + k).n);
const before = totals();
let calls = 0;
async function api(actor: string, status = 200, body?: object, id = 1) {
  const res = await handle(
    new Request("http://localhost/api/studio" + (body ? "/" + id : ""), {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + tokens[actor],
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  const out = (await res.json()) as { jobs: Job[]; error?: string };
  assert.equal(
    res.status,
    status,
    [actor, JSON.stringify(body), out.error].join(" "),
  );
  calls++;
  return out.jobs;
}
const command = (action: string, data: object = {}, rev = job.rev) => ({
  action,
  data,
  rev,
  key: crypto.randomUUID(),
});
let [job] = await api("manager");
async function act(
  actor: string,
  action: string,
  data: object = {},
  status = 200,
) {
  await api(actor, status, command(action, data));
  [job] = await api("manager");
}
await api("unknown", 401);
assert.deepEqual(await api("othermanager"), []);
await act("othermanager", "qualify", {}, 404);
assert.equal((await api("maker")).length, 0);
assert.equal((await api("client")).length, 0);
assert(!JSON.stringify(await api("admin")).includes("example.invalid"));
await act("admin", "qualify", {}, 403);
await act("manager", "order", {}, 403);
await api("manager", 404, command("qualify"), 987);
const req = command("qualify");
await Promise.all([api("manager", 200, req), api("manager", 200, req)]);
await api("manager", 409, { ...req, action: "skip" });
await api("manager", 409, command("skip"));
[job] = await api("manager");
assert.equal(job.rev, 1);
const brief = {
  ...Object.fromEntries(entries(questions).map(([k, a]) => [k, a[1]])),
  pages: 5,
  items: 30,
  days: 20,
  blocks: 10,
  rounds: 1,
  warranty: 7,
  budget: 10000000,
};
await act(
  "manager",
  "brief",
  { ...brief, need: "private@example.invalid" },
  400,
);
await act("manager", "brief", { ...brief, secret: "password" }, 400);
await act("manager", "brief", brief);
const quote: Quote = {
  plan: "business",
  base: 2490000,
  add: Object.fromEntries(entries(extras).map(([k]) => [k, 0])) as Quote["add"],
  fee: 1400000,
  qa: 200000,
  reserve: 143000,
  split: [40, 40, 20],
  checked: false,
};
assert.deepEqual(calculate(quote), {
  total: 2490000,
  direct: 1743000,
  limit: 1743000,
  gross: 747000,
  parts: [996000, 996000, 498000],
});
assert.equal(
  calculate({ ...quote, base: 2490003 }).parts.reduce((a, b) => a + b),
  2490003,
);
for (const invalid of [
  { plan: "start" },
  { base: 2490000.1 },
  { fee: -1 },
  { base: Infinity },
  { split: [33, 33, 33] },
  { plan: "integrations", base: 3990000 },
  { add: { ...quote.add, unknown: 0 } },
])
  await act("manager", "estimate", { ...quote, ...invalid }, 400);
await act("manager", "estimate", quote);
assert.equal((await api("client")).length, 0);
await act("manager", "propose", { confirmed: true });
await act("client2", "agree", {}, 404);
await act("manager", "agree", {}, 403);
await act("client", "revise", { note: notes.revise[0] });
await act("manager", "estimate", quote);
await act("manager", "propose", { confirmed: true });
const [client] = await api("client");
assert.doesNotMatch(
  JSON.stringify(client) + documentText(job, true) + documentText(job, false),
  /example.invalid|fee|reserve|1400000|qa|talent|budget|Север/,
);
await act("client", "agree", {}, 400);
await act("client", "agree", { confirmed: false }, 400);
await act("client", "agree", { confirmed: true });
assert.match(documentText(job, true), /Согласовано клиентом/);
await act("manager", "order", { confirmed: true });
const maker = job.talent![0].id;
await act("manager", "assign", { maker: 1 }, 400);
db.run("UPDATE users SET age_band='16-17' WHERE id=?", maker);
await act("manager", "assign", { maker }, 400);
db.run("UPDATE users SET age_band='18+' WHERE id=?", maker);
await act("manager", "assign", { maker });
await act("alternate", "take", {}, 404);
await act("maker", "decline");
assert.equal((await api("maker")).length, 0);
await act("manager", "assign", { maker });
await act("maker", "take", {}, 400);
await act("maker", "take", { confirmed: true });
await act("manager", "payment", { index: 0 });
await act("manager", "payment", { index: 0 }, 409);
const [worker] = await api("maker");
assert.equal(worker.fee, 1400000);
assert.doesNotMatch(
  JSON.stringify(worker),
  /Контур|example.invalid|Казань|offer|2490000|budget|quote|reserve|paid|talent/,
);
async function file(
  actor: string,
  route: string,
  status: number,
  options: {
    body?: BodyInit;
    mime?: string;
    hours?: number;
    project?: number;
    key?: string;
    rev?: number;
  } = {},
) {
  const upload = route === "";
  const res = await handle(
    new Request(
      "http://localhost/api/studio/" +
        (options.project ?? 1) +
        "/files" +
        route,
      {
        method:
          upload || route.endsWith("release") || route.endsWith("revoke")
            ? "POST"
            : "GET",
        headers: {
          Authorization: "Bearer " + tokens[actor],
          "Idempotency-Key": options.key ?? crypto.randomUUID(),
          "X-Revision": String(options.rev ?? job.rev),
          "X-Hours": String(options.hours ?? 24),
          "Content-Type": options.mime ?? "text/plain",
        },
        body: options.body,
      },
    ),
  );
  assert.equal(res.status, status, actor + " " + route);
  calls++;
  if (res.ok && res.headers.get("content-type")?.startsWith("application/json"))
    [job] = await api("manager");
  return res;
}
await file("maker", "", 415, { body: "<script>alert(1)</script>" });
await file("maker", "", 415, { body: "token=forbidden" });
await file("maker", "", 415, { body: "fake", mime: "image/png" });
await file("maker", "", 415, { body: "fake", mime: "application/zip" });
await file("maker", "", 413, { body: "A".repeat(2097153) });
await file("client", "", 403, { body: "test" });
const image = await sharp({
  create: { width: 18, height: 20, channels: 3, background: "white" },
})
  .withMetadata()
  .png()
  .toBuffer();
await file("maker", "", 200, {
  body: new Uint8Array(image),
  mime: "image/png",
});
assert.equal(
  (
    await sharp(
      await (await file("manager", "/1", 200)).arrayBuffer(),
    ).metadata()
  ).exif,
  undefined,
);
await file("client", "/1", 404);
await file("alternate", "/1", 404);
await file("maker", "/1/release", 403);
await file("manager", "/1/release", 409);
const demo = {
  title: previewTitles[0],
  accent: palettes[0],
  layout: "catalog",
  note: notes.submit[0],
};
await act("maker", "submit", { ...demo, title: "<script>" }, 400);
await act("maker", "submit", demo);
assert.equal((await api("client"))[0].versions.length, 0);
await act("manager", "defect", { note: notes.defect[0] });
assert.equal(job.rounds, 0);
await act("maker", "submit", { ...demo, note: notes.submit[1] });
await act("manager", "pass", { confirmed: true });
await act("client", "extra", { note: notes.extra[0] });
assert.equal(job.offer?.total, 2490000);
await act("client", "change", { note: notes.change[0] });
const artifact = {
  key: crypto.randomUUID(),
  rev: job.rev,
  body: "Инструкция к каталогу",
};
await file("maker", "", 200, artifact);
await file("maker", "", 200, artifact);
await file("maker", "", 409, { ...artifact, body: "another" });
assert.equal(job.files!.length, 2);
await act("maker", "submit", {
  ...demo,
  note: notes.submit[2],
  title: previewTitles[1],
});
await act("manager", "pass", { confirmed: true });
await act("client", "change", { note: notes.change[0] }, 409);
await act("manager", "offerSource", { confirmed: true }, 403);
await act("client", "accept", { confirmed: true });
await act("manager", "deliver", { checks: [true] }, 400);
await act("manager", "deliver", { checks: checks.map(() => true) }, 409);
await file("manager", "/1/release", 409);
await file("manager", "/2/release", 400, { hours: 169 });
await file("othermanager", "/2", 404);
await file("manager", "/2", 404, { project: 2 });
await file("manager", "/2/release", 200, { hours: 1 });
await file("client2", "/2", 404);
await file("admin", "/2", 404);
await file("unknown", "/2", 401);
const download = await file("client", "/2", 200);
assert.match(download.headers.get("content-disposition")!, /^attachment;/);
assert.equal(await download.text(), artifact.body);
now += 3600000;
await file("client", "/2", 404);
await file("manager", "/2/release", 200);
const confirmed = { confirmed: true };
const deliver = { checks: checks.map(() => true) };
await act("manager", "deliver", deliver, 409);
await act("maker", "offerSource", confirmed, 403);
await act(
  "manager",
  "offerSource",
  { ...confirmed, url: "https://example.invalid" },
  400,
);
const offerCommand = command("offerSource", confirmed);
await api("manager", 200, offerCommand);
await api("manager", 200, offerCommand);
[job] = await api("manager");
assert.equal(job.rev, offerCommand.rev + 1);
assert.equal(job.company!.recipient, "Учебный клиент 1");
await act("manager", "offerSource", confirmed, 409);
const digest = job.repository!.digest;
const claim = { ...confirmed, digest };
assert.equal(job.repository!.version, 3);
assert.equal((await api("maker"))[0].repository, undefined);
assert.equal((await api("admin"))[0].repository, undefined);
assert.throws(() =>
  db.run("UPDATE pilot_repositories SET source='replacement'"),
);
async function source(actor: string, status: number, hash = digest, id = 1) {
  const res = await handle(
    new Request("http://localhost/api/studio/" + id + "/source/" + hash, {
      headers: { Authorization: "Bearer " + tokens[actor] },
    }),
  );
  assert.equal(res.status, status, actor + " source");
  calls++;
  return res;
}
for (const actor of [
  "admin",
  "manager",
  "maker",
  "client2",
  "alternate",
  "othermanager",
])
  await source(actor, 404);
await source("unknown", 401);
db.run(
  "UPDATE pilot_members SET active=0 WHERE uid=(SELECT client FROM pilot_jobs WHERE id=1)",
);
await source("client", 403);
db.run(
  "UPDATE pilot_members SET active=1 WHERE uid=(SELECT client FROM pilot_jobs WHERE id=1)",
);
await source("client", 404, digest, 2);
await source("client", 404, "0".repeat(64));
await act("client2", "claimSource", claim, 404);
await act("manager", "claimSource", claim, 403);
await act("client", "claimSource", claim, 409);
await act("client", "revokeSource", claim, 403);
const entry = await source("client", 200);
assert.equal(
  entry.headers.get("Content-Disposition"),
  'attachment; filename="index.html"',
);
assert.equal(entry.headers.get("Content-Type"), "application/octet-stream");
const html = await entry.text();
assert.equal(createHash("sha256").update(html).digest("hex"), digest);
assert.match(html, /Подборка сезона/);
assert.match(html, /Content-Security-Policy/);
assert.doesNotMatch(html, /example.invalid|<script|<form|2490000|1400000/i);
snapshot(dir, root + "/pending", backupKey);
snapshot(root + "/pending", root + "/cancelled", backupKey, true);
const cold = await createStand(root + "/cancelled", () => now);
assert.deepEqual(
  cold.db.one("SELECT expires,downloaded FROM pilot_repositories"),
  { expires: 0, downloaded: 0 },
);
await cold.close();
await act("manager", "revokeSource", claim);
await source("client", 404);
await act("client", "claimSource", claim, 409);
await act("manager", "offerSource", confirmed);
await act("client", "claimSource", claim, 409);
now += 72 * 3600000;
await source("client", 404);
await act("client", "claimSource", claim, 409);
await act("manager", "offerSource", confirmed);
await source("client", 200);
await act("client", "claimSource", { ...claim, digest: "0".repeat(64) }, 409);
await act("client", "claimSource", claim);
await act("manager", "revokeSource", claim, 409);
await act("manager", "deliver", deliver, 409);
await file("manager", "/2/release", 200);
await act("manager", "deliver", deliver);
await file("manager", "/2/revoke", 200);
await file("client", "/2", 404);
await act("client", "receipt", { confirmed: true }, 409);
await file("manager", "", 200, { body: artifact.body });
await file("maker", "/3", 404);
await file("manager", "/3/release", 200);
snapshot(dir, root + "/backup", backupKey);
snapshot(root + "/backup", root + "/restored", backupKey, true);
const restored = await createStand(root + "/restored", () => now);
assert.equal(
  restored.db.one("SELECT expires FROM pilot_files WHERE id=3").expires,
  0,
);
assert.equal(restored.db.q("SELECT * FROM sessions").length, 0);
assert.equal(
  new TextDecoder().decode(
    restored.db.one("SELECT payload FROM pilot_files WHERE id=3").payload,
  ),
  artifact.body,
);
assert.equal(
  JSON.parse(restored.db.one("SELECT state FROM pilot_jobs WHERE id=1").state)
    .stage,
  "delivered",
);
assert.deepEqual(
  restored.db.one("SELECT accepted,digest FROM pilot_repositories"),
  { accepted: now, digest },
);
await restored.close();
await act("client", "receipt", { confirmed: true });
await act("manager", "close", {}, 409);
now += 7 * 86400000;
await act("manager", "defect", { note: notes.defect[0] }, 409);
await act("manager", "close");
assert.equal(job.stage, "closed");
assert.equal(await (await source("client", 200)).text(), html);
assert.equal(
  db.one("SELECT count(*) n FROM pilot_audit WHERE action='source.download'").n,
  3,
);
assert.equal(
  db.one("SELECT stage FROM radar_companies WHERE id=1").stage,
  "closed",
);
// Exercise the other packages on a different Radar record, including cents and edited milestones.
let rev = 0;
async function other(action: string, data: object = {}, status = 200) {
  const result = await api("manager", status, command(action, data, rev), 2);
  if (status === 200) rev++;
  return result?.find((x) => x.id === 2);
}
await other("qualify");
await other("brief", { ...brief, items: 0, pages: 1, blocks: 6 });
const start = {
  ...quote,
  base: 1490000,
  fee: 900000,
  qa: 100000,
  reserve: 43000,
  plan: "start",
};
await other("estimate", { ...start, base: 1489999 }, 400);
assert.equal((await other("estimate", start))?.offer?.total, 1490000);
await other("edit");
await other("brief", { ...brief, integration: questions.integration[2] });
await other("estimate", quote, 400);
const integrations = {
  ...quote,
  base: 3990000,
  checked: true,
  plan: "integrations",
};
assert.equal((await other("estimate", integrations))?.offer?.total, 3990000);
await other("edit");
await other("brief", { ...brief, pages: 40, items: 500 });
const custom = {
  ...quote,
  base: 8200003,
  plan: "custom",
  split: [30, 30, 40],
  add: { ...quote.add, support: 100000 },
};
assert.equal((await other("estimate", custom))?.offer?.total, 8300003);
await other("propose", { confirmed: true });
assert.deepEqual(
  (await api("client")).map((x) => x.id),
  [1],
);
assert.deepEqual(
  (await api("client2")).map((x) => x.id),
  [2],
);
db.run("UPDATE users SET consent=0 WHERE id=?", maker);
await api("maker", 403);
db.run("UPDATE sessions SET confirmed=0 WHERE token=?", tokens.admin);
await api("admin", 403);
assert.deepEqual(totals(), before);
db.run("DELETE FROM sessions WHERE token=?", tokens.manager);
await api("manager", 401);
assert.equal(
  db.one(
    "SELECT count(*) n FROM pilot_audit WHERE project=1 AND action NOT IN ('file.download','source.download')",
  ).n,
  job.rev,
);
await close();
console.log(
  "PASS studio pilot ·",
  calls,
  "requests · roles, IDOR, pricing, idempotency, review, warranty, untouched market",
);
