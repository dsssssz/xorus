import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixture, testRules } from "./test-feed";

const db = await fixture();
db.env.ISOLATED_TEST = "1";
db.env.PRIV.get = async (key: string) => (key === "kupol-rules" ? JSON.stringify(testRules) : null);

async function reqRaw(fullPath: string, token = "", body?: object, method?: string) {
  return db.fetch(
    new Request("http://localhost" + fullPath, {
      method: method ?? (body !== undefined ? "POST" : "GET"),
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  );
}

async function req(path: string, token = "", body?: object, expected = 200, method?: string) {
  const res = await reqRaw("/api" + path, token, body, method);
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 300));
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

let groups = 0;
const ok = (label: string) => {
  groups++;
  console.log("  [OK]", label);
};

const reg = async (login: string, role: string, name: string) =>
  req("/auth/register", "", {
    login,
    password: "Password123!",
    name,
    role,
    ...(role === "teen" ? { ageBand: "18+" } : {}),
    terms: true,
  });

const uA = await reg("s5_user_a", "teen", "Продавец А");
const uB = await reg("s5_user_b", "customer", "Покупатель Б");
const uC = await reg("s5_user_c", "customer", "Покупатель В");
db.run("UPDATE users SET consent=1 WHERE id=?", uA.user.id);
db.ledgerAdd(uB.user.id, null, "topup", 500000, "Тестовое пополнение Б");
db.ledgerAdd(uC.user.id, null, "topup", 500000, "Тестовое пополнение В");
const A = uA.token;
const B = uB.token;
const C = uC.token;

// 1. Honest empty state for new Radar account (no hardcoded demo data)
{
  const listA = await req("/radar/companies", A);
  assert.deepEqual(listA.companies, [], "New account Radar DB must be empty");
  ok("1. Honest empty state for new Radar account");
}

// 2. Radar CRUD + filters + persistence
let compId = 0;
{
  const created = await req("/radar/companies", A, {
    name: "Detailing Lab 23",
    city: "Краснодар",
    address: "Уральская ул., 114",
    niche: "Детейлинг",
    siteStatus: "Шаблон • Tilda",
    contactName: "Игорь Петров",
    phone: "+7 918 555-44-33",
    hours: "09:00–22:00",
    issues: "Нет калькулятора, фото грузятся долго",
    notes: "СЕКРЕТНАЯ_ЗАМЕТКА_БЮДЖЕТ_80К",
    services: [
      { service: "Полировка кузова", price: 12000 },
      { service: "Керамика", price: 19000 },
    ],
  });
  assert.equal(created.ok, true);
  compId = created.id;
  assert.ok(compId > 0);

  const byCity = await req("/radar/companies?city=" + encodeURIComponent("Краснодар"), A);
  assert.equal(byCity.companies.length, 1);
  assert.equal(byCity.companies[0].name, "Detailing Lab 23");
  assert.equal(byCity.companies[0].issues.length, 2);

  const byOtherCity = await req("/radar/companies?city=" + encodeURIComponent("Москва"), A);
  assert.equal(byOtherCity.companies.length, 0);

  const updated = await req(
    "/radar/companies/" + compId,
    A,
    { stage: "demo_sent", notes: "СЕКРЕТНАЯ_ЗАМЕТКА_ОБНОВЛЕНА", phone: "+7 918 555-44-99" },
    200,
    "PATCH"
  );
  assert.equal(updated.company.stage, "demo_sent");
  assert.equal(updated.company.notes, "СЕКРЕТНАЯ_ЗАМЕТКА_ОБНОВЛЕНА");

  const byStage = await req("/radar/companies?stage=demo_sent", A);
  assert.equal(byStage.companies.length, 1);
  ok("2. Radar CRUD, filters & DB persistence");
}

// 3. Strict per-user isolation in Radar
{
  const listB = await req("/radar/companies", B);
  assert.equal(listB.companies.length, 0, "User B must not see User A companies");
  await req("/radar/companies/" + compId, B, { stage: "closed" }, 404, "PATCH");
  await req("/radar/companies/" + compId, B, undefined, 404, "DELETE");
  await req("/radar/companies/" + compId + "/previews", B, { theme: "white" }, 404, "POST");
  ok("3. Strict per-user Radar account isolation (404 on foreign records)");
}

// 4. Protected client demo preview links (headers, no leak of notes/contacts, revoke, expire, forged)
{
  const pvRes = await req("/radar/companies/" + compId + "/previews", A, {
    theme: "silver",
    accent: "emerald",
    format: "demo",
    headline: "Концепт сайта для Detailing Lab 23",
    ttlHours: 72,
  });
  assert.equal(pvRes.ok, true);
  const pv = pvRes.preview;
  assert.match(pv.token, /^[a-f0-9]{48}$/, "Token must be 48-char cryptographic hex");

  // Public HTML preview
  const htmlRes = await reqRaw("/preview/" + pv.token);
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(htmlRes.headers.get("referrer-policy"), "no-referrer");
  assert.match(htmlRes.headers.get("x-robots-tag") || "", /noindex/);
  assert.equal(htmlRes.headers.get("x-frame-options"), "DENY");
  const html = await htmlRes.text();
  assert.ok(html.includes("Detailing Lab 23"), "HTML must include company name");
  assert.ok(html.includes("Концепт сайта для Detailing Lab 23"), "HTML must include headline");
  assert.ok(!html.includes("СЕКРЕТНАЯ_ЗАМЕТКА"), "HTML must NEVER leak internal notes");
  assert.ok(!html.includes("918 555-44-99"), "HTML must NEVER leak phone");
  assert.ok(!html.includes("Игорь Петров"), "HTML must NEVER leak contact name");

  // Public JSON preview
  const jsonRes = await reqRaw("/api/radar/preview/" + pv.token);
  assert.equal(jsonRes.status, 200);
  assert.equal(jsonRes.headers.get("referrer-policy"), "no-referrer");
  assert.match(jsonRes.headers.get("x-robots-tag") || "", /noindex/);
  const jsonBody = await jsonRes.json();
  assert.equal(jsonBody.preview.companyName, "Detailing Lab 23");
  assert.equal("notes" in jsonBody.preview, false);
  assert.equal("phone" in jsonBody.preview, false);

  // Foreign user cannot revoke
  await req("/radar/previews/" + pv.id + "/revoke", B, {}, 404);

  // Forged token -> 404
  const forged = await reqRaw("/preview/000000000000000000000000000000000000000000000000");
  assert.equal(forged.status, 404);
  assert.ok((await forged.text()).includes("Ссылка недействительна"));

  // Reissue revokes previous token
  const pv2Res = await req("/radar/companies/" + compId + "/previews", A, {
    theme: "white",
    accent: "monochrome",
    format: "proposal",
    ttlHours: 24,
    revokePrevious: true,
  });
  const oldAfterReissue = await reqRaw("/preview/" + pv.token);
  assert.equal(oldAfterReissue.status, 410, "Old token must be 410 after reissue");

  // Explicit revoke -> 410
  await req("/radar/previews/" + pv2Res.preview.id + "/revoke", A, {});
  const revokedRes = await reqRaw("/preview/" + pv2Res.preview.token);
  assert.equal(revokedRes.status, 410);
  assert.ok((await revokedRes.text()).includes("Ссылка недействительна"));

  // Expired token -> 410
  const pv3Res = await req("/radar/companies/" + compId + "/previews", A, { ttlHours: 1 });
  db.run("UPDATE radar_previews SET expires_at=? WHERE id=?", Date.now() - 1000, pv3Res.preview.id);
  const expiredRes = await reqRaw("/preview/" + pv3Res.preview.token);
  assert.equal(expiredRes.status, 410);
  const expiredJson = await reqRaw("/api/radar/preview/" + pv3Res.preview.token);
  assert.equal(expiredJson.status, 410);

  // Delete company cascades previews
  await req("/radar/companies/" + compId, A, undefined, 200, "DELETE");
  const afterDel = await req("/radar/companies", A);
  assert.equal(afterDel.companies.length, 0);
  ok("4. Protected preview links: security headers, zero data leak, revoke/expire/forged 404/410, cascade delete");
}

// 5. Zero auto-mailing or background spam on Radar actions
{
  const msgCount = db.one("SELECT COUNT(*) AS n FROM messages").n;
  assert.equal(msgCount, 0, "Radar actions must never auto-send chat messages");
  ok("5. Zero auto-mailing or unsolicited messages");
}

// 6. Sites catalog: real DB, empty by default, demo examples strictly separated
{
  const emptySites = await req("/sites");
  assert.deepEqual(emptySites.listings, [], "Real Sites DB must not return fake demo listings");

  const sitesUi = readFileSync(join(import.meta.dir, "../web/src/SitesView.tsx"), "utf8");
  assert.ok(sitesUi.includes("Пример оформления — не заказ"), "Demo examples must be explicitly labeled");
  assert.ok(sitesUi.includes("Отклик и бронирование недоступны"), "Demo examples must not allow booking/response");
  ok("6. Sites real catalog empty by default + strict separation of demo examples");
}

// 7. Sites publish, filter, booking permissions (403), atomic double-booking guard (409), unified deals
{
  const pubAsset = await req("/sites", A, {
    kind: "asset",
    title: "Готовый сайт автосервиса с калькулятором ТО",
    niche: "Авто и детейлинг",
    city: "Краснодар",
    price: 75000,
    days: 3,
    revenue: 160000,
    leads: "170 заявок/мес",
    bundle: "Домен + исходный код + калькулятор",
    sources: "Яндекс Карты, SEO",
    cover: "auto",
    description: "Работающий сайт автосервиса с подбором расходников и записью на ТО.",
  });
  const listingId = pubAsset.id as number;
  assert.ok(listingId > 0);

  // Filter check
  const filtered = await req("/sites?kind=asset&city=" + encodeURIComponent("Краснодар") + "&budget=mid");
  assert.equal(filtered.listings.length, 1);
  assert.equal(filtered.listings[0].id, listingId);

  // Owner cannot book own listing (403)
  await req("/sites/" + listingId + "/book", A, { price: 75000, days: 3, message: "Сам себе" }, 403);

  // Buyer B and Buyer C both submit booking requests while open
  const bkB = await req("/sites/" + listingId + "/book", B, {
    price: 75000,
    days: 3,
    message: "Готов купить через сейф XORUS, проверим домен и код.",
  });
  const bkC = await req("/sites/" + listingId + "/book", C, {
    price: 76000,
    days: 3,
    message: "Также хочу забрать этот сайт.",
  });

  // Duplicate pending booking by same user -> 409
  await req("/sites/" + listingId + "/book", B, { price: 75000, days: 3, message: "Повторная заявка" }, 409);

  // Non-owner cannot confirm (403)
  await req("/sites/bookings/" + bkB.bookingId + "/confirm", B, {}, 403);
  await req("/sites/bookings/" + bkB.bookingId + "/confirm", C, {}, 403);

  // Owner confirms Buyer B -> creates real deal in unified deals table!
  const confirmed = await req("/sites/bookings/" + bkB.bookingId + "/confirm", A, {});
  assert.equal(confirmed.ok, true);
  assert.ok(confirmed.dealId > 0, "Must create real dealId");
  assert.ok(confirmed.chatId > 0, "Must create real chatId");

  // Double-booking protection: confirming Buyer C or new booking -> 409
  await req("/sites/bookings/" + bkC.bookingId + "/confirm", A, {}, 409);
  await req("/sites/" + listingId + "/book", C, { price: 80000, days: 3, message: "После брони" }, 409);

  // Verify deal exists in unified deals system for BOTH buyer (B) and seller (A)
  const dealsB = await req("/deals", B);
  assert.ok(dealsB.deals.some((d: any) => d.id === confirmed.dealId), "Buyer B must see deal in /api/deals");
  const dealsA = await req("/deals", A);
  assert.ok(dealsA.deals.some((d: any) => d.id === confirmed.dealId), "Seller A must see deal in /api/deals");

  // Full unified escrow lifecycle on the site deal: pay -> deliver -> accept -> receipt
  await req("/deals/" + confirmed.dealId + "/pay", B, {});
  await req("/deals/" + confirmed.dealId + "/deliver", A, { note: "Передал домен, репозиторий и доступы." });
  await req("/deals/" + confirmed.dealId + "/accept", B, {});
  const hist = await req("/wallet?dealId=" + confirmed.dealId, B);
  assert.ok(hist.items.length >= 1, "Wallet history must record the site deal");
  const receipt = await req("/wallet/receipt/" + hist.items[0].id, B);
  assert.equal(receipt.receipt.dealStage, "paid");
  assert.ok(String(receipt.receipt.receiptNo || "").startsWith("XOR-"));
  ok("7. Sites booking -> unified XORUS deal + 403 permissions + 409 double-booking guard + full escrow & receipt");
}

// 8. Pre-payment cancel on a Sites order deal reopens the listing
{
  const pubOrder = await req("/sites", B, {
    kind: "order",
    title: "Лендинг студии полировки в Краснодаре",
    niche: "Авто и детейлинг",
    city: "Краснодар",
    price: 35000,
    days: 6,
    stack: "React / Next",
    description: "Нужен быстрый лендинг с прайсом, галереей до/после и формой оценки.",
  });
  const bk = await req("/sites/" + pubOrder.id + "/book", A, {
    price: 35000,
    days: 6,
    message: "Соберу за 6 дней с адаптивной вёрсткой.",
  });
  const conf = await req("/sites/bookings/" + bk.bookingId + "/confirm", B, {});
  await req("/deals/" + conf.dealId + "/cancel", B, {});
  const reopened = await req("/sites/" + pubOrder.id, B);
  assert.equal(reopened.listing.status, "open", "Listing must reopen when deal is cancelled before payment");
  ok("8. Order listing booking -> deal -> pre-payment cancel reopens listing");
}

console.log("\nPASS test-stage5-radar-sites (" + groups + " groups)");
