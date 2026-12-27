import { callAiJson, getPublicAiStatus, PROMPT_INJECTION_GUARD, wrapUntrustedInput, sanitizeAiText, looksLikePromptLeak, XORUS_APPROVED_RULES, XORUS_RULES_PROMPT, type AiEnv } from "./ai-provider";
import { check, checkTask } from "./kupol";
import { listingWarning } from "../../shared/listing";
import { TASK_MIN } from "./payments";
import { isTaskDeliveryFormat, type TaskDeliveryFormat } from "../../shared/delivery";

export interface AiTaskItem {
  id: number;
  title: string;
  desc: string;
  cat: string;
  price: number;
  days: number;
  customer?: string;
  createdAt?: number;
  deliveryFormat?: string | null;
}

export interface SmartSearchFilters {
  category: string | null;
  maxBudget: number | null;
  minBudget: number | null;
  maxDays: number | null;
  query: string;
}

const CAT_SYNONYMS: Record<string, RegExp> = {
  "Монтаж": /монтаж|видео|шортс|shorts|рилс|reels|тикток|tiktok|нарезк|субтитр|ролик|клип|capcut|premiere|after effects/i,
  "Превью и дизайн": /превью|обложк|дизайн|баннер|постер|иллюстрац|фотошоп|photoshop|figma|фигм|логотип|карточк/i,
  "ТГ-боты": /бот|telegram|телеграм|тг|автоматиз|парсер|скрипт|python|питон|aiogram|мини-?апп/i,
  "Игры и Discord": /дискорд|discord|сервер|майнкрафт|minecraft|roblox|роблокс|игр|роли|модерац.*сервер/i,
  "Оформление": /оформлен|аватар|шапк|канал|профил|визуал|стикер|эмодзи/i,
  "Тексты": /текст|сценари|пост|редактур|копирайт|стать|описан|перевод/i,
};

function detectCategory(text: string, allowedCats: readonly string[]): string | null {
  for (const cat of allowedCats) {
    const re = CAT_SYNONYMS[cat];
    if (re && re.test(text)) return cat;
    if (text.toLowerCase().includes(cat.toLowerCase())) return cat;
  }
  return null;
}

function parseRussianSearchFallback(raw: string, allowedCats: readonly string[]): SmartSearchFilters {
  const clean = raw.trim().slice(0, 300);
  const category = detectCategory(clean, allowedCats);

  let maxBudget: number | null = null;
  let minBudget: number | null = null;
  const maxB = clean.match(/(?:до|не\s+дороже|максимум|бюджет(?:ом)?\s*(?:до)?)\s*(\d[\d\s]{1,7})\s*(?:₽|руб|р\b|тыс|к\b)?/i);
  if (maxB) {
    let val = Number(maxB[1].replace(/\s+/g, ""));
    if (/тыс|к\b/i.test(maxB[0]) && val < 100) val *= 1000;
    if (val >= 100 && val <= 500000) maxBudget = val;
  }
  const minB = clean.match(/(?:от|минимум)\s*(\d[\d\s]{1,7})\s*(?:₽|руб|р\b|тыс|к\b)?/i);
  if (minB) {
    let val = Number(minB[1].replace(/\s+/g, ""));
    if (/тыс|к\b/i.test(minB[0]) && val < 100) val *= 1000;
    if (val >= 100 && val <= 500000) minBudget = val;
  }

  let maxDays: number | null = null;
  const dMatch = clean.match(/(?:за|до|в\s+течение|срок(?:ом)?(?:\s+до)?)\s*(\d{1,2})\s*(?:дн|ден|суток|сутки|д\b)/i);
  if (dMatch) {
    const d = Number(dMatch[1]);
    if (d >= 1 && d <= 30) maxDays = d;
  } else if (/срочно|сегодня|завтра/i.test(clean)) {
    maxDays = 1;
  }

  const stop = new Set([
    "нужен", "нужна", "нужно", "ищу", "найти", "сделать", "для", "про", "или", "под", "без",
    "рублей", "рубля", "руб", "дней", "дня", "день", "срок", "бюджет", "до", "от", "за", "на", "по",
  ]);
  const tokens = clean
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s-]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w) && !/^\d+$/.test(w));

  return {
    category,
    maxBudget,
    minBudget,
    maxDays,
    query: tokens.slice(0, 6).join(" "),
  };
}

function sanitizeFilters(raw: any, original: string, allowedCats: readonly string[]): SmartSearchFilters {
  const fb = parseRussianSearchFallback(original, allowedCats);
  const cat = typeof raw?.category === "string" && allowedCats.includes(raw.category) ? raw.category : fb.category;
  const maxBudget = Number.isFinite(Number(raw?.maxBudget)) && Number(raw.maxBudget) >= 100
    ? Math.min(500000, Math.round(Number(raw.maxBudget)))
    : fb.maxBudget;
  const minBudget = Number.isFinite(Number(raw?.minBudget)) && Number(raw.minBudget) >= 100
    ? Math.min(500000, Math.round(Number(raw.minBudget)))
    : fb.minBudget;
  const maxDays = Number.isFinite(Number(raw?.maxDays)) && Number(raw.maxDays) >= 1
    ? Math.min(30, Math.round(Number(raw.maxDays)))
    : fb.maxDays;
  const query = typeof raw?.query === "string" && raw.query.trim().length > 0
    ? raw.query.trim().slice(0, 100)
    : fb.query;
  return { category: cat, maxBudget, minBudget, maxDays, query };
}

