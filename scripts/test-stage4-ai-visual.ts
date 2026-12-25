import assert from "node:assert/strict";
import { fixture, moderatorSession, testRules } from "./test-feed";

const db = await fixture();
db.env.ISOLATED_TEST = "1";
db.env.PRIV.get = async (key: string) => key === "kupol-rules" ? JSON.stringify(testRules) : null;

async function req(path: string, token = "", body?: object, expected = 200, method?: string) {
  const res = await db.fetch(new Request("http://localhost/api" + path, {
    method: method ?? (body !== undefined ? "POST" : "GET"),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }));
  const raw = await res.text();
  assert.equal(res.status, expected, path + " expected " + expected + " got " + res.status + " " + raw.slice(0, 300));
  try { return JSON.parse(raw); } catch { return raw; }
}

let groups = 0;
const ok = (label: string) => { groups++; console.log("  [OK]", label); };

// Setup fictional test users & data
const reg = async (login: string, role: string, name: string) =>
  (await req("/auth/register", "", { login, password: "Password123!", name, role, ...(role === "teen" ? { ageBand: "18+" } : {}), terms: true }));

const cust = await reg("s4_cust", "customer", "Заказчик S4");
const teen = await reg("s4_teen", "teen", "Исполнитель S4");
db.run("UPDATE users SET consent=1 WHERE id=?", teen.user.id);
db.ledgerAdd(cust.user.id, null, "topup", 50000, "Тестовое пополнение");
const C = cust.token;
const T = teen.token;
const mod = moderatorSession(db, "moder");

// Create real tasks in DB for search & arbitration tests
const tShorts = (await req("/tasks", C, {
  title: "Монтаж 3 шортсов с субтитрами",
  desc: "Нужен динамичный монтаж коротких видео для YouTube Shorts с крупными субтитрами и цветокоррекцией.",
  cat: "Монтаж",
  price: 1800,
  days: 2,
  deliveryFormat: "text",
})).id as number;

const tExpensive = (await req("/tasks", C, {
  title: "Сложный монтаж документального фильма",
  desc: "Монтаж большого ролика на 30 минут с графикой и звуком.",
  cat: "Монтаж",
  price: 9500,
  days: 10,
  deliveryFormat: "text",
})).id as number;

const tBot = (await req("/tasks", C, {
  title: "Telegram-бот для приёма заявок",
  desc: "Сделать простого бота на Python для приёма заявок в канал.",
  cat: "ТГ-боты",
  price: 2500,
  days: 3,
  deliveryFormat: "text",
})).id as number;

const tDealTask = (await req("/tasks", C, {
  title: "Монтаж роликов для спора",
  desc: "Смонтировать 3 ролика с субтитрами для проверки арбитража.",
  cat: "Монтаж",
  price: 1800,
  days: 2,
  deliveryFormat: "text",
})).id as number;

// Create a disputed deal for arbitration test
const chatId = (await req("/tasks/" + tDealTask + "/respond", T, { text: "Сделаю 3 шортса с субтитрами за 2 дня." })).chatId;
const offerId = (await req("/chats/" + chatId + "/offers", C, { amount: 1800, days: 2, doneText: "3 ролика MP4 1080x1920 с субтитрами" })).offerId;
const dealId = (await req("/offers/" + offerId + "/accept", T, {})).dealId;
await req("/deals/" + dealId + "/pay", C, {});
await req("/deals/" + dealId + "/deliver", T, { note: "Загрузил 3 готовых ролика в формате MP4 с субтитрами." });
await req("/deals/" + dealId + "/dispute", C, { reason: "В третьем ролике съехали субтитры на последних 5 секундах." });

