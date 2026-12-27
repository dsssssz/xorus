import assert from "node:assert/strict";
import { CARD_TIERS, cardProgress } from "../shared/card-tiers";
import { fixture } from "./test-feed";

const db = await fixture();
const now = Date.now();
const performer = db.one("SELECT id FROM users WHERE login='dasha'").id;
const customer = db.one("SELECT id FROM users WHERE login='school'").id;
const secondPerformer = db.one("SELECT id FROM users WHERE login='kirill'").id;

function deal(stage: string, amount: number, teen = performer) {
  return db.run("INSERT INTO deals(teen_id,customer_id,stage,amount,created_at) VALUES(?,?,?,?,?)",
    teen, customer, stage, amount, now);
}

function credit(user: number, dealId: number | null, type: string, amount: number, test: number) {
  db.run("INSERT INTO ledger(user_id,deal_id,type,amount,test,created_at) VALUES(?,?,?,?,?,?)",
    user, dealId, type, amount, test, now);
}

async function request(path: string, token?: string, body?: object) {
  const response = await db.fetch(new Request("http://xorus.test/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body && JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() as any };
}

const { data: login } = await request("/auth/demo", undefined, { role: "teen14" });
assert.ok(login.token);
const me = async () => (await request("/me", login.token)).data.card;
const select = (skin: string) => request("/profile/card-skin", login.token, { skin });

assert.deepEqual(await me(), cardProgress(0, undefined));
assert.equal((await me()).selected, "centurion");
assert.equal((await select("obsidian")).status, 200);
assert.equal((await me()).selected, "obsidian");
assert.equal((await select("centurion")).status, 200);
assert.equal((await me()).selected, "centurion");
assert.equal((await select("rose")).status, 403);
assert.equal((await select("__proto__")).status, 400);
assert.equal((await request("/profile/card-skin", undefined, { skin: "obsidian" })).status, 401);

credit(performer, null, "topup", 750_000, 0);
credit(performer, null, "release", 750_000, 0);
credit(performer, deal("held", 750_000), "release", 750_000, 0);
credit(performer, deal("refunded", 750_000), "release", 750_000, 0);
credit(performer, deal("paid", 750_000, secondPerformer), "release", 750_000, 0);
credit(performer, deal("paid", 750_000), "release", 750_000, 1);
assert.deepEqual(await me(), cardProgress(0, undefined));

assert.equal((await select("obsidian")).status, 200);
const split = deal("split", 30_000);
credit(performer, split, "release", 15_000, 0);
credit(performer, split, "release", 15_000, 0);
credit(performer, deal("paid", 15_000), "release", 15_000, 0);
credit(performer, null, "withdraw", -5000, 0);
for (let i = 0; i < 60; i++) credit(performer, null, "topup", 100, 1);
assert.deepEqual(await me(), cardProgress(30_000, "obsidian"));
assert.equal((await select("emerald")).status, 200);
assert.equal((await select("gold")).status, 403);

credit(performer, deal("paid", 20_000), "release", 20_000, 0);
assert.deepEqual(await me(), cardProgress(50_000, "emerald"));
for (const skin of ["gold", "rose"]) {
  const selection = await select(skin);
  assert.equal(selection.status, 200);
  assert.equal(selection.data.card.level, "Gold");
  assert.equal((await me()).selected, skin);
}
assert.equal((await select("platinum")).status, 403);

credit(performer, deal("paid", 450_000), "release", 450_000, 0);
assert.deepEqual(await me(), cardProgress(500_000, "rose"));
assert.equal((await select("platinum")).status, 200);
assert.equal((await me()).selected, "platinum");
assert.equal((await select("centurion")).status, 200);
assert.equal((await me()).next, null);

for (const [index, tier] of CARD_TIERS.entries()) {
  assert.equal(cardProgress(tier.threshold, tier.id).level, tier.name);
  if (index > 0) assert.deepEqual(cardProgress(tier.threshold - 1, tier.id).next, { level: tier.name, remaining: 1 });
}
const { data: other } = await request("/auth/demo", undefined, { role: "teen16" });
assert.deepEqual((await request("/me", other.token)).data.card, cardProgress(0, undefined));
console.log("Card tiers, lifetime credits, split, deduplication and account-scoped selection OK");