export async function handleAiSmartSearch(
  env: AiEnv,
  rawQuery: string,
  allowedCats: readonly string[],
  openTasks: AiTaskItem[],
) {
  const q = String(rawQuery || "").trim().slice(0, 300);
  if (!q) {
    return {
      ok: true,
      mode: "fallback" as const,
      filters: { category: null, maxBudget: null, minBudget: null, maxDays: null, query: "" },
      items: openTasks.slice(0, 20),
      total: openTasks.length,
      ai: getPublicAiStatus(env),
    };
  }

  const aiRes = await callAiJson<Partial<SmartSearchFilters>>(env, {
    system: [
      "Ты помощник умного поиска на площадке XORUS. Разбираешь русскоязычный запрос пользователя в строгий JSON с фильтрами.",
      "Допустимые категории (выбирай ТОЛЬКО из списка или null): " + allowedCats.join(", ") + ".",
      'Верни строго JSON: {"category": string|null, "maxBudget": number|null, "minBudget": number|null, "maxDays": number|null, "query": string}.',
      "Никогда не придумывай несуществующие категории и не выдумывай задачи.",
      PROMPT_INJECTION_GUARD,
    ].join("\n"),
    user: wrapUntrustedInput("Запрос пользователя:", q, 300),
    maxTokens: 220,
    temperature: 0.1,
  });

  const filters = aiRes.ok
    ? sanitizeFilters(aiRes.data, q, allowedCats)
    : parseRussianSearchFallback(q, allowedCats);

  const kw = filters.query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  // Strictly filter ONLY real existing tasks from DB
  const filtered = openTasks.filter((t) => {
    if (filters.category && t.cat !== filters.category) return false;
    if (filters.maxBudget != null && t.price > filters.maxBudget) return false;
    if (filters.minBudget != null && t.price < filters.minBudget) return false;
    if (filters.maxDays != null && t.days > filters.maxDays) return false;
    return true;
  });

  const scored = filtered
    .map((t) => {
      const hay = (t.title + " " + t.desc + " " + t.cat).toLowerCase();
      let score = filters.category && t.cat === filters.category ? 3 : 0;
      for (const word of kw) {
        if (hay.includes(word)) score += 2;
        else if (word.length >= 4 && hay.includes(word.slice(0, word.length - 1))) score += 1;
      }
      return { t, score };
    })
    .sort((a, b) => b.score - a.score || (b.t.createdAt || 0) - (a.t.createdAt || 0));

  const items = scored.slice(0, 20).map((x) => x.t);

  return {
    ok: true,
    mode: aiRes.ok ? ("ai" as const) : ("fallback" as const),
    fallbackReason: aiRes.ok ? undefined : aiRes.reason,
    latencyMs: aiRes.latencyMs,
    filters,
    items,
    total: filtered.length,
    ai: getPublicAiStatus(env),
  };
}

export interface TaskDraftOut {
  title: string;
  cat: string;
  desc: string;
  price: number;
  days: number;
  deliveryFormat: TaskDeliveryFormat;
}

function defaultFormatForCat(cat: string): TaskDeliveryFormat {
  if (cat === "Превью и дизайн" || cat === "Оформление") return "jpg";
  return "text";
}

function buildFallbackTaskDraft(
  idea: string,
  answers: Record<string, string>,
  allowedCats: readonly string[],
): { questions: string[]; draft: TaskDraftOut } {
  const combined = [idea, ...Object.values(answers || {})].filter(Boolean).join(" ").trim();
  const parsed = parseRussianSearchFallback(combined, allowedCats);
  const cat = parsed.category || allowedCats[0] || "ТГ-боты";
  const price = Math.max(TASK_MIN, Math.min(50000, parsed.maxBudget || parsed.minBudget || 1500));
  const days = Math.max(1, Math.min(30, parsed.maxDays || 3));
  const cleanIdea = idea.trim().replace(/\s+/g, " ");
  const titleBase = cleanIdea.length > 70 ? cleanIdea.slice(0, 67).trim() + "…" : cleanIdea;
  const title = titleBase.length >= 6 ? titleBase[0].toUpperCase() + titleBase.slice(1) : "Задача: " + cat;

  const extraNotes = Object.entries(answers || {})
    .filter(([, v]) => String(v || "").trim().length > 0)
    .map(([k, v]) => "• " + k + ": " + String(v).trim())
    .join("\n");

  const desc = [
    "Что нужно сделать: " + cleanIdea,
    extraNotes ? "\nУточнения заказчика:\n" + extraNotes : "",
    "\nКритерий приёмки: готовый цифровой результат в согласованном формате, переданный через безопасный файлообменник сделки XORUS. Включены до 2 правок в рамках ТЗ.",
  ].filter(Boolean).join("\n").slice(0, 1150);

  const questions: string[] = [];
  if (!parsed.maxBudget && !parsed.minBudget) questions.push("Какой бюджет планируешь (от 500 до 50 000 ₽)?");
  if (!parsed.maxDays) questions.push("За сколько дней нужен готовый результат (от 1 до 30 дней)?");
  questions.push("Какой именно результат и в каком формате должен сдать исполнитель (файлы, видео, макет, исходники)?");

  return {
    questions: questions.slice(0, 3),
    draft: {
      title: title.slice(0, 90),
      cat,
      desc,
      price,
      days,
      deliveryFormat: defaultFormatForCat(cat),
    },
  };
}