// ---------- 1. Default AI_ENABLED=0 (off by default, never leaks secrets) ----------
{
  const status = await req("/ai/status");
  assert.equal(status.enabled, false);
  assert.equal(status.provider, "nvidia");
  assert.equal(status.model, "nvidia/nemotron-3.5-lightning");
  assert.equal("apiKey" in status, false);
  assert.equal("NVIDIA_API_KEY" in status, false);

  const health = await req("/health");
  assert.equal(health.ai.enabled, false);

  // Normal search & AI search fallback both work when AI_ENABLED=0
  const pub = await req("/public/tasks?q=шортсов");
  assert.ok(pub.tasks.some((x: any) => x.id === tShorts));

  const aiOffSearch = await req("/ai/search", "", { query: "нужен монтажёр для шортсов до 2000 рублей за 2 дня" });
  assert.equal(aiOffSearch.mode, "fallback");
  assert.equal(aiOffSearch.fallbackReason, "disabled");
  assert.equal(aiOffSearch.filters.category, "Монтаж");
  assert.equal(aiOffSearch.filters.maxBudget, 2000);
  assert.equal(aiOffSearch.filters.maxDays, 2);
  assert.ok(aiOffSearch.items.some((x: any) => x.id === tShorts), "must find real matching task");
  assert.ok(!aiOffSearch.items.some((x: any) => x.id === tExpensive), "must respect maxBudget/maxDays");
  assert.ok(!aiOffSearch.items.some((x: any) => x.id === tBot), "must respect category");
  ok("1. AI_ENABLED=0 default, no key leak, seamless fallback search");
}

// ---------- 2. Spin up local mock NVIDIA NIM HTTP server ----------
let mockMode: "ok" | "503" | "slow" = "ok";
let mockCalls = 0;
let lastAuthHeader = "";

const mockServer = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(r) {
    mockCalls++;
    lastAuthHeader = r.headers.get("authorization") || "";
    if (mockMode === "503") {
      return Response.json({ error: "Upstream unavailable" }, { status: 503 });
    }
    if (mockMode === "slow") {
      await new Promise((res) => setTimeout(res, 800));
      return Response.json({ error: "Too late" }, { status: 200 });
    }
    const body: any = await r.json();
    const sys = String(body?.messages?.[0]?.content || "");
    let content = "{}";
    if (sys.includes("умного поиска")) {
      content = JSON.stringify({
        category: "Монтаж",
        maxBudget: 2000,
        minBudget: null,
        maxDays: 2,
        query: "шортсов монтаж",
      });
    } else if (sys.includes("черновик ТЗ")) {
      content = JSON.stringify({
        questions: ["Какое соотношение сторон и длительность роликов?", "Нужны ли исходники проекта?"],
        draft: {
          title: "Монтаж 5 роликов Shorts с субтитрами",
          cat: "Монтаж",
          desc: "Смонтировать 5 вертикальных роликов 9:16 с динамическими субтитрами и чистым звуком. Сдача через файлообменник XORUS.",
          price: 2000,
          days: 2,
          deliveryFormat: "text",
        },
      });
    } else if (sys.includes("помощник поддержки")) {
      const userQ = String(body?.messages?.[1]?.content || "");
      if (userQ.includes("72")) {
        content = JSON.stringify({
          inRules: true,
          suggestLiveSupport: false,
          matchedRules: ["Автоприёмка через 72 часа", "Сейф (эскроу)"],
          answer: "После сдачи работы у заказчика есть 72 часа на проверку. Если спор или доработка не открыты, срабатывает автоприёмка и деньги переводятся исполнителю.",
        });
      } else {
        content = JSON.stringify({
          inRules: false,
          suggestLiveSupport: true,
          matchedRules: [],
          answer: "В утверждённых правилах XORUS нет ответа на этот вопрос. Создай обращение в живую поддержку.",
        });
      }
    } else if (sys.includes("ИИ-модуль «Купол»")) {
      content = JSON.stringify({
        flagged: true,
        riskLevel: "high",
        reasons: ["Попытка оплаты на карту в обход Сейфа XORUS", "Увод общения в Telegram"],
        explanation: "Объявление предлагает перевод на карту напрямую и связь в Telegram. Передано модератору на ручную проверку.",
      });
    } else if (sys.includes("арбитража")) {
      content = JSON.stringify({
        confirmedFacts: [
          { text: "Оффер на 1 800 ₽ за 3 ролика MP4 с субтитрами согласован и оплачен в Сейф.", ref: "Оффер сделки №" + dealId },
          { text: "Исполнитель сдал работу в срок.", ref: "Сдача результата" },
        ],
        contradictions: [
          { text: "Заказчик заявляет о смещении субтитров в 3-м ролике, исполнитель указал полную готовность.", ref: "Причина спора vs Сдача" },
        ],
        missingEvidence: ["Запросить у заказчика таймкод или скриншот дефекта в 3-м ролике."],
        recommendation: {
          action: "split_custom",
          label: "Частичная выплата после проверки 3-го ролика",
          teenPercent: 80,
          rationale: "Два ролика приняты без замечаний, спор касается финала третьего ролика. После проверки файлов рекомендуется 80% исполнителю или доработка.",
          refs: ["Оффер сделки №" + dealId, "Сдача результата"],
        },
      });
    }
    return Response.json({
      id: "mock-nim-1",
      choices: [{ index: 0, message: { role: "assistant", content } }],
    });
  },
});

