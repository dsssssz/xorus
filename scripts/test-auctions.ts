import assert from "node:assert/strict";
import { fixture, moderatorSession } from "./test-feed";

const db = await fixture();
const existingTasks = db.one("SELECT COUNT(*) AS n FROM tasks").n;
db.sql.exec("DROP TABLE site_auction_bids");
db.sql.exec("DROP TABLE site_auctions");
db.sql.exec("ALTER TABLE schema_v8 RENAME TO schema_v7");
db.initSchema();
assert.equal(db.one("SELECT COUNT(*) AS n FROM tasks").n, existingTasks);
async function request(path: string, token = "", body?: unknown, expected = 200) {
  const response = await db.fetch(new Request("http://localhost/api" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const data = await response.json() as any;
  assert.equal(response.status, expected, path + " " + JSON.stringify(data));
  return data;
}

const login = async (role: string) => (await request("/auth/demo", "", { role })).token;
const seller = await login("customer");
const buyer = await login("teen14");
const second = await login("teen16");
const parent = await login("parent");
const draft = { kind:"startup", title:"Сервис записи в студию", description:"Сайт и панель для записи клиентов и сотрудников.",
  included:"Исходный код и домен проекта", start:5000, step:500, hours:1 };
assert.equal((await request("/health")).siteAuctions, false);
await request("/public/site-auctions", "", undefined, 404);
await request("/site-auctions", seller, draft, 404);
db.env.SITE_AUCTIONS = "test";
assert.equal((await request("/health")).siteAuctions, true);
await request("/site-auctions", "", draft, 401);
await request("/site-auctions", parent, draft, 403);
await request("/site-auctions", seller, { ...draft, title:"blockedfixture" }, 400);
await request("/site-auctions", seller, { ...draft, hours:0 }, 400);

const { lot } = await request("/site-auctions", seller, draft);
const bidPath = "/site-auctions/" + lot.id + "/bid";
const cancelPath = "/site-auctions/" + lot.id + "/cancel";
assert.equal(lot.title, draft.title);
assert(lot.own && lot.state === "open" && lot.next === 5000 && lot.current === null);
const guest = (await request("/public/site-auctions")).lots[0];
assert(!guest.own && !guest.leading && guest.myBid === null && !("seller_id" in guest) && !("leader" in guest));
await request(bidPath, seller, { amount:5000, expected:null }, 403);
await request(bidPath, buyer, { amount:4999, expected:null }, 400);
const results = await Promise.all([
  db.fetch(new Request("http://localhost/api" + bidPath, { method:"POST", headers:{Authorization:"Bearer "+buyer}, body:JSON.stringify({amount:5000,expected:null}) })),
  db.fetch(new Request("http://localhost/api" + bidPath, { method:"POST", headers:{Authorization:"Bearer "+second}, body:JSON.stringify({amount:5000,expected:null}) })),
]);
assert.deepEqual(results.map(result => result.status).sort(), [200,409]);
const betterBidder = results[0].status === 200 ? second : buyer;
const previousBidder = results[0].status === 200 ? buyer : second;
await request(bidPath, previousBidder, { amount:5500, expected:5000 }, 409);
const raised = (await request(bidPath, betterBidder, { amount:5500, expected:5000 })).lot;
assert(raised.leading && raised.current === 5500 && raised.next === 6000 && raised.bids === 2);
assert(!(await request("/site-auctions?mine=1", previousBidder)).lots[0].leading);
await request(cancelPath, seller, {}, 409);
db.run("UPDATE site_auctions SET ends_at=? WHERE id=?", Date.now() - 1, lot.id);
const final = (await request("/site-auctions?mine=1", betterBidder)).lots[0];
assert(final.state === "finished" && final.leading && final.next === null && final.current === 5500);
await request(bidPath, previousBidder, { amount:6000, expected:5500 }, 409);
assert.equal(db.one("SELECT COUNT(*) AS n FROM ledger").n, 0);
const cancelled = (await request("/site-auctions", seller, { ...draft, kind:"site", title:"Сайт студии без ставок" })).lot;
assert.equal((await request("/site-auctions/" + cancelled.id + "/cancel", seller, {})).lot.state, "cancelled");
assert(!(await request("/public/site-auctions")).lots.some((row: any) => row.id === cancelled.id));
const mod = moderatorSession(db);
db.run("UPDATE sessions SET confirmed=1 WHERE token=?", mod);
assert.equal((await request(cancelPath, mod, {})).lot.state, "cancelled");
assert.equal((await request("/public/site-auctions")).lots.length, 0);
console.log("OK — guest view, publication, simultaneous bids, bid step, closed lots, cancellation, moderation and private winner status");