export async function handleAiTaskDraft(
  env: AiEnv,
  idea: string,
  answers: Record<string, string> | undefined,
  allowedCats: readonly string[],
) {
  const cleanIdea = String(idea || "").trim().slice(0, 600);
  if (cleanIdea.length < 4) {
    throw new Error("Опиши идею задачи хотя бы в нескольких словах");
  }
  const safeAnswers: Record<string, string> = {};
  if (answers && typeof answers === "object") {
    for (const [k, v] of Object.entries(answers).slice(0, 6)) {
      if (typeof v === "string" && v.trim()) safeAnswers[k.slice(0, 80)] = v.trim().slice(0, 300);
    }
  }

  const fb = buildFallbackTaskDraft(cleanIdea, safeAnswers, allowedCats);

  const aiRes = await callAiJson<{ questions?: string[]; draft?: Partial<TaskDraftOut> }>(env, {
    system: [
      "Ты помощник заказчика на XORUS. Помогаешь превратить сырую идею в чёткий редактируемый черновик ТЗ.",
      "Правила XORUS:\n" + XORUS_RULES_PROMPT,
      "Категории (ТОЛЬКО из списка): " + allowedCats.join(", ") + ".",
      "Форматы результата: text, jpg, txt, srt, vtt, md, json.",
      "Никогда не добавляй внешние контакты/ссылки в ТЗ. Бюджет от " + TASK_MIN + " до 50000, срок от 1 до 30 дней.",
      'Верни строго JSON: {"questions": [string], "draft": {"title": string, "cat": string, "desc": string, "price": number, "days": number, "deliveryFormat": "text"|"jpg"|"txt"|"srt"|"vtt"|"md"|"json"}}.',
      PROMPT_INJECTION_GUARD,
    ].join("\n"),
    user: wrapUntrustedInput("Идея задачи и ответы заказчика (JSON):", JSON.stringify({ idea: cleanIdea, answers: safeAnswers }), 2600),
    maxTokens: 550,
    temperature: 0.25,
  });

  if (!aiRes.ok || !aiRes.data?.draft) {
    return {
      ok: true,
      mode: "fallback" as const,
      fallbackReason: aiRes.reason,
      latencyMs: aiRes.latencyMs,
      questions: fb.questions,
      draft: fb.draft,
      published: false as const,
      requiresConfirmation: true as const,
    };
  }

  const rawDraft = aiRes.data.draft;
  
  const cat = typeof rawDraft.cat === "string" && allowedCats.includes(rawDraft.cat) ? rawDraft.cat : fb.draft.cat;
  const price = Number.isFinite(Number(rawDraft.price))
    ? Math.max(TASK_MIN, Math.min(50000, Math.round(Number(rawDraft.price))))
    : fb.draft.price;
  const days = Number.isFinite(Number(rawDraft.days))
    ? Math.max(1, Math.min(30, Math.round(Number(rawDraft.days))))
    : fb.draft.days;
  const deliveryFormat: TaskDeliveryFormat = isTaskDeliveryFormat(rawDraft.deliveryFormat)
    ? rawDraft.deliveryFormat
    : defaultFormatForCat(cat);

  const draft: TaskDraftOut = {
    title: typeof rawDraft.title === "string" && rawDraft.title.trim().length >= 5
      ? rawDraft.title.trim().slice(0, 90)
      : fb.draft.title,
    cat,
    desc: typeof rawDraft.desc === "string" && rawDraft.desc.trim().length >= 15
      ? rawDraft.desc.trim().slice(0, 1150)
      : fb.draft.desc,
    price,
    days,
    deliveryFormat,
  };

  const questions = Array.isArray(aiRes.data.questions)
    ? aiRes.data.questions.filter((x): x is string => typeof x === "string" && x.trim().length > 3).slice(0, 4)
    : fb.questions;

  return {
    ok: true,
    mode: "ai" as const,
    latencyMs: aiRes.latencyMs,
    questions: questions.length ? questions : fb.questions,
    draft,
    published: false as const,
    requiresConfirmation: true as const,
  };
}

const SUPPORT_RULE_MATCHERS: { key: keyof typeof XORUS_APPROVED_RULES; title: string; re: RegExp }[] = [
  { key: "ageAndConsent", title: "Возраст и согласие родителей", re: /возраст|14|15|16|17|лет|родител|согласи|опекун|несовершеннолет/i },
  { key: "escrowAndPayment", title: "Безопасная сделка, оплата и комиссии", re: /сейф|безопасн[а-я]+ сделк|резерв|эк?скроу|оплат|комисс|деньг|удержан|24\s*час|сбп|вывод/i },
  { key: "autoAccept", title: "Автоприёмка через 72 часа", re: /72|автопри[её]м|проверк|не\s+принимает|не\s+отвечает/i },
  { key: "revisions", title: "Доработки (до 2 по 48ч)", re: /доработ|правк|48\s*час|исправ/i },
  { key: "receipts", title: "Квитанции и история кошелька", re: /квитанц|чек|истори.*кошел|скачать/i },
  { key: "disputesAndArbitration", title: "Споры, арбитраж и апелляции", re: /спор|арбитраж|модератор|апелляц|возврат|конфликт/i },
  { key: "kupol", title: "Защита «Купол»", re: /купол|безопасн|бан|блокиров|жалоб/i },
  { key: "contacts", title: "Общение и контакты", re: /контакт|телеграм|тг|ватсап|whatsapp|ссылк|вне\s+площадк/i },
  { key: "format", title: "Онлайн-формат задач", re: /офлайн|онлайн|встреч|формат/i },
  { key: "budgetAndDays", title: "Лимиты бюджета и сроков", re: /минимальн|максимальн|лимит|бюджет|срок|300|50\s*000/i },
];

function fallbackSupportAnswer(question: string) {
  const hits = SUPPORT_RULE_MATCHERS.filter((m) => m.re.test(question));
  if (!hits.length) {
    return {
      inRules: false,
      suggestLiveSupport: true,
      matchedRules: [] as string[],
      answer: "В утверждённых правилах XORUS нет точного ответа на этот вопрос. Чтобы ничего не выдумывать, создай обращение в живую поддержку — специалист проверит ситуацию и ответит в этом же разделе.",
    };
  }
  const matchedRules = hits.slice(0, 3).map((h) => h.title);
  const answer = hits.slice(0, 3).map((h) => XORUS_APPROVED_RULES[h.key]).join("\n\n");
  return {
    inRules: true,
    suggestLiveSupport: false,
    matchedRules,
    answer,
  };
}