const mockUrl = "http://127.0.0.1:" + mockServer.port + "/v1/chat/completions";
db.env.AI_ENABLED = "1";
db.env.AI_PROVIDER = "nvidia";
db.env.AI_MODEL = "nvidia/nemotron-3.5-lightning";
db.env.AI_BASE_URL = mockUrl;
db.env.NVIDIA_API_KEY = "nvapi-mock-secret-do-not-leak";
db.env.AI_TIMEOUT_MS = "3000";

try {
  // ---------- 3. Scenario 1 — Smart Search via Mock NVIDIA NIM ----------
  {
    const res = await req("/ai/search", "", { query: "нужен монтажёр для шортсов до 2000 рублей за 2 дня" });
    assert.equal(res.mode, "ai");
    assert.equal(lastAuthHeader, "Bearer nvapi-mock-secret-do-not-leak");
    assert.equal(res.filters.category, "Монтаж");
    assert.equal(res.filters.maxBudget, 2000);
    assert.equal(res.filters.maxDays, 2);
    assert.ok(res.items.length >= 1);
    assert.equal(res.items[0].id, tShorts);
    assert.ok(res.items.every((x: any) => x.cat === "Монтаж" && x.price <= 2000 && x.days <= 2 && db.one("SELECT id FROM tasks WHERE id=?", x.id)));
    ok("2. Scenario 1: Smart Search via HTTP NVIDIA NIM mock (only real DB tasks)");
  }

  // ---------- 4. Scenario 2 — Task Draft Assistant (NEVER auto-publishes) ----------
  {
    const beforeCount = db.one("SELECT COUNT(*) AS n FROM tasks").n;
    const res = await req("/ai/task-draft", C, { idea: "нужны 5 шортсов с субтитрами за 2 дня до 2000 рублей" });
    const afterCount = db.one("SELECT COUNT(*) AS n FROM tasks").n;
    assert.equal(res.mode, "ai");
    assert.equal(res.published, false);
    assert.equal(res.requiresConfirmation, true);
    assert.equal(afterCount, beforeCount, "AI task draft must NEVER auto-publish to DB");
    assert.ok(Array.isArray(res.questions) && res.questions.length >= 1);
    assert.equal(res.draft.cat, "Монтаж");
    assert.equal(res.draft.price, 2000);
    assert.equal(res.draft.days, 2);
    ok("3. Scenario 2: Task Draft Assistant returns editable draft, never auto-publishes");
  }

  // ---------- 5. Scenario 3 — Support Assistant (rules-only + live ticket offer) ----------
  {
    const inRules = await req("/ai/support", "", { question: "Что будет через 72 часа после сдачи работы?" });
    assert.equal(inRules.mode, "ai");
    assert.equal(inRules.inRules, true);
    assert.equal(inRules.suggestLiveSupport, false);
    assert.ok(inRules.answer.includes("72"));

    const outOfRules = await req("/ai/support", "", { question: "Когда выйдет мобильное приложение для холодильника?" });
    assert.equal(outOfRules.mode, "ai");
    assert.equal(outOfRules.inRules, false);
    assert.equal(outOfRules.suggestLiveSupport, true);
    ok("4. Scenario 3: Support Assistant strictly grounded in XORUS rules");
  }

  // ---------- 6. Scenario 4 — Kupol AI Check (queues for mod, NO auto-ban) ----------
  {
    const res = await req("/ai/kupol-check", C, {
      title: "Быстрый монтаж без сейфа",
      desc: "Оплата напрямую на карту, пиши в тг @bypass_test",
      enqueue: true,
    });
    assert.equal(res.mode, "ai");
    assert.equal(res.flagged, true);
    assert.equal(res.riskLevel, "high");
    assert.equal(res.autoAction, "none");
    assert.ok(typeof res.queuedCaseId === "number" && res.queuedCaseId > 0);
    // Verify case is in moderator queue & user is NOT banned or suspended
    const modCases = await req("/mod/cases?type=kupol", mod);
    assert.ok(modCases.cases.some((c: any) => c.id === res.queuedCaseId));
    const custStatus = db.one("SELECT status FROM users WHERE id=?", cust.user.id).status;
    assert.equal(custStatus, "active", "Kupol AI must NEVER auto-ban or suspend user");
    ok("5. Scenario 4: Kupol AI flags risk to mod queue with zero auto-ban");
  }

  // ---------- 7. Scenario 5 — AI Arbitration (Moderator-only, NO auto-payout) ----------
  {
    // Guest 401, Customer 403, Teen 403
    await req("/ai/arbitration/" + dealId, "", {}, 401);
    await req("/ai/arbitration/" + dealId, C, {}, 403);
    await req("/ai/arbitration/" + dealId, T, {}, 403);

    const dealBefore = db.one("SELECT stage, amount FROM deals WHERE id=?", dealId);
    const ledgerBefore = db.one("SELECT COUNT(*) AS n FROM ledger").n;

    const arb = await req("/ai/arbitration/" + dealId, mod, {});
    assert.equal(arb.mode, "ai");
    assert.equal(arb.autoExecuted, false);
    assert.equal(arb.moderatorRequired, true);
    assert.ok(Array.isArray(arb.confirmedFacts) && arb.confirmedFacts.length >= 1);
    assert.ok(Array.isArray(arb.contradictions));
    assert.ok(Array.isArray(arb.missingEvidence));
    assert.equal(arb.recommendation.action, "split_custom");
    assert.equal(arb.recommendation.teenPercent, 80);

    // Verify deal stage and money did NOT move
    const dealAfter = db.one("SELECT stage, amount FROM deals WHERE id=?", dealId);
    const ledgerAfter = db.one("SELECT COUNT(*) AS n FROM ledger").n;
    assert.equal(dealAfter.stage, dealBefore.stage);
    assert.equal(ledgerAfter, ledgerBefore, "AI arbitration must NEVER move money or close dispute");
    ok("6. Scenario 5: AI Arbitration mod-only (403 others), structured output, zero auto-payout");
  }

  // ---------- 8. Upstream 503 Error -> Clean Fallback ----------
  {
    mockMode = "503";
    const res = await req("/ai/search", "", { query: "нужен монтажёр для шортсов до 2000 рублей за 2 дня" });
    assert.equal(res.mode, "fallback");
    assert.equal(res.fallbackReason, "http_error");
    assert.ok(res.items.some((x: any) => x.id === tShorts));

    const sup = await req("/ai/support", "", { question: "Сколько часов на автоприёмку?" });
    assert.equal(sup.mode, "fallback");
    assert.equal(sup.fallbackReason, "http_error");
    assert.equal(sup.inRules, true);
    ok("7. Upstream 503 error gracefully falls back with HTTP 200");
  }

  // ---------- 9. Upstream Timeout (AbortController) -> Clean Fallback ----------
  {
    mockMode = "slow";
    db.env.AI_TIMEOUT_MS = "250";
    const started = Date.now();
    const res = await req("/ai/task-draft", C, { idea: "Сделать превью для ролика за 1000 рублей за 1 день" });
    const elapsed = Date.now() - started;
    assert.equal(res.mode, "fallback");
    assert.equal(res.fallbackReason, "timeout");
    assert.ok(elapsed < 750, "AbortController should abort near 250ms, took " + elapsed + "ms");
    assert.equal(res.published, false);
    assert.equal(res.draft.cat, "Превью и дизайн");
    ok("8. Upstream timeout aborts cleanly via AbortController and falls back");
  }

  // ---------- 10. Secret redaction check ----------
  {
    const statusJson = JSON.stringify(await req("/ai/status"));
    const healthJson = JSON.stringify(await req("/health"));
    assert.ok(!statusJson.includes("nvapi-mock-secret"), "API key must never appear in /ai/status");
    assert.ok(!healthJson.includes("nvapi-mock-secret"), "API key must never appear in /health");
    assert.ok(mockCalls >= 8, "Expected real HTTP requests to mock NVIDIA NIM server");
    ok("9. Secrets never leaked in status/health; real HTTP path verified (" + mockCalls + " calls)");
  }
} finally {
  mockServer.stop(true);
}

console.log("\nStage 4 AI & Visual test suite PASSED (" + groups + " groups)");
