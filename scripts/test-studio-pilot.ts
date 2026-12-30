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
let now = Date.now();
const { tokens, db, handle } = await createStand(() => now);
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
await act("maker", "submit", {
  ...demo,
  note: notes.submit[2],
  title: previewTitles[1],
});
await act("manager", "pass", { confirmed: true });
await act("client", "change", { note: notes.change[0] }, 409);
await act("client", "accept", { confirmed: true });
await act("manager", "deliver", { checks: [true] }, 400);
await act("manager", "deliver", { checks: checks.map(() => true) });
await act("client", "receipt", { confirmed: true });
await act("manager", "close", {}, 409);
now += 7 * 86400000;
await act("manager", "defect", { note: notes.defect[0] }, 409);
await act("manager", "close");
assert.equal(job.stage, "closed");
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
console.log(
  "PASS studio pilot ·",
  calls,
  "requests · roles, IDOR, pricing, idempotency, review, warranty, untouched market",
);