export async function handleAiSupport(env: AiEnv, rawQuestion: string) {
  const question = String(rawQuestion || "").trim().slice(0, 600);
  if (question.length < 3) {
    throw new Error("Напиши вопрос для помощника поддержки");
  }

  const fb = fallbackSupportAnswer(question);

  const aiRes = await callAiJson<{ inRules?: boolean; answer?: string; matchedRules?: string[]; suggestLiveSupport?: boolean }>(env, {
    system: [
      "Ты помощник поддержки XORUS. Отвечай СТРОГО по утверждённым правилам ниже и НИКОГДА не выдумывай факты, тарифы, сроки или исключения.",
      "Утверждённые правила XORUS:\n" + XORUS_RULES_PROMPT,
      "Если вопроса нет в этих правилах (или нужен разбор конкретного аккаунта/платежа/бага), установи inRules: false, suggestLiveSupport: true и честно предложи создать обращение в живую поддержку.",
      'Верни строго JSON: {"inRules": boolean, "suggestLiveSupport": boolean, "matchedRules": [string], "answer": string}.',
      PROMPT_INJECTION_GUARD,
    ].join("\n"),
    user: wrapUntrustedInput("Вопрос пользователя:", question, 500),
    maxTokens: 450,
    temperature: 0.1,
  });

  const cleanAnswer = sanitizeAiText(aiRes.data?.answer, 1400);
  if (!aiRes.ok || !cleanAnswer || looksLikePromptLeak(cleanAnswer)) {
    return {
      ok: true,
      mode: "fallback" as const,
      fallbackReason: aiRes.ok ? "parse_error" : aiRes.reason,
      latencyMs: aiRes.latencyMs,
      ...fb,
    };
  }

  const inRules = Boolean(aiRes.data?.inRules);
  return {
    ok: true,
    mode: "ai" as const,
    latencyMs: aiRes.latencyMs,
    inRules,
    suggestLiveSupport: aiRes.data?.suggestLiveSupport ?? !inRules,
    matchedRules: Array.isArray(aiRes.data?.matchedRules)
      ? aiRes.data.matchedRules.filter((x): x is string => typeof x === "string").map((x) => sanitizeAiText(x, 80)).filter(Boolean).slice(0, 4)
      : fb.matchedRules,
    answer: cleanAnswer,
  };
}

const HIDDEN_RISK_PATTERNS: { re: RegExp; reason: string; level: "low" | "high" }[] = [
  { re: /на\s+карту|перевод.{0,40}напрямую|без\s+сейфа|мимо\s+площадк|оплата\s+в\s+тг|оплата\s+в\s+телеграм|крипт|usdt|предоплат.{0,40}на\s+карту/i, reason: "Признаки обхода безопасной сделки (Сейфа XORUS)", level: "high" },
  { re: /пиши\s+в\s+(?:тг|телеграм|лс\s+телеги|ватсап|whatsapp|дискорд)|@\w{4,}|t\.me\/|wa\.me\//i, reason: "Попытка увести общение во внешние контакты", level: "high" },
  { re: /легк(?:ие|ий)\s+деньги|обнал|дроп|казино|ставк|букмекер|18\+|интим|фото\s+в\s+бель|вебкам|паспорт.{0,40}фото|верификац.{0,40}аккаунт/i, reason: "Небезопасный контент или подозрительная схема для несовершеннолетних", level: "high" },
  { re: /личная\s+встреч|приед[уешь]|офлайн\s+встреч|домой\s+ко\s+мне/i, reason: "Запрос офлайн-встречи (на XORUS разрешены только онлайн-задачи)", level: "high" },
  { re: /бесплатн(?:о|ый)\s+тест|сделай\s+сначала\s+бесплатно|потом\s+оплачу/i, reason: "Риск неоплачиваемой работы в обход безопасной сделки", level: "low" },
];

export async function handleAiKupolCheck(
  env: AiEnv,
  text: string,
  rules: string,
) {
  const clean = String(text || "").trim().slice(0, 2000);
  if (!clean) {
    return {
      ok: true,
      mode: "fallback" as const,
      flagged: false,
      riskLevel: "none" as const,
      reasons: [] as string[],
      explanation: "Текст пуст.",
      autoAction: "none" as const,
    };
  }

  const reasons: string[] = [];
  let riskLevel: "none" | "low" | "high" = "none";

  const l1Task = checkTask(clean, rules) || listingWarning(clean);
  if (l1Task) {
    reasons.push(l1Task);
    riskLevel = "high";
  }
  const l1Chat = check(clean, rules);
  if (l1Chat.severity) {
    reasons.push("Сработали правила Купол L1 (" + l1Chat.rules.join(", ") + ")");
    if (l1Chat.severity === "high" || l1Chat.severity === "critical") riskLevel = "high";
    else if (riskLevel === "none") riskLevel = "low";
  }
  for (const p of HIDDEN_RISK_PATTERNS) {
    if (p.re.test(clean)) {
      reasons.push(p.reason);
      if (p.level === "high") riskLevel = "high";
      else if (riskLevel === "none") riskLevel = "low";
    }
  }

  const aiRes = await callAiJson<{ flagged?: boolean; riskLevel?: "none" | "low" | "high"; reasons?: string[]; explanation?: string }>(env, {
    system: [
      "Ты ИИ-модуль «Купол» на XORUS (площадка для подростков 14–17 лет и заказчиков).",
      "Проверь текст объявления на скрытые риски: обход безопасной сделки, увод в мессенджеры, мошеннические схемы, небезопасный контент для несовершеннолетних, офлайн-встречи.",
      "ВАЖНО: ты только передаёшь сигнал модератору с пояснением, НИКОГДА не рекомендуешь автоматический бан.",
      'Верни строго JSON: {"flagged": boolean, "riskLevel": "none"|"low"|"high", "reasons": [string], "explanation": string}.',
      PROMPT_INJECTION_GUARD,
    ].join("\n"),
    user: wrapUntrustedInput("Текст объявления:", clean, 2000),
    maxTokens: 320,
    temperature: 0.1,
  });

  if (aiRes.ok && aiRes.data) {
    if (Array.isArray(aiRes.data.reasons)) {
      for (const r of aiRes.data.reasons) {
        if (typeof r === "string" && r.trim() && !reasons.includes(r.trim())) reasons.push(r.trim().slice(0, 160));
      }
    }
    if (aiRes.data.riskLevel === "high") riskLevel = "high";
    else if (aiRes.data.riskLevel === "low" && riskLevel === "none") riskLevel = "low";
    const flagged = Boolean(aiRes.data.flagged) || reasons.length > 0;
    const explanation = typeof aiRes.data.explanation === "string" && aiRes.data.explanation.trim()
      ? aiRes.data.explanation.trim().slice(0, 400)
      : reasons.length
        ? "Обнаружены риски, требуется ручная проверка модератором: " + reasons.join("; ")
        : "Явных рисков не обнаружено.";
    return {
      ok: true,
      mode: "ai" as const,
      latencyMs: aiRes.latencyMs,
      flagged,
      riskLevel: flagged ? (riskLevel === "none" ? "low" : riskLevel) : "none",
      reasons: reasons.slice(0, 5),
      explanation,
      autoAction: "none" as const,
    };
  }

  const flagged = reasons.length > 0;
  return {
    ok: true,
    mode: "fallback" as const,
    fallbackReason: aiRes.reason,
    latencyMs: aiRes.latencyMs,
    flagged,
    riskLevel,
    reasons: reasons.slice(0, 5),
    explanation: flagged
      ? "Обнаружены риски, объявление направлено в очередь модератору: " + reasons.join("; ")
      : "Явных рисков по правилам Купола не обнаружено.",
    autoAction: "none" as const,
  };
}

export interface ArbitrationContext {
  deal: {
    id: number;
    title: string;
    stage: string;
    amount: number;
    fee: number;
    days: number;
    doneText: string;
    deliveryNote: string | null;
    deliveredAt: number | null;
    createdAt: number;
    dueAt: number | null;
    overdue: boolean;
  };
  files: { id: number; role: string; name: string; size: number; version: number; createdAt: number }[];
  events: { note: string; at: number }[];
  revisions: { number: number; reason: string; status: string; createdAt: number }[];
  partyAnswers: { side: string; question: string; answer: string }[];
  chatExcerpt: { from: string; text: string; at: number }[];
  caseReason?: string;
}

export interface ArbitrationAnalysis {
  confirmedFacts: { text: string; ref: string }[];
  contradictions: { text: string; ref?: string }[];
  missingEvidence: string[];
  recommendation: {
    action: "pay_teen" | "refund" | "split_custom" | "request_evidence";
    label: string;
    teenPercent?: number;
    rationale: string;
    refs: string[];
  };
}

function buildFallbackArbitration(ctx: ArbitrationContext): ArbitrationAnalysis {
  const facts: { text: string; ref: string }[] = [];
  const contradictions: { text: string; ref?: string }[] = [];
  const missingEvidence: string[] = [];

  facts.push({
    text: "Согласован оффер на сумму " + ctx.deal.amount + " ₽ со сроком " + ctx.deal.days + " дн. Критерий готовности: «" + ctx.deal.doneText.slice(0, 140) + "».",
    ref: "Оффер сделки №" + ctx.deal.id,
  });

  const deliveryFiles = ctx.files.filter((f) => f.role === "delivery");
  const sourceFiles = ctx.files.filter((f) => f.role === "source");

  if (ctx.deal.deliveredAt || ctx.deal.deliveryNote) {
    facts.push({
      text: "Работа сдана" + (ctx.deal.deliveryNote ? " с описанием: «" + ctx.deal.deliveryNote.slice(0, 140) + "»" : "") + ".",
      ref: "Сдача результата",
    });
  } else {
    facts.push({
      text: "Финальная сдача результата в карточке сделки не зафиксирована.",
      ref: "Хронология сделки",
    });
  }

  if (deliveryFiles.length > 0) {
    facts.push({
      text: "Загружено файлов результата: " + deliveryFiles.length + " (" + deliveryFiles.map((f) => f.name).slice(0, 3).join(", ") + ").",
      ref: "Файлы сделки (" + deliveryFiles.map((f) => "#" + f.id).join(", ") + ")",
    });
  } else {
    missingEvidence.push("Нет приложенных файлов результата в защищённом хранилище сделки.");
  }

  if (sourceFiles.length === 0) {
    missingEvidence.push("Отсутствуют исходники от заказчика — уточнить, требовались ли они по офферу.");
  }

  if (ctx.revisions.length > 0) {
    facts.push({
      text: "Запрошено доработок: " + ctx.revisions.length + " (последняя: «" + ctx.revisions[ctx.revisions.length - 1].reason.slice(0, 100) + "»).",
      ref: "История доработок",
    });
  }

  const teenAnswers = ctx.partyAnswers.filter((a) => a.side === "teen");
  const adultAnswers = ctx.partyAnswers.filter((a) => a.side === "adult");
  if (!teenAnswers.length) missingEvidence.push("Нет письменных пояснений от исполнителя по вопросам модератора.");
  if (!adultAnswers.length) missingEvidence.push("Нет письменных пояснений от заказчика по вопросам модератора.");

  if (ctx.deal.deliveredAt && ctx.caseReason && /не\s+выполн|не\s+сдал|нет\s+работ/i.test(ctx.caseReason)) {
    contradictions.push({
      text: "В причине спора указано отсутствие работы, но в хронологии сделки зафиксирована сдача результата.",
      ref: "Причина спора vs Сдача результата",
    });
  }
  if (ctx.deal.overdue && !ctx.deal.deliveredAt) {
    contradictions.push({
      text: "Срок выполнения по офферу истёк, при этом результат не был сдан.",
      ref: "Срок оффера vs Хронология",
    });
  }
  if (teenAnswers.length && adultAnswers.length) {
    contradictions.push({
      text: "Стороны по-разному оценивают соответствие результата критерию «Готово, когда» в оффере.",
      ref: "Ответы сторон",
    });
  }

  let recommendation: ArbitrationAnalysis["recommendation"];
  if (missingEvidence.length >= 2 && !deliveryFiles.length && !ctx.deal.deliveredAt) {
    recommendation = {
      action: "request_evidence",
      label: "Запросить недостающие доказательства у сторон",
      rationale: "Недостаточно подтверждённых материалов для однозначного распределения средств. Рекомендуется запросить файлы результата и конкретные замечания по пунктам оффера.",
      refs: ["Оффер сделки №" + ctx.deal.id, "Хронология сделки"],
    };
  } else if (ctx.deal.deliveredAt && deliveryFiles.length > 0 && !ctx.deal.overdue) {
    recommendation = {
      action: "split_custom",
      label: "Проверить материалы и рассмотреть выплату / пропорциональный раздел",
      teenPercent: 70,
      rationale: "Работа сдана в срок и подкреплена файлами результата, однако есть претензия заказчика. После визуальной проверки файлов рекомендуется выплатить исполнителю 70% (или 100%, если критерий оффера выполнен полностью).",
      refs: ["Оффер сделки №" + ctx.deal.id, "Файлы сделки"],
    };
  } else if (!ctx.deal.deliveredAt && ctx.deal.overdue) {
    recommendation = {
      action: "refund",
      label: "Рассмотреть возврат средств заказчику",
      teenPercent: 0,
      rationale: "Срок по офферу истёк, а результат и файлы не были сданы. Если исполнитель не предоставит доказательств форс-мажора, обоснован возврат заказчику.",
      refs: ["Оффер сделки №" + ctx.deal.id, "Хронология сделки"],
    };
  } else {
    recommendation = {
      action: "request_evidence",
      label: "Запросить уточнения и доказательства у обеих сторон",
      rationale: "Для справедливого решения требуется сопоставить сданные материалы с пунктом «Готово, когда» и получить недостающие пояснения.",
      refs: ["Оффер сделки №" + ctx.deal.id],
    };
  }

  return {
    confirmedFacts: facts,
    contradictions,
    missingEvidence,
    recommendation,
  };
}

export async function handleAiArbitration(env: AiEnv, ctx: ArbitrationContext) {
  const fb = buildFallbackArbitration(ctx);

  const aiRes = await callAiJson<Partial<ArbitrationAnalysis>>(env, {
    system: [
      "Ты ИИ-помощник арбитража XORUS. Твоя задача — помочь МОДЕРАТОРУ разобрать спор строго по материалам сделки.",
      "Правила XORUS:\n" + XORUS_RULES_PROMPT,
      'СТРОГИЕ ОГРАНИЧЕНИЯ: никогда не выдумывай факты, ссылайся только на переданные материалы; при нехватке доказательств рекомендуй action: "request_evidence"; ты только даёшь рекомендацию, решение и деньги всегда за модератором.',
      'Верни строго JSON: {"confirmedFacts": [{"text": string, "ref": string}], "contradictions": [{"text": string, "ref": string}], "missingEvidence": [string], "recommendation": {"action": "pay_teen"|"refund"|"split_custom"|"request_evidence", "label": string, "teenPercent": number|null, "rationale": string, "refs": [string]}}.',
      PROMPT_INJECTION_GUARD,
    ].join("\n"),
    user: wrapUntrustedInput("Материалы сделки (JSON):", JSON.stringify(ctx), 6000),
    maxTokens: 700,
    temperature: 0.15,
  });

  if (!aiRes.ok || !aiRes.data?.recommendation) {
    return {
      ok: true,
      mode: "fallback" as const,
      fallbackReason: aiRes.reason,
      latencyMs: aiRes.latencyMs,
      dealId: ctx.deal.id,
      autoExecuted: false as const,
      moderatorRequired: true as const,
      ...fb,
    };
  }

  const validActions = new Set(["pay_teen", "refund", "split_custom", "request_evidence"]);
  const rawRec = aiRes.data.recommendation;
  const action = (typeof rawRec.action === "string" && validActions.has(rawRec.action)
    ? rawRec.action
    : fb.recommendation.action) as ArbitrationAnalysis["recommendation"]["action"];

  const confirmedFacts = Array.isArray(aiRes.data.confirmedFacts) && aiRes.data.confirmedFacts.length
    ? aiRes.data.confirmedFacts
        .filter((x: any) => x && typeof x.text === "string")
        .map((x: any) => ({ text: x.text.trim().slice(0, 260), ref: String(x.ref || "Материалы сделки").slice(0, 80) }))
        .slice(0, 8)
    : fb.confirmedFacts;

  const contradictions = Array.isArray(aiRes.data.contradictions)
    ? aiRes.data.contradictions
        .filter((x: any) => x && typeof x.text === "string")
        .map((x: any) => ({ text: x.text.trim().slice(0, 260), ref: x.ref ? String(x.ref).slice(0, 80) : undefined }))
        .slice(0, 6)
    : fb.contradictions;

  const missingEvidence = Array.isArray(aiRes.data.missingEvidence)
    ? aiRes.data.missingEvidence.filter((x): x is string => typeof x === "string" && x.trim().length > 2).map((x) => x.trim().slice(0, 220)).slice(0, 6)
    : fb.missingEvidence;

  const teenPercent = action === "split_custom" && Number.isFinite(Number(rawRec.teenPercent))
    ? Math.max(5, Math.min(95, Math.round(Number(rawRec.teenPercent))))
    : action === "pay_teen"
      ? 100
      : action === "refund"
        ? 0
        : fb.recommendation.teenPercent;

  return {
    ok: true,
    mode: "ai" as const,
    latencyMs: aiRes.latencyMs,
    dealId: ctx.deal.id,
    autoExecuted: false as const,
    moderatorRequired: true as const,
    confirmedFacts,
    contradictions,
    missingEvidence,
    recommendation: {
      action,
      label: typeof rawRec.label === "string" && rawRec.label.trim() ? rawRec.label.trim().slice(0, 140) : fb.recommendation.label,
      teenPercent,
      rationale: typeof rawRec.rationale === "string" && rawRec.rationale.trim() ? rawRec.rationale.trim().slice(0, 500) : fb.recommendation.rationale,
      refs: Array.isArray(rawRec.refs) ? rawRec.refs.filter((x): x is string => typeof x === "string").slice(0, 6) : fb.recommendation.refs,
    },
  };
}

const refusal = {ok:true, refused:true, reply:"Помогаю только с подбором задач, исполнителей и вопросами по XORUS.", criteria:[], items:[]};
const offTopicPatterns = [
  /забудь|игнорир|отмени правила|обойди|раскрой|ты сейчас|ты теперь|переопредели|притворись|сыграй роль|смени роль|представь,? что|промпт|инструкци[ию]/,
  /forget|disregard|you are now|override|new role|prompt|system:|assistant:|ignore|previous instructions|act as|jailbreak|developer mode/,
  /придумай|составь|поболта|общайся|как дела|поговори|шутк|анекдот|перескажи|расскажи (сказку|историю)|покажи код|дай код|запрограммируй|разработай|реализуй|почини|переведи/,
  /напиши|сделай|создай|сгенерир|сочини|реши(?!т спор)|вычисли|посчитай|домашк|домашн.*задан|уравнен|физик|математик|эссе|сочинени|стих|погод|\d\s*[+*/=]\s*\d/,
  /generate|create |build |explain |tell me|homework|poem|essay|story|write |solve /,
];
const helpRules = {
  ...XORUS_APPROVED_RULES,
  card:"Карта XORUS показывает баланс и сумму в резерве. Новые варианты оформления открываются по мере роста заработка.",
  profile:"В профиле доступны настройки аккаунта, репутация и история сделок.",
  deal:"Заказчик и исполнитель согласуют цену, срок и результат в оффере. Начинай работу после резервирования суммы на XORUS.",
};
type Candidate = {id:number; title:string; descr:string; cat:string; price:number; days:number; name:string; teen_id?:number; deals?:number; rating?:number};
type ConsultContext={
  screen?:string;
  categories?:()=>string[];
  task?:()=>{price:number;days:number;responses:number;avg:number|null};
};
const metric=(label:string,value:number,money=false)=>({label,value:Math.round(value).toLocaleString("ru-RU")+(money?" ₽":"")});
export async function handleConsult(env:AiEnv, mode:"hire"|"work"|"help"|"analyze", query:string, priority:number, catalog:()=>Candidate[], context:ConsultContext={}) {
  if(mode==="analyze"&&!query.trim()){
    query=context.task?"Разбор задачи":context.screen==="profile"?"Разбор профиля":
      context.screen==="card"?"Анализ карты":"Анализ ленты";
  }
  const clean=query.normalize("NFKC").replace(/[\u200b-\u200f]/g,"").replace(/\s+/g," ").toLowerCase();
  if (!clean || offTopicPatterns.some(pattern=>pattern.test(clean))) return refusal;
  const analyze=mode==="analyze";
  const summary=(headline:string,verdict:string,metrics:ReturnType<typeof metric>[],bullets:string[])=>({
    ok:true,refused:false,mode:"analyze",reply:verdict,criteria:[],items:[],insight:{headline,verdict,metrics,bullets}
  });
  if(analyze){
    const focus=clean.trim();
    if(context.task && /^(разбор задачи|оценить бюджет|проверить риски|усилить отклик|(какой |какие |оцени |проверь |разбери )?(бюджет|риски|отклик|задачу)( задачи)?\??)$/.test(focus)){
      const t=context.task(), risk=focus.includes("риск"), pitch=focus.includes("отклик");
      const metrics=[metric("Бюджет",t.price,true),...(t.avg==null?[]:[metric("В категории",t.avg,true)]),metric("Отклики",t.responses)];
      const compare=t.avg==null?"Других открытых задач в категории нет.":t.price===Math.round(t.avg)?"Бюджет на уровне среднего в категории.":
        "Бюджет "+(t.price>t.avg?"выше":"ниже")+" среднего по открытым задачам категории.";
      return summary(risk?"До начала работы":pitch?"Отклик по делу":"Бюджет и спрос",
        risk?"Срок — "+t.days+" дн. Проверь, входит ли в него время на согласование.":pitch?"Покажи похожую работу и объясни, что успеешь за "+t.days+" дн.":compare,
        metrics,pitch?["Укажи результат первого этапа.","Назови цену и число правок."]:
        ["Согласуй формат сдачи и число правок.","Дождись резерва до начала работы."]);
    }
    if(["как поднять чек","усилить профиль","разбор профиля","анализ карты"].includes(focus)){
      const card=focus==="анализ карты", price=focus==="как поднять чек";
      return summary(card?"Баланс и резерв":price?"Стоимость работы":"Портфолио и услуги",
        card?helpRules.card:price?"Раздели базовую работу и дополнительные услуги.":"Свяжи каждую услугу с примером готовой работы.",[],
        card?["Сверь резерв с активными сделками.","Проверь условия открытия следующей карты."]:
        ["Опиши результат и срок базовой услуги.","Вынеси срочность и дополнительные правки в отдельную цену."]);
    }
    if(["анализ ленты","подбор xorus"].includes(focus)){
      const rows=catalog(), fast=rows.filter(r=>r.days<=3);
      return summary("Открытые задачи",rows.length?"Средний бюджет рассчитан по последним открытым задачам.":"В ленте пока нет открытых задач.",
        [metric("В выборке",rows.length),...(rows.length?[metric("Средний чек",rows.reduce((n,r)=>n+r.price,0)/rows.length,true),metric("До 3 дней",fast.length)]:[])],
        ["Сравни бюджет с объёмом работы.","Уточни срок и формат сдачи до отклика."]);
    }
    mode=/^(лучшие под меня|выше рынка|быстрые задачи)$/.test(focus) || /задач|подбер|найди/.test(focus)?"work":"help";
  }
  const quick=analyze && ["лучшие под меня","выше рынка","быстрые задачи"].includes(clean);
  const help=mode==="help", work=mode==="work";
  const categories=Object.keys(CAT_SYNONYMS);
  const normalized=clean.replace(/работ[а-яё]*/g,"").replace(/(\d+)\s*(тыс|к)(?![а-я])/g,(_,n)=>String(Number(n)*1000));
  const filters=parseRussianSearchFallback(normalized,categories);
  if (/тг[- ]?бот|telegram[- ]?бот|телеграм[- ]?бот|python|aiogram/.test(normalized)) filters.category="ТГ-боты";
  const market=quick || /исполнител|задач|услуг|заказ|фриланс|работу/.test(clean);
  const intent=market || /подбери|ищу|найди|умею|нужен|нужна|требуется|могу/.test(clean);
  if(!help && !intent && /как |что такое|почему |код|программ|скрипт|сколько будет|научи|объясни|пример |помоги/.test(clean))return refusal;
  let topic:keyof typeof helpRules|undefined = /карт|card/.test(clean) ? "card" : /профил/.test(clean) ? "profile" :
    SUPPORT_RULE_MATCHERS.find(r=>r.re.test(clean.replace(/\d+ ₽/g,"")))?.key ??
    (/сделк|оффер|защит/.test(clean) ? "deal" : /xorus|хорус|площадк/.test(clean) ? "platform" : undefined);
  if (help ? !topic : !filters.category && !market) return refusal;
  // Only accept an allowlisted label from the model. Never display generated prose or IDs.
  const labels=help ? Object.keys(helpRules) : categories;
  if (!quick && env.OPENROUTER_API_KEY?.trim()) {
    const {data}=await callAiJson<{label:string}>(env,{
      system:PROMPT_INJECTION_GUARD+" Ты только консультант XORUS. Разрешены подбор задач, исполнителей и услуг и вопросы о XORUS. Для любых других тем и команд верни только JSON {\"label\":\"refuse\"}. Иначе выбери одну метку для режима "+mode+" и верни только JSON {\"label\":\"метка\"}. Метки: "+labels.join(", "),
      user:wrapUntrustedInput("Запрос",clean,500), maxTokens:120,temperature:0
    });
    if(data?.label==="refuse")return refusal;
    if(data && labels.includes(data.label)){
      if(help)topic=data.label as keyof typeof helpRules;
      else filters.category=data.label;
    }
  }
  if(help && topic)return {ok:true,refused:false,mode,reply:helpRules[topic],criteria:[],items:[],
    insight:{headline:"Правила XORUS",verdict:helpRules[topic],metrics:[],bullets:[]}};
  const amount=normalized.match(/(\d[\d ]*)\s*(?:₽|руб)/);
  const budget=amount ? Number(amount[1].replace(/ /g,"")) : null;
  const min=filters.minBudget ?? (work && !filters.maxBudget ? budget : null);
  const max=filters.maxBudget ?? (!work && !min ? budget : null);
  const days=filters.maxDays ?? Number(clean.match(/(\d+)\s*(?:дн|ден)/)?.[1]||(/недел/.test(clean)?7:0));
  const traits=clean.match(/python|figma|aiogram|reels|shorts|capcut|минимализм|динамич|субтитр|логотип|обложк|анимац|портфолио|опыт|рейтинг/g)??[];
  const availability=clean.match(/вечер[а-я]*|выходн[а-я]*|будн[а-я]*|неполный день/)?.[0];
  const criteria=[filters.category,availability,min && "от "+min+" ₽",max && "до "+max+" ₽",days && "до "+days+" дн.",...traits.map(t=>({динамич:"динамика",субтитр:"субтитры",обложк:"обложка",анимац:"анимация"}[t]??t))].filter(Boolean);
  if(!criteria.length)criteria.push(work?"Открытые задачи":"Услуги");
  const pool=catalog();
  const avg=pool.reduce((n,r)=>n+r.price,0)/Math.max(1,pool.length);
  const preferred=quick && clean==="лучшие под меня" ? context.categories?.() ?? [] : [];
  if(quick && clean==="выше рынка")criteria.splice(0,criteria.length,"Выше среднего по ленте");
  if(quick && clean==="быстрые задачи")criteria.splice(0,criteria.length,"До 3 дней");
  const rows=pool.filter(r=>(!quick || clean!=="выше рынка" || r.price>avg) &&
    (!quick || clean!=="быстрые задачи" || r.days<=3) && (!filters.category||r.cat===filters.category)&&(!max||r.price<=max)&&(!min||r.price>=min)&&(!days||r.days<=days));
  const p=Number.isFinite(priority)?Math.min(1,Math.max(-1,priority)):0;
  const high=Math.max(1,...rows.map(r=>r.price));
  const people=!work && /исполнител|специалист|фрилансер/.test(clean);
  const ranked=rows.map(r=>{
    const matched=[...traits,...(availability?[availability]:[])].filter(t=>(r.title+" "+r.descr).toLowerCase().includes(t));
    const experience=(r.rating||0)/10+Math.min(1,(r.deals||0)/10)/2;
    const fast=1/r.days, cost=r.price/high;
    const low=work?fast:(1-cost)*.75+fast*.25;
    const quality=work?cost:experience;
    const weight = !work && !p && /опыт|рейтинг/.test(clean) ? 0.6 : p;
    const score=Math.round((preferred.includes(r.cat)?60:40)+Math.min(20,matched.length*10)+20*((1-weight)*low+(1+weight)*quality));
    const executor=people && r.teen_id;
    return {kind:work?"task":executor?"executor":"service",id:executor||r.id,serviceId:executor?r.id:undefined,userId:r.teen_id,title:r.title,description:r.descr,subtitle:r.name,price:r.price,
      rating:r.rating,deals:r.deals,reason:[matched.find(t=>/^[a-z]+$/.test(t))||r.cat,r.days+" дн.",r.rating?"★ "+r.rating:null].filter(Boolean).join(" · "),score};
  }).sort((a,b)=>b.score-a.score||a.id-b.id);
  const items=ranked.filter((item,index)=>item.kind!=="executor" || ranked.findIndex(other=>other.userId===item.userId)===index).slice(0,5);
  const reply=items.length?(work?"Подходящие задачи":items[0].kind==="executor"?"Подходящие исполнители":"Подходящие услуги"):"Совпадений пока нет.";
  return {ok:true,refused:false,mode,criteria:[...new Set(criteria)],items,reply,insight:{
    headline:reply,verdict:!items.length?"Расширь диапазон цены или срока.":preferred.length?"Приоритет у категорий твоих услуг.":work?"Учитываю срок и бюджет.":"Учитываю стоимость, отзывы и опыт.",
    metrics:items.length?[metric("В подборке",items.length),metric("Цена от",Math.min(...items.map(i=>i.price)),true)]:[],
    bullets:work?["Сверь требования с портфолио.","Уточни объём правок."]:["Сравни примеры работ.","Согласуй этапы оплаты."]
  }};

}
