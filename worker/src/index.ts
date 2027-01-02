import {probeStudioImages,type StudioImagesBinding} from "./studio-image";
import {studioSchema,studioRoute,publicStudio,removeStudio} from "./studio";
import {setupTotp,verifyTotp,recoverySet,recoveryHash,recoveryIndex} from "./totp";
import {inspectChatFile} from "./chat-files";
import {publicTaskAddress,publicTaskPage,publicUserPage} from "./public-task-page";
import {mailAvailable,mailChallengeAvailable,readEmail,sendMail,emailProof,type MailSettings} from "./email";
import {inspectImageUpload,inspectDeliveryAttachment} from "./media-guard";
import {DEAL_FILE_MIMES, inspectDealFile} from "./deal-files";
import {matchWord,taskFeedQuery} from "./task-feed";
import { deviceName } from "./security";
import { cardProgress, isCardSkinId, skinThreshold } from "../../shared/card-tiers";
import { resultTypes, resultLimit, unsupportedResult, deliveryHelp, isTaskDeliveryFormat } from "../../shared/delivery";
import {Live,validEndpoint} from "./live";
import {contextRisk} from "../../shared/safety";
import {badges} from "../../shared/reviews";
import { listingWarning } from "../../shared/listing";
import { check, checkTask, templateKey, rulesInfo, validRules, fold } from "./kupol";
import { TestMoneyProvider, EscrowLedger, LiveMoneyProvider, HttpError, type LedgerWriter, type PaymentEnv, type ProviderOpResult, type PaymentStatus, WITHDRAW_MIN, TASK_MIN, AUTO_ACCEPT_MS, AUTO_ACCEPT_HOURS, NO_RESPONSE_HOURS, NO_RESPONSE_MS, DEFAULT_PAYMENT_WINDOW_MIN, DEFAULT_MAX_REVISIONS, DEFAULT_REVISION_HOURS, computeSplit, type PaymentProvider } from "./payments";
import { feedback, type Reputation } from "../../shared/reviews";
import { SEED_TASKS } from "./seed-tasks";
import { getPublicAiStatus, type AiEnv } from "./ai-provider";
import { handleConsult, handleAiSmartSearch, handleAiTaskDraft, handleAiSupport, handleAiKupolCheck, handleAiArbitration, type ArbitrationContext, type ConsultFilter } from "./ai-routes";
import { RADAR_STAGES, RADAR_SITE_STATUSES, RADAR_THEMES, RADAR_ACCENTS, RADAR_FORMATS, SITE_NICHES, SITE_COVERS, PREVIEW_SEC_HEADERS, randomPreviewToken, cleanText, sanitizeHttpUrl, parseIssues, parseServices, safeJsonArray, renderRadarPreviewPage, renderInvalidPreviewPage } from "./radar-sites";
import { recordOpsEvent, getOpsHealthSummary, sanitizeForLog, type OpsEventInput } from "./monitoring";
import { buildChunkedBackup, saveChunkedBackupToKV, loadChunkedBackupFromKV, restoreChunkedBackup, BackupIntegrityError, type ChunkedBackupManifest } from "./backup-chunks";

export interface Env extends MailSettings, AiEnv, PaymentEnv {
  XORUS_PILOT?: string;
  XORUS_STUDIO?:string;
  XORUS_STUDIO_MEDIA?:string;
  STUDIO_IMAGES?: StudioImagesBinding;
  XORUS_GALLERY_LIMIT?:string;
  studioImage?:(bytes:Uint8Array,mime:string)=>Promise<{full:string;small:string}>;
  XORUS_OPERATOR_NAME?: string;
  XORUS_OPERATOR_INN?: string;
  XORUS_OPERATOR_OGRN?: string;
  XORUS_OPERATOR_ADDRESS?: string;
  XORUS_SUPPORT_EMAIL?: string;
  XORUS_OWNER_ID?: string;
  XORUS_OWNER_LOGIN?: string;
  XORUS_OWNER_PASSWORD_HASH?: string;
  ISOLATED_TEST?: string;
  XORUS_TEST_STAND?: string;
  XORUS_ALLOW_PUBLIC_REGISTRATION?: string;
  XORUS_PAY_WINDOW_MIN?: string;
  XORUS_MAX_REVISIONS?: string;
  XORUS_REVISION_HOURS?: string;
  XORUS_TASK_TTL_DAYS?: string;
  DB: DurableObjectNamespace;
  PRIV: any;                 // KV: фразы и пороги Купола (ключ kupol-rules), не в репозитории
  SEED_JSON?: string;        // секрет: тестовые аккаунты и инвайт-коды
  ALLOWED_ORIGINS?: string;
  DEMO_LOGIN?: string;        // "1" - доступ к встроенным аккаунтам
  ADMIN_KEY?: string;         // секрет: только для сброса тестовой базы
  TG_ALERTS_ENABLED?: string; // "1" - Telegram-уведомления включены
  TG_ALERT_BOT_TOKEN?: string;
  TG_ALERT_CHAT_ID?: string;
  XORUS_TG_TOKEN?: string;    // секрет: токен бота уведомлений XORUS (отдельный бот)
  XORUS_TG_USERNAME?: string; // секрет: username бота без @
  XORUS_TG_SECRET?: string;   // секрет: проверка заголовка вебхука Telegram
}
type DurableObjectNamespace = any; type DurableObjectState = any;

declare const __XORUS_PREFLIGHT__: { at:number; suites:string[]; revision:string } | undefined;
const VERSION = "1.4.1";

const DAY = 86400000;
const SESSION_TTL=7*DAY;
const snapshotSchema=13;
const addedSnapshotColumns:Record<string,readonly string[]>={
  users:["verified_email","age_verified_at"],
  parent_links:["guardian_verified_at"],
  tasks:["delivery_format","request_id","expires_at"],
  services:["paused"],
  deals:["portfolio_consent"],
  messages:["client_msg_id"]
};
const MINUTE = 60000;
// Join only the active customer's session signals. Never expose an account ID or timestamp.
const MAX_TASK_RESPONSES = 15;
const ACTIVE_RESPONSES = "(SELECT COUNT(*) FROM chats c WHERE c.task_id=t.id AND c.inquiry=0 AND c.withdrawn=0)";
const TASK_SELECT = `SELECT t.*, ${ACTIVE_RESPONSES} AS active_responses, u.name AS cust_name,
  CASE WHEN u.role IN ('customer','teen') AND u.status='active' THEN u.last_logout END AS last_logout,
  CASE WHEN u.role IN ('customer','teen') AND u.status='active' THEN (
    SELECT MAX(s.active_at) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>?
  ) END AS active_at FROM tasks t JOIN users u ON u.id=t.customer_id`;

function presence(t: { active_at?: number; last_logout?: number }) {
  const now = Date.now();
  if (t.active_at && now - t.active_at < 90_000) return { online: true };
  const last = Math.max(t.active_at || 0, t.last_logout || 0);
  if (!last) return null;
  const minutes = Math.max(0, Math.floor((now - last) / MINUTE));
  // Coarse public activity only. Older events are simply shown as offline.
  return { online: false, minutes: minutes >= 1440 ? null : minutes >= 60
    ? Math.floor(minutes / 60) * 60 : Math.floor(minutes / 5) * 5 };
}
const CATS = ["ТГ-боты", "Превью и дизайн", "Монтаж", "Игры и Discord", "Оформление", "Тексты"];

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "https://xoruswork.ru,https://www.xoruswork.ru,https://dsssssz.github.io").split(",").map(x => x.trim());
  const headers: Record<string, string> = {};
  if (origin && origin !== "null" && origin !== "*" && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return {
    ...headers,
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const SEC_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Cross-Origin-Opener-Policy": "same-origin",
};

// Only fixed contexts reach Telegram. URLs, exception messages and request data stay out.
type AlertKind = "backup_failed" | "http_5xx" | "worker_unavailable";
const edgeAlerts = new Map<string,number>();
async function sendOwnerAlert(env:Env, kind:AlertKind, db?:XorusDB) {
  try {
    if(!env.XORUS_OWNER_ID || !env.XORUS_TG_TOKEN || env.XORUS_TG_TOKEN==="0")return;
    const key="alert:"+kind, now=Date.now();
    let chatId=env.XORUS_OWNER_ID;
    if(db) {
      // Synchronous reservation before any I/O also suppresses concurrent failures.
      try {
        db.limit(key,1,5*MINUTE);
        chatId=db.one("SELECT chat_id FROM tg_links WHERE user_id=?",chatId)?.chat_id ?? chatId;
      } catch(error) {
        if(error instanceof HttpError && error.status===429)return;
        db=undefined;
      }
    }
    if(!db) {
      // The outer Worker can still report an unavailable Durable Object.
      if(now-(edgeAlerts.get(key)??0)<5*MINUTE)return;
      edgeAlerts.set(key,now);
    }
    const message = kind==="backup_failed" ? "Не создан ночной бэкап" :
      kind==="http_5xx" ? "API · необработанная ошибка 503" : "Worker · недоступен 503";
    const response=await fetch("https://api.telegram.org/bot"+env.XORUS_TG_TOKEN+"/sendMessage",{
      method:"POST",redirect:"manual",signal:AbortSignal.timeout(2500),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({chat_id:chatId,text:"XORUS · "+kind+" · "+message})
    });
    if(response.status >= 300 && response.status < 400) return;
    if(!response.ok)return;
  } catch { /* Delivery is best effort. */ }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    const sec = { ...cors, ...SEC_HEADERS };
    try {
      if (req.method === "OPTIONS") return new Response(null, { headers: sec });
      const url = new URL(req.url);
      let decodedPath: string;
      try { decodedPath = decodeURIComponent(url.pathname); }
      catch { return Response.json({ error: "Некорректный адрес запроса" }, { status: 400, headers: sec }); }
      if (/(?:^|\/)\.(?:env|git|wrangler|dev\.vars)(?:\/|\.|$)/i.test(decodedPath)) return new Response("Not Found", { status: 404, headers: sec });
      if (!url.pathname.startsWith("/api/") && !(req.method==="GET" && (/^\/(?:task|u)\/\d+$/.test(url.pathname) || /^\/preview\/[a-zA-Z0-9_-]{4,128}$/.test(url.pathname)))) return new Response("XORUS API", { status: 404, headers: sec });
      if(req.headers.get("Upgrade")?.toLowerCase()==="websocket" &&
         (url.pathname!=="/api/live" || !cors["Access-Control-Allow-Origin"]))return new Response(null,{status:403,headers:sec});
      const stub = env.DB.get(env.DB.idFromName("main"));
      const res: Response = await stub.fetch(req);
      if (res.status===101)return res;
      if (res.status===500) await sendOwnerAlert(env,"worker_unavailable");
      const ownerUnavailable=url.pathname==="/api/auth/owner-login" && res.status===503 &&
        res.headers.get("Content-Type")?.startsWith("application/json");
      if (res.status >= 500 && !ownerUnavailable && !res.headers.has("X-Xorus-Paused") && !(res.status === 502 && res.headers.get("Content-Type")?.startsWith("application/json"))) return unavailable(sec);
      const h = new Headers(res.headers);
      for (const [k, v] of Object.entries(sec)) {
        const studioResponse = /^\/(?:preview\/|api\/(?:studio-media|radar\/preview)\/)/.test(url.pathname);
        if (studioResponse && k === "Referrer-Policy" && h.get(k) === "no-referrer") continue;
        h.set(k, v as string);
      }
      if (!h.has("Content-Security-Policy")) h.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
      return new Response(res.body, { status: res.status, headers: h });
    } catch {
      await sendOwnerAlert(env,"worker_unavailable");
      return unavailable(sec);
    }
  },
};

export function overloadResponse(req:Request,env:Env) {
  return Response.json({error:"Сервер занят. Повтори запрос чуть позже."},{
    status:503,headers:{...corsHeaders(req,env),...SEC_HEADERS,"Retry-After":"2","X-Xorus-Busy":"1","Access-Control-Expose-Headers":"Retry-After, X-Xorus-Busy"}
  });
}

function unavailable(headers: Record<string, string>) {
  return Response.json({ error: "Сервис временно недоступен, попробуй позже" }, {
    status: 503, headers,
  });
}


const bad = (m: string) => new HttpError(400, m);
async function readBody(req: Request, path: string) {
  if (!["POST", "PUT", "PATCH"].includes(req.method) || !req.body) return {};
  const isDealFile = /^\/api\/deals\/\d+\/files$/.test(path) || path === "/api/me/portfolio";
  const ct = (req.headers.get("Content-Type") || "").toLowerCase();
  if (isDealFile && !ct.includes("application/json")) {
    const maxBin = 26 * 1024 * 1024;
    const tooLarge = new HttpError(413, "Файл слишком большой (максимум 25 МБ)");
    if (Number(req.headers.get("Content-Length")) > maxBin) throw tooLarge;
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBin) { void reader.cancel().catch(() => {}); throw tooLarge; }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return { _rawBytes: out };
  }
  const max = /^\/api\/radar\/companies\/\d+\/studio\/asset$/.test(path)?12*1024*1024:path==="/api/mod/finance/reconcile" ? 2*1024*1024 : isDealFile ? 36 * 1024 * 1024 : path.startsWith("/api/mod/backups/") ? 6 * 1024 * 1024 : /^\/api\/deals\/\d+\/deliver$/.test(path) ? 768 * 1024 : path === "/api/files" ? 2 * 1024 * 1024 : path === "/api/me/sync" ? 256 * 1024 : 64 * 1024;
  const tooLarge = new HttpError(413, "Слишком много данных");
  if (Number(req.headers.get("Content-Length")) > max) throw tooLarge;
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8",{ignoreBOM:path==="/api/payments/webhook"});
  let size = 0, text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => {});
      throw tooLarge;
    }
    text += decoder.decode(value, { stream: true });
  }
  if(path==="/api/payments/webhook") return text+decoder.decode();
  if (!size) return {};
  let data;
  try { data = JSON.parse(text + decoder.decode()); }
  catch { throw bad("Проверь формат данных"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw bad("Проверь формат данных");
  return sanitizeJsonTree(data, 0);
}

const MAX_JSON_DEPTH = 16;
function sanitizeJsonTree(val: unknown, depth: number): any {
  if (depth > MAX_JSON_DEPTH) throw bad("Слишком глубокая структура данных");
  if (val === null || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map((item) => sanitizeJsonTree(item, depth + 1));
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    out[k] = sanitizeJsonTree(v, depth + 1);
  }
  return out;
}

function integer(value: unknown) {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) value = Number(value);
  return typeof value === "number" && Number.isSafeInteger(value) ? value : NaN;
}

function bearer(req: Request) {
  return /^Bearer +([a-f0-9]{48})$/i.exec(req.headers.get("Authorization") || "")?.[1] || "";
}

declare const __XORUS_TEST_BUILD__: boolean;
function isolatedTest(env: Env) {
  return (typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && env.ISOLATED_TEST === "1";
}
function isAdmin(req: Request, env: Env) {
  const key = env.ADMIN_KEY;
  return isolatedTest(env) && !!key && safeEq(req.headers.get("X-Admin-Key") || "", key);
}

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8" } });

const SCHEMA = [

  "CREATE TABLE IF NOT EXISTS platform(id INTEGER PRIMARY KEY,cats TEXT,fee INTEGER,withdraw INTEGER,notice TEXT,revision INTEGER)",
  "CREATE TABLE IF NOT EXISTS blocks(owner INTEGER,peer INTEGER,chat_id INTEGER,created_at INTEGER,PRIMARY KEY(owner,peer))",
  "CREATE TABLE IF NOT EXISTS browser_keys(digest TEXT,user_id INTEGER,expires_at INTEGER,PRIMARY KEY(digest,user_id))",
  "CREATE TABLE IF NOT EXISTS reviews(deal_id INTEGER, author INTEGER, recipient INTEGER, score INTEGER CHECK(score BETWEEN 1 AND 5), note TEXT, created_at INTEGER, PRIMARY KEY(deal_id,author))",
  "CREATE INDEX IF NOT EXISTS recipient_reviews ON reviews(recipient,created_at)",
  "CREATE TABLE IF NOT EXISTS showcase(deal_id INTEGER PRIMARY KEY, teen_id INTEGER, added_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, login TEXT UNIQUE, name TEXT, role TEXT, age_band TEXT, pw_hash TEXT, pw_salt TEXT, consent INTEGER DEFAULT 0, status TEXT DEFAULT 'active', demo INTEGER DEFAULT 0, false_reports INTEGER DEFAULT 0, reports_made INTEGER DEFAULT 0, warnings INTEGER DEFAULT 0, about TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS email_challenges(id TEXT PRIMARY KEY, user_id INTEGER UNIQUE, email TEXT NOT NULL, digest TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS product_counts(day INTEGER,event TEXT,n INTEGER NOT NULL,PRIMARY KEY(day,event))",
  "CREATE TABLE IF NOT EXISTS security_events(id INTEGER PRIMARY KEY,user_id INTEGER,event TEXT,device TEXT,created_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS security_history ON security_events(user_id,created_at)",
  "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at INTEGER, expires_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY, uses_left INTEGER)",
  "CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY,teen_id INTEGER,title TEXT,descr TEXT,cat TEXT,price INTEGER,days INTEGER,active INTEGER DEFAULT 1,created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS profile_style(user_id INTEGER PRIMARY KEY,layout TEXT,badge TEXT)",
  "CREATE TABLE IF NOT EXISTS favorite_people(customer_id INTEGER,teen_id INTEGER,source_chat INTEGER,PRIMARY KEY(customer_id,teen_id))",
  "CREATE TABLE IF NOT EXISTS service_orders(id INTEGER PRIMARY KEY,customer_id INTEGER,teen_id INTEGER,service_id INTEGER,title TEXT,descr TEXT,cat TEXT,price INTEGER,days INTEGER,state TEXT DEFAULT 'pending',chat_id INTEGER,created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS reactions(message_id INTEGER,user_id INTEGER,emoji TEXT,PRIMARY KEY(message_id,user_id))",
  "CREATE TABLE IF NOT EXISTS my_reports(user_id INTEGER,case_id INTEGER,PRIMARY KEY(user_id,case_id))",
  "CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, customer_id INTEGER, title TEXT, descr TEXT, cat TEXT, price INTEGER, days INTEGER, status TEXT DEFAULT 'open', responses INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS chats(id INTEGER PRIMARY KEY, task_id INTEGER, teen_id INTEGER, customer_id INTEGER, frozen INTEGER DEFAULT 0, frozen_at INTEGER, case_id INTEGER, restricted INTEGER DEFAULT 0, created_at INTEGER, last_at INTEGER, UNIQUE(task_id, teen_id))",
  "CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, chat_id INTEGER, sender_id INTEGER, kind TEXT, body TEXT, shown TEXT, offer_id INTEGER, held INTEGER DEFAULT 0, hint INTEGER DEFAULT 0, rules TEXT, locked INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS msg_chat ON messages(chat_id, id)",
  "CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY, chat_id INTEGER, task_id INTEGER, customer_id INTEGER, teen_id INTEGER, amount INTEGER, days INTEGER, done_text TEXT, status TEXT DEFAULT 'sent', deal_id INTEGER, created_at INTEGER, decided_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS deals(id INTEGER PRIMARY KEY, offer_id INTEGER, chat_id INTEGER, task_id INTEGER, customer_id INTEGER, teen_id INTEGER, amount INTEGER, fee INTEGER, payout INTEGER, days INTEGER, done_text TEXT, stage TEXT, delivery_note TEXT, case_id INTEGER, created_at INTEGER, updated_at INTEGER, due_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS deal_events(id INTEGER PRIMARY KEY, deal_id INTEGER, actor_id INTEGER, type TEXT, note TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS deal_versions(id INTEGER PRIMARY KEY, deal_id INTEGER, version INTEGER, kind TEXT, author_id INTEGER, note TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS deal_mutual_cancels(id INTEGER PRIMARY KEY, deal_id INTEGER UNIQUE, initiator_id INTEGER, teen_amount INTEGER, customer_refund INTEGER, fee_amount INTEGER, reason TEXT, status TEXT, responded_by INTEGER, created_at INTEGER, resolved_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, user_id INTEGER, deal_id INTEGER, type TEXT, amount INTEGER, note TEXT, test INTEGER DEFAULT 1, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS signals(id INTEGER PRIMARY KEY, chat_id INTEGER, sender_id INTEGER, message_id INTEGER, severity TEXT, rules TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS spam(sender_id INTEGER, tkey TEXT, teen_id INTEGER, created_at INTEGER, PRIMARY KEY(sender_id, tkey, teen_id))",
  "CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY, level TEXT, type TEXT, status TEXT DEFAULT 'open', chat_id INTEGER, deal_id INTEGER, task_id INTEGER, teen_id INTEGER, adult_id INTEGER, reporter_id INTEGER, reason TEXT, summary TEXT, suggestion TEXT, suggestion_why TEXT, decision TEXT, decision_reason TEXT, decided_by INTEGER, decided_at INTEGER, night INTEGER DEFAULT 0, evidence TEXT, created_at INTEGER, updated_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS case_questions(id INTEGER PRIMARY KEY, case_id INTEGER, user_id INTEGER, side TEXT, qset TEXT, gentle INTEGER DEFAULT 0, answers TEXT, own_words TEXT, declined INTEGER DEFAULT 0, asked_at INTEGER, due_at INTEGER, answered_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS case_log(id INTEGER PRIMARY KEY, case_id INTEGER, actor_id INTEGER, action TEXT, detail TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS demo_logins(ip TEXT PRIMARY KEY, n INTEGER, start INTEGER)",
  "CREATE TABLE IF NOT EXISTS tg_links(user_id INTEGER PRIMARY KEY, chat_id TEXT UNIQUE, linked_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS rl(k TEXT PRIMARY KEY, n INTEGER, start INTEGER, win INTEGER)",
  "CREATE TABLE IF NOT EXISTS parent_invites(token TEXT PRIMARY KEY, teen_id INTEGER, created_at INTEGER, expires_at INTEGER, used_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS parent_links(id INTEGER PRIMARY KEY, parent_id INTEGER, teen_id INTEGER UNIQUE, consent INTEGER DEFAULT 0, consent_at INTEGER, blocked_until INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS case_shares(case_id INTEGER PRIMARY KEY, shared_by INTEGER, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS mod_totp(user_id INTEGER PRIMARY KEY,pending_secret TEXT,secret TEXT,enabled INTEGER DEFAULT 0,recovery_hashes_json TEXT DEFAULT '[]',failed_attempts INTEGER DEFAULT 0,locked_until INTEGER DEFAULT 0,enabled_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS mfa_codes(token TEXT PRIMARY KEY, user_id INTEGER, code_hash TEXT, expires_at INTEGER, attempts INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS tg_tokens(token TEXT PRIMARY KEY, user_id INTEGER, expires_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS errlog(id INTEGER PRIMARY KEY, src TEXT, msg TEXT, path TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS ops_events(id INTEGER PRIMARY KEY, level TEXT NOT NULL, category TEXT NOT NULL, event TEXT NOT NULL, message TEXT NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}', path TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_ops_events_cat_time ON ops_events(category, created_at DESC)",
  "CREATE TABLE IF NOT EXISTS pw_resets(user_id INTEGER PRIMARY KEY, code_hash TEXT, expires_at INTEGER, attempts INTEGER DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS case_evidence(id INTEGER PRIMARY KEY, case_id INTEGER, user_id INTEGER, text TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS appeals(id INTEGER PRIMARY KEY, user_id INTEGER, case_id INTEGER UNIQUE, text TEXT, status TEXT DEFAULT 'open', outcome TEXT, reduce_to TEXT, reason TEXT, decided_by INTEGER, decided_at INTEGER, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY, owner_id INTEGER, kind TEXT, ref_id INTEGER, mime TEXT, size INTEGER, w INTEGER, h INTEGER, flagged INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS file_chunks(file_id INTEGER, idx INTEGER, data BLOB, PRIMARY KEY(file_id, idx))",
  "CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER, text TEXT, link TEXT, read INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS user_sync(user_id INTEGER PRIMARY KEY, favorites TEXT DEFAULT '[]', interests TEXT DEFAULT '[]', settings TEXT DEFAULT '{}', drafts TEXT DEFAULT '{}', updated_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS task_revisions(id INTEGER PRIMARY KEY, task_id INTEGER, author_id INTEGER, changes TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS portfolio_items(id INTEGER PRIMARY KEY, user_id INTEGER, deal_id INTEGER, title TEXT, descr TEXT, file_id INTEGER, media_type TEXT, mime TEXT, voluntary INTEGER DEFAULT 1, client_consent INTEGER DEFAULT 0, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS chat_reads(chat_id INTEGER, user_id INTEGER, last_read_id INTEGER DEFAULT 0, updated_at INTEGER, PRIMARY KEY(chat_id, user_id))",
  "CREATE TABLE IF NOT EXISTS support_tickets(id INTEGER PRIMARY KEY, user_id INTEGER, deal_id INTEGER, topic TEXT, status TEXT DEFAULT 'open', case_id INTEGER, created_at INTEGER, updated_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS support_messages(id INTEGER PRIMARY KEY, ticket_id INTEGER, sender_id INTEGER, sender_role TEXT, body TEXT, created_at INTEGER)",
  // журнал только на добавление: правка и удаление запрещены на уровне базы
  "CREATE TRIGGER IF NOT EXISTS case_log_no_update BEFORE UPDATE ON case_log BEGIN SELECT RAISE(ABORT, 'case_log is append-only'); END",
  "CREATE TRIGGER IF NOT EXISTS case_log_no_delete BEFORE DELETE ON case_log BEGIN SELECT RAISE(ABORT, 'case_log is append-only'); END",
  "CREATE TRIGGER IF NOT EXISTS evidence_no_update BEFORE UPDATE ON case_evidence BEGIN SELECT RAISE(ABORT, 'case_evidence is append-only'); END",
  "CREATE TRIGGER IF NOT EXISTS evidence_no_delete BEFORE DELETE ON case_evidence BEGIN SELECT RAISE(ABORT, 'case_evidence is append-only'); END",
  "CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END",
  "CREATE TABLE IF NOT EXISTS radar_companies(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', niche TEXT NOT NULL, site_status TEXT NOT NULL DEFAULT 'Нет сайта', website_url TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', contact_name TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'saved', issues TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '', hours TEXT NOT NULL DEFAULT '', services_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_radar_companies_user ON radar_companies(user_id, updated_at DESC)",
  "CREATE TABLE IF NOT EXISTS radar_previews(id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, company_id INTEGER NOT NULL, user_id INTEGER NOT NULL, theme TEXT NOT NULL DEFAULT 'white', accent TEXT NOT NULL DEFAULT 'monochrome', format TEXT NOT NULL DEFAULT 'demo', headline TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL, revoked_at INTEGER, views INTEGER NOT NULL DEFAULT 0, last_viewed_at INTEGER, created_at INTEGER NOT NULL)",
  ...studioSchema,
  "CREATE INDEX IF NOT EXISTS idx_radar_previews_company ON radar_previews(company_id, created_at DESC)",
  "CREATE TABLE IF NOT EXISTS site_listings(id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, niche TEXT NOT NULL, city TEXT NOT NULL, price INTEGER NOT NULL, days INTEGER NOT NULL DEFAULT 7, revenue INTEGER NOT NULL DEFAULT 0, leads TEXT NOT NULL DEFAULT '', base_info TEXT NOT NULL DEFAULT '', bundle TEXT NOT NULL DEFAULT '', stack TEXT NOT NULL DEFAULT '', sources TEXT NOT NULL DEFAULT '', description TEXT NOT NULL, cover TEXT NOT NULL DEFAULT 'detailing', status TEXT NOT NULL DEFAULT 'open', booked_deal_id INTEGER, booked_by INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_site_listings_status ON site_listings(status, kind, created_at DESC)",
  "CREATE TABLE IF NOT EXISTS site_bookings(id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL, applicant_id INTEGER NOT NULL, price INTEGER NOT NULL, days INTEGER NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', deal_id INTEGER, chat_id INTEGER, created_at INTEGER NOT NULL, decided_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS idx_site_bookings_listing ON site_bookings(listing_id, status)",
  "CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END",
];

// Вопросы сторонам: одинаковые короткие варианты, плюс «своими словами»
const QSETS: Record<string, { q: string; o: string[] }[]> = {
  dispute: [
    { q: "Работа сдана?", o: ["Да, полностью", "Частично", "Нет"] },
    { q: "Были правки после сдачи?", o: ["Нет", "Да, одна-две", "Да, много"] },
    { q: "Что предлагаешь?", o: ["Доработать", "Частичная оплата", "Вернуть деньги заказчику", "Выплатить полностью"] },
  ],
  talk: [
    { q: "Что произошло?", o: ["Просили личные данные", "Звали в другой мессенджер", "Грубость или давление", "Обман с оплатой", "Всё было нормально", "Другое"] },
    { q: "Хочешь продолжать работу с этим человеком?", o: ["Да", "Нет", "Не знаю"] },
  ],
  neutral: [
    { q: "Как прошло общение с заказчиком?", o: ["Всё было нормально", "Были разногласия по работе", "Было неприятно", "Не хочу отвечать"] },
    { q: "Хочешь продолжать работу с этим человеком?", o: ["Да", "Нет", "Не знаю"] },
  ],
  gentle: [
    { q: "Хочешь рассказать, что случилось?", o: ["Писали неприятное", "Просили фото или встречу", "Угрожали или давили", "Просили никому не говорить", "Другое"] },
  ],
};
const DECISIONS: Record<string, string> = {
  close: "Закрыть без мер",
  false_report: "Закрыть: ложная жалоба",
  warn: "Предупреждение",
  restrict_pair: "Ограничить пару",
  hide_profile: "Скрыть профиль",
  ban: "Бан",
  pay_teen: "Выплатить исполнителю",
  refund: "Вернуть деньги заказчику",
  split: "Разделить 50/50",
  split_custom: "Разделение по пропорции",
  police: "Полиция и родители (по плану действий)",
  avatar_ok: "Одобрить фото профиля",
  avatar_no: "Отклонить фото профиля",
};
const hasHeldMoney = (deal: any) => ["held", "delivered", "dispute"].includes(deal?.stage);
const FINANCIAL_DECISIONS = ["pay_teen", "refund", "split", "split_custom"];
const APPEALABLE = ["ban", "hide_profile", "police", "warn", ...FINANCIAL_DECISIONS];
const SEV: Record<string, number> = { ban: 3, police: 3, hide_profile: 2, warn: 1 };
const OUTCOMES: Record<string, string> = { uphold: "Решение оставлено в силе", lift: "Мера снята", reduce: "Мера смягчена", adjust: "Финансовое решение изменено" };
const REPORT_CRITICAL = ["Неподходящий контент (18+)", "Угрозы или шантаж", "Просят фото или встречу"];

const SITE = "https://xoruswork.ru/";

function telegramTarget(link: string) {
  if (link==="mod/dashboard") return SITE+"#/mod/dashboard";
  const routes = new Map([
    ["chat", "chats"], ["deal", "deal"], ["task", "task"],
    ["support", "support"], ["mod", "mod/case"], ["appeal", "mod/appeals"],
  ]);
  const match = /^(\w+):(\d+)$/.exec(link);
  if (match) {
    const route = routes.get(match[1]);
    if (route) return SITE + "#/" + route + "/" + match[2];
    if (match[1] === "sites") return SITE + "#/sites";
  }
  if (["profile", "services", "parent", "appeal"].includes(link)) return SITE + "#/" + link;
  return SITE;
}

const CYR_PH: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sh", ъ: "", ь: "", ы: "y", э: "e", ю: "yu", я: "ya" };
const CYR_SHAPE: Record<string, string> = { ...CYR_PH, а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x" };
const SYM: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "|": "i" };
const collapse = (x: string) => x.replace(/(.)\1+/g, "$1");
function nickForms(s: string, keepSep = false) {
  const low = s.toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g, "");
  const mk = (map: Record<string, string>) => low.replace(/[а-яё0-9@$!|]/g, (ch) => (map[ch] ?? SYM[ch] ?? ch)).replace(keepSep ? /[^a-z ]/g : /[^a-z]/g, keepSep ? " " : "");
  const LATCYR: Record<string, string> = { a: "а", e: "е", o: "о", p: "р", c: "с", x: "х", y: "у", k: "к", m: "м", t: "т", b: "в", h: "н" };
  const mixed = low.replace(/[a-z]/g, (ch) => LATCYR[ch] ?? ch);
  return [mk(CYR_PH), mk(CYR_SHAPE), mixed.replace(/[а-яё0-9@$!|]/g, (ch) => (CYR_PH[ch] ?? SYM[ch] ?? ch)).replace(keepSep ? /[^a-z ]/g : /[^a-z]/g, "")];
}
const RESERVED = ["moderator", "moder", "admin", "administrator", "root", "system", "sysadmin", "owner", "superuser", "support", "xorus", "official", "ofits", "staff", "kupol", "podderzh", "horus"].map(collapse);
const MAX_PW_LEN = 128;
const stripUnsafeUnicode = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
const hasUnsafeHtmlInName = (s: string) => /<\s*\/?\s*(?:script|iframe|svg|img|object|embed|style|link|meta|form)\b|javascript\s*:|on(?:error|load|click|mouseover|focus)\s*=/i.test(s);
/** Служебные слова в нике: любой регистр, пробелы и знаки внутри, цифры и кириллица вместо латиницы. Возвращает найденное слово или null */
export function reservedNick(s: string): string | null {
  for (const f of nickForms(s)) { const c = collapse(f); for (const w of RESERVED) if (c.includes(w)) return w; }
  // «mod» - отдельным словом (mod, mod_77, m0d), чтобы не ловить «model» и «Модест»
  const toks = s.toLowerCase().split(/[^a-zа-яё0-9@$!|]+/).filter(Boolean);
  for (const t of toks) for (const f of nickForms(t)) if (f === "mod") return "mod";
  for (const t of s.toLowerCase().split(/[^a-zа-яё@$!|]+/).filter(Boolean)) for (const f of nickForms(t)) if (f === "mod") return "mod";
  return null;
}
function nextBackupAt() { const now = Date.now(); const d = new Date(now); d.setUTCHours(0, 0, 0, 0); let t = d.getTime(); if (t <= now) t += 86400000; return t; } // 00:00 UTC = 03:00 МСК
const NO_RESPONSE_AFTER = NO_RESPONSE_MS; // «Заказчик не отвечает» - через 48 часов после сдачи работы
const AUTO_ACCEPT_AFTER = AUTO_ACCEPT_MS; // Автоприёмка через 72 часа при молчании заказчика
async function sha256hex(t: string) { const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))); return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join(""); }
function code6() { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1000000).padStart(6, "0"); }
function safeEq(a: string, b: string) {
  const encoder = new TextEncoder();
  const expected = encoder.encode(b);
  const input = encoder.encode(a);
  const padded = new Uint8Array(expected.length);
  padded.set(input.subarray(0, expected.length));
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean };
  return subtle.timingSafeEqual(padded, expected) && input.length === expected.length;
}

/** Проверяет, что это JPEG, и вырезает метаданные (EXIF с GPS, XMP, комментарии). Возвращает чистые байты и размер */
export function jpegClean(src: Uint8Array): { bytes: Uint8Array; w: number; h: number } | null {
  if (src[0] !== 0xff || src[1] !== 0xd8 || src[2] !== 0xff) return null;
  let i = 2, w = 0, h = 0, scans = 0;
  const keep: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  while (i < src.length) {
    if (src[i] !== 0xff || keep.length > 4096) return null;
    let mk = src[i + 1]; while (mk === 0xff) { i++; mk = src[i + 1]; }
    if (mk === 0xd9) { if (!scans) return null; keep.push(new Uint8Array([0xff, 0xd9])); break; }
    if (mk >= 0xd0 && mk <= 0xd7 || mk === 0x01) { keep.push(src.subarray(i, i + 2)); i += 2; continue; }
    const len = (src[i + 2] << 8) | src[i + 3]; if (len < 2 || i + 2 + len > src.length) return null;
    const seg = src.subarray(i, i + 2 + len);
    if ((mk >= 0xc0 && mk <= 0xcf) && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) { if (len < 11 || w || h) return null; h = (src[i + 5] << 8) | src[i + 6]; w = (src[i + 7] << 8) | src[i + 8]; }
    const drop = (mk >= 0xe1 && mk <= 0xef && mk !== 0xee) || mk === 0xfe; // APP1–APP15 (кроме Adobe APP14), комментарии
    if (!drop) keep.push(seg);
    i += 2 + len;
    if (mk === 0xda) {
      if (!w || !h || len < 8) return null;
      scans++;
      const start = i;
      // Пропускаем экранированные байты и маркеры перезапуска до следующего сегмента.
      while (i < src.length) {
        if (src[i] !== 0xff) { i++; continue; }
        const next = src[i + 1];
        if (next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
        i += 2;
      }
      if (i === start) return null;
      keep.push(src.subarray(start, i));
    }
  }
  if (!scans || i >= src.length || w * h > 16000000) return null;
  const total = keep.reduce((a, x) => a + x.length, 0); const bytes = new Uint8Array(total); let o = 0; for (const x of keep) { bytes.set(x, o); o += x.length; }
  return { bytes, w, h };
}

function mskHour(t: number) { return new Date(t + 3 * 3600000).getUTCHours(); }
function mskDow(t: number) { return new Date(t + 3 * 3600000).getUTCDay(); }
/** Смена модератора по умолчанию: будни 17–21, выходные 12–20 (Москва). Вне смены - «ночное» дело */
// настоящая ночь по Москве: 22:00–06:59 (метка «пришло ночью»); остальное время вне смены - «пришло вне смены»
function nightHours(t: number) { const h = mskHour(t); return h >= 22 || h < 7; }
function offShift(t: number) { const h = mskHour(t); const d = mskDow(t); const we = d === 0 || d === 6; return we ? h < 12 || h >= 20 : h < 17 || h >= 21; }

async function derivePw(pw: string, iterations: number, saltB64?: string) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
  return { hash: b64(new Uint8Array(bits)), salt: b64(salt) };
}
// Both formats use a literal UTF-8 salt. sha256$salt$hex hashes salt + ":" + password.
async function verifyOwnerPassword(password:string,stored:string){
  const [scheme,salt,hex,...extra]=stored.split("$");
  if(!salt || extra.length || !/^[\da-f]{64}$/i.test(hex)) return false;
  const encode=(s:string)=>new TextEncoder().encode(s);
  let bytes:Uint8Array;
  if(scheme==="pbkdf2"){
    const derived=await derivePw(password,100000,btoa(String.fromCharCode(...encode(salt))));
    bytes=Uint8Array.from(atob(derived.hash),c=>c.charCodeAt(0));
  }else if(scheme==="sha256"){
    bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",encode(salt+":"+password)));
  }else return false;
  return safeEq(Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join(""),hex.toLowerCase());
}

async function hashPw(pw: string) {
  const { hash, salt } = await derivePw(pw, 100000);
  return { hash: "pbkdf2:100000:" + hash, salt };
}
async function verifyPw(pw: string, storedHash: string, saltB64: string): Promise<boolean> {
  if (!storedHash || !saltB64) return false;
  let iterations = 20000, expected = storedHash;
  if (storedHash.startsWith("pbkdf2:")) {
    const parts = storedHash.split(":");
    iterations = Number(parts[1]);
    if (parts.length !== 3 || !Number.isSafeInteger(iterations) || iterations < 1 || iterations > 100000) return false;
    expected = parts[2];
  }
  return safeEq((await derivePw(pw, iterations, saltB64)).hash, expected);
}
function tokenStr() { const u = crypto.getRandomValues(new Uint8Array(24)); return Array.from(u, (b) => b.toString(16).padStart(2, "0")).join(""); }

export class XorusDB {
  hits = new Map<string, { n: number; until: number }>();
  nextSweep = 0;
  overflowUntil = 0;
  /** гостевые запросы: лимит только в памяти объекта, ничего не пишется в базу (на бесплатном тарифе записи в базу считаются) */
  guestHits = new Map<string, { n: number; start: number }>();
  ipOf(req: Request) {
    // для автотестов: ключ админа позволяет подставить «адрес» гостя; без ключа - только настоящий адрес от Cloudflare
    if (isAdmin(req, this.env) && req.headers.get("X-Test-Ip")) return String(req.headers.get("X-Test-Ip")).slice(0, 64);
    return req.headers.get("CF-Connecting-IP") || "?";
  }
  guestLimit(req: Request, kind: string, max: number) {
    const now = Date.now(); const k = kind + ":" + this.ipOf(req); const h = this.guestHits.get(k);
    if (!h || now - h.start >= 60000) {
      if (this.guestHits.size > 4000) { for (const [kk, v] of this.guestHits) if (now - v.start >= 60000) this.guestHits.delete(kk); if (this.guestHits.size > 4000) this.guestHits.clear(); }
      this.guestHits.set(k, { n: 1, start: now }); return;
    }
    if (h.n >= max) throw new HttpError(429, "Слишком часто. Подожди минуту и попробуй снова.");
    h.n++;
  }
  /** простой лимит частоты в памяти объекта: kind + кто, max за окно */
  burst(key: string, max: number, windowMs: number) {
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [k, h] of this.hits) if (now >= h.until) this.hits.delete(k);
      this.nextSweep = now + 60000;
    }
    const hit = this.hits.get(key);
    if (hit && now < hit.until) {
      if (hit.n >= max) throw new HttpError(429, "Слишком часто. Подожди немного и попробуй снова.");
      hit.n++;
    } else if (!hit && (this.hits.size >= 10000 || (now < this.overflowUntil && this.one("SELECT 1 FROM rl WHERE k=? AND start + win > ?", key, now)))) {
      // Keep overflow keys in SQL for their full window even after a sweep frees space.
      if (this.hits.size >= 10000) this.overflowUntil = Math.max(this.overflowUntil, now + windowMs);
      this.limit(key, max, windowMs);
    } else {
      this.hits.set(key, { n: 1, until: now + windowMs });
    }
  }
  /** лимит частоты в SQLite объекта (переживает перезапуск): фиксированное окно на ключ */
  limit(key: string, max: number, windowMs: number) {
    const now = Date.now(); const row = this.one("SELECT n, start, win FROM rl WHERE k=?", key);
    if (!row || now - row.start >= windowMs) { this.run("INSERT INTO rl(k,n,start,win) VALUES(?,1,?,?) ON CONFLICT(k) DO UPDATE SET n=1,start=excluded.start,win=excluded.win", key, now, windowMs); }
    else { if (row.n >= max) throw new HttpError(429, "Слишком часто. Подожди немного и попробуй снова."); this.run("UPDATE rl SET n=n+1 WHERE k=?", key); }
  }
  sql: any; storage: any; env: Env; rules = ""; rulesAt = 0; pay: PaymentProvider; escrow: EscrowLedger; ready: Promise<void>;
  live:Live;
  rulesFresh=false;
  private studioBindingReady = false;
  get studioMediaReady() { return !!this.env.studioImage || this.studioBindingReady; }
  constructor(private readonly state: DurableObjectState, env: Env) {
    this.storage = state.storage; this.sql = state.storage.sql; this.env = env;
    this.live=new Live(state,this.sql);
    const ledger: LedgerWriter = {
      add: (u,d,t,a,n) => this.ledgerAdd(u,d,t,a,n)
    };
    this.pay = new TestMoneyProvider(ledger,u=>this.balance(u));
    this.escrow = new EscrowLedger(ledger);
    this.ready = state.blockConcurrencyWhile(async () => {
      if (typeof this.storage.getCurrentBookmark === "function" &&
          this.one("SELECT 1 FROM sqlite_master WHERE name='schema_v12'") &&
          !this.one("SELECT 1 FROM sqlite_master WHERE name='schema_v22'") &&
          !await this.metaGet("pre-studio-checkpoint")) {
        try {
          const bookmark = await this.storage.getCurrentBookmark();
          await this.metaPut("pre-studio-checkpoint", { bookmark, createdAt: Date.now() });
        } catch { console.warn("XORUS: studio checkpoint unavailable"); }
      }
      this.initSchema();
      await this.seed();
      await this.scheduleAlarm();
    });
  }

  private mediaProbe?: Promise<void>;
  private nextMediaProbeAt = 0;
  private checkStudioMedia() {
    const images = this.env.STUDIO_IMAGES;
    if (this.env.XORUS_STUDIO !== "1" || this.env.XORUS_STUDIO_MEDIA === "0" ||
        !images || this.studioBindingReady || this.mediaProbe || Date.now() < this.nextMediaProbeAt) return;
    this.nextMediaProbeAt = Date.now() + 3600000;
    this.mediaProbe = (async () => {
      const key = "studio-image-probe:" + VERSION;
      const previous = await this.metaGet(key);
      if (previous?.ok) {
        this.studioBindingReady = true;
        return;
      }
      if (previous && Date.now() - previous.at < 3600000) return;
      // Record the attempt before calling the external binding. A failed transform
      // cannot block object construction or cause a retry loop after a cold start.
      await this.metaPut(key, { ok: false, at: Date.now() });
      try {
        await probeStudioImages(images);
        await this.metaPut(key, { ok: true, at: Date.now() });
        this.studioBindingReady = true;
      } catch { console.warn("XORUS: studio image probe failed"); }
    })().catch(() => { console.warn("XORUS: studio image status unavailable"); })
      .finally(() => { this.mediaProbe = undefined; });
    this.state.waitUntil?.(this.mediaProbe);
  }

  // Bump the marker name whenever SCHEMA or migrate() changes.
  private ensureUploadKey() {
    if (!this.one("SELECT 1 FROM pragma_table_info('files') WHERE name='upload_key'"))
      this.sql.exec("ALTER TABLE files ADD COLUMN upload_key TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS deal_upload_key ON files(owner_id,ref_id,upload_key) WHERE upload_key IS NOT NULL");
  }
  // Match the keys used by service cards, conversations and deal history.
  private ensureHistoryIndexes() {
    this.sql.exec("CREATE INDEX IF NOT EXISTS artist_history ON deals(teen_id,stage,customer_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS deals_by_chat ON deals(chat_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS offers_by_chat ON offers(chat_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS events_by_deal ON deal_events(deal_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS versions_by_deal ON deal_versions(deal_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS visible_turns ON messages(chat_id,id,sender_id,created_at) WHERE deleted=0 AND held=0");
    this.sql.exec("CREATE INDEX IF NOT EXISTS attachment_history ON files(ref_id,kind)");
  }
  initSchema() {
    // Сохраняем отметки предыдущих версий для отката.
    if (this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_v12'") &&
        this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_v17'") &&
        this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_v19'") &&
        this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_v22'")) {
      // Do not replay historical migrations, which also clean up legacy data.
      this.tx(() => {
        this.ensureUploadKey();
        this.ensureHistoryIndexes();
      });
      return;
    }
    this.tx(() => {
      for (const stmt of SCHEMA) this.sql.exec(stmt);
      this.migrate();
      this.ensureHistoryIndexes();
      this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v11(version INTEGER)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v12(version INTEGER)");
    });
  }
  nextAlarm(now:number,backupAt:number) {
    const next=this.one(`SELECT min(coalesce(d.delivered_at,
      (SELECT max(e.created_at) FROM deal_events e WHERE e.deal_id=d.id AND e.type='delivered'),d.updated_at)) AS at
      FROM deals d WHERE d.stage='delivered' AND d.case_id IS NULL`)?.at;
    const payment=this.one("SELECT min(pay_due_at) at FROM deals WHERE stage='accepted' AND pay_due_at>0 AND NOT EXISTS(SELECT 1 FROM payment_ops WHERE deal_id=deals.id AND kind='hold' AND status='pending')")?.at;
    return Math.min(backupAt, payment==null ? Infinity : Math.max(now+1,payment),
      next==null ? Infinity : Math.max(now+MINUTE,next+AUTO_ACCEPT_AFTER));
  }

  async scheduleAlarm() {
    const current=await this.storage.getAlarm();
    const scheduled=this.nextAlarm(Date.now(),nextBackupAt());
    if(current==null || current>scheduled) await this.storage.setAlarm(scheduled);
  }

  // Some per-job failures are intentionally caught so that the other jobs still run.
  alarmJobErrors = 0;
  async alarm() {
    const began=Date.now();
    const day=Math.floor(began/DAY);
    const lastBackup=await this.storage.get("last-backup-day");
    let lastDay=lastBackup;
    // After 03:00 Moscow time, write at most one scheduled snapshot per day.
    const doBackup=lastBackup!==day;

    try {
      for (const deal of this.q("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.stage='delivered' AND d.case_id IS NULL")) {
        try { this.autoAcceptIfDue(deal); }
        catch (e) { this.alarmJobErrors++; console.log("auto-accept failed", deal.id, String(e)); }
      }
      for (const deal of this.q("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.stage='accepted' AND d.pay_due_at>0 AND d.pay_due_at<=?", Date.now())) {
        try { this.expireUnpaidIfDue(deal); }
        catch (e) { this.alarmJobErrors++; console.log("expire-unpaid failed", deal.id, String(e)); }
      }
    } catch (e) { this.alarmJobErrors++; console.log("delivery scan failed", String(e)); }
    if(doBackup)try {
      const {manifest} = await this.exportChunkedBackup();
      this.recordOps({ level: "info", category: "backup", event: "scheduled_backup_ok", message: "Плановый снимок создан", meta: { key: manifest.backupId, bytes: manifest.totalBytes } });
      await this.storage.put("last-backup-day",day);
      lastDay=day;
    } catch (e) {
      this.alarmJobErrors++;
      console.log("backup failed", sanitizeForLog(e));
      await sendOwnerAlert(this.env,"backup_failed",this);
      this.recordOps({ level: "error", category: "backup", event: "scheduled_backup_failed", message: String(e) });
    }
    const now = Date.now();
    const backupAt=doBackup && lastDay!==day ? now+3600000 : nextBackupAt();
    await this.storage.setAlarm(this.nextAlarm(now,backupAt));
    this.run("DELETE FROM browser_keys WHERE expires_at<=?",now);
    this.run("DELETE FROM sessions WHERE expires_at<=?",now);
    this.run("DELETE FROM security_events WHERE created_at<?",now-30*DAY);
    this.run("DELETE FROM email_challenges WHERE expires_at<=?",now);
    this.run("DELETE FROM tg_auth WHERE expires_at<=?",now);
    this.run("DELETE FROM product_counts WHERE day<?",Math.floor(now/DAY)-90);
    this.sql.exec("DELETE FROM rl WHERE rowid IN (SELECT rowid FROM rl WHERE start + win <= ? LIMIT 500)", now);
    this.sql.exec("DELETE FROM demo_logins WHERE rowid IN (SELECT rowid FROM demo_logins WHERE start <= ? LIMIT 100)", now - 3600000);
  }
  memMeta = new Map<string, any>();
  async metaGet(key: string) {
    if (typeof this.storage?.get === "function") return await this.storage.get(key);
    return this.memMeta.get(key);
  }
  async metaPut(key: string, value: any) {
    if (typeof this.storage?.put === "function") return await this.storage.put(key, value);
    this.memMeta.set(key, value);
  }
  recordOps(input: OpsEventInput) {
    recordOpsEvent(this, input);
  }
  freezeLegacyPreviews(){
    this.sql.exec("UPDATE radar_previews SET public_name=COALESCE((SELECT name FROM radar_companies c WHERE c.user_id=radar_previews.user_id AND c.id=radar_previews.company_id),'') WHERE public_name IS NULL");
  }

  backupTables() {
    const skip = new Set(["mod_totp","product_counts","email_challenges","security_events","browser_keys","sessions","mfa_codes","rl","tg_auth","tg_tokens","demo_logins","pw_resets","errlog","ops_events"]);
    return this.q("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .map(row=>String(row.name)).filter(name=>/^[a-z_]+$/.test(name) && !name.startsWith("sqlite_") && !name.startsWith("_cf_") && !skip.has(name));
  }

  attachmentsComplete() {
    return !this.one(`SELECT 1 FROM files f LEFT JOIN
      (SELECT file_id, SUM(length(data)) bytes, MIN(idx) first, MAX(idx) last, COUNT(*) n FROM file_chunks GROUP BY file_id) c ON c.file_id=f.id
      WHERE f.size IS NULL OR f.size<=0 OR COALESCE(c.bytes,0)<>f.size OR c.first<>0 OR c.last<>c.n-1 LIMIT 1`);
  }

  async backup(): Promise<{ key: string; bytes: number; withFiles: boolean }> {
    const now = Date.now(), ttl = 8 * DAY / 1000;
    const key = "backup-" + new Date(now + 3 * 3600000).toISOString().slice(0, 10);
    const prefix = "snapshot-" + tokenStr();
    const encoder = new TextEncoder();
    const maxPart = 4 * 1024 * 1024;
    const maxSnapshot = 48 * 1024 * 1024;
    const parts: {table:string; body:string}[] = [];
    let bytes = 0;
    // Read a consistent snapshot before any asynchronous writes to KV.
    this.tx(() => {
      if (!this.attachmentsComplete()) throw new Error("Снимок отменён: в базе не хватает вложений");
      for (const table of this.backupTables()) {
        let batch: string[] = [], size = 2;
        const flush = () => {
          parts.push({table,body:"[" + batch.join(",") + "]"});
          bytes += size;
          if (bytes > maxSnapshot) throw new Error("Снимок слишком большой для KV. Используй резервную копию Durable Objects");
          batch = []; size = 2;
        };
        let rowid: number | null = null;
        for (;;) {
          const from = "SELECT rowid AS snapshot_id,* FROM " + table;
          const rows: any[] = rowid === null ? this.q(from + " ORDER BY rowid LIMIT 20")
            : this.q(from + " WHERE rowid>? ORDER BY rowid LIMIT 20",rowid);
          if (!rows.length) break;
          for (const row of rows) {
            rowid = row.snapshot_id;
            delete row.snapshot_id;
            if (table === "file_chunks") {
              const data = new Uint8Array(row.data);
              let binary = "";
              for (let i=0;i<data.length;i+=8192) binary += String.fromCharCode(...data.subarray(i,i+8192));
              row.data = btoa(binary);
            }
            const encoded = JSON.stringify(row);
            const length = encoder.encode(encoded).length + 1;
            if (length > maxPart - 2) throw new Error("Запись превышает лимит части снимка");
            if (size + length > maxPart) flush();
            batch.push(encoded);
            size += length;
          }
        }
        flush();
      }
    });
    const chunks: {table:string; key:string; hash:string}[] = [];
    for (const [index,part] of parts.entries()) {
      const partKey = prefix + "-" + index;
      await this.env.PRIV.put(partKey,part.body,{expirationTtl:ttl+3600});
      chunks.push({table:part.table,key:partKey,hash:await sha256hex(part.body)});
    }
    // A failed copy leaves the previous manifest usable.
    await this.env.PRIV.put(key,JSON.stringify({v:2,schema:snapshotSchema,at:now,withFiles:true,chunks}),{
      expirationTtl:ttl, metadata:{at:now,bytes,withFiles:true}
    });
    return {key,bytes,withFiles:true};
  }

  async restore(key: string) {
    if ((typeof __XORUS_TEST_BUILD__ !== "undefined" && !__XORUS_TEST_BUILD__) || this.env.ISOLATED_TEST !== "1") throw new HttpError(403,"Восстановление сначала выполняется в отдельной среде");
    if (!/^backup-\d{4}-\d{2}-\d{2}$/.test(key)) throw bad("Некорректный ключ бэкапа");
    const raw = await this.env.PRIV.get(key);
    if (!raw) throw new HttpError(404,"Бэкап не найден");
    const manifest = JSON.parse(raw);
    if (manifest.v !== 2 || manifest.withFiles !== true || !Array.isArray(manifest.chunks)
      || manifest.chunks.length > 200) throw bad("Нужен полный снимок актуального формата");
    const legacy = manifest.schema === undefined || manifest.schema === 10;
    if (!legacy && manifest.schema!==11 && manifest.schema!==12 && manifest.schema !== snapshotSchema) throw bad("Неподдерживаемая версия схемы снимка");
    const tables = new Set(this.backupTables());
    const parts: {table:string; rows:Record<string,unknown>[]}[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    for (const part of manifest.chunks) {
      if (!part || !tables.has(part.table) || !/^snapshot-[a-f0-9]{48}-\d+$/.test(part.key)
        || seen.has(part.key) || !/^[a-f0-9]{64}$/.test(part.hash)) throw bad("Оглавление снимка повреждено");
      const data = await this.env.PRIV.get(part.key);
      if (typeof data !== "string" || await sha256hex(data) !== part.hash) throw bad("Снимок неполный или повреждён");
      bytes += new TextEncoder().encode(data).length;
      if (bytes > 48 * 1024 * 1024) throw bad("Снимок слишком большой");
      const rows = JSON.parse(data);
      if (!Array.isArray(rows) || rows.some(row=>!row || typeof row!=="object" || Array.isArray(row))) throw bad("Снимок повреждён");
      parts.push({table:part.table,rows});
      seen.add(part.key);
    }
    if ((legacy||manifest.schema<13) && !parts.some(p=>p.table.startsWith("studio_"))) {
      for(const table of tables)if(table.startsWith("studio_"))tables.delete(table);
    }
    if ((legacy||manifest.schema===11) && !parts.some(p=>p.table==="payment_ops" || p.table==="payment_webhooks")) {
      tables.delete("payment_ops");
      tables.delete("payment_webhooks");
    }
    if (new Set(parts.map(part=>part.table)).size !== tables.size) throw bad("В снимке не хватает таблиц");
    const rows = this.tx(() => {
      // Replace the database atomically. Schema markers are recreated, not imported.
      for (const row of this.q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")) {
        const name = String(row.name);
        if (!/^[a-z_0-9]+$/.test(name)) throw bad("Неизвестная таблица");
        if(name!=="mod_totp") this.sql.exec("DROP TABLE " + name); // Keep local factors and consumed codes across restores.
      }
      for (const stmt of SCHEMA) this.sql.exec(stmt);
      this.migrate();
      this.sql.exec("CREATE TABLE schema_v11(version INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v12(version INTEGER)");
      let count = 0;
      for (const part of parts) {
        const allowed = new Set(this.q("PRAGMA table_info(" + part.table + ")").map(c=>c.name));
        for (const saved of part.rows) {
          const cols = Object.keys(saved);
          const missing = [...allowed].filter(column=>!Object.hasOwn(saved,column));
          const legacyColumns=Object.hasOwn(addedSnapshotColumns,part.table) ? addedSnapshotColumns[part.table] : [];
          const optional=legacy ? [...legacyColumns] : [];
          if((legacy||manifest.schema<13) && part.table==="radar_previews")optional.push("public_name");
          if(part.table==="files")optional.push("upload_key");
          if(part.table==="platform")optional.push("new_deals_paused");
          if(["platform","offers","deals"].includes(part.table))optional.push("terms_version");
          if (part.table==="users" && !cols.some(c=>c==="tg_user_id" || c.startsWith("cloud_pw_")))
            optional.push("tg_user_id","cloud_pw_hash","cloud_pw_salt","cloud_pw_hint");
          if (missing.some(column=>!optional.includes(column)) || cols.some(key=>!allowed.has(key) || !/^[a-z_0-9]+$/.test(key)))
            throw bad("Колонки снимка не совпадают со схемой");
          const values = cols.map(key => {
            const value = saved[key];
            if (part.table === "file_chunks" && key === "data") {
              if (typeof value !== "string") throw bad("Повреждено вложение");
              return Uint8Array.from(atob(value), c=>c.charCodeAt(0)).buffer;
            }
            return value;
          });
          this.sql.exec("INSERT INTO " + part.table + "(" + cols.join(",") + ") VALUES(" + cols.map(()=>"?").join(",") + ")",...values);
          count++;
        }
      }
      this.freezeLegacyPreviews();
      this.run("DELETE FROM consult_profiles");
      if (!this.attachmentsComplete()) throw bad("Размер вложений не совпадает. Восстановление отменено");
      return count;
    });
    await this.scheduleAlarm();
    this.hits.clear();
    this.recordOps({ level: "info", category: "backup", event: "legacy_restore_ok", message: "Восстановлен снимок " + key, meta: { key, rows } });
    return {ok:true,key,rows,withFiles:true};
  }

  recreateSchema() {
    for (const row of this.q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")) {
      const name = String(row.name);
      if (!/^[a-z_0-9]+$/.test(name)) throw bad("Неизвестная таблица");
      if(name!=="mod_totp") this.sql.exec("DROP TABLE " + name); // Keep local factors and consumed codes across restores.
    }
    for (const stmt of SCHEMA) this.sql.exec(stmt);
    this.migrate();
    this.sql.exec("CREATE TABLE schema_v11(version INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v12(version INTEGER)");
  }

  async exportChunkedBackup(chunkSizeBytes?: number): Promise<{ manifest: ChunkedBackupManifest }> {
    try {
      const bundle = await buildChunkedBackup(this, { schemaVersion: snapshotSchema, chunkSizeBytes });
      const savedManifest = await saveChunkedBackupToKV(this.env.PRIV, bundle);
      const attachmentChunksCount = savedManifest.chunks.filter((c) => c.kind === "attachment").length;
      await this.metaPut("backup-status", {
        at: savedManifest.createdAt,
        ok: true,
        bytes: savedManifest.totalBytes,
        dbBytes: savedManifest.dbBytes,
        attachmentBytes: savedManifest.attachmentBytes,
        chunksCount: savedManifest.chunks.length,
        attachmentChunksCount,
        attachmentCount: savedManifest.attachmentCount,
        mode: "chunked-v3",
        backupId: savedManifest.backupId,
      });
      this.recordOps({
        level: "info",
        category: "backup",
        event: "chunked_backup_ok",
        message: `Чанковый бэкап ${savedManifest.backupId} создан (${savedManifest.chunks.length} чанков, ${savedManifest.totalBytes} Б)`,
        meta: {
          backupId: savedManifest.backupId,
          totalBytes: savedManifest.totalBytes,
          dbBytes: savedManifest.dbBytes,
          attachmentBytes: savedManifest.attachmentBytes,
          chunksCount: savedManifest.chunks.length,
          attachmentCount: savedManifest.attachmentCount,
        },
      });
      return { manifest: savedManifest };
    } catch (e: any) {
      await this.metaPut("backup-status", { at: Date.now(), ok: false, mode: "chunked-v3" }).catch(() => {});
      this.recordOps({
        level: "error",
        category: "backup",
        event: "chunked_backup_failed",
        message: String(e?.message || e || "Ошибка чанкового бэкапа"),
      });
      throw e;
    }
  }

  async restoreChunked(input: { backupId?: string; manifest?: ChunkedBackupManifest; chunks?: Record<string, string> }) {
    if ((typeof __XORUS_TEST_BUILD__ !== "undefined" && !__XORUS_TEST_BUILD__) || this.env.ISOLATED_TEST !== "1") {
      throw new HttpError(403, "Восстановление сначала выполняется в отдельной изолированной среде");
    }
    let bundle: { manifest: ChunkedBackupManifest; chunks: Record<string, string> } | null = null;
    if (input.manifest && input.chunks) {
      bundle = { manifest: input.manifest, chunks: input.chunks };
    } else if (input.backupId) {
      bundle = await loadChunkedBackupFromKV(this.env.PRIV, String(input.backupId));
      if (!bundle) throw new HttpError(404, "Чанковый бэкап не найден");
    } else {
      throw bad("Укажи backupId или передай manifest + chunks");
    }
    try {
      const result = await restoreChunkedBackup(this, bundle, [11,12].includes(bundle.manifest.schemaVersion) ? bundle.manifest.schemaVersion : snapshotSchema);
      await this.scheduleAlarm();
      this.hits.clear();
      this.recordOps({
        level: "info",
        category: "backup",
        event: "chunked_restore_ok",
        message: `Восстановлен чанковый бэкап ${result.backupId} (${result.restoredRows} строк, ${result.restoredFiles} файлов)`,
        meta: {
          backupId: result.backupId,
          restoredRows: result.restoredRows,
          restoredFiles: result.restoredFiles,
          verifiedChunks: result.verifiedChunks,
          totalBytes: result.totalBytes,
        },
      });
      return result;
    } catch (e: any) {
      this.recordOps({
        level: "warn",
        category: "backup",
        event: "chunked_restore_rejected",
        message: String(e?.message || e || "Восстановление отклонено"),
      });
      if (e instanceof BackupIntegrityError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }
  /** Новые колонки в уже существующих таблицах (ALTER - не UPDATE, журналы только на добавление не страдают) */
  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS payment_ops(
      id INTEGER PRIMARY KEY, idempotency_key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, deal_id INTEGER,
      user_id INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL, fee INTEGER NOT NULL DEFAULT 0,
      terms_version INTEGER NOT NULL DEFAULT 1, provider_ref TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
      error_code TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS payment_ref ON payment_ops(provider_ref)");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS payment_kind_ref ON payment_ops(kind,provider_ref) WHERE provider_ref<>''");
    this.sql.exec("CREATE INDEX IF NOT EXISTS payment_deal ON payment_ops(deal_id,kind)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS payment_status ON payment_ops(status)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS payment_webhooks(event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL,
      provider_ref TEXT NOT NULL DEFAULT '', payload_hash TEXT NOT NULL, processed_at INTEGER NOT NULL)`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v21(version INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v20(version INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v19(version INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS consult_profiles(user_id INTEGER PRIMARY KEY, query TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v16(version INTEGER)");
    const add = (t: string, c: string, def: string) => { if (!this.one("SELECT 1 AS x FROM pragma_table_info('" + t + "') WHERE name=?", c)) { this.sql.exec("ALTER TABLE " + t + " ADD COLUMN " + c + " " + def); return true; } return false; };
    add("radar_previews","public_name","TEXT");
    this.freezeLegacyPreviews();
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v22(version INTEGER)");
    this.sql.exec("DELETE FROM consult_profiles");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v17(version INTEGER)");
    add("platform","new_deals_paused","INTEGER NOT NULL DEFAULT 0");
    add("platform","terms_version","INTEGER NOT NULL DEFAULT 1");
    add("offers","terms_version","INTEGER DEFAULT 1");
    add("deals","terms_version","INTEGER DEFAULT 1");
    add("cases","quarantine_user","INTEGER");
    add("cases","quarantine_until","INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS case_quarantine ON cases(quarantine_user,status,quarantine_until)");
    add("users","cover","TEXT DEFAULT 'none'");
    add("offers","fee_percent","INTEGER DEFAULT 5");
    add("users","verified_email","TEXT");
    add("users","age_verified_at","INTEGER");
    add("parent_links","guardian_verified_at","INTEGER");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS account_email ON users(verified_email) WHERE verified_email IS NOT NULL");
    add("users","tg_user_id","TEXT");
    add("users","cloud_pw_hash","TEXT");
    add("users","cloud_pw_salt","TEXT");
    add("users","cloud_pw_hint","TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS tg_identity ON users(tg_user_id) WHERE tg_user_id IS NOT NULL");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tg_auth(token TEXT PRIMARY KEY, step TEXT, expires_at INTEGER,
      attempts INTEGER DEFAULT 0, digest TEXT, tg_user_id TEXT, chat_id TEXT, tg_username TEXT, tg_first_name TEXT, user_id INTEGER)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS tg_expiry ON tg_auth(expires_at)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v15(version INTEGER)");
    add("users","locked_until","INTEGER DEFAULT 0");
    add("sessions","device","TEXT");
    add("sessions","revoke_id","TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS session_revoke ON sessions(revoke_id)");
    add("sessions","seen_at","INTEGER");
    add("sessions","mod_verified","INTEGER DEFAULT 0");
    add("sessions","confirmed","INTEGER DEFAULT 0");
    add("sessions","live_id","TEXT");
    add("sessions","push_url","TEXT");
    add("parent_links","no_orders","INTEGER DEFAULT 0");
    add("parent_links","no_photos","INTEGER DEFAULT 0");
    add("cases","review_chat","INTEGER");
    add("cases","review_snapshot","TEXT");
    this.sql.exec("CREATE INDEX IF NOT EXISTS signal_patterns ON signals(sender_id,created_at)");
    add("signals","case_id","INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS signals_case ON signals(case_id)");
    // Match historical signals to their own review, never to a later review in the same chat.
    this.sql.exec(`UPDATE signals AS s SET case_id=(SELECT id FROM cases c WHERE c.chat_id=s.chat_id
      AND c.created_at<=s.created_at AND (c.decided_at IS NULL OR c.decided_at>=s.created_at)
      ORDER BY id DESC LIMIT 1) WHERE case_id IS NULL`);
    add("case_shares","parent_id","INTEGER");
    add("case_shares","snapshot","TEXT");
    // Legacy grants only cover visible evidence that predates the original grant.
    this.sql.exec(`UPDATE case_shares AS s SET
      parent_id=(SELECT p.parent_id FROM parent_links p JOIN cases c ON c.teen_id=p.teen_id WHERE c.id=s.case_id AND p.created_at<=s.created_at),
      snapshot=(SELECT json_group_array(m.id) FROM messages m JOIN cases c ON c.chat_id=m.chat_id
                WHERE c.id=s.case_id AND m.created_at<s.created_at AND m.locked=1 AND m.held=0 AND m.deleted=0 AND m.kind IN ('text','image'))
      WHERE snapshot IS NULL`);
    add("tasks","delivery_format","TEXT");
    add("tasks","request_id","TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS task_request_id ON tasks(customer_id,request_id) WHERE request_id IS NOT NULL");
    add("tasks","private_teen","INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS task_open_catalog ON tasks(status,private_teen,created_at,id)");
    add("chats","bid_price","INTEGER"); add("chats","bid_days","INTEGER");
    add("messages","reply_id","INTEGER");
    add("users", "last_logout", "INTEGER");
    add("sessions", "active_at", "INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS session_activity ON sessions(user_id,active_at)");
    add("users", "verified_by", "INTEGER");
    add("users", "card_skin", "TEXT");
    this.sql.exec("CREATE INDEX IF NOT EXISTS real_release_by_user ON ledger(user_id,deal_id) WHERE type='release' AND test=0 AND amount>0");
    add("chats", "inquiry", "INTEGER DEFAULT 0");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v18(version INTEGER)");
    add("users","mod_role","TEXT");
    add("support_tickets","guest_contact","TEXT");
    if (add("chats","first_response_at","INTEGER")) {
      this.sql.exec(`UPDATE chats SET first_response_at=(
        SELECT MIN(created_at) FROM messages WHERE chat_id=chats.id AND kind='system' AND body LIKE 'Отклик на задачу «%')
        WHERE inquiry=0`);
    }
    this.sql.exec("CREATE INDEX IF NOT EXISTS pilot_ledger ON ledger(deal_id,test,type)");
    add("users", "demo", "INTEGER DEFAULT 0"); add("users", "avatar_id", "INTEGER"); add("case_evidence", "file_id", "INTEGER");
    if (add("sessions", "mfa", "INTEGER DEFAULT 1")) this.sql.exec("UPDATE sessions SET mfa=0 WHERE user_id IN (SELECT id FROM users WHERE role='moderator')"); add("users", "tg_ever", "INTEGER DEFAULT 0"); add("users", "parent_contact", "TEXT"); add("deals", "delivered_at", "INTEGER");
    add("files", "astatus", "TEXT"); add("cases", "target", "TEXT"); add("cases", "file_id", "INTEGER"); add("users", "terms_at", "INTEGER"); add("users", "deleted_at", "INTEGER"); add("email_challenges", "purpose", "TEXT DEFAULT 'verify'");
    add("deals", "pay_due_at", "INTEGER");
    this.sql.exec("CREATE INDEX IF NOT EXISTS unpaid_due ON deals(pay_due_at) WHERE stage='accepted' AND pay_due_at>0");
    add("deals", "delivery_version", "INTEGER DEFAULT 0");
    add("deals", "revision_count", "INTEGER DEFAULT 0");
    add("deals", "revision_due_at", "INTEGER");
    add("deals", "last_revision_note", "TEXT");
    add("files", "file_role", "TEXT");
    add("files", "file_version", "INTEGER DEFAULT 0");
    add("files", "orig_name", "TEXT");
    this.ensureUploadKey();
    add("chats", "withdrawn", "INTEGER DEFAULT 0");
    add("chats","response_plan","TEXT");
    add("chats","response_experience","TEXT");
    add("chats","response_status","TEXT DEFAULT 'new'");
    add("chats","response_sample","TEXT");
    add("chats","response_question","TEXT");
    add("chats","terms_json","TEXT");
    add("deals","terms_json","TEXT");
    this.sql.exec("CREATE INDEX IF NOT EXISTS response_count ON chats(task_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS chat_customer ON chats(customer_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS customer_history ON deals(customer_id,stage,teen_id)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS chat_turns ON messages(chat_id,id)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v13(version INTEGER)");
    for (const table of ["chats","deals"]) {
      this.sql.exec(`UPDATE ${table} SET terms_json=json_remove(json_set(terms_json,
        '$.scope',json_extract(terms_json,'$.result'),'$.price',json_extract(terms_json,'$.amount')),
        '$.result','$.amount') WHERE terms_json IS NOT NULL AND json_type(terms_json,'$.scope') IS NULL
        AND json_type(terms_json,'$.result')='text'`);
    }
    this.sql.exec("CREATE TABLE IF NOT EXISTS schema_v14(version INTEGER)");
    add("cases", "split_teen_amount", "INTEGER");
    add("cases", "split_customer_refund", "INTEGER");
    add("cases", "split_fee", "INTEGER");
    add("appeals", "kind", "TEXT DEFAULT 'sanction'");
    add("appeals", "new_decision", "TEXT");
    add("appeals", "new_teen_amount", "INTEGER");
    add("appeals", "new_customer_refund", "INTEGER");
    add("appeals", "new_fee", "INTEGER");
    add("tasks", "expires_at", "INTEGER");
    add("services", "paused", "INTEGER DEFAULT 0");
    add("deals", "portfolio_consent", "INTEGER DEFAULT 0");
    add("messages", "client_msg_id", "TEXT");
    this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS msg_client_id ON messages(chat_id,sender_id,client_msg_id) WHERE client_msg_id IS NOT NULL");
    this.sql.exec("CREATE INDEX IF NOT EXISTS task_rev_task ON task_revisions(task_id,created_at)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS portfolio_user ON portfolio_items(user_id,created_at)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS support_user ON support_tickets(user_id,updated_at)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS support_msg_ticket ON support_messages(ticket_id,created_at)");
  }
  q(sql: string, ...b: unknown[]): any[] { return this.sql.exec(sql, ...b).toArray(); }
  one(sql: string, ...b: unknown[]): any { return this.q(sql, ...b)[0] ?? null; }
  run(sql: string, ...b: unknown[]): number { this.sql.exec(sql, ...b); return Number(this.one("SELECT last_insert_rowid() AS id").id); }
  tx<T>(fn: () => T): T { return this.storage.transactionSync(fn); }

  ledgerAdd(user: number, deal: number | null, type: string, amount: number, note: string, test=this.paymentMode()==="test") {
    // Switching environments must never convert an old test hold into withdrawable money.
    if (deal && (type==="escrow_out" || type==="appeal_adjust")) {
      this.gateway();
      const funding=this.one("SELECT test FROM ledger WHERE deal_id=? AND type='escrow_in' LIMIT 1",deal);
      if (funding && !!funding.test!==test) throw new HttpError(409,"Режим оплаты сделки изменился");
    }
    this.run("INSERT INTO ledger(user_id,deal_id,type,amount,note,created_at,test) VALUES(?,?,?,?,?,?,?)", user, deal, type, amount, note, Date.now(), Number(test));
    if (type === "release" && user > 0) this.notifyParent(user, "Выплата за сделку: " + amount + " ₽");
  }
  cardEarnings(userId: number) {
    // Paid and split settlements each have one final performer release.
    // Group by deal so a duplicate release can't advance the level twice.
    return Number(this.one(`
      SELECT COALESCE(SUM(credited),0) AS total FROM (
        SELECT MAX(l.amount) AS credited
        FROM ledger l JOIN deals d ON d.id=l.deal_id AND d.teen_id=l.user_id
        WHERE l.user_id=? AND l.type='release' AND l.test=0 AND l.amount>0
          AND d.stage IN ('paid','split')
        GROUP BY l.deal_id
      )
    `, userId).total);
  }

  balance(user: number) { return Number(this.one("SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE user_id=? AND test=?", user,Number(this.paymentMode()==="test")).s); }

  async seed() {
    let cfg: any = null;
    try { cfg = JSON.parse(this.env.SEED_JSON || "null"); } catch { cfg = null; }
    if (!cfg) return;
    if (this.one("SELECT 1 FROM users LIMIT 1")) {
      for (const u of cfg.users || []) this.sql.exec("UPDATE users SET demo=1 WHERE login=? AND demo IS NOT 1", u.login);
      // Однократная замена демо-ленты: старые демо-задачи скрываются (обратимо), реальные данные не трогаются.
      if (!(await this.storage.get("seed-tasks-v2"))) {
        this.tx(() => {
          const demo = this.q("SELECT id,name FROM users WHERE demo=1 AND role='customer' AND status='active' ORDER BY id");
          if (!demo.length) return;
          const byName: Record<string, number> = {};
          for (const u of demo) byName[u.name] = u.id;
          this.run("UPDATE tasks SET status='hidden' WHERE status='open' AND customer_id IN (SELECT id FROM users WHERE demo=1)");
          const now = Date.now();
          SEED_TASKS.forEach((t, i) => {
            const cust = byName[t.cust] ?? demo[i % demo.length].id;
            this.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,responses,created_at) VALUES(?,?,?,?,?,?,?,?)", cust, t.title, t.desc, t.cat, t.price, t.days, 0, now - (t.ago || 0) * 60000);
          });
        });
        await this.storage.put("seed-tasks-v2", Date.now());
      }
      // Демо-задачи не должны висеть на «школьных» демо-заказчиках.
      if (!(await this.storage.get("seed-tasks-v3"))) {
        this.tx(() => {
          const ok = this.q("SELECT id FROM users WHERE demo=1 AND role='customer' AND status='active' AND name NOT LIKE '%Школ%' ORDER BY id");
          if (!ok.length) return;
          const bad = this.q("SELECT t.id FROM tasks t JOIN users u ON u.id=t.customer_id WHERE u.demo=1 AND u.name LIKE '%Школ%' AND t.status='open' AND t.responses=0 AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.task_id=t.id) ORDER BY t.id");
          bad.forEach((t, i) => this.run("UPDATE tasks SET customer_id=? WHERE id=?", ok[i % ok.length].id, t.id));
        });
        await this.storage.put("seed-tasks-v3", Date.now());
      }
      return;
    }
    const hashes: Awaited<ReturnType<typeof hashPw>>[] = [];
    for (const u of cfg.users || []) hashes.push(await hashPw(u.password));
    this.tx(() => {
      if (this.one("SELECT 1 FROM users LIMIT 1")) return;
      const now = Date.now();
      for (const inv of cfg.invites || []) this.run("INSERT OR IGNORE INTO invites(code,uses_left) VALUES(?,?)", inv.code, inv.uses ?? 50);
      const ids: Record<string, number> = {};
      for (const [i, u] of (cfg.users || []).entries()) {
        const h = hashes[i];
        ids[u.key] = this.run("INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,about,created_at,demo) VALUES(?,?,?,?,?,?,?,?,?,1)", u.login, u.name, u.role, u.age || null, h.hash, h.salt, u.role === "teen" ? 1 : 0, u.about || null, now);
      }
      for (const u of cfg.users || []) if (u.role === "parent" && u.child) { const t = (cfg.users as any[]).find((x) => x.login === u.child); if (t && ids[t.key]) { this.run("INSERT OR IGNORE INTO parent_links(parent_id,teen_id,consent,consent_at,created_at) VALUES(?,?,1,?,?)", ids[u.key], ids[t.key], now, now); this.run("UPDATE users SET consent=1 WHERE id=? AND consent IS NOT 1", ids[t.key]); } }
      const byName: Record<string, number> = {};
      for (const u of cfg.users || []) byName[u.name] = ids[u.key];
      for (const t of SEED_TASKS) {
        const cust = byName[t.cust]; if (!cust) continue;
        this.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,responses,created_at) VALUES(?,?,?,?,?,?,?,?)", cust, t.title, t.desc, t.cat, t.price, t.days, 0, now - (t.ago || 0) * 60000);
      }
    });
  }

  async fetch(req: Request): Promise<Response> {
    try {
      await this.ready;
      if(req.headers.get("Upgrade")?.toLowerCase()==="websocket")return this.live.upgrade(req);
      if (Date.now() - this.rulesAt > (this.rules?60000:5000)) {
        const next=await this.env.PRIV.get("kupol-rules").catch(()=>null);
        this.rulesFresh=validRules(next);
        if(this.rulesFresh)this.rules=next;
        this.rulesAt=Date.now();
      }
      const url = new URL(req.url);
      const body = await readBody(req, url.pathname);
      if(req.method==="POST" && url.pathname==="/api/payments/webhook") return json(await this.paymentWebhook(req,typeof body==="string"?body:""));
      const out = await this.route(req, url, body as any);
      if(req.method==="POST" && this.live.supported()){
        try{this.liveChanges(url.pathname.slice(4),body,out);}catch{} // Delivery must never change a committed response.
      }
      return out instanceof Response ? out : json(out);
    } catch (e: any) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      const safePath = new URL(req.url).pathname.replace(/(\/(?:parent\/invite|preview|studio-media)\/).*/, "$1…").slice(0, 120);
      const safeErr = sanitizeForLog(e?.stack || e, 800);
      try { this.run("INSERT INTO errlog(src,msg,path,created_at) VALUES('api',?,?,?)", safeErr, safePath, Date.now()); this.run("DELETE FROM errlog WHERE id < (SELECT MAX(id) - 500 FROM errlog)"); } catch {}
      this.recordOps({ level: "error", category: "api_error", event: "unhandled_5xx", message: safeErr, path: safePath, meta: { method: req.method } });
      await sendOwnerAlert(this.env,"http_5xx",this);
      return unavailable(corsHeaders(req, this.env));
    }
  }

  // Only short-lived, single-use tickets cross the WebSocket handshake.
  webSocketMessage(ws:WebSocket){ws.close(1008,"read only");}
  webSocketClose(ws:WebSocket){try{ws.close(1000);}catch{}}
  webSocketError(ws:WebSocket){try{ws.close(1011);}catch{}}

  platform(){
    const row=this.one("SELECT * FROM platform WHERE id=1");
    return row?{cats:JSON.parse(row.cats) as string[],fee:row.fee as number,withdraw:0,
      terms_version:row.terms_version ?? 1,new_deals_paused:!!row.new_deals_paused,notice:String(row.notice),revision:row.revision as number}:{cats:CATS,fee:5,withdraw:0,notice:"",revision:0,terms_version:1,new_deals_paused:false};
  }
  economy(terms?: {confirmedAt?: number; revisions?: number} | null){
    const pl = this.platform();
    const payWinRaw = Number(this.env.XORUS_PAY_WINDOW_MIN);
    const paymentWindowMinutes = Number.isFinite(payWinRaw) && payWinRaw > 0 ? payWinRaw : DEFAULT_PAYMENT_WINDOW_MIN;
    const maxRevRaw = Number(this.env.XORUS_MAX_REVISIONS);
    const platformLimit = Number.isFinite(maxRevRaw) && maxRevRaw >= 0 ? Math.floor(maxRevRaw) : DEFAULT_MAX_REVISIONS;
    // A confirmed offer may include fewer revisions, including none.
    const agreed = terms?.revisions;
    const maxRevisions = terms?.confirmedAt && typeof agreed === "number" && Number.isInteger(agreed) && agreed >= 0
      ? Math.min(platformLimit, agreed) : platformLimit;
    const revHrsRaw = Number(this.env.XORUS_REVISION_HOURS);
    const revisionHours = Number.isFinite(revHrsRaw) && revHrsRaw > 0 ? revHrsRaw : DEFAULT_REVISION_HOURS;
    return {
      feePercent: pl.fee,
      withdrawPercent: pl.withdraw,
      withdrawMin: WITHDRAW_MIN,
      taskMin: TASK_MIN,
      autoAcceptHours: AUTO_ACCEPT_HOURS,
      noResponseHours: NO_RESPONSE_HOURS,
      paymentWindowMinutes,
      maxRevisions,
      revisionHours,
    };
  }
  restrictedUntil(uid:number){
    return this.one("SELECT MAX(quarantine_until) until_at FROM cases WHERE (adult_id=? OR teen_id=?) AND quarantine_user=? AND status='open' AND quarantine_until>?",uid,uid,uid,Date.now())?.until_at||0;
  }
  block(customer:number,teen:number){
    return this.one("SELECT 1 FROM blocks WHERE (owner=? AND peer=?) OR (owner=? AND peer=?)",customer,teen,teen,customer);
  }
  peerId(me:any,c:any){return me.id===c.teen_id?c.customer_id:c.teen_id;}
  liveChanges(path:string,b:any,out:any){
    const chat=path.match(/^\/chats\/(\d+)\//);
    const ref=path.match(/^\/(offers|deals|messages)\/(\d+)\//);
    let id=chat?+chat[1]:path==="/files"&&b.kind==="chat"?integer(b.refId):
      path==="/reports"?integer(b.chatId):out?.chatId;
    if(ref)id=this.one("SELECT chat_id FROM "+ref[1]+" WHERE id=?",+ref[2])?.chat_id;
    if(!id&&out?.case?.chatId)id=out.case.chatId;
    if(!id||out?.privateHelp||out?.kupol==="held")return;
    const c=this.one("SELECT customer_id,teen_id FROM chats WHERE id=?",id);
    if(!c)return;
    for(const uid of [c.customer_id,c.teen_id])this.live.emit(uid);
  }
  modRole(user:any) {
    if (user.role!=="moderator") return null;
    if (this.env.XORUS_OWNER_ID===String(user.id) || user.mod_role==="owner") return "owner";
    return user.mod_role==="support" ? "support" : "arbiter";
  }

  pilotMetrics() {
    const demo=this.env.DEMO_LOGIN==="1";
    const times=this.one(`WITH firsts AS (
      SELECT (MIN(COALESCE(c.first_response_at,c.created_at))-t.created_at)/60000.0 AS minutes
      FROM tasks t JOIN chats c ON c.task_id=t.id
      JOIN users client ON client.id=t.customer_id JOIN users teen ON teen.id=c.teen_id
      WHERE t.private_teen IS NULL AND c.inquiry=0 AND c.customer_id=t.customer_id
      ${demo?"":"AND client.demo=0 AND teen.demo=0"}
      GROUP BY t.id HAVING minutes>=0
    ), ranked AS (
      SELECT minutes, ROW_NUMBER() OVER (ORDER BY minutes) AS pos, COUNT(*) OVER () AS n FROM firsts
    ) SELECT AVG(minutes) AS mean, AVG(CASE WHEN pos BETWEEN (n+1)/2 AND (n+2)/2 THEN minutes END) AS median FROM ranked`);
    const deals=this.one(`WITH clients AS (
      SELECT d.customer_id, COUNT(*) AS closed, SUM(d.stage='paid') AS completed, SUM(d.stage='refunded') AS refunds
      FROM deals d JOIN tasks t ON t.id=d.task_id AND t.customer_id=d.customer_id
      JOIN users client ON client.id=d.customer_id JOIN users teen ON teen.id=d.teen_id
      WHERE d.stage IN ('paid','refunded','split','cancelled_after_pay')
      ${demo?"":`AND client.demo=0 AND teen.demo=0 AND EXISTS(
        SELECT 1 FROM ledger l WHERE l.deal_id=d.id AND l.test=0 AND l.type IN ('hold','release','refund'))`}
      GROUP BY d.customer_id
    ) SELECT TOTAL(closed) AS n, TOTAL(completed) AS completed, TOTAL(refunds) AS refunds,
      TOTAL(completed>0) AS clients, TOTAL(completed>=2) AS returning_clients, TOTAL(MAX(0,completed-1)) AS repeats FROM clients`);
    const complaints=this.one(`SELECT COUNT(*) AS n FROM cases c WHERE type IN ('report','task_report')
      ${demo?"":`AND NOT EXISTS(SELECT 1 FROM users u WHERE u.demo=1 AND u.id IN
        (c.reporter_id,c.adult_id,c.teen_id,(SELECT customer_id FROM tasks WHERE id=c.task_id)))`}`).n;
    const pct=(n:number,total:number)=>total ? Math.round(1000*n/total)/10 : 0;
    const rounded=(n:number|null,unit=1)=>n==null ? null : Math.round(n/unit*100)/100;
    return {
      avg_first_response_min:rounded(times.mean), median_first_response_min:rounded(times.median),
      avg_first_response_hours:rounded(times.mean,60), median_first_response_hours:rounded(times.median,60),
      total_deals:deals.n, completed_deals:deals.completed, completion_rate_pct:pct(deals.completed,deals.n),
      refunds_count:deals.refunds, refunds_rate_pct:pct(deals.refunds,deals.n), complaints_count:complaints,
      repeat_orders_count:deals.repeats, repeat_orders_rate_pct:pct(deals.repeats,deals.completed),
      repeat_clients_count:deals.returning_clients, repeat_clients_rate_pct:pct(deals.returning_clients,deals.clients)
    };
  }

  dashboard(me:any){
    const now=Date.now();
    const count=(query:string,...args:unknown[])=>this.one("SELECT COUNT(*) AS n FROM "+query,...args).n;
    const breakdown=this.q("SELECT type,COUNT(*) n,SUM(status='open') pending FROM cases WHERE created_at>? GROUP BY type ORDER BY n DESC",now-7*DAY);
    const owner = !!me.staff_confirmed && !!me.s_mfa && this.modRole(me)==="owner";
    const moderators=owner ? this.q("SELECT id,name,role,mod_role FROM users WHERE role='moderator' ORDER BY id")
      .map(u=>({id:u.id,name:u.name,role:this.modRole(u),locked:u.id===me.id || String(u.id)===this.env.XORUS_OWNER_ID})) : undefined;
    return {...this.totpStatus(me.id),owner,moderators,mod_role:this.modRole(me),pilot_metrics:this.pilotMetrics(),platform:this.platform(),editable:owner,
      online:this.one("SELECT COUNT(DISTINCT user_id) n FROM sessions WHERE seen_at>? AND expires_at>?",now-120000,now).n,
      daily:this.one("SELECT COUNT(DISTINCT user_id) n FROM sessions WHERE seen_at>? AND expires_at>?",now-DAY,now).n,
      users:count("users WHERE status<>'deleted'"),tasks:count("tasks WHERE status='open' AND private_teen IS NULL"),
      messages:count("messages WHERE kind='text' AND created_at>?",now-DAY),
      deals:count("deals WHERE stage='paid' AND updated_at>?",now-DAY),
      open:count("cases WHERE status='open'"),critical:count("cases WHERE status='open' AND level='critical'"),
      quarantine:count("cases WHERE status='open' AND quarantine_until>?",now),
      signals:count("signals WHERE created_at>?",now-7*DAY),
      held:count("messages WHERE held=1 AND created_at>?",now-7*DAY),
      reviewed:count("cases WHERE status='decided' AND decided_at>?",now-7*DAY),
      lifted:count("appeals WHERE outcome='lift' AND decided_at>?",now-7*DAY),
      errors:count("errlog WHERE src='api' AND created_at>?",now-DAY),
      rules:validRules(this.rules),fresh:this.rulesFresh,ws:this.live.supported(),breakdown,now};
  }
  updatePlatform(me:any,b:any){
    if(this.modRole(me)!=="owner")throw new HttpError(403,"Только для владельца");
    this.requireConfirmedStaff(me);
    const old=this.platform();
    if(b.new_deals_paused!==undefined && typeof b.new_deals_paused!=="boolean")throw bad("Проверь настройку паузы");
    if(b.revision!==old.revision)throw new HttpError(409,"Настройки уже изменились. Обнови страницу.");
    b={...old,...b};
    if(!Array.isArray(b.cats)||b.cats.length<1||b.cats.length>24||b.cats.some((x:unknown)=>typeof x!=="string"||!/^[-\p{L}\d +&]{2,28}$/u.test(x)||x.trim()!==x)||
       new Set(b.cats.map((x:string)=>x.toLowerCase())).size!==b.cats.length)throw bad("Укажи от 1 до 24 разных категорий, по 2–28 символов");
    if(b.withdraw!==0) throw bad("Комиссия за вывод не предусмотрена");
    if(![b.fee,b.withdraw].every(x=>Number.isInteger(x)&&x>=0&&x<=100))throw bad("Укажи целые проценты от 0 до 100");
    if(!validRules(this.rules)||typeof b.notice!=="string"||b.notice.length>240||[b.notice,...b.cats].some(t=>t&&(listingWarning(t)||check(t,this.rules).severity)))throw bad("Проверь текст. До 240 символов, без контактов и ссылок.");
    const oldV=old.terms_version ?? 1;
    if(b.terms_version!==undefined && b.terms_version!==oldV && b.terms_version!==oldV+1)
      throw bad("Версию условий можно увеличить на один");
    const newV=b.fee!==old.fee || b.withdraw!==old.withdraw || b.terms_version===oldV+1 ? oldV+1 : oldV;
    this.tx(()=>{
      this.run("INSERT OR REPLACE INTO platform(id,cats,fee,withdraw,notice,revision,new_deals_paused,terms_version) VALUES(1,?,?,?,?,?,?,?)",JSON.stringify(b.cats),b.fee,b.withdraw,b.notice.trim(),old.revision+1,Number(b.new_deals_paused),newV);
      this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,'platform',?,?)",me.id,
        "Настройки № "+(old.revision+1)+". Новые сделки: "+(b.new_deals_paused?"на паузе":"открыты")+". Комиссии "+old.fee+"% / "+old.withdraw+"% → "+b.fee+"% / "+b.withdraw+"%."+(newV!==oldV?" Версия условий "+oldV+" → "+newV+".":"")+" Категории: "+b.cats.join(", ")+". Объявление: "+(b.notice.trim()||"снято"),Date.now());
    });
    return this.platform();
  }

  sessionId(me:any){
    let id=this.one("SELECT live_id FROM sessions WHERE token=?",me.s_token).live_id;
    if(!id){id=tokenStr();this.run("UPDATE sessions SET live_id=? WHERE token=?",id,me.s_token);}
    return id;
  }
  countProduct(event:string) {
    this.run("INSERT INTO product_counts(day,event,n) VALUES(?,?,1) ON CONFLICT(day,event) DO UPDATE SET n=n+1",Math.floor(Date.now()/DAY),event);
  }
  // Only the isolated fixture can simulate pre-pilot policies.
  get strictAccess(){ return !isolatedTest(this.env) || this.env.XORUS_PILOT==="1"; }
  get registrationOpen(){return !this.strictAccess || this.env.XORUS_ALLOW_PUBLIC_REGISTRATION==="1";}
  workEligibility(account:any) {
    const pilot=this.strictAccess;
    const underage=["under18","14-15","16-17"].includes(account.age_band);
    const parent=this.one(`SELECT l.consent,l.guardian_verified_at,l.blocked_until,l.no_orders,p.age_verified_at
      FROM parent_links l JOIN users p ON p.id=l.parent_id AND p.status='active' AND p.role='parent' WHERE l.teen_id=?`,account.id);
    const guardianVerified=!!parent?.guardian_verified_at && !!parent?.age_verified_at && !!parent?.consent;
    const ageVerified=!!account.age_verified_at && (underage||account.age_band==="18+");
    const emailVerified=!!account.verified_email;
    const orderAllowed= !pilot || (!account.demo && account.status==="active" && emailVerified && ageVerified &&
      (!underage || (guardianVerified && !parent.no_orders && parent.blocked_until<=Date.now())));
    const minorReady = !underage || (pilot ? (guardianVerified && !parent.no_orders && parent.blocked_until<=Date.now()) : !!account.consent);
    return {pilot,underage,emailVerified,ageVerified,guardianVerified,minorReady,orderAllowed:orderAllowed && minorReady,mailEnabled:!account.demo && account.role!=="moderator" && mailChallengeAvailable(this.env)};
  }
  requirePilotWork(account:any) {
    if(!account || account.status!=="active")throw new HttpError(403,"Аккаунт недоступен");
    if(!this.workEligibility(account).orderAllowed)throw new HttpError(403,"Для новых заказов подтверди почту, возраст и согласие родителя, если оно требуется.");
  }

  securityEvent(uid:number, event:string, device:string) {
    this.run("INSERT INTO security_events(user_id,event,device,created_at) VALUES(?,?,?,?)",uid,event,device,Date.now());
  }

  startSession(req:Request, uid:number, ttl:number, mfa=true) {
    const now=Date.now(), token=tokenStr(), device=deviceName(req);
    this.tx(()=>{
      this.run(`INSERT INTO sessions(token,user_id,created_at,expires_at,mfa,device,revoke_id)
        VALUES(?,?,?,?,?,?,?)`,token,uid,now,now+ttl,+mfa,device,crypto.randomUUID());
      if (mfa && !this.one("SELECT 1 FROM users WHERE id=? AND demo=1 AND role<>'moderator'",uid)) this.recordLogin(uid,device);
    });
    return token;
  }

  recordLogin(uid:number, device:string) {
    const previous=this.one("SELECT 1 FROM security_events WHERE user_id=? AND event='login' AND created_at>=?",uid,Date.now()-30*DAY);
    const known=this.one("SELECT 1 FROM security_events WHERE user_id=? AND event='login' AND device=? AND created_at>=?",uid,device,Date.now()-30*DAY);
    this.securityEvent(uid,"login",device);
    if (previous && !known) this.notify(uid,"Новый вход · "+device+". Если это не ты, заверши сеанс в центре безопасности.");
  }

  async confirmPassword(me:any, password:unknown) {
    this.limit("security-confirm:"+me.id,10,600000);
    if (me.tg_user_id && !me.pw_hash && !me.cloud_pw_hash) throw bad("Для подтверждения включи облачный пароль в профиле");
    if ((!me.pw_hash && !me.tg_user_id) || typeof password!=="string" || password.length>MAX_PW_LEN ||
        !await verifyPw(password,me.pw_hash || me.cloud_pw_hash,me.pw_hash ? me.pw_salt : me.cloud_pw_salt)) throw new HttpError(403,"Проверь текущий пароль");
    this.assertCurrentPassword(me);
  }

  auth(req: Request, need = true): any {
    const t = bearer(req);
    const s = t ? this.one("SELECT u.*, s.mfa AS s_mfa, s.confirmed AS staff_confirmed, s.token AS s_token, s.live_id AS s_live FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?", t, Date.now()) : null;
    if (s?.locked_until > Date.now()) {
      if (!need) return null;
      throw new HttpError(401,"Вход временно заморожен");
    }
    if (!s && need) throw new HttpError(401, "Войди в аккаунт");
    if (s && (s.role === "teen" || s.role==="customer")) {
      const pl = this.one("SELECT blocked_until FROM parent_links WHERE teen_id=?", s.id);
      if (pl && pl.blocked_until > Date.now()) { const path = new URL(req.url).pathname.replace(/^\/api/, ""); if (!/^\/(me|notifications|auth\/logout|tg\/status)$/.test(path)) throw new HttpError(403, "Аккаунт временно приостановлен родителем"); }
    }
    if (s && s.role === "moderator" && !s.s_mfa) {
      // модератор без подтверждения кодом: только подключить Telegram и ввести код
      const path = new URL(req.url).pathname.replace(/^\/api/, "");
      if (!/^\/(me|auth\/mfa\/(send|verify)|tg\/(status|link)|auth\/logout)$/.test(path)) throw new HttpError(403, this.totpStatus(s.id).totp_enabled?"Подтверди вход кодом 2FA":"Подтверди вход кодом из Telegram");
    }
    if (s && s.status === "banned") {
      // заблокированный может только посмотреть решение и подать апелляцию
      const path = new URL(req.url).pathname.replace(/^\/api/, "");
      if (!/^\/(me|appeals|files(\/\d+)?|auth\/logout|notifications)$/.test(path)) throw new HttpError(403, "Аккаунт заблокирован. Можно подать апелляцию в профиле");
    }
    return s;
  }
  requireConfirmedStaff(me: any) {
    if (me.role !== "moderator" || !me.s_mfa || !me.staff_confirmed)
      throw new HttpError(403,"Нужен модератор с подтверждённым входом");
  }

  assertCurrentPassword(me: any) {
    if (!this.one("SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.pw_hash=? AND u.cloud_pw_hash IS ? AND s.token=? AND s.expires_at>?", me.id, me.pw_hash, me.cloud_pw_hash, me.s_token, Date.now())) throw new HttpError(401, "Войди снова");
  }
  pub(u: any) {
    if (!u) return null;
    return { id: u.id, login: u.login, name: u.name, role: u.role, ageBand: u.age_band, consent: !!u.consent, status: u.status, avatar: u.avatar_id ?? null };
  }
  notify(user: number, text: string, link = "") { this.run("INSERT INTO notifications(user_id,text,link,created_at) VALUES(?,?,?,?)", user, text, link, Date.now()); this.tgSend(user, text, link); this.live.emit(user,true); }

  tgAccount(chat:string) {
    return this.one(`SELECT * FROM users WHERE tg_user_id=? OR id=(SELECT user_id FROM tg_links WHERE chat_id=?)`,chat,chat);
  }

  checkTgAccount(u:any) {
    if (u.role==="moderator") throw bad("Для модератора используй вход по логину и паролю");
    if (u.status==="deleted" || u.status==="banned" || u.locked_until>Date.now() || (u.demo && this.env.DEMO_LOGIN!=="1"))
      throw new HttpError(403,"Вход в этот аккаунт недоступен");
  }

  async telegramAuth(req:Request, path:string, b:any, ip:string) {
    const expired = () => bad("Срок действия истёк. Получи новый код в Telegram");
    if (!this.tgOn()) throw new HttpError(503,"Вход через Telegram временно недоступен");
    if (path==="/auth/tg/start") {
      this.limit("tgstart:"+ip,20,10*MINUTE);
      const token=tokenStr(), expiresAt=Date.now()+10*MINUTE;
      this.run("INSERT INTO tg_auth(token,step,expires_at) VALUES(?,'code',?)",token,expiresAt);
      return {token,expiresAt,url:"https://t.me/"+(this.env.XORUS_TG_USERNAME || "xoruswork_bot")+"?start=login_"+token};
    }
    const cloud=path==="/auth/tg/cloud-password";
    const key=cloud ? b.challengeId : b.token;
    if (typeof key!=="string" || !/^[a-f0-9]{48}$/.test(key)) throw expired();
    const read=()=>this.one("SELECT * FROM tg_auth WHERE token=? AND step=? AND expires_at>? AND attempts<5",key,cloud?"cloud":"code",Date.now());
    const row=read();
    if (path==="/auth/tg/status") return {ready:!!row?.digest};
    if (!row) throw expired();
    this.limit("tgverify:"+ip,60,10*MINUTE);
    if (!cloud && !row.digest) throw bad("Открой Telegram и нажми «Старт» в чате с ботом");
    let valid=false;
    let previous;
    if (cloud) {
      this.limit("tgcloud:"+row.user_id,10,10*MINUTE);
      previous=this.tgAccount(row.chat_id);
      if (!previous?.cloud_pw_hash || previous.id!==row.user_id) throw expired();
      valid=typeof b.password==="string" && b.password.length<=128 && await verifyPw(b.password,previous.cloud_pw_hash,previous.cloud_pw_salt);
    } else if (typeof b.code==="string" && /^\d{6}$/.test(b.code)) {
      valid=safeEq(row.digest,await emailProof(this.env.XORUS_TG_TOKEN!,key,b.code));
    }
    if (!read()) throw expired();
    if (!valid) {
      this.run("UPDATE tg_auth SET attempts=attempts+1 WHERE token=?",key);
      if (!read()) throw expired();
      throw bad(cloud?"Неверный облачный пароль":"Неверный код");
    }
    const u=this.tgAccount(row.chat_id);
    if ((u?.id??null)!==row.user_id || (cloud && u.cloud_pw_hash!==previous.cloud_pw_hash)) throw expired();
    this.run("DELETE FROM tg_auth WHERE token=?",key);
    if (u) this.checkTgAccount(u);
    if (!u || (!cloud && u.cloud_pw_hash)) {
      const next=tokenStr();
      this.run(`INSERT INTO tg_auth(token,step,expires_at,tg_user_id,chat_id,user_id) VALUES(?,?,?,?,?,?)`,
        next,u?"cloud":"join",Date.now()+(u?5:10)*MINUTE,row.tg_user_id,row.chat_id,u?.id??null);
      return u ? {needCloudPassword:true,challengeId:next,hint:u.cloud_pw_hint||""}
        : {needOnboarding:true,onboardingToken:next,suggestedName:row.tg_first_name};
    }
    return {token:this.startSession(req,u.id,SESSION_TTL),user:this.pub(u)};
  }

  tgOn() { return !!(this.env.XORUS_TG_TOKEN && this.env.XORUS_TG_TOKEN!=="0" && this.env.XORUS_TG_SECRET); }
  tgRaw(chatId: string, text: string, button?: { text: string } & ({ url: string } | { web_app: { url: string } }), parse_mode?: "HTML"): Promise<number> {
    if (!this.tgOn()) return Promise.resolve(0);
    return fetch("https://api.telegram.org/bot" + this.env.XORUS_TG_TOKEN + "/sendMessage", { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      chat_id: chatId, text, parse_mode, disable_web_page_preview: true,
      reply_markup: button ? { inline_keyboard: [[button]] } : undefined,
    }) })
      .then((r) => (r.status >= 300 && r.status < 400 ? 0 : r.status)).catch(() => 0)
      .then(status => {
        if (status !== 200) console.warn("Telegram sendMessage failed", status);
        return status;
      });
  }
  tgSend(user: number, text: string, link = "") {
    if (!this.tgOn()) return;
    const l = this.one("SELECT chat_id FROM tg_links WHERE user_id=?", user); if (!l) return;
    const delivery=this.tgRaw(l.chat_id, "XORUS · " + text, {
      text: "Открыть в XORUS", url: telegramTarget(link),
    }).then((st) => {
      if (st === 403 && this.one("DELETE FROM tg_links WHERE user_id=? AND chat_id=? RETURNING user_id", user, l.chat_id)) {
        this.run("DELETE FROM pw_resets WHERE user_id=?", user);
        this.run("DELETE FROM mfa_codes WHERE user_id=?", user);
      }
    });
    this.state.waitUntil?.(delivery);
  }
  tgMods(text: string, link = "") { if (!this.tgOn()) return 0; const ms = this.q("SELECT l.user_id FROM tg_links l JOIN users u ON u.id=l.user_id WHERE u.role='moderator'"); for (const m of ms) this.tgSend(m.user_id, text, link); return ms.length; }
  tgLast = new Map<string, number>();
  tgMsg(user: number, chat: any, title: string) {
    this.live.emit(user,true);
    if (!this.tgOn()) return; const k = user + ":" + chat.id; const now = Date.now();
    if (now - (this.tgLast.get(k) || 0) < 180000) return; this.tgLast.set(k, now);
    if (this.tgLast.size > 3000) this.tgLast.clear();
    this.tgSend(user, "Новое сообщение в чате «" + title + "»", "chat:" + chat.id);
  }
  async tgUpdate(u: any) {
    const msg = u?.message; if (!msg || msg.chat?.type !== "private" || typeof msg.text !== "string") return;
    const chatId = String(msg.chat.id); const text = msg.text.trim(); let m: RegExpMatchArray | null;
    if ((m=text.match(/^\/start(?:@\w+)?\s+login_([a-f0-9]{48})$/))) {
      if (!msg.from?.id || String(msg.from.id)!==chatId || msg.from.is_bot) return;
      const token=m[1], code=code6();
      const digest=await emailProof(this.env.XORUS_TG_TOKEN!,token,code);
      const name=stripUnsafeUnicode(String(msg.from.first_name||"")).replace(/[<>\x00-\x1f]/g,"").trim().slice(0,40);
      const issued=this.one(`UPDATE tg_auth SET digest=?,tg_user_id=?,chat_id=?,tg_username=?,tg_first_name=?,user_id=?
        WHERE token=? AND step='code' AND digest IS NULL AND expires_at>? RETURNING expires_at`,
        digest,chatId,chatId,msg.from.username||null,name,this.tgAccount(chatId)?.id??null,token,Date.now());
      if (!issued) {
        await this.tgRaw(chatId,"Ссылка для входа устарела. Вернись на сайт и нажми «Получить код в Telegram» ещё раз.");
        return;
      }
      const minutes=Math.ceil((issued.expires_at-Date.now())/MINUTE);
      await this.tgRaw(chatId,"Код для входа в XORUS: <code>"+code+"</code>\nДействует "+minutes+" мин. Никому его не сообщай.",undefined,"HTML");
      return;
    }
    if ((m = text.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{8,64})$/))) {
      const t = this.one("SELECT * FROM tg_tokens WHERE token=?", m[1]); this.run("DELETE FROM tg_tokens WHERE token=?", m[1]);
      const usr = t && t.expires_at > Date.now() ? this.one("SELECT * FROM users WHERE id=? AND status<>'banned'", t.user_id) : null;
      if (!usr) { await this.tgRaw(chatId, "Ссылка устарела. Открой профиль в XORUS и нажми «Подключить Telegram» ещё раз."); return; }
      const linked=this.tgAccount(chatId);
      if((linked && linked.id!==usr.id) || (usr.tg_user_id && usr.tg_user_id!==chatId)){
        await this.tgRaw(chatId,"Этот Telegram уже используется. Войди в прежний аккаунт XORUS или обратись в поддержку.");return;
      }
      const old=this.one("SELECT chat_id FROM tg_links WHERE user_id=?",usr.id);
      this.tx(() => {
        this.run("DELETE FROM mfa_codes WHERE user_id=? OR user_id IN (SELECT user_id FROM tg_links WHERE chat_id=?)", usr.id, chatId);
        this.run("DELETE FROM pw_resets WHERE user_id=? OR user_id IN (SELECT user_id FROM tg_links WHERE chat_id=?)", usr.id, chatId);
        this.run("DELETE FROM tg_links WHERE chat_id=? OR user_id=?", chatId, usr.id); this.run("INSERT INTO tg_links(user_id,chat_id,linked_at) VALUES(?,?,?)", usr.id, chatId, Date.now()); this.run("UPDATE users SET tg_ever=1 WHERE id=? AND tg_ever IS NOT 1", usr.id); });
      if (old && old.chat_id!==chatId) await this.tgRaw(old.chat_id,"Telegram для входа в XORUS изменён. Если это не ты, обратись в поддержку.");
      this.securityEvent(usr.id,"link","Telegram");
      await this.tgRaw(chatId, "Готово! Telegram подключён к аккаунту «" + usr.name + "». Буду писать о сообщениях, предложениях, оплате и проверках. Отключить: /stop или в профиле XORUS.");
    } else if (/^\/(?:start|help)(?:@\w+)?$/.test(text)) {
      await this.tgRaw(chatId, "Открой XORUS. Для уведомлений нажми «Подключить Telegram» в профиле. Отключить их можно командой /stop.", {
        text: "Открыть XORUS", web_app: { url: SITE },
      });
    } else if (/^\/stop(@\w+)?$/.test(text)) {
      const had = this.one("SELECT l.user_id, u.role FROM tg_links l JOIN users u ON u.id=l.user_id WHERE l.chat_id=?", chatId);
      if (had?.role === "moderator") { await this.tgRaw(chatId, "Для модератора этот чат — второй фактор входа, отключить его командой нельзя. Уведомления о делах можно просто заглушить в Telegram."); return; }
      if (had) this.run("DELETE FROM pw_resets WHERE user_id=?", had.user_id);
      this.run("DELETE FROM tg_links WHERE chat_id=?", chatId);
      await this.tgRaw(chatId, had ? "Отключено. Уведомления в Telegram больше не придут. Подключить снова можно в профиле XORUS." : "Этот чат и так не подключён.");
    } else {
      await this.tgRaw(chatId, "Это бот уведомлений XORUS. Чтобы подключить: открой профиль в XORUS и нажми «Подключить Telegram». Отключить: /stop");
    }
  }

  sys(chat: number, text: string) { const now = Date.now(); this.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,created_at) VALUES(?,?,?,?,?,?)", chat, 0, "system", text, text, now); this.run("UPDATE chats SET last_at=?1 WHERE id=?2 AND last_at IS NOT ?1", now, chat); }

  paymentMode(): "live"|"test" { return this.env.PAYMENTS_MODE==="live" ? "live" : "test"; }
  gateway() { return this.paymentMode()==="live" ? new LiveMoneyProvider(this.env).requireConfigured() : null; }

  // Called in the same synchronous transaction as the corresponding ledger changes.
  newOp(key:string, kind:"hold"|"refund"|"payout", user:number, amount:number, fee:number, deal?:any) {
    const now=Date.now(), test=this.paymentMode()==="test";
    const id=this.run(`INSERT INTO payment_ops(idempotency_key,kind,deal_id,user_id,amount,fee,terms_version,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`,key,kind,deal?.id??null,user,amount,fee,deal?.terms_version??this.platform().terms_version,test?"succeeded":"pending",now,now);
    if(test) this.run("UPDATE payment_ops SET provider_ref=? WHERE id=?","test-"+kind+"-"+id,id);
    return this.one("SELECT * FROM payment_ops WHERE id=?",id);
  }

  opResult(op:any) {
    return {ok:["succeeded","pending"].includes(op.status),pending:op.status==="pending",providerRef:op.provider_ref,paymentOpId:op.id,status:op.status};
  }

  // Both provider responses and signed callbacks converge here inside transactionSync.
  settleOp(op:any, status:PaymentStatus, ref:string, error="") {
    if(op.status!=="pending") return op.status;
    if(op.provider_ref && ref && ref!==op.provider_ref) throw new HttpError(409,"Номер операции не совпадает");
    const now=Date.now();
    this.run("UPDATE payment_ops SET status=?,provider_ref=?,error_code=?,updated_at=? WHERE id=?",status,ref||op.provider_ref,error,now,op.id);
    if(status==="pending") return status;
    const event=(type:string,note:string)=>this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)",op.deal_id,0,type,note,now);
    if(op.kind==="hold" && status==="succeeded"){
      const d=this.one("SELECT * FROM deals WHERE id=?",op.deal_id);
      if(!d || !["accepted","awaiting_pay"].includes(d.stage) || d.amount!==op.amount || d.fee!==op.fee)
        throw new HttpError(409,"Условия оплаты изменились");
      this.ledgerAdd(0,d.id,"escrow_in",d.amount+d.fee,"Деньги на удержании",false);
      this.run("UPDATE deals SET stage=?,pay_due_at=NULL,updated_at=?,due_at=? WHERE id=?",d.stage==="accepted"?"held":"in_progress",now,now+(d.days||1)*DAY,d.id);
      this.countProduct("deal_held");
      event("held","Оплата подтверждена провайдером");
      this.sys(d.chat_id,"Деньги на удержании: "+d.amount+" ₽. Можно приступать к работе.");
      this.notify(d.teen_id,"Деньги на удержании — можно начинать работу","deal:"+d.id);
    } else if(op.kind==="hold"){
      event("payment_canceled","Оплата не прошла");
    } else if(op.kind==="refund" && status==="succeeded" && op.deal_id){
      event("refund_succeeded","Провайдер подтвердил возврат "+op.amount+" ₽");
    } else if(op.kind==="payout" && status!=="succeeded"){
      this.ledgerAdd(op.user_id,null,"payout_refund",op.amount+op.fee,"Возврат отменённой выплаты",false);
      if(op.fee) this.ledgerAdd(-1,null,"withdraw_fee_refund",-op.fee,"Отмена комиссии за вывод",false);
    }
    return status;
  }

  async submitOp(op:any, request:()=>Promise<ProviderOpResult>) {
    let result:ProviderOpResult;
    try { result=await request(); }
    catch { result={status:"failed",providerRef:""}; }
    const current=this.tx(()=>{
      const row=this.one("SELECT * FROM payment_ops WHERE id=?",op.id);
      // A deal-only webhook may have committed while fetch was in flight.
      if(row.status!=="pending" && !row.provider_ref && result.providerRef){
        this.run("UPDATE payment_ops SET provider_ref=?,updated_at=? WHERE id=?",result.providerRef,Date.now(),op.id);
      } else {
        this.settleOp(row,result.status,result.providerRef,result.status==="failed"?"provider_error":"");
      }
      return this.one("SELECT * FROM payment_ops WHERE id=?",op.id);
    });
    if(current.status==="failed") throw new HttpError(502,"Ошибка платёжного провайдера");
    return this.opResult(current);
  }

  // Reserve the refund in the settlement transaction. Dispatch only after commit.
  reserveRefund(d:any, amount=d.amount+d.fee, appealId?:number) {
    const gateway=this.gateway();
    const key="refund:deal:"+d.id+(appealId?":appeal:"+appealId:"");
    if(this.one("SELECT id FROM payment_ops WHERE idempotency_key=?",key)) throw new HttpError(409,"Возврат уже оформлен");
    const op=this.newOp(key,"refund",d.customer_id,amount,0,d);
    if(!gateway){
      if(!appealId) this.pay.refund(d,amount);
      return;
    }
    const hold=this.one("SELECT provider_ref FROM payment_ops WHERE deal_id=? AND kind='hold' AND status='succeeded'",d.id);
    if(!hold?.provider_ref || hold.provider_ref.startsWith("test-hold-")) throw new HttpError(409,"Нет подтверждённой оплаты провайдера");
    if(!appealId) this.ledgerAdd(0,d.id,"escrow_out",-amount,"Возврат через провайдера");
    return ()=>this.submitOp(op,()=>gateway.createRefund({idempotencyKey:key,providerRef:hold.provider_ref,dealId:d.id,amount}));
  }

  async paymentWebhook(req:Request,raw:string) {
    const signature=req.headers.get("X-Payment-Signature")||req.headers.get("X-Signature");
    if(!await new LiveMoneyProvider(this.env).verifyWebhookSignature(raw,signature)){
      this.recordOps({level:"warn",category:"payments",event:"webhook_invalid_signature",path:"/api/payments/webhook",message:"Неверная подпись вебхука"});
      throw new HttpError(401,"Неверная подпись вебхука");
    }
    let b;
    try { b=JSON.parse(raw); } catch { throw bad("Проверь формат данных"); }
    const id=b?.event_id??b?.id, type=b?.event??b?.event_type, ref=b?.provider_ref??b?.object?.id??"";
    if(typeof id!=="string" || !id.trim() || typeof type!=="string" || !type.trim() || typeof ref!=="string" ||
       id.length>256 || type.length>100 || ref.length>256) throw bad("Проверь данные вебхука");
    const hash=await sha256hex(raw);
    return this.tx(()=>{
      if(this.one("SELECT 1 FROM payment_webhooks WHERE event_id=?",id)) return {ok:true,duplicate:true};
      this.run("INSERT INTO payment_webhooks(event_id,event_type,provider_ref,payload_hash,processed_at) VALUES(?,?,?,?,?)",id,type,ref,hash,Date.now());
      const kind=type==="payment.succeeded"||type==="payment.canceled"?"hold":type==="refund.succeeded"?"refund":
        type==="payout.succeeded"||type==="payout.canceled"?"payout":null;
      let status="ignored";
      if(kind){
        let op=ref && this.one("SELECT * FROM payment_ops WHERE provider_ref=? AND kind=?",ref,kind);
        if(!op && kind!=="payout" && Number.isSafeInteger(b.deal_id)){
          // A deal alone cannot distinguish multiple attempts or an appeal.
          const rows=this.q("SELECT * FROM payment_ops WHERE deal_id=? AND kind=? LIMIT 2",b.deal_id,kind);
          if(rows.length===1 && (!ref || !rows[0].provider_ref)) op=rows[0];
        }
        // Roll back the receipt so an early callback can be retried after the API response.
        if(!op) throw new HttpError(409,"Операция не найдена");
        if(b.deal_id!=null && b.deal_id!==op.deal_id || b.amount!=null && b.amount!==op.amount)
          throw bad("Данные операции не совпадают");
        const canceled=type.endsWith(".canceled");
        const reason=b.error_code??b.cancellation_reason;
        status=this.settleOp(op,canceled?"canceled":"succeeded",ref,canceled?(typeof reason==="string"?reason.slice(0,100):"canceled"):"");
      }
      return {ok:true,duplicate:false,event_type:type,status};
    });
  }

  async ownerLogin(req:Request,b:{login?:string,password?:string,totpCode?:string}) {
    const login=this.env.XORUS_OWNER_LOGIN?.trim(), hash=this.env.XORUS_OWNER_PASSWORD_HASH?.trim();
    const demo=this.env.DEMO_LOGIN==="1" && !(login && hash);
    if(!demo && (!login || !hash)) throw new HttpError(503,"Вход владельца не настроен на сервере");
    this.limit("owner-login:"+this.ipOf(req),5,15*MINUTE);
    const validLogin=safeEq(b.login??"",demo?"owner":login!);
    const validPassword=demo?safeEq(b.password??"","xorus-owner-demo"):await verifyOwnerPassword(b.password??"",hash!);
    if(!validLogin || !validPassword) throw new HttpError(401,"Неверный логин или пароль");

    const id=Number(this.env.XORUS_OWNER_ID);
    let owner=(id && this.one("SELECT * FROM users WHERE id=?",id)) ||
      this.one("SELECT * FROM users WHERE role='moderator' ORDER BY CASE WHEN mod_role='owner' THEN 0 ELSE 1 END,id LIMIT 1");
    if(!owner){
      const uid=this.run("INSERT INTO users(login,name,role,mod_role,status,demo,created_at) VALUES(?,'Владелец XORUS','moderator','owner','active',0,?)","owner-"+crypto.randomUUID(),Date.now());
      owner=this.one("SELECT * FROM users WHERE id=?",uid);
    }
    if(owner.status!=="active" || owner.locked_until>Date.now()) throw new HttpError(403,"Вход временно недоступен");
    if(this.totpStatus(owner.id).totp_enabled){
      if(!b.totpCode) return {ok:false,needsTotp:true};
      await this.verifyFactor(owner,req,b.totpCode,"owner");
      const current=this.one("SELECT * FROM users WHERE id=?",owner.id);
      if(!current || current.status!=="active" || current.locked_until>Date.now() ||
        current.role!==owner.role || current.mod_role!==owner.mod_role) throw new HttpError(403,"Вход временно недоступен");
    }
    return this.tx(()=>{
      if(owner.role!=="moderator" || this.modRole(owner)!=="owner")
        this.run("DELETE FROM sessions WHERE user_id=?",owner.id);
      this.run("UPDATE users SET role='moderator',mod_role='owner' WHERE id=?",owner.id);
      const token=this.startSession(req,owner.id,12*3600000);
      this.run("UPDATE sessions SET confirmed=1,mod_verified=1 WHERE token=?",token);
      const now=Date.now();
      this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,'owner_login','Вход владельца',?)",owner.id,now);
      this.recordOps({level:"info",category:"security",event:"owner_login",message:"Вход владельца",meta:{actorId:owner.id}});
      return {ok:true,token,user:this.pub({...owner,role:"moderator",mod_role:"owner"})};
    });
  }

  totpStatus(uid:number){
    const row=this.one("SELECT enabled,recovery_hashes_json FROM mod_totp WHERE user_id=?",uid);
    return {totp_enabled:!!row?.enabled,recovery_remaining:row?.enabled?JSON.parse(row.recovery_hashes_json).length:0};
  }

  async verifyFactor(me:any,req:Request,input:unknown,action:"confirm"|"login"|"disable"|"owner"){
    const confirm=action==="confirm";
    const field=confirm?"pending_secret":"secret";
    const read=()=>this.one("SELECT * FROM mod_totp WHERE user_id=?",me.id);
    const locked=new HttpError(429,"Слишком много попыток. Ввод кода заблокирован на 15 минут");
    const initial=read();
    if(!initial?.[field]) throw bad("Проверь состояние 2FA");
    if(initial.locked_until>Date.now()) throw locked;
    const code=typeof input==="string"?input.trim().toUpperCase():"";
    const valid=await verifyTotp(initial[field],code);
    const digest=await recoveryHash(code);
    const recovery=confirm && valid ? await recoverySet() : null;

    // Re-read after Web Crypto yields. Consume codes and grant access atomically.
    const result=this.tx(()=>{
      const now=Date.now(), row=read();
      if(row?.[field]!==initial[field]) throw bad("Состояние 2FA изменилось");
      if(row.locked_until>now) throw locked;
      if(action!=="owner" && !this.one("SELECT 1 FROM sessions WHERE user_id=? AND token=? AND expires_at>?",me.id,me.s_token,now))
        throw new HttpError(401,"Войди снова");
      const hashes:string[]=JSON.parse(row.recovery_hashes_json);
      const index=confirm?-1:recoveryIndex(hashes,digest);
      if(!valid && index<0){
        const attempts=(row.locked_until?0:row.failed_attempts)+1;
        this.run("UPDATE mod_totp SET failed_attempts=?,locked_until=? WHERE user_id=?",attempts,attempts>=5?now+15*MINUTE:0,me.id);
        return attempts>=5?locked:action==="owner"?new HttpError(401,"Неверный код"):bad("Неверный код");
      }
      if(action==="login" || action==="owner"){
        if(index>=0) hashes.splice(index,1);
        this.run("UPDATE mod_totp SET recovery_hashes_json=?,failed_attempts=0,locked_until=0 WHERE user_id=?",JSON.stringify(hashes),me.id);
        if(action==="owner") return {ok:true};
        this.run("UPDATE sessions SET mfa=1,confirmed=1 WHERE token=?",me.s_token);
        this.recordLogin(me.id,deviceName(req));
        return {ok:true};
      }
      if(recovery){
        this.run("UPDATE mod_totp SET enabled=1,secret=pending_secret,pending_secret=NULL,recovery_hashes_json=?,failed_attempts=0,locked_until=0,enabled_at=? WHERE user_id=?",JSON.stringify(recovery.hashes),now,me.id);
      }else this.run("DELETE FROM mod_totp WHERE user_id=?",me.id);
      this.run("DELETE FROM mfa_codes WHERE user_id=?",me.id);
      this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,?,?,?)",me.id,confirm?"totp_enabled":"totp_disabled","2FA",now);
      return recovery?{ok:true,recoveryCodes:recovery.codes}:{ok:true};
    });
    // Commit failed attempts before raising the HTTP error.
    if(result instanceof HttpError) throw result;
    return result;
  }

  async ownerOverview(me:any,days:number){
    const backup=await this.metaGet("backup-status");
    const demo=this.env.DEMO_LOGIN==="1", now=Date.now(), mode=this.paymentMode();
    const since=(n:number)=>now-n*DAY;
    const start=Math.floor(now/DAY)*DAY-(days-1)*DAY;
    const active="stage IN ('held','in_progress','revision','delivered','dispute')";
    const overdue=`stage IN ('accepted','awaiting_pay') AND pay_due_at>0 AND pay_due_at<=${now}
      AND NOT EXISTS(SELECT 1 FROM payment_ops op WHERE op.deal_id=orders.id AND op.kind='hold' AND op.status='pending')`;
    // GMV counts the face value once per funded deal, excluding the customer fee.
    const scope=`WITH people AS (SELECT id,name,role,mod_role,age_band,age_verified_at,consent,status,created_at FROM users WHERE ${demo?"1":"demo=0"}),
      orders AS (SELECT d.*,c.name customerName,p.name performerName,t.title taskTitle,
        CASE WHEN d.stage IN ('held','in_progress','revision','delivered','dispute','paid','split','refunded','cancelled_after_pay') THEN d.amount ELSE 0 END gmv
        FROM deals d JOIN people c ON c.id=d.customer_id JOIN people p ON p.id=d.teen_id LEFT JOIN tasks t ON t.id=d.task_id
        ${demo?"":`WHERE d.stage IN ('accepted','awaiting_pay','cancelled') OR EXISTS
          (SELECT 1 FROM ledger l WHERE l.deal_id=d.id AND l.test=0 AND l.type IN ('hold','escrow_in','release','refund'))`}),
      entries AS (SELECT l.*,u.name userName,d.terms_version FROM ledger l LEFT JOIN people u ON u.id=l.user_id
        LEFT JOIN orders d ON d.id=l.deal_id WHERE (l.user_id<=0 OR u.id IS NOT NULL)
        AND (l.deal_id IS NULL OR d.id IS NOT NULL) ${demo?"":"AND l.test=0"}),
      ops AS (SELECT o.*,u.name userName FROM payment_ops o LEFT JOIN people u ON u.id=o.user_id
        WHERE (o.user_id=0 OR u.id IS NOT NULL) AND (o.deal_id IS NULL OR o.deal_id IN (SELECT id FROM orders))
        ${demo?"":"AND o.provider_ref NOT LIKE 'test-%' AND o.idempotency_key NOT LIKE 'payout:test:%'"}),
      flows AS (
        SELECT created_at,gmv,0 revenue,1 deals,0 users,0 payouts,0 refunds,0 refundCount FROM orders
        UNION ALL SELECT created_at,0,0,0,1,0,0,0 FROM people WHERE status<>'deleted'
        UNION ALL SELECT created_at,0,amount,0,0,0,0,0 FROM entries
          WHERE type IN ('fee','withdraw_fee','withdraw_fee_refund') OR (user_id=-1 AND type='appeal_adjust')
        UNION ALL SELECT created_at,0,0,0,0,CASE WHEN kind='payout' THEN amount ELSE 0 END,
          CASE WHEN kind='refund' THEN amount ELSE 0 END,kind='refund' FROM ops WHERE status='succeeded'
        UNION ALL SELECT created_at,0,0,0,0,0,amount,1 FROM entries e WHERE type='refund'
          AND NOT EXISTS(SELECT 1 FROM ops o WHERE o.kind='refund' AND o.deal_id=e.deal_id AND o.status='succeeded')
      ) `;
    const one=(sql:string)=>this.one(scope+sql);
    const rows=(sql:string)=>this.q(scope+sql);
    const totals=one(`SELECT TOTAL(gmv) gmvTotal,TOTAL(gmv) FILTER(WHERE created_at>=${since(1)}) gmv24h,
      TOTAL(gmv) FILTER(WHERE created_at>=${since(7)}) gmv7d,TOTAL(gmv) FILTER(WHERE created_at>=${since(30)}) gmv30d,
      TOTAL(revenue) platformRevenueTotal,TOTAL(revenue) FILTER(WHERE created_at>=${since(30)}) platformRevenue30d,
      TOTAL(payouts) payoutsTotal,TOTAL(refunds) refundsTotal,TOTAL(refundCount) refundsCount FROM flows`);
    const pending=one("SELECT COUNT(*) payoutsPendingCount,TOTAL(amount) payoutsPendingAmount FROM ops WHERE kind='payout' AND status='pending'");
    const inEscrowNow=one(`SELECT TOTAL(amount+COALESCE(fee,0)) n FROM orders WHERE ${active}`).n;
    const daily=rows(`SELECT date(created_at/1000,'unixepoch') day,TOTAL(gmv) gmv,TOTAL(revenue) revenue,TOTAL(deals) deals,
      TOTAL(users) users,TOTAL(payouts) payouts,TOTAL(refunds) refunds FROM flows WHERE created_at>=${start} GROUP BY day`);
    const dailySeries=Array.from({length:days},(_,i)=>{
      const day=new Date(start+i*DAY).toISOString().slice(0,10);
      return daily.find(r=>r.day===day)??{day,gmv:0,revenue:0,deals:0,users:0,payouts:0,refunds:0};
    });
    const types:Record<string,string>={hold:"hold",escrow_in:"hold",escrow_out:"release",release:"release",split:"release",
      fee:"fee",withdraw_fee:"fee",withdraw_fee_refund:"fee",withdraw:"payout",payout:"payout",refund:"refund",payout_refund:"refund",topup:"topup"};
    const transactions=rows(`SELECT id,'ledger' source,amount,type,'succeeded' status,deal_id dealId,user_id userId,userName,
        printf('XOR-%s-%06d',strftime('%Y',created_at/1000,'unixepoch'),id) receiptCode,terms_version termsVersion,created_at createdAt,test isTest,note FROM entries
      UNION ALL SELECT id,'payment_ops',amount,kind,status,deal_id,user_id,userName,provider_ref,terms_version,created_at,
        provider_ref LIKE 'test-%' OR idempotency_key LIKE 'payout:test:%',error_code FROM ops
      ORDER BY createdAt DESC,id DESC LIMIT 100`).map(r=>({...r,type:types[r.type]??"other",isTest:!!r.isTest}));
    const money={...totals,...pending,inEscrowNow,recommendedReserve:this.reserve(inEscrowNow),transactions,dailySeries};
    const funnel=one(`SELECT TOTAL(stage IN ('held','in_progress','revision')) activeInWork,TOTAL(stage='delivered') submitted,
      TOTAL(stage='paid') completed,TOTAL(stage='dispute') disputed,TOTAL(stage IN ('cancelled','cancelled_after_pay','refunded')) canceled,
      TOTAL(${overdue}) overdueUnpaid FROM orders`);
    Object.assign(funnel,one("SELECT COUNT(*) tasksTotal,TOTAL(status='open') tasksOpen FROM tasks WHERE customer_id IN (SELECT id FROM people)"),
      one("SELECT COUNT(*) offersTotal FROM offers WHERE customer_id IN (SELECT id FROM people) AND teen_id IN (SELECT id FROM people)"));
    const recentDeals=rows(`SELECT id,task_id taskId,taskTitle,customer_id customerId,customerName,teen_id performerId,performerName,
      amount,fee,stage,pay_due_at payDueAt,due_at dueAt,terms_version termsVersion,created_at createdAt,
      (${overdue}) OR (${active} AND due_at>0 AND due_at<${now}) overdue FROM orders ORDER BY created_at DESC,id DESC LIMIT 50`)
      .map(d=>({...d,disputed:d.stage==="dispute",overdue:!!d.overdue}));
    const p=this.pilotMetrics();
    const deals={funnel,recentDeals,pilotMetrics:{avgFirstResponseMin:p.avg_first_response_min,medianFirstResponseMin:p.median_first_response_min,
      completionRatePct:p.completion_rate_pct,repeatClientsCount:p.repeat_clients_count,repeatOrdersRatePct:p.repeat_orders_rate_pct,refundsRatePct:p.refunds_rate_pct}};
    const minor="age_band IN ('under18','14-15','16-17')";
    const users=one(`SELECT COUNT(*) total,TOTAL(created_at>=${since(1)}) new24h,TOTAL(created_at>=${since(7)}) new7d,
      TOTAL(created_at>=${since(30)}) new30d,TOTAL(${minor}) minorsTotal,TOTAL(${minor} AND NOT COALESCE(age_verified_at,0)) minorsPendingAge,
      TOTAL(${minor} AND consent=1) minorsWithConsent,TOTAL(status='banned') bannedTotal,TOTAL(role='moderator') moderatorsCount
      FROM people WHERE status<>'deleted'`);
    users.recentUsers=rows(`SELECT u.id,u.name,u.role,u.mod_role,u.consent,u.status,u.created_at createdAt,
      CASE WHEN age_verified_at THEN 'verified' WHEN ${minor} THEN 'pending' ELSE 'unknown' END ageStatus,
      (SELECT COUNT(*) FROM orders WHERE u.id IN (customer_id,teen_id)) dealsCount,
      (SELECT TOTAL(amount) FROM entries WHERE user_id=u.id AND test=${Number(demo && mode==="test")}) balance
      FROM people u WHERE status<>'deleted' ORDER BY created_at DESC,id DESC LIMIT 50`)
      .map(({status,...u})=>({...u,modRole:this.modRole(u),banned:status==="banned",consent:!!u.consent}));
    const settings=this.platform(), factor=this.totpStatus(me.id);
    const moderators=rows("SELECT id,name,role,mod_role FROM people WHERE role='moderator' ORDER BY id")
      .map(u=>({id:u.id,name:u.name,role:this.modRole(u),locked:u.id===me.id || String(u.id)===this.env.XORUS_OWNER_ID}));
    const control={...one(`SELECT COUNT(*) openTickets,TOTAL(guest_contact IS NOT NULL) guestTickets FROM support_tickets
        WHERE status='open' AND (guest_contact IS NOT NULL OR user_id IN (SELECT id FROM people))`),
      openComplaints:one(`SELECT COUNT(*) n FROM cases WHERE type IN ('report','task_report') AND status='open'
        AND NOT EXISTS(SELECT 1 FROM users WHERE demo=1 AND ${demo?0:1} AND id IN (reporter_id,adult_id,teen_id))`).n,
      openAppeals:one("SELECT COUNT(*) n FROM appeals WHERE status='open' AND user_id IN (SELECT id FROM people)").n,
      errors24h:this.one("SELECT COUNT(*) n FROM errlog WHERE src='api' AND created_at>=?",since(1)).n,
      newDealsPaused:settings.new_deals_paused,paymentsMode:mode,paymentsConfigured:mode==="test" || new LiveMoneyProvider(this.env).isConfigured(),
      feePercent:settings.fee,withdrawFeePercent:settings.withdraw,termsVersion:settings.terms_version,revision:settings.revision,
      lastBackupAt:backup?.ok?backup.at:null,aiEnabled:getPublicAiStatus(this.env).enabled,totpEnabled:factor.totp_enabled,
      recoveryRemaining:factor.recovery_remaining,moderators,recentEvents:{
        ops:this.q("SELECT id,level severity,event kind,message,created_at createdAt FROM ops_events ORDER BY created_at DESC,id DESC LIMIT 30"),
        cases:rows("SELECT id,actor_id actorId,action,detail,created_at createdAt FROM case_log WHERE actor_id IS NULL OR actor_id<=0 OR actor_id IN (SELECT id FROM people) ORDER BY created_at DESC,id DESC LIMIT 30")
      }};
    return {money,deals,users,control};
  }

  reserve(amount:number){return Math.max(this.paymentMode()==="live"?5000:0,Math.round(amount*0.1));}

  financeSummary() {
    const mode=this.paymentMode();
    // In this schema accepted means the offer was accepted, before funding.
    const activeEscrowRub=this.one("SELECT COALESCE(SUM(amount+fee),0) n FROM deals WHERE stage IN ('held','in_progress','delivered','revision','dispute')").n;
    const activeTurnoverRub=activeEscrowRub;
    const localEscrowLedgerRub=this.one("SELECT COALESCE(SUM(amount),0) n FROM ledger WHERE user_id=0 AND type IN ('escrow_in','escrow_out')").n;
    const opsByStatus:Record<string,number>={pending:0,succeeded:0,failed:0,canceled:0};
    for(const row of this.q("SELECT status,count(*) n FROM payment_ops GROUP BY status")) opsByStatus[row.status]=row.n;
    const pendingOps={count:opsByStatus.pending,totalAmount:this.one("SELECT COALESCE(SUM(amount),0) n FROM payment_ops WHERE status='pending'").n,
      items:this.q("SELECT id,kind,deal_id,user_id,provider_ref,amount,fee,created_at,updated_at FROM payment_ops WHERE status='pending' ORDER BY created_at,id LIMIT 100")};
    return {mode,activeEscrowRub,activeTurnoverRub,localEscrowLedgerRub,escrowDiffRub:localEscrowLedgerRub-activeEscrowRub,
      pendingOps,opsByStatus,failedOrCanceledCount:opsByStatus.failed+opsByStatus.canceled,
      recommendedReserveRub:this.reserve(activeTurnoverRub)};
  }

  reconcile(records:unknown) {
    if(!Array.isArray(records)||records.length>5000) throw bad("Ожидается до 5000 операций");
    const local=new Map(this.q("SELECT provider_ref AS providerRef,kind,amount,status FROM payment_ops WHERE provider_ref<>''").map(r=>[r.kind+":"+r.providerRef,r]));
    const missingInLocal=[],amountMismatch=[],statusMismatch=[],seen=new Set<string>();
    let matchedCount=0;
    for(const row of records){
      const {providerRef,kind,amount,status}=row??{};
      if(typeof providerRef!=="string"||!providerRef.trim()||providerRef.length>256||!Number.isSafeInteger(amount)||amount<0||
        !["hold","refund","payout"].includes(kind)||typeof status!=="string"||!status.trim()) throw bad("Проверь операцию");
      const key=kind+":"+providerRef;
      if(seen.has(key)) throw bad("Повтор операции в выписке");
      seen.add(key);
      const op=local.get(key);
      if(!op){ missingInLocal.push({providerRef,kind,amount,status}); continue; }
      local.delete(key);
      if(op.amount!==amount) amountMismatch.push({providerRef,kind,localAmount:op.amount,providerAmount:amount});
      if(op.status!==status) statusMismatch.push({providerRef,kind,localStatus:op.status,providerStatus:status});
      if(op.amount===amount && op.status===status) matchedCount++;
    }
    const missingInProvider=[...local.values()];
    return {ok:!missingInLocal.length&&!missingInProvider.length&&!amountMismatch.length&&!statusMismatch.length,
      matchedCount,missingInLocal,missingInProvider,amountMismatch,statusMismatch};
  }

  async route(req: Request, url: URL, b: any): Promise<unknown> {
    const p = url.pathname.replace(/^\/api/, "");
    const M = req.method;
    const m = (re: RegExp) => p.match(re);
    let r: RegExpMatchArray | null;
    const ipKey = req.headers.get("CF-Connecting-IP") || "?";
    // Keep reports, help, account access and existing conversations available during a KV outage.
    if(M==="POST" && !validRules(this.rules) &&
      /^(?:\/auth\/register(?:-parent)?|\/auth\/tg\/complete|\/me\/profile|\/services|\/service-orders\/\d+\/accept|\/tasks(?:\/check|\/\d+\/respond)?|\/chats\/\d+\/(?:messages|offers)|\/deals\/\d+\/deliver)$/.test(p))
      throw new HttpError(503,"Проверка безопасности временно недоступна. Попробуй позже. Жалобы и помощь доступны.");
    if ((M === "POST" || M === "PUT" || M === "PATCH") && p !== "/tg/webhook") {
      for (const field of ["chatId", "taskId", "teenId", "caseId", "refId"]) {
        if (b[field] != null && !(integer(b[field]) >= (field === "refId" ? 0 : 1))) throw bad("Проверь номер");
      }
      if (b.consent !== undefined && typeof b.consent !== "boolean") throw bad("Проверь согласие");
      if (p.startsWith("/auth/")) {
        for (const field of ["login", "invite", "token", "code", "password", "old"]) {
          if (b[field] !== undefined && (typeof b[field] !== "string" || b[field].length > 1024)) throw bad("Проверь данные");
        }
      }
    }

    if (p === "/health") {
      this.checkStudioMedia();
      return { legal:{
      name:this.env.XORUS_OPERATOR_NAME?.trim()||"",inn:this.env.XORUS_OPERATOR_INN?.trim()||"",
      ogrn:this.env.XORUS_OPERATOR_OGRN?.trim()||"",address:this.env.XORUS_OPERATOR_ADDRESS?.trim()||"",
      supportEmail:this.env.XORUS_SUPPORT_EMAIL?.trim()||""
    }, supportEmail:readEmail(this.env.XORUS_SUPPORT_EMAIL), ok: !!this.one("SELECT 1 AS x"), version: VERSION, studio: this.env.XORUS_STUDIO==="1",
      studioMedia: this.env.XORUS_STUDIO==="1" && this.studioMediaReady, errors24h: this.one("SELECT COUNT(*) AS n FROM errlog WHERE src='api' AND created_at>?", Date.now() - DAY).n, market:true, registrationOpen: this.registrationOpen, emailLoginEnabled: mailChallengeAvailable(this.env), demoLogin: this.env.DEMO_LOGIN === "1", payments: this.paymentMode(), paymentsConfigured:this.paymentMode()==="test" || new LiveMoneyProvider(this.env).isConfigured(), kupolRules: validRules(this.rules), kupolVersion:4, realtime:this.live.supported(), tgAlerts: this.tgOn(), tg: this.tgOn(), ai: getPublicAiStatus(this.env) };
    }

    if (p==="/public/support" && M==="POST") {
      if (b.website || b.hp) throw bad("Не удалось отправить обращение");
      const contact:string=typeof b.contact==="string" ? b.contact.trim() : "";
      const [local,domain]=contact.split("@");
      const email=readEmail(contact) && local.length<=64 && !/(^\.|\.$|\.\.)/.test(local)
        && domain.split(".").every(label=>label.length<=63 && !/^-|-$/.test(label));
      if (!email && !/^@[a-zA-Z0-9_]{3,32}$/.test(contact)) throw bad("Укажи email или @telegram");
      if (b.topic!==undefined && (typeof b.topic!=="string" || b.topic.trim().length>120)) throw bad("Тема — до 120 символов");
      const raw=b.message ?? b.body;
      const message=typeof raw==="string" ? raw.trim() : "";
      if (message.length<10 || message.length>2000) throw bad("Напиши от 10 до 2000 символов");
      const key="guest-support:"+await sha256hex(ipKey)+":";
      const ticketId=this.tx(()=>{
        const now=Date.now();
        const hits=this.one("SELECT COUNT(*) AS daily, SUM(start>?) AS hourly FROM rl WHERE k GLOB ? AND start>?",now-60*MINUTE,key+"*",now-DAY);
        if (hits.hourly>=3 || hits.daily>=10) throw new HttpError(429,"Лимит обращений — 3 в час и 10 в сутки. Попробуй позже.");
        const id=this.run("INSERT INTO support_tickets(guest_contact,topic,created_at,updated_at) VALUES(?,?,?,?)",contact,b.topic?.trim() || "Вопрос гостя",now,now);
        this.run("INSERT INTO support_messages(ticket_id,sender_role,body,created_at) VALUES(?,'guest',?,?)",id,message,now);
        this.run("INSERT INTO rl(k,n,start,win) VALUES(?,1,?,?)",key+crypto.randomUUID(),now,DAY);
        return id;
      });
      this.tgMods("Обращение гостя №"+ticketId,"mod/dashboard");
      return {ok:true,ticketId};
    }

    if (p==="/public/product-event" && M==="POST") {
      this.guestLimit(req,"product",90);
      if(!["feed_opened","task_opened","auth_started"].includes(b.event))throw bad("Неизвестное событие");
      this.countProduct(b.event);
      return {ok:true};
    }

    if (M === "GET" && (r = url.pathname.match(/^\/(u|api\/public\/users)\/(\d+)$/))) {
      this.guestLimit(req,"profile-share",120);
      const id = Number(r[2]);
      const user = Number.isSafeInteger(id) && this.one(
        "SELECT name,about,role,verified_by FROM users WHERE id=? AND status='active' AND deleted_at IS NULL", id);
      if (!user) {
        if (r[1] === "u") return publicUserPage();
        throw new HttpError(404,"Профиль недоступен");
      }
      const completedDeals = this.one("SELECT COUNT(*) AS n FROM deals WHERE stage='paid' AND (customer_id=? OR teen_id=?)",id,id).n;
      const profile = { id, name:user.name, bio:user.about || "", completedDeals };
      if (r[1] === "u") return publicUserPage(profile);
      const rep = this.reputation(id,user.role);
      const reviews = this.q(`SELECT COALESCE(u.name,'Участник XORUS') AS name, r.score AS rating,
        r.note AS comment, r.created_at AS date FROM reviews r
        LEFT JOIN users u ON u.id=r.author AND u.status='active'
        WHERE r.recipient=? ORDER BY r.created_at DESC LIMIT 20`,id);
      const portfolio = this.portfolioFor(id).map(({title,descr}) => ({title,description:descr}));
      for (const item of rep?.portfolio || []) portfolio.push({title:item.title,description:item.cat});
      const repeatDealsCount=this.one(`SELECT COUNT(*)-COUNT(DISTINCT CASE WHEN customer_id=? THEN teen_id ELSE customer_id END) n
        FROM deals WHERE (customer_id=? OR teen_id=?) AND stage IN ('paid','split')`,id,id,id).n;
      return { ...profile, repeatDealsCount, repeatDeals:user.role==="teen" ? rep?.repeatDeals ?? 0 : undefined, verified:!!user.verified_by, badges:rep?.badge ? [rep.badge] : [],
        cardTier:cardProgress(this.cardEarnings(id),null).level, rating:rep?.rating ?? null,
        reviewsCount:rep?.count ?? 0, reviews, portfolio };
    }

    // Видно: заголовок, описание, цена, срок, категория, ник заказчика, число его завершённых сделок, число откликов.
    // Гостям не передаём профили, аватары, идентификаторы участников и историю их общения.
    if(M==="GET" && (r=p.match(/^\/task\/(\d+)$/))) {
      this.guestLimit(req,"task-share",120);
      const task=this.one(`SELECT t.id,t.title,t.descr AS desc,t.cat,t.price,t.days FROM tasks t JOIN users u ON u.id=t.customer_id
        WHERE t.id=? AND ${this.taskVisibility} AND t.private_teen IS NULL AND t.status='open' AND (t.expires_at IS NULL OR t.expires_at>?) AND u.status='active' AND u.role IN ('customer','teen')`,+r[1],Date.now());
      return publicTaskPage(task ?? undefined);
    }
    if (M === "GET" && (r = p.match(/^\/preview\/([a-zA-Z0-9_-]{4,128})$/))) {
      this.guestLimit(req, "radar-preview", 120);
      const page=publicStudio(this,r[1]);
      if(page)return page;
      const token = r[1];
      const pv = this.one("SELECT *,public_name c_name,'' c_city,'' c_niche,'' c_site_status FROM radar_previews WHERE token=?",token);
      if (!pv || !pv.c_name) return renderInvalidPreviewPage(404, "Ссылка не найдена или содержит ошибку.");
      if (pv.revoked_at) return renderInvalidPreviewPage(410, "Автор отозвал доступ к этому демо-превью.");
      const nowPv = Date.now();
      if (pv.expires_at <= nowPv) return renderInvalidPreviewPage(410, "Срок действия ссылки на превью истёк.");
      this.run("UPDATE radar_previews SET views=views+1, last_viewed_at=? WHERE id=?", nowPv, pv.id);
      return renderRadarPreviewPage({
        companyName: pv.c_name,
        city: pv.c_city,
        address: pv.c_address || "",
        niche: pv.c_niche,
        siteStatus: pv.c_site_status,
        hours: pv.c_hours || "",
        issues: [],
        services: [],
        theme: pv.theme,
        accent: pv.accent,
        format: pv.format,
        headline: pv.headline || "",
        expiresAt: pv.expires_at,
      });
    }
    if (M === "GET" && (r = p.match(/^\/radar\/preview\/([a-zA-Z0-9_-]{4,128})$/))) {
      this.guestLimit(req, "radar-preview-json", 120);
      const token = r[1];
      const pv = this.one("SELECT *,public_name c_name,'' c_city,'' c_niche,'' c_site_status FROM radar_previews WHERE token=?",token);
      if (!pv || !pv.c_name) {
        return Response.json({ error: "Ссылка недействительна", reason: "not_found" }, { status: 404, headers: PREVIEW_SEC_HEADERS });
      }
      if (pv.revoked_at) {
        return Response.json({ error: "Ссылка недействительна", reason: "revoked" }, { status: 410, headers: PREVIEW_SEC_HEADERS });
      }
      const nowPv = Date.now();
      if (pv.expires_at <= nowPv) {
        return Response.json({ error: "Ссылка недействительна", reason: "expired" }, { status: 410, headers: PREVIEW_SEC_HEADERS });
      }
      this.run("UPDATE radar_previews SET views=views+1, last_viewed_at=? WHERE id=?", nowPv, pv.id);
      return Response.json({
        preview: {
          companyName: pv.c_name,
          city: pv.c_city,
          address: pv.c_address || "",
          niche: pv.c_niche,
          siteStatus: pv.c_site_status,
          hours: pv.c_hours || "",
          issues: [],
          services: [],
          theme: pv.theme,
          accent: pv.accent,
          format: pv.format,
          headline: pv.headline || "",
          expiresAt: pv.expires_at,
          safeView: true,
        },
      }, { status: 200, headers: PREVIEW_SEC_HEADERS });
    }

    if(M==="GET"&&(r=m(/^\/studio-media\/([a-f0-9]{48})\/(\d+)$/))){
      this.guestLimit(req,"studio-media",600);
      const image=publicStudio(this,r[1],+r[2],url.searchParams.get("small")==="1");
      if(!image)throw new HttpError(404,"Нет изображения");
      return image;
    }
    if (p === "/sites" && M === "GET") {
      this.guestLimit(req, "sites-list", 120);
      const viewer = this.auth(req, false);
      const kind = url.searchParams.get("kind") || "";
      const niche = url.searchParams.get("niche") || "";
      const city = (url.searchParams.get("city") || "").trim().toLowerCase();
      const qStr = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 80);
      const budget = url.searchParams.get("budget") || "";
      const sort = url.searchParams.get("sort") || "new";
      const mine = url.searchParams.get("mine") === "1";

      let rows = this.q(
        `SELECT s.*, u.name AS owner_name,
          (SELECT COUNT(*) FROM site_bookings b WHERE b.listing_id=s.id AND b.status='pending') AS pending_count
         FROM site_listings s JOIN users u ON u.id=s.owner_id
         WHERE u.status='active' AND (s.status IN ('open','booked') OR (s.owner_id=?))
         ORDER BY s.created_at DESC LIMIT 200`,
        viewer?.id ?? -1
      );
      if (mine && viewer) {
        const myBookingIds = new Set(this.q("SELECT listing_id FROM site_bookings WHERE applicant_id=?", viewer.id).map((x: any) => x.listing_id));
        rows = rows.filter((x: any) => x.owner_id === viewer.id || myBookingIds.has(x.id));
      }
      if (kind === "asset" || kind === "order") rows = rows.filter((x: any) => x.kind === kind);
      if (niche && niche !== "Все ниши") rows = rows.filter((x: any) => x.niche === niche);
      if (city) rows = rows.filter((x: any) => String(x.city || "").toLowerCase().includes(city));
      if (budget === "low") rows = rows.filter((x: any) => x.price <= 50000);
      else if (budget === "mid") rows = rows.filter((x: any) => x.price >= 50000 && x.price <= 120000);
      else if (budget === "high") rows = rows.filter((x: any) => x.price >= 120000);
      if (qStr) {
        rows = rows.filter((x: any) =>
          [x.title, x.city, x.niche, x.stack, x.description].join(" ").toLowerCase().includes(qStr)
        );
      }
      if (sort === "revenue") rows.sort((a: any, b: any) => (b.revenue || 0) - (a.revenue || 0));
      else if (sort === "cheap") rows.sort((a: any, b: any) => a.price - b.price);
      else if (sort === "expensive") rows.sort((a: any, b: any) => b.price - a.price);

      const myBookingsByListing = new Map<number, any>();
      if (viewer) {
        for (const bk of this.q("SELECT * FROM site_bookings WHERE applicant_id=? ORDER BY id DESC", viewer.id)) {
          if (!myBookingsByListing.has(bk.listing_id)) myBookingsByListing.set(bk.listing_id, bk);
        }
      }
      const listings = rows.map((s: any) => {
        const myBk = myBookingsByListing.get(s.id) || null;
        const isOwner = !!viewer && s.owner_id === viewer.id;
        const isBuyer = !!viewer && s.booked_by === viewer.id;
        return {
          id: s.id,
          kind: s.kind,
          title: s.title,
          niche: s.niche,
          city: s.city,
          price: s.price,
          days: s.days,
          revenue: s.revenue,
          leads: s.leads,
          base: s.base_info,
          bundle: s.bundle,
          stack: s.stack,
          sources: s.sources,
          description: s.description,
          cover: s.cover,
          status: s.status,
          ownerId: s.owner_id,
          ownerName: s.owner_name,
          isOwner,
          pendingCount: s.pending_count || 0,
          bookedDealId: (isOwner || isBuyer) ? (s.booked_deal_id || null) : null,
          myBooking: myBk ? { id: myBk.id, status: myBk.status, price: myBk.price, days: myBk.days, message: myBk.message, dealId: myBk.deal_id || null, createdAt: myBk.created_at } : null,
          createdAt: s.created_at,
        };
      });
      return { listings, niches: SITE_NICHES };
    }
    if (M === "GET" && (r = p.match(/^\/sites\/(\d+)$/))) {
      this.guestLimit(req, "sites-one", 120);
      const viewer = this.auth(req, false);
      const s = this.one("SELECT s.*, u.name AS owner_name FROM site_listings s JOIN users u ON u.id=s.owner_id WHERE s.id=?", +r[1]);
      if (!s) throw new HttpError(404, "Лот не найден");
      const isOwner = !!viewer && s.owner_id === viewer.id;
      const isBuyer = !!viewer && s.booked_by === viewer.id;
      let bookings: any[] = [];
      if (isOwner) {
        bookings = this.q(
          "SELECT b.*, u.name AS applicant_name FROM site_bookings b JOIN users u ON u.id=b.applicant_id WHERE b.listing_id=? ORDER BY b.created_at DESC",
          s.id
        ).map((bk: any) => ({
          id: bk.id,
          listingId: bk.listing_id,
          applicantId: bk.applicant_id,
          applicantName: bk.applicant_name,
          price: bk.price,
          days: bk.days,
          message: bk.message,
          status: bk.status,
          dealId: bk.deal_id || null,
          chatId: bk.chat_id || null,
          createdAt: bk.created_at,
        }));
      } else if (viewer) {
        bookings = this.q(
          "SELECT b.*, u.name AS applicant_name FROM site_bookings b JOIN users u ON u.id=b.applicant_id WHERE b.listing_id=? AND b.applicant_id=? ORDER BY b.created_at DESC",
          s.id, viewer.id
        ).map((bk: any) => ({
          id: bk.id,
          listingId: bk.listing_id,
          applicantId: bk.applicant_id,
          applicantName: bk.applicant_name,
          price: bk.price,
          days: bk.days,
          message: bk.message,
          status: bk.status,
          dealId: bk.deal_id || null,
          chatId: bk.chat_id || null,
          createdAt: bk.created_at,
        }));
      }
      return {
        listing: {
          id: s.id,
          kind: s.kind,
          title: s.title,
          niche: s.niche,
          city: s.city,
          price: s.price,
          days: s.days,
          revenue: s.revenue,
          leads: s.leads,
          base: s.base_info,
          bundle: s.bundle,
          stack: s.stack,
          sources: s.sources,
          description: s.description,
          cover: s.cover,
          status: s.status,
          ownerId: s.owner_id,
          ownerName: s.owner_name,
          isOwner,
          bookedDealId: (isOwner || isBuyer) ? (s.booked_deal_id || null) : null,
          createdAt: s.created_at,
        },
        bookings,
      };
    }
    if (p === "/public/config" && M === "GET") return { economy: this.economy(), version: VERSION, payments: this.paymentMode() };
    if (p === "/platform" && M === "GET") return this.platform();
    if (p === "/public/services" && M === "GET"){
      this.guestLimit(req,"pub",60);
      const summary = url.searchParams.get("summary")==="1";
      const rows=this.services(0,summary,undefined,url.searchParams);
      return {total:rows[0]?.total??0,services:rows.map(s=>{
        const {paused, ...card} = this.serviceCard(s);
        // Guest summaries contain aggregates only, never profile or file identifiers.
        return summary ? {...card,reputation:{rating:s.rating,completed:s.deals}} : card;
      })};
    }
    if (p === "/public/task-feed" && M === "GET") {
      this.guestLimit(req,"task-feed",120);
      return this.taskFeed(url.searchParams);
    }
    if (p === "/public/tasks" && M === "GET") {
      this.guestLimit(req, "pub", 60);
      return this.catalogPage(url.searchParams);
    }
    if ((r = p.match(/^\/public\/tasks\/(\d+)$/)) && M === "GET") {
      this.guestLimit(req, "pubone", 120);
      const nowPub1 = Date.now();
      const t = this.one(TASK_SELECT + " WHERE t.id=? AND "+this.taskVisibility+" AND t.private_teen IS NULL AND t.status='open' AND (t.expires_at IS NULL OR t.expires_at>?) AND u.status='active' AND u.role IN ('customer','teen')", nowPub1, +r[1], nowPub1);
      if (!t) throw new HttpError(404, "Задача не найдена или уже закрыта");
      return { rates: this.rates(), task: this.publicTask(t,this.customerCards(t.customer_id).get(t.customer_id)) };
    }
    if (p.startsWith("/public/")) throw new HttpError(404, "Нет такого адреса");

    if (p === "/ai/consult/profile" && M === "GET") {
      this.auth(req);
      return {ok:true, profile:null};
    }
    if (p === "/ai/consult" && M === "POST") {
      const viewer = this.auth(req,false);
      this.limit("consult:"+(viewer ? "user:"+viewer.id : "ip:"+this.ipOf(req)),viewer ? 15 : 6,3600000);
      const mode = b.mode;
      if (!["work","hire","help","analyze"].includes(mode)) throw bad("Выбери режим подбора");
      const context=b.context ?? {};
      if(typeof context!=="object" || Array.isArray(context) ||
        [context.screen,context.tab].some(x=>x!==undefined && (typeof x!=="string" || x.length>64)) ||
        (context.taskId!==undefined && (!["number","string"].includes(typeof context.taskId) ||
          !/^[1-9]\d*$/.test(String(context.taskId)) || !Number.isSafeInteger(+context.taskId)))) throw bad("Неверный контекст");
      const query = String(b.query || b.text || b.message || "").trim();
      const history = b.history === undefined ? [] : b.history;
      if (!Array.isArray(history) || history.length > 6 || history.some(turn =>
        !turn || !["user","assistant"].includes(turn.role) || typeof turn.text !== "string"
      )) throw bad("Неверная история диалога");
      const result = await handleConsult(this.env, mode, query, Number(b.priority), (kind,filter) => {
        if(kind==="work"){
          const q=this.consultCriteria("t",filter);
          const uid=viewer?.id??0;
          return this.q(`SELECT t.id,t.title,t.descr,t.cat,t.price,t.days,u.name FROM tasks t
            JOIN users u ON u.id=t.customer_id WHERE ${this.taskVisibility} AND t.private_teen IS NULL AND t.status='open'
            AND (t.expires_at IS NULL OR t.expires_at>?) AND u.status='active' AND u.role IN ('customer','teen')
            AND u.id<>? AND NOT EXISTS(SELECT 1 FROM blocks WHERE (owner=? AND peer=u.id) OR (peer=? AND owner=u.id))
            AND ${q.where} ORDER BY ${q.rank}t.id DESC LIMIT 500`,Date.now(),uid,uid,uid,...q.args)
            .map(t=>({...t,name:check(t.name,this.rules).masked}));
        }
        if(viewer && this.restrictedUntil(viewer.id))return [];
        return this.services(viewer?.id??0,true,undefined,new URLSearchParams(),!!viewer,filter??{traits:[]})
          .map(s=>viewer?.role==="customer" ? s : {...s,teen_id:undefined,name:s.cat});
      }, {
          screen:context.screen || context.tab,
          history, rules:this.rules,
          categories:()=>viewer ? this.q("SELECT DISTINCT cat FROM services WHERE teen_id=? AND active=1",viewer.id).map(r=>r.cat) : [],
          task:context.taskId ? ()=>{
            const now=Date.now();
            const t=this.one(TASK_SELECT+" WHERE t.id=?"+(viewer ? "" :
              " AND "+this.taskVisibility+" AND t.private_teen IS NULL AND t.status='open' AND (t.expires_at IS NULL OR t.expires_at>?) AND u.status='active' AND u.role IN ('customer','teen')"),
              now,+context.taskId,...(viewer ? [] : [now]));
            if(!t || (viewer && !this.canReadTask(viewer,t)))throw new HttpError(404,"Задача не найдена");
            const {avg}=this.one(`SELECT AVG(t.price) avg FROM tasks t JOIN users u ON u.id=t.customer_id
              WHERE t.cat=? AND t.id<>? AND ${this.taskVisibility} AND t.private_teen IS NULL AND t.status='open'
              AND (t.expires_at IS NULL OR t.expires_at>?) AND u.status='active' AND u.role IN ('customer','teen')`,t.cat,t.id,now);
            return {price:t.price,days:t.days,responses:t.active_responses,avg};
          } : undefined
        });
      return result;
    }
    if (p === "/ai/status" && M === "GET") {
      return getPublicAiStatus(this.env);
    }
    if (p === "/ai/search" && M === "POST") {
      this.guestLimit(req, "ai-search", 60);
      const viewer=this.auth(req,false);
      const cats=[...new Set([...this.platform().cats,...this.q("SELECT DISTINCT t.cat FROM tasks t JOIN users u ON u.id=t.customer_id WHERE "+this.taskVisibility+" AND t.private_teen IS NULL AND t.status='open' AND u.status='active'").map(t=>t.cat)])];
      const aiRes=await handleAiSmartSearch(this.env,String(b.query||""),cats,filters=>{
        const params=new URLSearchParams({cat:filters.category||"",maxBudget:String(filters.maxBudget),minBudget:String(filters.minBudget)});
        const {where,args}=taskFeedQuery(params,viewer);
        const words=filters.query.match(/[\p{L}\d]{2,}/gu)?.slice(0,8)??[];
        const rank=words.map(()=>"(t.title||' '||t.descr||' '||t.cat) GLOB ?").map(x=>"("+x+")").join("+")||"0+0";
        return this.q(`SELECT t.id,t.title,t.descr AS desc,t.cat,t.price,t.days,u.name customer,t.created_at createdAt,t.delivery_format deliveryFormat
          FROM tasks t JOIN users u ON u.id=t.customer_id WHERE ${this.taskVisibility} AND ${where}
          AND u.status='active' AND t.days<=? ORDER BY (${rank}) DESC,t.created_at DESC,t.id DESC LIMIT 120`,
          ...args,filters.maxDays??365,...words.map(w=>matchWord(w.toLowerCase())));
      });
      if ((aiRes as any)?.degraded || (aiRes as any)?.error) {
        this.recordOps({ level: "warn", category: "ai", event: "ai_search_degraded", message: String((aiRes as any).error || "AI search fallback"), path: "/ai/search" });
      }
      return aiRes;
    }
    if (p === "/ai/support" && M === "POST") {
      this.guestLimit(req, "ai-support", 40);
      try {
        return await handleAiSupport(this.env, String(b.question || ""));
      } catch (e: any) {
        throw bad(e?.message || "Напиши вопрос для помощника поддержки");
      }
    }

    if ((typeof __XORUS_TEST_BUILD__ !== "undefined" && !__XORUS_TEST_BUILD__) && p.startsWith("/admin/")) throw new HttpError(404, "Нет такого адреса");
    if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && (r = p.match(/^\/admin\/deals\/(\d+)\/backdate-delivery$/)) && M === "POST") {
      // только автотесты: «состарить» сдачу работы, чтобы проверить кнопку «Заказчик не отвечает»
      if (!isAdmin(req, this.env)) throw new HttpError(404, "Нет такого адреса");
      this.run("UPDATE deals SET delivered_at=? WHERE id=?", Date.now() - Math.max(0, +b.hours || 0) * 3600000, +r[1]);
      return { ok: true };
    }
    if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && (r = p.match(/^\/admin\/deals\/(\d+)\/backdate-pay-due$/)) && M === "POST") {
      if (!isAdmin(req, this.env)) throw new HttpError(404, "Нет такого адреса");
      this.run("UPDATE deals SET pay_due_at=? WHERE id=?", Date.now() - Math.max(1, +b.minutes || 1) * 60000, +r[1]);
      await this.scheduleAlarm();
      return { ok: true };
    }
    if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && (p.startsWith("/admin/backup") || p === "/admin/restore")) {
      if (!isAdmin(req, this.env)) throw new HttpError(404, "Нет такого адреса");
      if (p === "/admin/backup" && M === "POST") return await this.backup();
      if (p === "/admin/backups") { const l = await this.env.PRIV.list({ prefix: "backup-" }); return { backups: l.keys.map((k: any) => ({ key: k.name, ...(k.metadata || {}), expires: k.expiration ? k.expiration * 1000 : null })) }; }
      if (p === "/admin/restore" && M === "POST") { if (b.confirm !== "RESTORE") throw bad("Нужно подтверждение"); return await this.restore(String(b.key || "")); }
    }
    if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && p === "/admin/errors") {
      if (!isAdmin(req, this.env)) throw new HttpError(404, "Нет такого адреса");
      return { errors: this.q("SELECT * FROM errlog ORDER BY id DESC LIMIT 100") };
    }
    if (p === "/client-log" && M === "POST") {
      // ошибки сайта у людей: без личных данных, только текст ошибки и экран
      this.burst("clog:" + (req.headers.get("CF-Connecting-IP") || "?"), 20, 3600000);
      this.run("INSERT INTO errlog(src,msg,path,created_at) VALUES('web',?,?,?)", String(b.msg || "").slice(0, 800), String(b.where || "").replace(/[0-9a-f]{16,}/gi, "…").slice(0, 120), Date.now());
      this.run("DELETE FROM errlog WHERE id < (SELECT MAX(id) - 500 FROM errlog)");
      return { ok: true };
    }
    if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && p === "/admin/reset" && M === "POST") {
      // сброс закрытого теста: только с секретным ключом, никогда для настоящих данных
      if (!isAdmin(req, this.env)) throw new HttpError(404, "Нет такого адреса");
      const tables = this.q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").map((t) => t.name);
      for (const t of tables) this.sql.exec("DROP TABLE IF EXISTS " + t);
      this.initSchema();
      this.hits.clear();
      await this.seed();
      return { ok: true, users: this.one("SELECT COUNT(*) AS n FROM users").n, tasks: this.one("SELECT COUNT(*) AS n FROM tasks").n };
    }
    if (p === "/auth/demo" && M === "POST") {
      if (this.env.DEMO_LOGIN !== "1") throw new HttpError(404, "Нет такого адреса");
      if (b.role === "moderator" || b.role === "moderator2") throw new HttpError(403, "Для модератора используй вход по логину и паролю");
      const LOGIN: Record<string, string> = { teen14: "dasha", teen16: "kirill", customer: "school", parent: "parent" };
      const loginName = typeof b.role === "string" && Object.hasOwn(LOGIN, b.role) && LOGIN[b.role];
      if (!loginName) throw bad("Выбери, кем войти");
      // лимит: 30 входов в час с одного адреса
      const ip = req.headers.get("CF-Connecting-IP") || "?"; const now = Date.now();
      const rl = this.one("SELECT * FROM demo_logins WHERE ip=?", ip);
      if (rl && now - rl.start < 3600000) { if (rl.n >= 30) throw new HttpError(429, "Слишком много входов. Попробуй позже."); this.run("UPDATE demo_logins SET n=n+1 WHERE ip=?", ip); }
      else this.run("INSERT INTO demo_logins(ip,n,start) VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=1,start=excluded.start", ip, now);
      const u = this.one("SELECT * FROM users WHERE login=? AND demo=1", loginName);
      if (!u) throw new HttpError(404, "Аккаунт не найден");
      if (u.role === "moderator") throw new HttpError(403, "Для модератора используй вход по логину и паролю");
      this.limit("demoUser:" + u.id, 300, 3600000);
      const token = tokenStr();
      this.run("INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)", token, u.id, now, now + 7 * DAY);
      return { token, user: this.pub(u) };
    }
    if (M==="POST" && /^\/auth\/tg\/(start|status|verify|cloud-password)$/.test(p)) return this.telegramAuth(req,p,b,ipKey);
    if (p === "/auth/login" && M === "POST") {
      this.limit("loginip:" + (req.headers.get("CF-Connecting-IP") || "?"), 40, 600000);
      this.limit("login:" + String(b.login || "").trim().toLowerCase(), 10, 600000);
      const rawPw = String(b.password || "");
      if (rawPw.length > MAX_PW_LEN) throw bad("Неверный логин или пароль");
      const u = this.one("SELECT * FROM users WHERE login=?", String(b.login || "").trim().toLowerCase());
      if (!u || !u.pw_hash) { await hashPw(rawPw); throw bad("Неверный логин или пароль"); }
      if (!await verifyPw(String(b.password || ""), u.pw_hash, u.pw_salt)) {
        const since=Date.now()-10*MINUTE;
        this.securityEvent(u.id,"failed",deviceName(req));
        const count=this.one("SELECT COUNT(*) n FROM security_events WHERE user_id=? AND event='failed' AND created_at>=?",u.id,since).n;
        if (count===3) this.notify(u.id,"Три неудачные попытки входа за 10 минут. Проверь устройства в центре безопасности.");
        throw bad("Неверный логин или пароль");
      }
      if (u.demo && u.role !== "moderator" && this.env.DEMO_LOGIN !== "1") throw bad("Неверный логин или пароль");
      const isModU = u.role === "moderator";
      if(u.locked_until>Date.now())throw new HttpError(423,"Вход заморожен до "+new Date(u.locked_until+3*3600000).toISOString().slice(0,16).replace("T"," ")+" МСК");
      if(!u.demo && ["customer","teen"].includes(u.role))await this.rememberBrowser(u.id,b.browserKey,false);
      const current=this.one("SELECT locked_until,status FROM users WHERE id=? AND pw_hash=?",u.id,u.pw_hash);
      if (!current) throw bad("Неверный логин или пароль");
      if (current.locked_until>Date.now()) throw new HttpError(423,"Вход временно заморожен");
      const standOwner = isModU && !this.totpStatus(u.id).totp_enabled && this.env.XORUS_TEST_STAND === "1" && !u.demo && this.env.XORUS_OWNER_ID === String(u.id);
      const token=this.startSession(req,u.id,current.status==="banned" ? DAY : isModU ? 12*3600000 : SESSION_TTL,!isModU || standOwner);
      if (standOwner) this.run("UPDATE sessions SET confirmed=1 WHERE token=?", token);
      return { token, user: this.pub(u) };
    }
    if ((r = p.match(/^\/parent\/invite\/([A-Za-z0-9_-]{16,64})$/)) && M === "GET") {
      this.limit("parentLookup:" + ipKey, 60, 3600000);
      const inv = this.one("SELECT i.*, u.name FROM parent_invites i JOIN users u ON u.id=i.teen_id WHERE i.token=?", r[1]);
      if (!inv || inv.used_at || inv.expires_at < Date.now()) throw new HttpError(404, "Ссылка устарела. Попроси новую — она в профиле подростка");
      return { teen: inv.name, expiresAt: inv.expires_at };
    }
    if (p === "/auth/register-parent" && M === "POST") {
      if (!isAdmin(req, this.env)) {
        this.limit("reg:" + ipKey, 10, 3600000);
        this.limit("regLogin:" + String(b.login || "").trim().toLowerCase(), 10, 3600000);
      }
      const inv = this.one("SELECT * FROM parent_invites WHERE token=?", String(b.token || ""));
      if (!inv || inv.used_at || inv.expires_at < Date.now()) throw new HttpError(404, "Ссылка устарела. Попроси новую — она в профиле подростка");
      if (this.one("SELECT 1 AS x FROM parent_links WHERE teen_id=?", inv.teen_id)) throw new HttpError(409, "У этого аккаунта родитель уже подключён");
      const login = String(b.login || "").trim().toLowerCase();
      if (!/^[a-z0-9_.-]{3,24}$/.test(login)) throw bad("Логин: 3–24 латинские буквы или цифры");
      if (String(b.password || "").length < 8 || String(b.password || "").length > MAX_PW_LEN) throw bad("Пароль родителя от 8 до " + MAX_PW_LEN + " символов");
      if (b.adult !== true) throw bad("Родительский кабинет — только для взрослых 18+");
      if (b.terms !== true) throw bad("Нужно принять правила и политику конфиденциальности");
      const name = stripUnsafeUnicode(String(b.name || "")).trim().slice(0, 40); if (name.length < 2) throw bad("Напиши, как к тебе обращаться");
      if (reservedNick(login) || reservedNick(name)) throw bad("Такой ник нельзя: он похож на служебное слово");
      if (hasUnsafeHtmlInName(name)) throw bad("Убери HTML-теги и скрипты из имени");
      if (check(name, this.rules).severity) throw bad("Проверь ник. Убери контакты и запрещённые слова");
      if (this.one("SELECT id FROM users WHERE login=?", login)) throw bad("Такой логин уже занят");
      const h = await hashPw(String(b.password)); const now = Date.now(); const consent = b.consent ? 1 : 0;
      if (!this.one("SELECT 1 FROM parent_invites WHERE token=? AND teen_id=? AND used_at IS NULL AND expires_at>?", inv.token, inv.teen_id, now) || this.one("SELECT 1 FROM parent_links WHERE teen_id=?", inv.teen_id)) throw new HttpError(409, "Ссылка уже недоступна");
      if (this.one("SELECT id FROM users WHERE login=?", login)) throw bad("Такой логин уже занят");
      const pid = this.tx(() => {
        const pid = this.run("INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,created_at,terms_at) VALUES(?,?,'parent','18+',?,?,0,?,?)", login, name, h.hash, h.salt, now, now);
        this.run("INSERT INTO parent_links(parent_id,teen_id,consent,consent_at,created_at) VALUES(?,?,?,?,?)", pid, inv.teen_id, consent, consent ? now : null, now);
        this.run("UPDATE parent_invites SET used_at=? WHERE token=?", now, inv.token);
        if (consent) this.run("UPDATE users SET consent=1 WHERE id=? AND consent IS NOT 1", inv.teen_id);
        return pid;
      });
      this.notify(inv.teen_id, consent ? (this.strictAccess ? "Родитель дал согласие. Статус проверки доступен в профиле." : "Родитель дал согласие. Теперь можно откликаться и получать выплаты.") : "Родитель подключился, но согласие пока не дал.");
      const token = this.startSession(req,pid,SESSION_TTL);
      return { token, user: this.pub(this.one("SELECT * FROM users WHERE id=?", pid)) };
    }
    if ((p === "/auth/register" || p === "/auth/tg/complete") && M === "POST") {
      const telegram=p==="/auth/tg/complete";
      const join=telegram && typeof b.onboardingToken==="string" && this.one("SELECT * FROM tg_auth WHERE token=? AND step='join' AND expires_at>?",b.onboardingToken,Date.now());
      if (telegram && (!join || this.tgAccount(join.chat_id))) throw bad("Получи новый код в Telegram");
      if (telegram && typeof b.name!=="string") throw bad("Напиши имя");
      if (telegram && !["under18","14-17","18+"].includes(b.ageBand)) throw bad("Выбери возраст");
      if (!this.registrationOpen && !isAdmin(req, this.env)) {
        throw new HttpError(403, "Регистрация временно закрыта. Доступен гостевой просмотр.");
      }
      if (!isAdmin(req, this.env)) {
        this.limit("reg:" + ipKey, 10, 3600000);
        if (!telegram) this.limit("regLogin:" + String(b.login || "").trim().toLowerCase(), 10, 3600000);
      } // ключ админа обходит лимит только для автотестов
      const login = telegram ? "tg_"+tokenStr().slice(0,20) : String(b.login || "").trim().toLowerCase();
      if (!/^[a-z0-9_.-]{3,24}$/.test(login)) throw bad("Логин: 3–24 латинские буквы или цифры");
      if (!telegram && (String(b.password || "").length < 8 || String(b.password || "").length > MAX_PW_LEN)) throw bad("Пароль от 8 до " + MAX_PW_LEN + " символов");
      if (b.terms !== true) throw bad("Нужно принять правила и политику конфиденциальности");
      if (reservedNick(login) || reservedNick(String(b.name || ""))) throw bad("Такой ник нельзя: он похож на служебное слово (модератор, админ, поддержка и т. п.). Выбери другой");
      if (b.role !== "customer" && b.role !== "teen") throw bad("Выбери роль исполнителя или заказчика");
      const role = b.role;
      const rawAge = telegram && b.ageBand==="14-17" ? "under18" : b.ageBand;
      const age = rawAge === "18+" ? "18+" : (rawAge === "under18" || rawAge === "14-15" || rawAge === "16-17") ? "under18" : (!this.strictAccess && role === "customer" && !rawAge ? "18+" : null);
      if (!age) throw bad("Выбери возраст: до 18 лет или 18 и старше");
      const name = stripUnsafeUnicode(String(b.name || "")).trim().slice(0, 40);
      if (name.length < 2) throw bad("Напиши имя (можно выдуманное)");
      if (hasUnsafeHtmlInName(name)) throw bad("Убери HTML-теги и скрипты из имени");
      if (check(name, this.rules).severity) throw bad("Проверь ник. Убери контакты и запрещённые слова");
      if (this.one("SELECT id FROM users WHERE login=?", login)) throw bad("Такой логин уже занят");
      const parentContact = String(b.parentContact || "").trim().slice(0, 80) || null;
      const h = telegram ? {hash:"",salt:""} : await hashPw(String(b.password));
      if (this.one("SELECT id FROM users WHERE login=?", login)) throw bad("Такой логин уже занят");
      // Никогда не выдаём автоматическое согласие родителя несовершеннолетним (under18 всегда consent=0 до подтверждения родителем).
      const initialConsent = age === "18+" && !this.strictAccess ? 1 : 0;
      const id = this.tx(() => {
        const id = this.run("INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,created_at,terms_at,parent_contact) VALUES(?,?,?,?,?,?,?,?,?,?)", login, name, role, age, h.hash, h.salt, initialConsent, Date.now(), Date.now(), parentContact);
        if (join) {
          this.run("DELETE FROM tg_auth WHERE token=?",join.token);
          this.run("UPDATE users SET tg_user_id=?,tg_ever=1 WHERE id=?",join.tg_user_id,id);
          this.run("INSERT INTO tg_links(user_id,chat_id,linked_at) VALUES(?,?,?)",id,join.chat_id,Date.now());
        }
        return id;
      });
      this.countProduct("account_created");
      await this.rememberBrowser(id,b.browserKey,true);
      const token = this.startSession(req,id,SESSION_TTL);
      return { token, user: this.pub(this.one("SELECT * FROM users WHERE id=?", id)) };
    }
    if (p === "/auth/email/start" && M === "POST") {
      if (!mailChallengeAvailable(this.env)) throw new HttpError(404, "Вход по коду из почты недоступен");
      const email = readEmail(b.email);
      if (!email) throw bad("Проверь адрес почты");
      this.limit("emailLogin:ip:" + ipKey, 20, 3600000);
      this.limit("emailLogin:addr:" + email, 5, 3600000);
      const u = this.one("SELECT * FROM users WHERE verified_email=? AND status<>'deleted' AND role<>'moderator' AND demo=0", email);
      const id = tokenStr(), code = code6();
      const digest = await emailProof(this.env.XORUS_EMAIL_CODE_SECRET!, id, code);
      let testCode: string | undefined;
      if (u && u.locked_until <= Date.now()) {
        this.run("INSERT OR REPLACE INTO email_challenges(id,user_id,email,digest,expires_at,attempts,purpose) VALUES(?,?,?,?,?,0,'login')", id, u.id, email, digest, Date.now() + 10 * MINUTE);
        if (mailAvailable(this.env)) {
          if (!await sendMail(this.env, email, "Код входа XORUS", "Код для входа в XORUS: " + code + "\nДействует 10 минут. Никому его не сообщай.")) {
            this.run("DELETE FROM email_challenges WHERE id=?", id);
            throw new HttpError(503, "Письмо не отправилось. Попробуй позже.");
          }
        } else if (this.env.XORUS_TEST_MAIL === "1") {
          testCode = code;
        }
      }
      return { id, email, ...(testCode ? { testCode } : {}) };
    }
    if (p === "/auth/email/verify" && M === "POST") {
      if (!mailChallengeAvailable(this.env)) throw new HttpError(404, "Вход по коду из почты недоступен");
      this.limit("emailLogin:verify:ip:" + ipKey, 30, 3600000);
      if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code) || typeof b.id !== "string" || !/^[a-f0-9]{48}$/.test(b.id)) throw bad("Введи шесть цифр");
      const digest = await emailProof(this.env.XORUS_EMAIL_CODE_SECRET!, b.id, b.code);
      return this.tx(() => {
        const row = this.one("SELECT * FROM email_challenges WHERE id=? AND purpose='login' AND expires_at>?", b.id, Date.now());
        if (!row || row.attempts >= 5) return { result: "expired" };
        if (!safeEq(digest, row.digest)) {
          this.run("UPDATE email_challenges SET attempts=attempts+1 WHERE id=?", row.id);
          return { result: row.attempts === 4 ? "expired" : "incorrect" };
        }
        const u = this.one("SELECT * FROM users WHERE id=? AND status<>'deleted' AND role<>'moderator' AND demo=0", row.user_id);
        this.run("DELETE FROM email_challenges WHERE id=?", row.id);
        if (!u || u.verified_email !== row.email || u.locked_until > Date.now()) return { result: "expired" };
        const token = this.startSession(req, u.id, u.status === "banned" ? DAY : SESSION_TTL, true);
        return { result: "verified", token, user: this.pub(u) };
      });
    }
    if (p === "/auth/reset/start" && M === "POST") {
      // восстановление пароля: код приходит в Telegram или на подтверждённую почту. Ответ всегда одинаковый - нельзя узнать, есть ли такой аккаунт
      const lg = String(b.login || "").trim().toLowerCase();
      this.limit("rsip:" + (req.headers.get("CF-Connecting-IP") || "?"), 10, 3600000); this.limit("rs:" + lg, 3, 3600000);
      const u = this.one("SELECT * FROM users WHERE (login=? OR verified_email=?) AND pw_hash<>'' AND cloud_pw_hash IS NULL AND status<>'deleted' AND role<>'moderator'", lg, lg);
      const l = u ? this.one("SELECT chat_id FROM tg_links WHERE user_id=?", u.id) : null;
      const adminTest = isAdmin(req, this.env);
      const testMail = this.env.XORUS_TEST_MAIL === "1" && !mailAvailable(this.env);
      let localFixtureCode: string | undefined;
      const email = !l && mailChallengeAvailable(this.env) ? u?.verified_email : null;
      if (u && (l || email || adminTest)) {
        const code = code6();
        const digest = await sha256hex(u.id + ":" + code);
        const current = this.one("SELECT u.pw_hash,u.verified_email,l.chat_id FROM users u LEFT JOIN tg_links l ON l.user_id=u.id WHERE u.id=?", u.id);
        if (current?.pw_hash === u.pw_hash && current.chat_id === (l?.chat_id ?? null) && (!email || current.verified_email===email)) {
          this.run("INSERT OR REPLACE INTO pw_resets(user_id,code_hash,expires_at,attempts) VALUES(?,?,?,0)", u.id, digest, Date.now() + 10 * 60000);
          if (l && !adminTest) await this.tgRaw(l.chat_id, "XORUS · Код для нового пароля: " + code + "\nДействует 10 минут. Никому его не сообщай. Если это не ты — просто ничего не делай.");
          if (email && !adminTest && mailAvailable(this.env) && !await sendMail(this.env,email,"Восстановление пароля XORUS","Код для нового пароля: "+code+"\nДействует 10 минут.")) {
            this.run("DELETE FROM pw_resets WHERE user_id=? AND code_hash=?",u.id,digest);
          }
          if ((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && (adminTest || (testMail && email))) localFixtureCode = code;
        }
      }
      return { ok: true, text: "Если к аккаунту привязан способ восстановления, код отправлен в Telegram или на подтверждённую почту. Можно обратиться в раздел «Помощь».", ...((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && localFixtureCode ? { testCode: localFixtureCode } : {}) };
    }
    if (p === "/auth/reset/verify" && M === "POST") {
      const lg = String(b.login || "").trim().toLowerCase();
      this.limit("rvip:" + ipKey, 30, 3600000);
      this.limit("rv:" + lg, 15, 3600000);
      const code = String(b.code || "").replace(/\D/g, "");
      if (!/^\d{6}$/.test(code)) throw bad("Введи шесть цифр");
      const u = this.one("SELECT * FROM users WHERE (login=? OR verified_email=?) AND pw_hash<>'' AND cloud_pw_hash IS NULL AND status<>'deleted' AND role<>'moderator'", lg, lg);
      const digest = await sha256hex((u?.id || 0) + ":" + code);
      const row = u ? this.one("SELECT * FROM pw_resets WHERE user_id=?", u.id) : null;
      if (!u || !row || row.expires_at < Date.now() || row.attempts >= 5) return { result: "expired" };
      if (!safeEq(digest, row.code_hash)) {
        this.run("UPDATE pw_resets SET attempts=attempts+1 WHERE user_id=?", u.id);
        return { result: row.attempts === 4 ? "expired" : "incorrect" };
      }
      return { result: "verified" };
    }
    if (p === "/auth/reset/finish" && M === "POST") {
      const lg = String(b.login || "").trim().toLowerCase();
      this.limit("rfip:" + ipKey, 30, 3600000);
      this.limit("rf:" + lg, 15, 3600000);
      const u = this.one("SELECT * FROM users WHERE (login=? OR verified_email=?) AND pw_hash<>'' AND cloud_pw_hash IS NULL AND status<>'deleted' AND role<>'moderator'", lg, lg);
      const code = String(b.code || "").replace(/\D/g, "");
      const digest = await sha256hex((u?.id || 0) + ":" + code);
      const row = u ? this.one("SELECT * FROM pw_resets WHERE user_id=?", u.id) : null;
      if (!u || !row || row.expires_at < Date.now()) throw bad("Код устарел или не подходит. Запроси новый");
      if (row.attempts >= 5) { this.run("DELETE FROM pw_resets WHERE user_id=?", u.id); throw new HttpError(429, "Слишком много попыток. Запроси новый код"); }
      if (!safeEq(digest, row.code_hash)) { this.run("UPDATE pw_resets SET attempts=attempts+1 WHERE user_id=?", u.id); throw bad("Код устарел или не подходит. Запроси новый"); }
      const np = String(b.password || ""); if (np.length < 8 || np.length > MAX_PW_LEN) throw bad("Новый пароль — от 8 до " + MAX_PW_LEN + " символов");
      const h = await hashPw(np);
      this.tx(() => {
        if (!this.one("DELETE FROM pw_resets WHERE user_id=? AND code_hash=? AND expires_at>? AND attempts<5 RETURNING user_id", u.id, digest, Date.now())) throw bad("Код устарел или не подходит. Запроси новый");
        this.run("DELETE FROM tg_tokens WHERE user_id=?", u.id);
        this.run("UPDATE users SET pw_hash=?, pw_salt=?,locked_until=0 WHERE id=?", h.hash, h.salt, u.id);
        this.run("DELETE FROM email_challenges WHERE user_id=?",u.id);
        this.run("DELETE FROM sessions WHERE user_id=?", u.id);
      });
      this.live.close(u.id);
      this.securityEvent(u.id,"reset",deviceName(req));
      this.tgSend(u.id, "Пароль изменён. Если это был не ты — напиши в поддержку XORUS.");
      return { ok: true };
    }
    if (p === "/auth/logout-all" && M === "POST") {
      const me = this.auth(req);
      this.tx(() => {
        this.run("UPDATE users SET last_logout=? WHERE id=? AND role IN ('customer','teen')", Date.now(), me.id);
        this.run("DELETE FROM sessions WHERE user_id=?", me.id);
      });
      this.live.close(me.id);
      return {ok:true};
    }
    if (p === "/auth/logout" && M === "POST") {
      const token = bearer(req);
      const old=this.one("SELECT user_id,live_id FROM sessions WHERE token=?",token);
      if(old?.live_id)this.live.close(old.user_id,old.live_id);
      const now = Date.now();
      this.tx(() => {
        this.sql.exec("UPDATE users SET last_logout=? WHERE role IN ('customer','teen') AND id=(SELECT user_id FROM sessions WHERE token=? AND expires_at>?)", now, token, now);
        this.sql.exec("DELETE FROM sessions WHERE token=?", token);
      });
      return { ok: true };
    }

    if(p==="/auth/owner-login" && M==="POST") return this.ownerLogin(req,b);
    if(p==="/mod/owner/overview" && M==="GET"){
      const viewer=this.auth(req,false);
      if(!viewer || viewer.role!=="moderator" || this.modRole(viewer)!=="owner") throw new HttpError(403,"Только для владельца");
      const days=Number(url.searchParams.get("days"));
      return this.ownerOverview(viewer,[7,14,30].includes(days)?days:14);
    }

    if (p === "/tg/webhook" && M === "POST") {
      // только от Telegram: заголовок с секретом, выданным при setWebhook
      const got = req.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
      if (!this.tgOn() || !safeEq(got, String(this.env.XORUS_TG_SECRET))) throw new HttpError(404, "Нет такого адреса");
      await this.tgUpdate(b); return { ok: true };
    }

    const me = this.auth(req);
    const isMod = me.role === "moderator";
    if (p==="/profile/cloud-password" && M==="GET") return {enabled:!!me.cloud_pw_hash,hint:me.cloud_pw_hint||""};
    if (M==="POST" && (p==="/profile/cloud-password/set" || p==="/profile/cloud-password/disable")) {
      this.limit("cloud:"+me.id,10,10*MINUTE);
      const enable=p.endsWith("/set");
      if (me.cloud_pw_hash && (typeof b.currentPassword!=="string" || b.currentPassword.length>128 ||
        !await verifyPw(b.currentPassword,me.cloud_pw_hash,me.cloud_pw_salt))) throw bad("Неверный текущий облачный пароль");
      if (enable && (typeof b.password!=="string" || !b.password.trim() || b.password.length<6 || b.password.length>128)) throw bad("Пароль от 6 до 128 символов");
      const hint=enable ? stripUnsafeUnicode(String(b.hint||"")).trim().slice(0,100) : "";
      if (enable && hint.toLowerCase().includes(b.password.trim().toLowerCase())) throw bad("Не указывай пароль в подсказке");
      const h=enable ? await hashPw(b.password) : null;
      const current=this.auth(req);
      if (current.id!==me.id || current.cloud_pw_hash!==me.cloud_pw_hash) throw bad("Обнови страницу");
      this.tx(()=>{
        this.run("UPDATE users SET cloud_pw_hash=?,cloud_pw_salt=?,cloud_pw_hint=? WHERE id=?",h?.hash??null,h?.salt??null,hint,me.id);
        this.run("DELETE FROM tg_auth WHERE user_id=?",me.id);
        this.run("DELETE FROM pw_resets WHERE user_id=?",me.id);
      });
      return {enabled:enable,hint};
    }
    if (p==="/profile/email/start" && M==="POST") {
      if(!mailChallengeAvailable(this.env) || me.demo || isMod)throw new HttpError(404,"Подтверждение почты недоступно");
      const email=readEmail(b.email);
      if(!email)throw bad("Проверь адрес почты");
      this.limit("email:user:"+me.id,5,3600000);
      this.limit("email:ip:"+ipKey,30,3600000);
      await this.confirmPassword(me,b.password);
      const id=tokenStr(), code=code6();
      const digest=await emailProof(this.env.XORUS_EMAIL_CODE_SECRET!,id,code);
      this.assertCurrentPassword(me);
      this.run("INSERT OR REPLACE INTO email_challenges(id,user_id,email,digest,expires_at,attempts,purpose) VALUES(?,?,?,?,?,0,'verify')",id,me.id,email,digest,Date.now()+10*MINUTE);
      if (mailAvailable(this.env)) {
        if(!await sendMail(this.env,email,"Подтверждение почты XORUS","Код подтверждения: "+code+"\nДействует 10 минут.")){
          this.run("DELETE FROM email_challenges WHERE id=?",id);
          throw new HttpError(503,"Письмо не отправилось. Попробуй позже.");
        }
        return {id,email};
      }
      return {id,email, ...(this.env.XORUS_TEST_MAIL === "1" ? { testCode: code } : {})};
    }
    if (p==="/profile/email/verify" && M==="POST") {
      if(!mailChallengeAvailable(this.env) || me.demo || isMod)throw new HttpError(404,"Подтверждение почты недоступно");
      this.limit("email:verify:"+me.id,20,3600000);
      if(typeof b.code!=="string" || !/^\d{6}$/.test(b.code) || typeof b.id!=="string" || !/^[a-f0-9]{48}$/.test(b.id))throw bad("Введи шесть цифр");
      const digest=await emailProof(this.env.XORUS_EMAIL_CODE_SECRET!,b.id,b.code);
      this.assertCurrentPassword(me);
      return this.tx(()=>{
        const row=this.one("SELECT * FROM email_challenges WHERE id=? AND user_id=? AND expires_at>?",b.id,me.id,Date.now());
        if(!row || row.attempts>=5)return {result:"expired"};
        if(!safeEq(digest,row.digest)){
          this.run("UPDATE email_challenges SET attempts=attempts+1 WHERE id=?",row.id);
          return {result:row.attempts===4?"expired":"incorrect"};
        }
        if(this.one("SELECT 1 FROM users WHERE verified_email=? AND id<>?",row.email,me.id))throw bad("Этот адрес уже подтверждён в другом аккаунте");
        const hadEmail=me.verified_email;
        this.run("UPDATE users SET verified_email=? WHERE id=?",row.email,me.id);
        this.run("DELETE FROM email_challenges WHERE id=?",row.id);
        this.run("DELETE FROM pw_resets WHERE user_id=?",me.id);
        if(hadEmail && hadEmail!==row.email)this.notify(me.id,"Почта для восстановления изменена.");
        return {result:"verified"};
      });
    }
    if (me.demo && !isMod && (p==="/security" || p.startsWith("/security/"))) {
      throw new HttpError(403,"Управление сеансами доступно в личном аккаунте");
    }
    if (p==="/security" && M==="GET") {
      const now=Date.now();
      const sessions=this.q(`SELECT rowid, revoke_id AS id, device, created_at AS started, seen_at AS seen,
        token=? AS current, mfa FROM sessions WHERE user_id=? AND expires_at>? ORDER BY current DESC, created_at DESC`,me.s_token,me.id,now)
        .map(({rowid,...s})=>{
          if (!s.id) {
            s.id=crypto.randomUUID();
            this.run("UPDATE sessions SET revoke_id=? WHERE rowid=?",s.id,rowid);
          }
          return s;
        });
      const history=this.q(`SELECT event,device,created_at AS at FROM security_events
        WHERE user_id=? AND created_at>=? ORDER BY id DESC LIMIT 40`,me.id,now-30*DAY);
      return {sessions,history,canFreeze:!!me.pw_hash && (!me.demo || isMod),
        recovery:!isMod && !!me.pw_hash && !me.cloud_pw_hash && !!this.one("SELECT 1 FROM tg_links WHERE user_id=?",me.id) && this.tgOn()};
    }
    if (p==="/security/revoke" && M==="POST") {
      const target=this.one("DELETE FROM sessions WHERE user_id=? AND revoke_id=? AND token<>? RETURNING device,live_id",me.id,String(b.id||""),me.s_token);
      if (!target) throw new HttpError(404,"Сеанс уже завершён или недоступен");
      if (target.live_id) this.live.close(me.id,target.live_id);
      this.securityEvent(me.id,"revoked",target.device);
      return {ok:true};
    }
    if (p==="/security/freeze" && M==="POST") {
      await this.confirmPassword(me,b.password);
      const until=Date.now()+DAY;
      this.tx(()=>{
        this.run("UPDATE users SET locked_until=? WHERE id=?",until,me.id);
        this.run("DELETE FROM sessions WHERE user_id=?",me.id);
        this.run("DELETE FROM tg_tokens WHERE user_id=?",me.id);
        this.run("DELETE FROM pw_resets WHERE user_id=?",me.id);
        this.run("DELETE FROM mfa_codes WHERE user_id=?",me.id);
        this.securityEvent(me.id,"freeze",deviceName(req));
      });
      this.live.close(me.id);
      this.notify(me.id,"Вход заморожен на 24 часа. Все сеансы завершены.");
      return {ok:true,until};
    }
    if(M==="POST" && /^\/(?:tasks\/\d+\/respond|service-orders(?:\/\d+\/accept)?|chats\/\d+\/(?:offers|bid)|offers\/\d+\/accept|deals\/\d+\/pay|sites\/(?:\d+\/book|bookings\/\d+\/confirm))$/.test(p)
        && this.platform().new_deals_paused) {
      return Response.json({error:"Новые сделки временно на паузе. Активные сделки работают как обычно."},
        {status:503,headers:{"X-Xorus-Paused":"1"}});
    }
    if(M==="POST" && /^(?:\/sites\/(?:\d+\/book|bookings\/\d+\/confirm)|\/tasks(?:\/check|\/\d+\/respond)?|\/services|\/service-orders(?:\/\d+\/accept)?|\/chats\/\d+\/(?:offers|bid|terms(?:\/propose|\/confirm)?)|\/offers\/\d+\/accept)$/.test(p))this.requirePilotWork(me);
    if(p==="/live-ticket" && M==="POST"){
      if(!this.live.supported())throw new HttpError(404,"Обычное обновление");
      this.burst("live:"+me.id,40,60000);
      return {ticket:this.live.ticket(me.id,this.sessionId(me))};
    }
    if(p==="/push" && M==="GET"){
      return {key:await this.live.publicKey(),enabled:!!this.one("SELECT 1 FROM sessions WHERE token=? AND push_url IS NOT NULL",me.s_token)};
    }
    if(p==="/push" && M==="POST"){
      this.burst("push:"+me.id,12,60000);
      if(b.endpoint===null){this.run("UPDATE sessions SET push_url=NULL WHERE token=?",me.s_token);return {ok:true};}
      if(!validEndpoint(b.endpoint))throw bad("Сервис уведомлений этого браузера пока не поддерживается");
      this.sessionId(me);
      this.tx(()=>{
        this.run("UPDATE sessions SET push_url=NULL WHERE push_url=?",b.endpoint);
        this.run("UPDATE sessions SET push_url=? WHERE token=?",b.endpoint,me.s_token);
      });
      return {ok:true};
    }
    if(p==="/blocks" && M==="GET"){
      return {people:this.q("SELECT b.chat_id AS chatId,u.name FROM blocks b JOIN users u ON u.id=b.peer WHERE owner=? ORDER BY b.created_at DESC",me.id)};
    }
    if(p==="/blocks" && M==="POST"){
      const c=this.chatFor(me,integer(b.chatId)),peer=this.peerId(me,c);
      if(typeof b.block!=="boolean")throw bad("Выбери действие");
      if(b.block)this.tx(()=>{
        this.run("INSERT OR REPLACE INTO blocks VALUES(?,?,?,?)",me.id,peer,c.id,Date.now());
        this.run("UPDATE service_orders SET state='declined' WHERE customer_id=? AND teen_id=? AND state='pending'",c.customer_id,c.teen_id);
        this.run("UPDATE offers SET status='withdrawn',decided_at=? WHERE customer_id=? AND teen_id=? AND status='sent'",Date.now(),c.customer_id,c.teen_id);
      });
      else this.run("DELETE FROM blocks WHERE owner=? AND peer=?",me.id,peer);
      return {chatId:c.id};
    }
    if(p==="/profile/cover" && M==="POST"){
      if(!["none","orbit","grid","wave","facet"].includes(b.cover))throw bad("Выбери обложку");
      this.run("UPDATE users SET cover=? WHERE id=?",b.cover,me.id);
      return {ok:true};
    }
    if(p==="/parent/limits"&&M==="POST"&&me.role==="parent"){
      if(typeof b.orders!=="boolean"||typeof b.photos!=="boolean")throw bad("Выбери ограничения");
      if(!this.isParentOf(me.id,integer(b.teenId)))throw new HttpError(403,"Аккаунт не подключён");
      this.run("UPDATE parent_links SET no_orders=?,no_photos=? WHERE parent_id=? AND teen_id=?",+!b.orders,+!b.photos,me.id,b.teenId);
      this.notify(b.teenId,"Родитель обновил ограничения. Подробности в профиле.","profile");
      return this.parentOverview(me);
    }
    const until=this.restrictedUntil(me.id);
    if(M==="POST" && until && /^\/(?:tasks(?:\/check|\/\d+\/respond)?|services|service-orders(?:\/\d+\/accept)?|chats\/\d+\/(?:offers|messages|reaction|typing|bid|response-status|terms(?:\/propose|\/confirm)?)|offers\/\d+\/accept|deals\/\d+\/(?:pay|deliver)|me\/profile)$/.test(p))
      throw new HttpError(423,"На время проверки новые заказы и общение приостановлены. Поддержка доступна.");
    if(M==="POST"&&/^\/(?:tasks\/\d+\/respond|services|service-orders\/\d+\/accept|offers\/\d+\/accept)$/.test(p)
       &&this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_orders=1",me.id))throw new HttpError(403,"Родитель приостановил новые заказы.");


    if (p === "/auth/mfa/send" && M === "POST") {
      if (me.role !== "moderator" || me.s_mfa) return { ok: true, already: true };
      if(this.totpStatus(me.id).totp_enabled) return {ok:true,totp_enabled:true};
      const adminTest = isAdmin(req, this.env); // только автотесты: код в ответе, без Telegram
      this.limit("mfasendip:" + ipKey, 30, 600000);
      this.limit("mfasend:" + me.id, 3, 600000); this.limit("mfasendday:" + me.id, 15, DAY);
      const code = code6();
      const digest = await sha256hex(me.s_token + ":" + code);
      const l = this.one("SELECT chat_id FROM tg_links WHERE user_id=?", me.id);
      if (!l && !adminTest) throw new HttpError(409, "Сначала подключи Telegram — код придёт туда");
      const now = Date.now();
      this.run("INSERT OR REPLACE INTO mfa_codes(token,user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,0,?)", me.s_token, me.id, digest, now + 5 * 60000, now);
      if (!adminTest) { const st = await this.tgRaw(l.chat_id, "XORUS · Код входа модератора: " + code + "\nДействует 5 минут. Никому его не сообщай. Если это не ты — смени пароль."); if (st !== 200) throw new HttpError(502, "Telegram не принял сообщение. Проверь, что бот не заблокирован, и попробуй ещё раз"); }
      return { ok: true, ttl: 300, ...((typeof __XORUS_TEST_BUILD__ === "undefined" || __XORUS_TEST_BUILD__) && adminTest ? { testCode: code } : {}) };
    }
    if (p === "/auth/mfa/verify" && M === "POST") {
      if (me.role !== "moderator" || me.s_mfa) return { ok: true, already: true };
      if(this.totpStatus(me.id).totp_enabled) return this.verifyFactor(me,req,b.code,"login");
      this.limit("mfaverifyip:" + ipKey, 60, 3600000);
      this.limit("mfaverify:" + me.id, 20, 3600000);
      const digest = await sha256hex(me.s_token + ":" + String(b.code || "").replace(/\D/g, ""));
      if(this.totpStatus(me.id).totp_enabled) throw bad("Введи код 2FA");
      const row = this.one("SELECT * FROM mfa_codes WHERE token=?", me.s_token);
      if (!row || row.expires_at < Date.now()) { this.run("DELETE FROM mfa_codes WHERE token=?", me.s_token); throw bad("Код устарел. Запроси новый"); }
      if (row.attempts >= 5) { this.run("DELETE FROM mfa_codes WHERE token=?", me.s_token); throw new HttpError(429, "Слишком много попыток. Запроси новый код"); }
      if (!safeEq(digest, row.code_hash)) {
        this.run("UPDATE mfa_codes SET attempts=attempts+1 WHERE token=?", me.s_token); const left = 4 - row.attempts;
        if (left <= 0) { this.run("DELETE FROM mfa_codes WHERE token=?", me.s_token); throw new HttpError(429, "Слишком много попыток. Запроси новый код"); }
        throw bad("Неверный код. Осталось попыток: " + left);
      }
      this.tx(() => { this.run("DELETE FROM mfa_codes WHERE token=?", me.s_token); if (!this.one("UPDATE sessions SET mfa=1,confirmed=1 WHERE token=? AND expires_at>? RETURNING token",me.s_token,Date.now())) throw new HttpError(401,"Войди снова");
        this.recordLogin(me.id,deviceName(req)); });
      return { ok: true };
    }
    if (p === "/me") {
      if(M==="GET"&&url.searchParams.get("visible")==="1")this.run("UPDATE sessions SET seen_at=? WHERE token=? AND (seen_at IS NULL OR seen_at<?)",Date.now(),me.s_token,Date.now()-35000);
      if (M === "GET" && me.role === "customer" && me.status === "active" && url.searchParams.get("visible") === "1") {
        const now = Date.now();
        this.sql.exec("UPDATE sessions SET active_at=? WHERE token=? AND (active_at IS NULL OR active_at<=?)",
          now, me.s_token, now - 40_000);
      }
      const unread = this.one("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0", me.id).n;
      const chatUnread = isMod || me.role === "parent" ? { unreadMessages: 0, unreadChats: 0 } : this.chatUnreadSummary(me.id);
      const qs = this.one("SELECT COUNT(*) AS n FROM case_questions WHERE user_id=? AND answered_at IS NULL AND declined=0", me.id).n;
      const openCases = isMod && me.s_mfa ? this.one("SELECT COUNT(*) AS n FROM cases WHERE status='open'").n : 0;
      const mfa = isMod && !me.s_mfa ? { required: true, ...this.totpStatus(me.id), tgLinked: !!this.one("SELECT 1 AS x FROM tg_links WHERE user_id=?", me.id), canLink: !me.tg_ever, bot: this.tgOn() ? (this.env.XORUS_TG_USERNAME || "xoruswork_bot") : null } : null;
      let parent: any = null;
      if ((me.role==="teen" && !this.strictAccess) || (["teen","customer"].includes(me.role) && this.workEligibility(me).underage)) { const pl = this.one("SELECT consent, blocked_until FROM parent_links WHERE teen_id=?", me.id); parent = { linked: !!pl, consent: !!me.consent, blockedUntil: pl && pl.blocked_until > Date.now() ? pl.blocked_until : null }; }
      const limits=["teen","customer"].includes(me.role)?this.one("SELECT no_orders,no_photos FROM parent_links WHERE teen_id=?",me.id):null;
      const hasActivity = !!this.one(`SELECT 1 WHERE EXISTS(SELECT 1 FROM tasks WHERE customer_id=?1)
        OR EXISTS(SELECT 1 FROM chats WHERE teen_id=?1 AND inquiry=0)
        OR EXISTS(SELECT 1 FROM offers WHERE customer_id=?1)
        OR EXISTS(SELECT 1 FROM deals WHERE stage='paid' AND (customer_id=?1 OR teen_id=?1))`,me.id);
      return { telegramOnly:!!me.tg_user_id && !me.pw_hash, hasActivity, hasBio:!!me.about?.trim(), economy: this.economy(), eligibility:this.workEligibility(me), canSwitchMode: me.role === "teen" || me.role === "customer", dualReputation: ["teen", "customer"].includes(me.role) ? { teen: this.reputation(me.id, "teen"), customer: this.reputation(me.id, "customer") } : undefined, securityCenter:!me.demo || isMod, market:true, platform:this.platform(),live:this.live.supported(),until,limits,cover:me.cover,card:cardProgress(this.cardEarnings(me.id),me.card_skin),user: this.pub(me), reputation: ["teen", "customer"].includes(me.role) ? this.reputation(me.id, me.role) : undefined, avatarPending: !!(me.avatar_id && this.one("SELECT 1 AS x FROM files WHERE id=? AND astatus='pending'", me.avatar_id)), balance: this.balance(me.id), unread, unreadChats: chatUnread.unreadChats, unreadMessages: chatUnread.unreadMessages, questions: qs, openCases, testMoney: this.paymentMode() === "test", mfa, parent };
    }
    if (p === "/me/mode" && M === "POST") {
      if (me.role !== "teen" && me.role !== "customer") throw new HttpError(403, "Переключение режима доступно только для аккаунтов исполнителя и заказчика");
      if (me.status !== "active") throw new HttpError(403, "Аккаунт недоступен для переключения режима");
      const mode = b.mode === "customer" || b.mode === "teen" ? b.mode : "";
      if (!mode) throw bad("Выбери режим: исполнитель или заказчик");
      if (mode !== me.role) {
        this.run("UPDATE users SET role=? WHERE id=?", mode, me.id);
      }
      const updated = this.one("SELECT * FROM users WHERE id=?", me.id);
      return { ok: true, user: this.pub(updated), canSwitchMode: true, reputation: this.reputation(me.id, mode), dualReputation: { teen: this.reputation(me.id, "teen"), customer: this.reputation(me.id, "customer") }, balance: this.balance(me.id) };
    }
    if (p === "/me/export" && M === "GET") {
      const uid=me.id;
      const data={
        version:1, exportedAt:new Date().toISOString(),
        profile:this.one("SELECT id,login,name,role,about AS bio,age_band,verified_email AS email,created_at FROM users WHERE id=?",uid),
        sync:this.getUserSync(uid),
        tasks:this.q("SELECT id,title,descr,cat,price,days,status,created_at FROM tasks WHERE customer_id=?",uid),
        offers:[
          ...this.q(`SELECT 'response' AS kind,id,task_id,bid_price,bid_days,response_plan,response_experience,
            response_sample,response_question,withdrawn,created_at,
            (SELECT shown FROM messages WHERE chat_id=c.id AND sender_id=c.teen_id ORDER BY id LIMIT 1) AS text
            FROM chats c WHERE teen_id=? AND inquiry=0`,uid),
          ...this.q("SELECT 'offer' AS kind,id,task_id,amount,days,done_text,status,created_at FROM offers WHERE customer_id=?",uid)
        ],
        deals:this.q("SELECT id,task_id,stage,amount,fee,payout,days,created_at,updated_at FROM deals WHERE customer_id=? OR teen_id=?",uid,uid),
        reviews:this.q("SELECT deal_id,score,note,created_at,author=? AS written FROM reviews WHERE author=? OR recipient=?",uid,uid,uid),
        wallet:{balance:this.balance(uid),operations:this.q("SELECT id,deal_id,type,amount,test,created_at FROM ledger WHERE user_id=?",uid)}
      };
      // Sync may include arbitrary legacy settings. Drop credential fields at every depth.
      const body=JSON.stringify(data,(key,value)=>
        /password|pass_hash|pass_salt|pw_hash|pw_salt|secret|token|recovery_codes|totp/i.test(key) ? undefined : value);
      return new Response(body,{headers:{"Content-Type":"application/json; charset=utf-8",
        "Content-Disposition":'attachment; filename="xorus-my-data.json"',"Cache-Control":"no-store"}});
    }
    if (p === "/me/sync" && M === "GET") {
      return this.getUserSync(me.id);
    }
    if (p === "/me/sync" && (M === "POST" || M === "PUT")) {
      return this.saveUserSync(me.id, b);
    }
    if ((r = m(/^\/users\/(\d+)\/portfolio$/)) && M === "GET") {
      return { items: this.portfolioFor(+r[1], me) };
    }
    if (p === "/me/portfolio" && M === "POST") {
      return this.addPortfolioItem(me, b);
    }
    if (((r = m(/^\/me\/portfolio\/(\d+)$/)) && M === "DELETE") || ((r = m(/^\/me\/portfolio\/(\d+)\/delete$/)) && M === "POST")) {
      const item = this.one("SELECT * FROM portfolio_items WHERE id=? AND user_id=?", +r[1], me.id);
      if (!item) throw new HttpError(404, "Пример в портфолио не найден");
      this.run("DELETE FROM portfolio_items WHERE id=?", item.id);
      return { ok: true, items: this.portfolioFor(me.id, me) };
    }

    // Marketplace. A customer sends a structured request, never unsolicited free text.
    if (p === "/services" && M === "GET") {
      const customer = me.role === "customer" && me.status==="active";
      const profiles=new Map<number,Reputation|undefined>();
      const profile=(id:number)=>{
        if(!profiles.has(id))profiles.set(id,this.reputation(id,"teen"));
        return profiles.get(id);
      };
      const covers = new Map<number,number | undefined>();
      const coverFor = (id:number)=>{
        if(!covers.has(id)) covers.set(id,this.portfolioFor(id).find(item=>item.mediaType==="image")?.fileId);
        return covers.get(id);
      };
      const available = this.services(me.id,false,undefined,url.searchParams,customer);
      const saved = new Set(this.q("SELECT teen_id FROM favorite_people WHERE customer_id=?",me.id).map(x=>x.teen_id));
      const orders = this.q(`SELECT o.*, u.name AS other FROM service_orders o JOIN users u ON u.id=CASE WHEN o.teen_id=? THEN o.customer_id ELSE o.teen_id END
        WHERE o.teen_id=? OR o.customer_id=? ORDER BY o.state='pending' DESC,o.id DESC LIMIT 100`,me.id,me.id,me.id);
      return {
        total:available[0]?.total??0, services:available.map(s=>({...this.serviceCard(s), mine:s.teen_id===me.id,
          ...(customer ? {coverFileId:coverFor(s.teen_id),name:s.name, saved:saved.has(s.teen_id), reputation:profile(s.teen_id)} : {})})),
        orders:orders.map(o=>({id:o.id,title:o.title,price:o.price,days:o.days,state:o.state,chatId:o.chat_id,other:o.other})),
        favorites:customer ? this.q(`SELECT f.rowid AS favoriteId,coalesce((SELECT d.chat_id FROM deals d WHERE d.teen_id=f.teen_id AND d.customer_id=f.customer_id AND d.stage='paid' ORDER BY d.id DESC LIMIT 1),f.source_chat) AS chatId,u.name,u.id FROM favorite_people f JOIN users u ON f.teen_id=u.id
          WHERE f.customer_id=? AND u.status='active' AND u.consent=1 ORDER BY f.rowid DESC`,me.id)
          .filter(x=>!this.blockedPair(me.id,x.id) && this.availableTeen(x.id))
          .map(x=>({favoriteId:x.favoriteId,name:x.name,chatId:x.chatId,services:available.filter(s=>s.teen_id===x.id).map(s=>s.id),
            repeat:x.chatId ? this.one("SELECT d.id AS dealId,t.title,t.descr,t.cat,d.amount,d.days FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.chat_id=? AND d.stage IN ('paid','split') ORDER BY d.id DESC LIMIT 1",x.chatId) : null,
            reputation:profile(x.id)})) : []
      };
    }
    if (p==="/services" && M==="POST"){
      if(me.role!=="teen" || !this.availableTeen(me.id)) throw new HttpError(403,"Нужен активный профиль исполнителя с согласием родителя");
      this.burst("service:"+me.id,10,3600000);
      if(this.one("SELECT count(*) n FROM services WHERE teen_id=? AND active=1",me.id).n>=8) throw bad("Можно разместить до восьми услуг");
      const title=String(b.title||"").trim(), desc=String(b.desc||"").trim();
      const {amount,days}=this.terms(b.price,b.days);
      if(!this.platform().cats.includes(b.cat)||title.length<5||title.length>90||desc.length<10||desc.length>1200) throw bad("Проверь название, категорию и описание");
      if(unsupportedResult(desc)) throw bad(deliveryHelp);
      const reason=this.listingRisk(title,desc);
      if(reason) throw bad(reason);
      const id=this.run("INSERT INTO services(teen_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?)",me.id,title,desc,b.cat,amount,days,Date.now());
      return {id};
    }
    if((r=m(/^\/services\/(\d+)\/close$/)) && M==="POST"){
      if(!this.one("SELECT id FROM services WHERE id=? AND teen_id=?",+r[1],me.id)) throw new HttpError(404,"Услуга не найдена");
      this.run("UPDATE services SET active=0, paused=0 WHERE id=?",+r[1]);
      this.run("UPDATE service_orders SET state='cancelled' WHERE service_id=? AND state='pending'",+r[1]);
      return {ok:true};
    }
    if((r=m(/^\/services\/(\d+)\/edit$/)) && (M==="POST" || M==="PATCH")){
      const s=this.one("SELECT * FROM services WHERE id=? AND teen_id=? AND active=1",+r[1],me.id);
      if(!s) throw new HttpError(404,"Услуга не найдена");
      const title=String(b.title??s.title).trim(), desc=String(b.desc??b.descr??s.descr).trim(), cat=String(b.cat??s.cat);
      const {amount,days}=this.terms(b.price??s.price,b.days??s.days);
      if(!this.platform().cats.includes(cat)||title.length<5||title.length>90||desc.length<10||desc.length>1200) throw bad("Проверь название, категорию и описание");
      if(unsupportedResult(desc)) throw bad(deliveryHelp);
      const reason=this.listingRisk(title,desc);
      if(reason) throw bad(reason);
      this.run("UPDATE services SET title=?,descr=?,cat=?,price=?,days=? WHERE id=?",title,desc,cat,amount,days,s.id);
      return {ok:true, service:this.serviceCard(this.one("SELECT * FROM services WHERE id=?",s.id))};
    }
    if((r=m(/^\/services\/(\d+)\/pause$/)) && M==="POST"){
      const s=this.one("SELECT * FROM services WHERE id=? AND teen_id=? AND active=1",+r[1],me.id);
      if(!s) throw new HttpError(404,"Услуга не найдена");
      this.run("UPDATE services SET paused=1 WHERE id=?",s.id);
      return {ok:true, paused:true};
    }
    if((r=m(/^\/services\/(\d+)\/resume$/)) && M==="POST"){
      const s=this.one("SELECT * FROM services WHERE id=? AND teen_id=? AND active=1",+r[1],me.id);
      if(!s) throw new HttpError(404,"Услуга не найдена");
      this.run("UPDATE services SET paused=0 WHERE id=?",s.id);
      return {ok:true, paused:false};
    }
    if((p==="/favorites" || p==="/service-orders") && M==="POST"){
      if(me.role!=="customer" || me.status!=="active") throw new HttpError(403,"Только для заказчиков");
      if(p==="/favorites" && b.save===false && b.favoriteId){
        this.run("DELETE FROM favorite_people WHERE rowid=? AND customer_id=?",integer(b.favoriteId),me.id);
        return {ok:true};
      }
      const service=b.serviceId ? this.services(0,false,integer(b.serviceId))[0] : null;
      const dealRef=b.dealId ? this.dealFor(me,integer(b.dealId)) : null;
      const chat=b.chatId ? this.chatFor(me,integer(b.chatId)) : (dealRef ? this.chatFor(me, dealRef.chat_id) : null);
      if((!service && !chat) || (service && chat)) throw bad("Выбери услугу, сделку или чат");
      const teen=service?.teen_id ?? chat.teen_id;
      if(teen===me.id) throw new HttpError(403,"Нельзя оформить заказ у самого себя");
      if(!this.availableTeen(teen) || this.blockedPair(me.id,teen)) throw new HttpError(403,"Исполнитель сейчас недоступен");
      if(p==="/service-orders") this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",teen));
      if(p==="/favorites"){
        if(typeof b.save!=="boolean") throw bad("Выбери действие");
        if(b.save) this.run("INSERT INTO favorite_people(customer_id,teen_id,source_chat) VALUES(?,?,?) ON CONFLICT(customer_id,teen_id) DO UPDATE SET source_chat=coalesce(excluded.source_chat,source_chat)",me.id,teen,chat?.id??null);
        else this.run("DELETE FROM favorite_people WHERE customer_id=? AND teen_id=?",me.id,teen);
        return {ok:true};
      }
      const item=service || (dealRef && ["paid","split"].includes(dealRef.stage)
        ? this.one("SELECT t.*, d.amount AS original_amount, d.days AS original_days FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", dealRef.id)
        : this.one("SELECT t.*, d.amount AS original_amount,d.days AS original_days FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.chat_id=? AND d.stage IN ('paid','split') ORDER BY d.id DESC LIMIT 1",chat.id));
      if(!item) throw bad("Для повторного заказа нужна завершённая сделка");
      const title = b.title !== undefined ? String(b.title).trim().slice(0, 90) : item.title;
      const desc = (b.desc !== undefined || b.descr !== undefined) ? String(b.desc ?? b.descr).trim().slice(0, 1200) : item.descr;
      const { amount: finalPrice, days: finalDays } = this.terms(b.price ?? b.amount ?? (item.original_amount ?? item.price), b.days ?? (item.original_days ?? item.days), service ? 30 : Math.max(30,item.original_days));
      if (title.length < 5 || desc.length < 10) throw bad("Укажи название (от 5 символов) и ТЗ (от 10 символов)");
      if (unsupportedResult(desc)) throw bad(deliveryHelp);
      const risk = this.listingRisk(title, desc);
      if (risk) throw bad(risk);
      const now=Date.now();
      this.burst("order:"+me.id,12,3600000);
      if(this.one("SELECT 1 FROM service_orders WHERE customer_id=? AND teen_id=? AND (state='pending' OR (state='declined' AND created_at>?))",me.id,teen,now-DAY)) throw bad("Запрос уже отправлен. Дождись ответа или попробуй завтра");
      const id=this.run("INSERT INTO service_orders(customer_id,teen_id,service_id,title,descr,cat,price,days,created_at) VALUES(?,?,?,?,?,?,?,?,?)",me.id,teen,service?.id??null,title,desc,item.cat,finalPrice,finalDays,now);
      this.notify(teen,"Новый запрос на повторный заказ: «" + title + "» (" + finalPrice + " ₽). Открой «Услуги».","services");
      return {id, title, desc, price: finalPrice, days: finalDays};
    }
    if((r=m(/^\/service-orders\/(\d+)\/(accept|decline|cancel)$/)) && M==="POST"){
      const o=this.one("SELECT * FROM service_orders WHERE id=? AND state='pending'",+r[1]);
      const act=r[2];
      if(!o || me.id!==(act==="cancel" ? o.customer_id : o.teen_id)) throw new HttpError(404,"Запрос недоступен");
      if(act!=="accept"){
        this.run("UPDATE service_orders SET state=? WHERE id=?",act==="cancel"?"cancelled":"declined",o.id);
        return {ok:true};
      }
      if(!this.availableTeen(me.id)||this.blockedPair(o.customer_id,me.id)||!this.one("SELECT 1 FROM users WHERE id=? AND status='active'",o.customer_id)) throw new HttpError(403,"Сейчас открыть чат нельзя");
      this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",o.customer_id));
      const risk=this.listingRisk(o.title,o.descr);
      if(risk) throw bad(risk);
      const now=Date.now();
      const chatId=this.tx(()=>{
        const task=this.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at,private_teen,responses) VALUES(?,?,?,?,?,?,?,?,1)",o.customer_id,o.title,o.descr,o.cat,o.price,o.days,now,me.id);
        const chat=this.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,?,?,?,?)",task,me.id,o.customer_id,now,now);
        this.run("UPDATE service_orders SET state='accepted',chat_id=? WHERE id=?",chat,o.id);
        this.sys(chat,"Запрос принят. Уточни условия и оформи предложение сделки в XORUS.");
        return chat;
      });
      this.notify(o.customer_id,"Запрос принят. Уточни условия в чате.","chat:"+chatId);
      return {chatId};
    }
    if((r=m(/^\/tasks\/(\d+)\/candidates$/)) && M==="GET"){
      if(me.status!=="active" || !this.one("SELECT id FROM tasks WHERE id=? AND customer_id=?",+r[1],me.id)) throw new HttpError(404,"Задача не найдена");
      const rows=this.q(`SELECT c.*,u.name,t.price,t.days FROM chats c JOIN tasks t ON t.id=c.task_id JOIN users u ON u.id=c.teen_id
        WHERE c.task_id=? AND c.customer_id=? AND c.inquiry=0 AND c.frozen=0 AND c.restricted=0 ORDER BY c.id DESC`,+r[1],me.id);
      return {candidates:rows.filter(c=>this.availableTeen(c.teen_id)).map(c=>{
        const rep = this.reputation(c.teen_id,"teen");
        const pItems = this.portfolioFor(c.teen_id, me);
        return {
          chatId:c.id, userId:c.teen_id, name:c.name, reputation:rep,
          completedDeals: rep?.completed ?? 0, rating: rep?.rating ?? null, reviewCount: rep?.count ?? 0,
          portfolioCount: pItems.length + (rep?.portfolio?.length ?? 0), portfolioItems: pItems,
          price:c.bid_price??c.price, days:c.bid_days??c.days,
          bid:!!c.bid_price, saved:!!this.one("SELECT 1 FROM favorite_people WHERE teen_id=? AND customer_id=?",c.teen_id,me.id)
        };
      })};
    }
    if((r=m(/^\/chats\/(\d+)\/(bid|typing|reaction)$/)) && M==="POST"){
      const c=this.chatFor(me,+r[1]); this.assertOpen(me,c);
      const key=c.id+":"+me.id;
      if(r[2]==="typing"){
        this.burst("typing:"+me.id,45,60000);
        const now=Date.now();
        for(const [k,v] of this.typing) if(v<=now) this.typing.delete(k);
        if(b.active===true) this.typing.set(key,now+5500); else this.typing.delete(key);
      }else if(r[2]==="reaction"){
        const message=this.visibleText(c.id,b.messageId);
        if(!["👍","❤️","👏","✅",""].includes(b.emoji)) throw bad("Выбери реакцию");
        this.burst("react:"+me.id,60,60000);
        if(!b.emoji) this.run("DELETE FROM reactions WHERE message_id=? AND user_id=?",message.id,me.id);
        else this.run("INSERT INTO reactions(message_id,user_id,emoji) VALUES(?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji",message.id,me.id,b.emoji);
      }else{
        if(me.id!==c.teen_id || !me.consent || c.inquiry) throw new HttpError(403,"Условия предлагает исполнитель после отклика");
        const {amount,days}=this.terms(b.amount,b.days);
        if(!this.taskOpen(this.one("SELECT status,expires_at FROM tasks WHERE id=?",c.task_id)) || this.one("SELECT 1 FROM deals WHERE chat_id=? AND stage<>'cancelled'",c.id)) throw bad("Условия уже зафиксированы");
        this.burst("bid:"+me.id,12,3600000);
        this.run("UPDATE chats SET bid_price=?,bid_days=? WHERE id=?",amount,days,c.id);
        this.sys(c.id,"Исполнитель предлагает "+amount+" ₽ · срок в днях — "+days+". Это обсуждение условий.");
        this.notify(c.customer_id,"Исполнитель предложил новые условия","chat:"+c.id);
      }
      return {ok:true};
    }
    if(p==="/safety" && M==="GET"){
      return {cases:this.q(`SELECT id,type,status,created_at AS createdAt,updated_at AS updatedAt FROM cases WHERE reporter_id=?
        OR id IN (SELECT case_id FROM my_reports WHERE user_id=?) ORDER BY updated_at DESC LIMIT 100`,me.id,me.id)};
    }
    if(p==="/profile/style" && M==="POST"){
      const info=this.reputation(me.id,me.role);
      if(!info || !["teen","customer"].includes(me.role) || !["tiles","list"].includes(b.layout) ||
         !(b.badge==="" || badges(info).some(x=>x.unlocked && x.label===b.badge))) throw bad("Выбери доступную награду и оформление");
      this.run("INSERT OR REPLACE INTO profile_style(user_id,layout,badge) VALUES(?,?,?)",me.id,b.layout,b.badge);
      return {ok:true};
    }
    if(p==="/insights" && M==="GET") return this.insights(me.id);
    if (p === "/tg/status") { const l = this.one("SELECT linked_at FROM tg_links WHERE user_id=?", me.id); return { identity:!!me.tg_user_id, enabled: this.tgOn(), linked: !!l, linkedAt: l?.linked_at ?? null, bot: this.tgOn() ? (this.env.XORUS_TG_USERNAME || "xoruswork_bot") : null }; }
    if (p === "/tg/link" && M === "POST") {
      if (!this.tgOn()) throw new HttpError(404, "Уведомления в Telegram скоро появятся");
      if (isMod && !me.s_mfa && me.tg_ever) throw new HttpError(403, "Telegram уже привязан к этому модератору. Сменить его можно только после входа с кодом");
      if ((isMod && me.s_mfa) || (!isMod && !me.tg_user_id)) await this.confirmPassword(me,b.password);
      this.limit("tglink:" + me.id, 10, 3600000);
      this.run("DELETE FROM tg_tokens WHERE user_id=? OR expires_at<?", me.id, Date.now());
      const token = tokenStr().slice(0, 32); this.run("INSERT INTO tg_tokens(token,user_id,expires_at) VALUES(?,?,?)", token, me.id, Date.now() + 15 * 60000);
      return { url: "https://t.me/" + (this.env.XORUS_TG_USERNAME || "xoruswork_bot") + "?start=" + token, expiresIn: 900 };
    }
    if (p === "/tg/unlink" && M === "POST" && isMod) throw new HttpError(403, "Для модератора Telegram обязателен: туда приходит код входа. Привязать другой аккаунт можно кнопкой «Подключить Telegram»");
    if (p === "/tg/unlink" && M === "POST") {
      if (!me.tg_user_id) await this.confirmPassword(me,b.password);
      this.tgSend(me.id,"Уведомления XORUS отключены. Если это не ты, проверь сеансы в профиле.");
      this.securityEvent(me.id,"unlink",deviceName(req));
      this.run("DELETE FROM pw_resets WHERE user_id=?", me.id); this.run("DELETE FROM tg_links WHERE user_id=?", me.id); this.run("DELETE FROM tg_tokens WHERE user_id=?", me.id); return { ok: true }; }

    if (p === "/profile/card-skin" && M === "POST") {
      const skin: unknown = b.skin;
      if (!isCardSkinId(skin)) throw bad("Выбери оформление карты");
      this.burst("card-skin:" + me.id, 30, 60000);
      return this.tx(() => {
        const earned = this.cardEarnings(me.id);
        if (skinThreshold(skin) > earned) throw new HttpError(403, "Этот дизайн ещё закрыт");
        this.run("UPDATE users SET card_skin=? WHERE id=?", skin, me.id);
        return { card: cardProgress(earned, skin) };
      });
    }
    if (p === "/me/profile" && M === "GET") return { name: me.name, about: me.about || "", login: me.login, termsAt: me.terms_at ?? null, tgLinked: !!this.one("SELECT 1 AS x FROM tg_links WHERE user_id=?", me.id) };
    if (p === "/me/profile" && M === "POST") {
      this.burst("prof:" + me.id, 20, 3600000);
      const name = stripUnsafeUnicode(String(b.name ?? me.name)).trim().slice(0, 40); const about = stripUnsafeUnicode(String(b.about ?? me.about ?? "")).trim().slice(0, 300);
      if (name.length < 2) throw bad("Имя — минимум 2 символа");
      if (name !== me.name && reservedNick(name)) throw bad("Такой ник нельзя: он похож на служебное слово");
      if (hasUnsafeHtmlInName(name)) throw bad("Убери HTML-теги и скрипты из имени");
      for (const t of [name, about]) { const v = check(t, this.rules); if (v.severity) throw bad(v.rules.includes("contact") ? "В профиле не должно быть контактов и ссылок: всё общение — в чате XORUS" : "Текст не прошёл автопроверку безопасности"); }
      const cover = b.cover ?? me.cover ?? "none";
      if (!["none", "orbit", "grid", "wave", "facet"].includes(cover)) throw bad("Выбери обложку");
      this.run("UPDATE users SET name=?1, about=?2, cover=?3 WHERE id=?4 AND (name IS NOT ?1 OR about IS NOT ?2 OR cover IS NOT ?3)", name, about || null, cover, me.id);
      return { ok: true, user: this.pub(this.one("SELECT * FROM users WHERE id=?", me.id)) };
    }
    if (p === "/me/password" && M === "POST") {
      this.limit("pwch:" + me.id, 10, 3600000);
      const oldPw = String(b.old || "");
      if (oldPw.length > MAX_PW_LEN || !await verifyPw(oldPw, me.pw_hash, me.pw_salt)) throw bad("Текущий пароль не подходит");
      const np = String(b.password || ""); if (np.length < 8 || np.length > MAX_PW_LEN) throw bad("Новый пароль — от 8 до " + MAX_PW_LEN + " символов"); if (np === oldPw) throw bad("Новый пароль совпадает со старым");
      const h = await hashPw(np);
      this.assertCurrentPassword(me);
      this.tx(() => { this.run("DELETE FROM pw_resets WHERE user_id=?", me.id); this.run("DELETE FROM tg_tokens WHERE user_id=?", me.id); this.run("UPDATE users SET pw_hash=?, pw_salt=? WHERE id=?", h.hash, h.salt, me.id); this.run("DELETE FROM sessions WHERE user_id=? AND token<>?", me.id, me.s_token); });
      this.live.closeExcept(me.id, me.s_live);
      this.tgSend(me.id, "Пароль изменён. Остальные входы завершены. Если это был не ты — напиши в поддержку XORUS.");
      return { ok: true };
    }
    if (p === "/me/delete" && M === "POST") {
      if (isMod) throw new HttpError(403, "Аккаунт модератора удаляет администратор");
      if (me.demo) throw new HttpError(403, "Этот аккаунт удалить нельзя");
      this.limit("del:" + me.id, 10, 3600000);
      if (me.tg_user_id && !me.pw_hash) await this.confirmPassword(me,b.password);
      else {
        const delPw = String(b.password || "");
        if (delPw.length > MAX_PW_LEN || !await verifyPw(delPw, me.pw_hash, me.pw_salt)) throw bad("Пароль не подходит");
        this.assertCurrentPassword(me);
      }
      const active = this.one("SELECT COUNT(*) AS n FROM deals WHERE (teen_id=? OR customer_id=?) AND stage IN ('accepted','held','delivered','dispute')", me.id, me.id).n;
      if (active) throw new HttpError(409, "Сначала заверши или отмени сделки: активных — " + active);
      const openCase = this.one("SELECT COUNT(*) AS n FROM cases WHERE (teen_id=? OR adult_id=?) AND status='open'", me.id, me.id).n;
      if (openCase) throw new HttpError(409, "Идёт проверка с твоим участием. Удалить аккаунт можно после её завершения");
      const bal = this.balance(me.id);
      if (bal >= WITHDRAW_MIN) throw new HttpError(409, "На балансе " + bal + " ₽. Сначала выведи деньги");
      if (bal > 0 && b.forfeitSmallBalance !== true) {
        throw new HttpError(
          409,
          "На балансе " + bal + " ₽ — меньше минимального вывода (" + WITHDRAW_MIN + " ₽). Подтверди аннулирование остатка для удаления аккаунта.",
          { code: "SMALL_BALANCE_CONFIRM", balance: bal, minWithdraw: WITHDRAW_MIN }
        );
      }
      const now = Date.now();
      this.tx(() => {
        if (bal > 0) {
          this.ledgerAdd(me.id, null, "account_close_forfeit", -bal, "Аннулирование остатка (" + bal + " ₽, ниже минимального вывода " + WITHDRAW_MIN + " ₽) при удалении аккаунта");
          this.ledgerAdd(-1, null, "forfeit_in", bal, "Остаток ниже порога вывода при удалении аккаунта №" + me.id);
        }
        const files = this.q("SELECT id FROM files WHERE owner_id=? AND kind='avatar'", me.id);
        for (const f of files) { this.run("DELETE FROM file_chunks WHERE file_id=?", f.id); this.run("DELETE FROM files WHERE id=?", f.id); }
        this.run("DELETE FROM consult_profiles WHERE user_id=?",me.id);
        this.run("DELETE FROM reviews WHERE author=? OR recipient=?", me.id, me.id);
        this.run("DELETE FROM showcase WHERE teen_id=? OR deal_id IN (SELECT id FROM deals WHERE customer_id=?)", me.id, me.id);
        this.run("DELETE FROM security_events WHERE user_id=?",me.id);
        this.run("DELETE FROM email_challenges WHERE user_id=?",me.id);
        this.run("UPDATE users SET verified_email=NULL,age_verified_at=NULL WHERE id=?",me.id);
        this.run("UPDATE users SET status='deleted', last_logout=NULL, deleted_at=?, name='Удалённый аккаунт', login=?, about=NULL, parent_contact=NULL, avatar_id=NULL, pw_hash='', pw_salt='', cloud_pw_hash=NULL, cloud_pw_salt=NULL, cloud_pw_hint=NULL WHERE id=?", now, "deleted-" + me.id, me.id);
        this.run("UPDATE tasks SET status='hidden' WHERE customer_id=? AND status='open'", me.id);
        this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE (customer_id=? OR teen_id=?) AND status='sent'", now, me.id, me.id);
        this.run("DELETE FROM browser_keys WHERE user_id=?",me.id);
        this.run("DELETE FROM pw_resets WHERE user_id=?", me.id); this.run("DELETE FROM tg_links WHERE user_id=?", me.id); this.run("DELETE FROM tg_tokens WHERE user_id=?", me.id);
        this.run("DELETE FROM parent_invites WHERE teen_id=?", me.id);
        if (me.role === "teen" || me.role === "customer") this.run("DELETE FROM parent_links WHERE teen_id=?", me.id);
        if (me.role === "parent") { for (const l of this.q("SELECT teen_id FROM parent_links WHERE parent_id=?", me.id)) { this.run("UPDATE users SET consent=0 WHERE id=? AND consent IS NOT 0", l.teen_id); this.notify(l.teen_id, "Родитель удалил свой аккаунт. Согласие снято — отправь новую ссылку для родителя из профиля."); } this.run("DELETE FROM parent_links WHERE parent_id=?", me.id); }
        this.run("DELETE FROM notifications WHERE user_id=?", me.id);
        this.run("DELETE FROM sessions WHERE user_id=?", me.id);
      });
      this.live.close(me.id);
      return { ok: true };
    }
    if(p==="/safety/quiet" && M==="POST"){
      const chat=this.chatFor(me,integer(b.chatId));
      if(chat.frozen || chat.restricted)throw bad("Чат уже остановлен.");
      const prior=this.one("SELECT id FROM cases WHERE type='quiet' AND review_chat=? AND reporter_id=? AND status='open'",chat.id,me.id);
      if(prior)return {id:prior.id};
      this.limit("quiet:"+me.id,6,3600000);
      // A separate case has no public chat, parent or payment association.
      const snapshot=this.q(`SELECT id,sender_id,shown,created_at FROM messages
        WHERE chat_id=? AND kind='text' AND deleted=0 AND held=0 ORDER BY id DESC LIMIT 20`,chat.id)
        .reverse().map(m=>({id:m.id,at:m.created_at,from:m.sender_id===me.id?"Автор обращения":"Собеседник",text:m.shown}));
      const note=String(b.note||"").trim().slice(0,400);
      const now=Date.now();
      const id=this.tx(()=>{
        const id=this.run(`INSERT INTO cases(type,level,status,review_chat,review_snapshot,reporter_id,reason,suggestion,suggestion_why,created_at,updated_at)
          VALUES('quiet','high','open',?,?,?,?,'close',?,?,?)`,chat.id,JSON.stringify(snapshot),me.id,note||"Проверить последние сообщения",
          "Оцени переписку и ответь автору. При опасности останови чат для отдельной проверки.",now,now);
        this.caseLog(id,me.id,"opened","Запрошена тихая проверка. Уведомление собеседнику не отправлялось.");
        return id;
      });
      this.alert(id,"high");
      return {id};
    }
    if (p === "/support/tickets" && M === "GET") {
      const dealFilter = url.searchParams.get("dealId") ? integer(url.searchParams.get("dealId")) : 0;
      const rows = dealFilter
        ? this.q("SELECT * FROM support_tickets WHERE user_id=? AND deal_id=? ORDER BY updated_at DESC LIMIT 50", me.id, dealFilter)
        : this.q("SELECT * FROM support_tickets WHERE user_id=? ORDER BY updated_at DESC LIMIT 50", me.id);
      return { tickets: rows.map((t: any) => this.supportTicketOut(t)) };
    }
    if ((p === "/support" || p === "/support/tickets") && M === "POST") {
      this.limit("sup:" + me.id, 15, DAY);
      const text = String(b.text || "").trim().slice(0, 1000); if (text.length < 10) throw bad("Опиши вопрос подробнее — хотя бы пару предложений");
      const topic = ["Аккаунт", "Деньги", "Сделка", "Безопасность", "Другое"].includes(b.topic) ? b.topic : (b.dealId ? "Сделка" : "Другое");
      let dealId: number | null = null;
      if (b.dealId != null && b.dealId !== "") {
        const d = this.dealFor(me, integer(b.dealId));
        dealId = d.id;
      }
      const now = Date.now();
      const created = this.tx(() => {
        const caseId = this.run("INSERT INTO cases(level,type,status,deal_id,reporter_id,reason,summary,created_at,updated_at) VALUES('normal','support','open',?,?,?,?,?,?)", dealId, me.id, topic + ": " + text, "Обращение в поддержку · " + topic + (dealId ? " (сделка №" + dealId + ")" : ""), now, now);
        this.caseLog(caseId, me.id, "opened", "Обращение в поддержку (" + topic + ")");
        const ticketId = this.run("INSERT INTO support_tickets(user_id,deal_id,topic,status,case_id,created_at,updated_at) VALUES(?,?,?,'open',?,?,?)", me.id, dealId, topic, caseId, now, now);
        this.run("INSERT INTO support_messages(ticket_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?)", ticketId, me.id, me.role, text, now);
        return { caseId, ticketId };
      });
      this.tgMods("Новое обращение в поддержку №" + created.ticketId + " (" + topic + ")", "mod:" + created.caseId);
      const ticket = this.supportTicketOut(this.one("SELECT * FROM support_tickets WHERE id=?", created.ticketId));
      return { ok: true, id: p === "/support" ? created.caseId : created.ticketId, ticketId: created.ticketId, caseId: created.caseId, ticket };
    }
    if ((r = m(/^\/support\/tickets\/(\d+)$/)) && M === "GET") {
      const t = this.one("SELECT * FROM support_tickets WHERE id=?", +r[1]);
      if (!t || (!isMod && t.user_id !== me.id)) throw new HttpError(404, "Обращение не найдено");
      return { ticket: this.supportTicketOut(t) };
    }
    if ((r = m(/^\/support\/tickets\/(\d+)\/reply$/)) && M === "POST") {
      const t = this.one("SELECT * FROM support_tickets WHERE id=? AND user_id=?", +r[1], me.id);
      if (!t) throw new HttpError(404, "Обращение не найдено");
      const text = String(b.text || "").trim().slice(0, 1000);
      if (text.length < 2) throw bad("Напиши сообщение");
      const now = Date.now();
      this.tx(() => {
        this.run("INSERT INTO support_messages(ticket_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?)", t.id, me.id, me.role, text, now);
        this.run("UPDATE support_tickets SET status='open', updated_at=? WHERE id=?", now, t.id);
        if (t.case_id) {
          this.run("UPDATE cases SET status='open', updated_at=? WHERE id=?", now, t.case_id);
          this.caseLog(t.case_id, me.id, "support_reply", "Пользователь продолжил обращение");
        }
      });
      if (t.case_id) this.tgMods("Продолжение обращения №" + t.id + " (" + t.topic + ")", "mod:" + t.case_id);
      return { ok: true, ticket: this.supportTicketOut(this.one("SELECT * FROM support_tickets WHERE id=?", t.id)) };
    }
    if ((r = m(/^\/tasks\/(\d+)\/close$/)) && M === "POST") {
      const t = this.one("SELECT * FROM tasks WHERE id=? AND customer_id=?", +r[1], me.id); if (!t) throw new HttpError(404, "Задача не найдена");
      if (t.status !== "open") throw bad("Задача уже закрыта");
      const now = Date.now();
      this.tx(() => {
        this.run("UPDATE tasks SET status='closed' WHERE id=? AND status IS NOT 'closed'", t.id);
        for (const x of this.q("SELECT * FROM offers WHERE task_id=? AND status='sent'", t.id)) { this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE id=?", now, x.id); }
        for (const c of this.q("SELECT id, teen_id FROM chats WHERE task_id=?", t.id)) { this.sys(c.id, "Заказчик снял задачу с публикации."); }
      });
      for (const c of this.q("SELECT teen_id, id FROM chats WHERE task_id=?", t.id)) this.notify(c.teen_id, "Заказчик снял задачу «" + t.title + "»", "chat:" + c.id);
      return { ok: true };
    }

    if (p === "/task-feed" && M === "GET") return this.taskFeed(url.searchParams,me);
    if (p === "/tasks" && M === "GET") {
      return this.catalogPage(url.searchParams,me);
    }
    if ((r = m(/^\/tasks\/(\d+)$/)) && M === "GET") {
      const t = this.one(TASK_SELECT + " WHERE t.id=?", Date.now(), +r[1]);
      if (!this.canReadTask(me, t)) throw new HttpError(404, "Задача не найдена");
      const responded = me.role === "teen" ? this.one("SELECT id, inquiry FROM chats WHERE task_id=? AND teen_id=? AND withdrawn=0", t.id, me.id) : null;
      const revisions = this.taskRevisionsOut(t.id);
      return { rates: this.rates(), revisions, task: { ...this.taskOut(t, !!responded && !responded.inquiry), ...this.customerCards(t.customer_id).get(t.customer_id),
        reputation: this.reputation(t.customer_id, "customer") }, chatId: responded?.id ?? null, inquiry: !!responded?.inquiry, questionsEnabled: true };
    }
    if ((r = m(/^\/tasks\/(\d+)\/edit$/)) && (M === "POST" || M === "PATCH")) {
      const t = this.one("SELECT * FROM tasks WHERE id=? AND customer_id=?", +r[1], me.id);
      if (!t) throw new HttpError(404, "Задача не найдена");
      if (t.status !== "open" || this.one("SELECT 1 FROM deals WHERE task_id=? AND stage NOT IN ('cancelled','refunded')", t.id) || this.one("SELECT 1 FROM offers WHERE task_id=? AND status='accepted'", t.id)) {
        throw new HttpError(409, "Открытую задачу нельзя редактировать после закрытия или заключения сделки");
      }
      const title = b.title !== undefined ? String(b.title).trim().slice(0, 90) : t.title;
      const descr = (b.desc !== undefined || b.descr !== undefined) ? String(b.desc ?? b.descr).trim().slice(0, 1200) : t.descr;
      const price = (b.price !== undefined || b.budget !== undefined) ? integer(b.price ?? b.budget) : t.price;
      const days = b.days !== undefined ? integer(b.days) : t.days;
      if (title.length < 5) throw bad("Название — минимум 5 символов");
      if (descr.length < 10) throw bad("Опиши задачу подробнее");
      if (!(price >= TASK_MIN && price <= 50000)) throw bad("Бюджет от " + TASK_MIN + " до 50 000 ₽");
      if (!(days >= 1 && days <= 30)) throw bad("Срок от 1 до 30 дней");
      if (unsupportedResult(descr)) throw bad(deliveryHelp);
      const why = checkTask(title + " " + descr, this.rules) || listingWarning(title + " " + descr);
      const kv = check(title + " " + descr, this.rules);
      if (why) throw bad(why);
      if (kv.severity) throw bad("В задаче не должно быть контактов и ссылок");
      const changes: { field: string; from: string | number; to: string | number }[] = [];
      if (title !== t.title) changes.push({ field: "title", from: t.title, to: title });
      if (descr !== t.descr) changes.push({ field: "desc", from: t.descr, to: descr });
      if (price !== t.price) changes.push({ field: "price", from: t.price, to: price });
      if (days !== t.days) changes.push({ field: "days", from: t.days, to: days });
      if (!changes.length) return { ok: true, changed: false, substantial: false, notified: 0, task: { ...this.taskOut({ ...t, cust_name: me.name }, false), ...this.customerCards(me.id).get(me.id) }, revisions: this.taskRevisionsOut(t.id) };
      const substantial = price !== t.price || days !== t.days || title !== t.title || Math.abs(descr.length - t.descr.length) >= 15 || descr !== t.descr;
      const now = Date.now();
      this.tx(() => {
        this.run("UPDATE tasks SET title=?, descr=?, price=?, days=? WHERE id=?", title, descr, price, days, t.id);
        this.run("INSERT INTO task_revisions(task_id,author_id,changes,created_at) VALUES(?,?,?,?)", t.id, me.id, JSON.stringify(changes), now);
      });
      let notified = 0;
      if (substantial) {
        const responders = this.q("SELECT id, teen_id FROM chats WHERE task_id=? AND inquiry=0", t.id);
        const summary = changes.map(c => c.field === "price" ? "бюджет " + c.to + " ₽" : c.field === "days" ? "срок " + c.to + " дн." : c.field === "title" ? "название" : "описание").join(", ");
        for (const ch of responders) {
          this.sys(ch.id, "Заказчик обновил задачу (" + summary + "). Проверь актуальные условия.");
          this.notify(ch.teen_id, "Изменилась задача «" + title + "» (" + summary + ")", "task:" + t.id);
          notified++;
        }
      }
      const updated = this.one(TASK_SELECT + " WHERE t.id=?", now, t.id);
      return { ok: true, changed: true, substantial, notified, task: { ...this.taskOut(updated, false), ...this.customerCards(me.id).get(me.id) }, revisions: this.taskRevisionsOut(t.id) };
    }
    if ((r = m(/^\/tasks\/(\d+)\/extend$/)) && M === "POST") {
      const t = this.one("SELECT * FROM tasks WHERE id=? AND customer_id=?", +r[1], me.id);
      if (!t) throw new HttpError(404, "Задача не найдена");
      if (t.status !== "open") throw bad("Продлить можно только открытую задачу");
      const addDays = Math.min(30, Math.max(1, integer(b.days ?? 14) || 14));
      const now = Date.now();
      const base = Math.max(now, Number(t.expires_at || 0));
      const nextExpires = base + addDays * DAY;
      this.run("UPDATE tasks SET expires_at=? WHERE id=?", nextExpires, t.id);
      return { ok: true, expiresAt: nextExpires, expired: false };
    }
    if ((r = m(/^\/tasks\/(\d+)\/unpublish$/)) && M === "POST") {
      const t = this.one("SELECT * FROM tasks WHERE id=? AND customer_id=?", +r[1], me.id);
      if (!t) throw new HttpError(404, "Задача не найдена");
      if (t.status !== "open") throw bad("Задача уже снята или закрыта");
      if (this.one("SELECT 1 FROM deals WHERE task_id=? AND stage NOT IN ('cancelled','refunded')", t.id)) throw new HttpError(409, "По задаче уже идёт сделка");
      const now = Date.now();
      this.tx(() => {
        this.run("UPDATE tasks SET status='unpublished' WHERE id=?", t.id);
        for (const x of this.q("SELECT * FROM offers WHERE task_id=? AND status='sent'", t.id)) {
          this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE id=?", now, x.id);
        }
        for (const c of this.q("SELECT id FROM chats WHERE task_id=?", t.id)) {
          this.sys(c.id, "Заказчик снял задачу с публикации.");
        }
      });
      for (const c of this.q("SELECT teen_id, id FROM chats WHERE task_id=?", t.id)) this.notify(c.teen_id, "Заказчик снял задачу «" + t.title + "» с публикации", "chat:" + c.id);
      return { ok: true, status: "unpublished" };
    }
    if ((r = m(/^\/tasks\/(\d+)\/republish$/)) && M === "POST") {
      const t = this.one("SELECT * FROM tasks WHERE id=? AND customer_id=?", +r[1], me.id);
      if (!t) throw new HttpError(404, "Задача не найдена");
      if (this.one("SELECT 1 FROM deals WHERE task_id=? AND stage NOT IN ('cancelled','refunded')", t.id)) throw new HttpError(409, "По задаче уже заключена сделка");
      const now = Date.now();
      const nextExpires = now + 14 * DAY;
      this.run("UPDATE tasks SET status='open', expires_at=? WHERE id=?", nextExpires, t.id);
      return { ok: true, status: "open", expiresAt: nextExpires };
    }
    if ((p === "/tasks" || p === "/tasks/check") && M === "POST") {
      if (me.role !== "customer") throw new HttpError(403, "Задачи публикуют заказчики");
      this.burst(p + ":" + me.id, p==="/tasks/check"?30:10, 3600000);
      if (me.status !== "active") throw new HttpError(403, "Аккаунт на проверке");
      const title = String(b.title || "").trim().slice(0, 90); const descr = String(b.desc || "").trim().slice(0, 1200);
      const cat = this.platform().cats.includes(b.cat) ? b.cat : null; const price = integer(b.price); const days = integer(b.days);
      if (b.online === false || b.offline) throw bad("Офлайн-задачи в первой версии создать нельзя: только онлайн");
      if (title.length < 5) throw bad("Название — минимум 5 символов");
      if (descr.length < 10) throw bad("Опиши задачу подробнее");
      if (!cat) throw bad("Выбери категорию");
      if (!(price >= TASK_MIN && price <= 50000)) throw bad("Бюджет от " + TASK_MIN + " до 50 000 ₽");
      if (!(days >= 1 && days <= 30)) throw bad("Срок от 1 до 30 дней");
      const requestedFormat = b.deliveryFormat;
      if (requestedFormat != null && !isTaskDeliveryFormat(requestedFormat)) throw bad("Выбери поддерживаемый формат результата");
      const requestId = typeof b.requestId === "string" && /^[a-f0-9-]{36}$/.test(b.requestId) ? b.requestId : null;
      if (b.requestId != null && !requestId) throw bad("Открой форму и попробуй снова");
      if (requestId && !requestedFormat) throw bad("Выбери формат результата");
      if (requestId && p==="/tasks") {
        const previous=this.one("SELECT id FROM tasks WHERE customer_id=? AND request_id=?",me.id,requestId);
        if(previous)return {ok:true,id:previous.id};
      }
      if(unsupportedResult(descr)) throw bad(deliveryHelp);
      const why = checkTask(title + " " + descr, this.rules) || listingWarning(title+" "+descr);
      const kv = check(title + " " + descr, this.rules);
      if (why) return { ok: false, blocked: true, reason: why };
      if (kv.severity) return { ok: false, blocked: true, reason: kv.rules.includes("contact") ? "В задаче не должно быть контактов и ссылок: всё общение — в чате XORUS" : "Задача не прошла автопроверку безопасности" };
      if(p==="/tasks/check") return {ok:true};
      const nowCreate = Date.now();
      const ttlDays = Math.max(1, Math.min(30, Number(this.env.XORUS_TASK_TTL_DAYS) || 14));
      const id = this.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at,expires_at,delivery_format,request_id) VALUES(?,?,?,?,?,?,?,?,?,?)", me.id, title, descr, cat, price, days, nowCreate, nowCreate + ttlDays * DAY, requestedFormat ?? null, requestId);
      this.countProduct("task_published");
      return { ok: true, id };
    }
    if (p === "/my/tasks" || p === "/me/tasks") {
      const card=this.customerCards(me.id).get(me.id);
      return { tasks: this.q(`SELECT t.*, ${ACTIVE_RESPONSES} AS active_responses, ? AS cust_name FROM tasks t WHERE customer_id=? ORDER BY id DESC`, me.name, me.id).map((t) => ({ ...this.taskOut(t, false), ...card, revisions: this.taskRevisionsOut(t.id) })) };
    }
    if ((r = m(/^\/tasks\/(\d+)\/respond$/)) && M === "POST") {
      if (me.role !== "teen") throw new HttpError(403, "Переключись в режим исполнителя");
      if (!me.consent) throw new HttpError(403, "Нужно согласие родителя.");
      if (me.status !== "active") throw new HttpError(403, "Аккаунт на проверке");
      const t = this.one("SELECT * FROM tasks WHERE id=? AND private_teen IS NULL", +r[1]);
      if (!this.taskOpen(t)) throw new HttpError(404, "Задача уже закрыта");
      if (t.customer_id === me.id) throw new HttpError(403, "На свою задачу откликнуться нельзя");
      this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",t.customer_id));
      if(this.block(t.customer_id,me.id)||this.restrictedUntil(t.customer_id))throw new HttpError(403,"Отклик сейчас недоступен");
      const question = b.question === true;
      const bid=!question && (b.amount!=null || b.days!=null) ? this.terms(b.amount,b.days) : null;
      const ex = this.one("SELECT * FROM chats WHERE task_id=? AND teen_id=?", t.id, me.id);
      if (ex && !ex.withdrawn && (!ex.inquiry || question)) return { chatId: ex.id };
      if (ex) this.assertOpen(me, ex);
      if (!question && this.responseCounts(t).responsesFull) throw new HttpError(409,"Отклики на эту задачу уже набраны");
      const plan = this.safeResponseField(b.plan);
      const experience = this.safeResponseField(b.experience);
      const sample = this.safeResponseField(b.sample);
      const clarification = this.safeResponseField(typeof b.question === "string" ? b.question : b.clarifyingQuestion);
      if (plan || experience || sample || clarification) {
        if (question) throw bad("Добавь детали в отклик");
        if (this.listingRisk([b.text,plan,experience,sample,clarification].filter(Boolean).join(" "), "")) throw bad("Убери контакты и ссылки из отклика");
      }
      if (b.question !== undefined && typeof b.question !== "boolean" && typeof b.question !== "string") throw bad("Уточни тип отклика");
      if (b.text != null && typeof b.text !== "string") throw bad("Нужен текст");
      const text = (b.text || "").trim();
      const normalized = fold(text).trim();
      if ((question || text) && !normalized) throw bad("Напиши вопрос");
      if (text.length > 500 || normalized.length > 500) throw bad("До 500 символов");
      if (text) this.burst("msg:" + me.id, 30, 60000);
      if(text) {
        const v=check(text,this.rules);
        if(v.severity==="selfharm")return this.privateHelp(me.id,v.masked);
        if(v.severity==="high")throw bad("Убери личные просьбы, переходы в другие сервисы и запросы денег.");
      }
      const now = Date.now();
      const chatId = this.tx(() => {
        const c = ex?.id ?? this.run("INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at,inquiry) VALUES(?,?,?,?,?,?)", t.id, me.id, t.customer_id, now, now, question ? 1 : 0);
        if (question) {
          this.sys(c, "Вопрос о задаче «" + t.title + "». Это ещё не отклик.");
          return c;
        }
        this.run("UPDATE chats SET first_response_at=COALESCE(first_response_at,?), inquiry=0, withdrawn=0, response_status='new', response_plan=?, response_experience=?, response_sample=?, response_question=?, terms_json=NULL WHERE id=?",now,plan,experience,sample,clarification,c);
        if (sample) this.sys(c,"Пример похожей работы: "+sample);
        if (clarification) this.sys(c,"Уточняющий вопрос: "+clarification);
        if (plan) this.sys(c,"План работы: "+plan);
        if (experience) this.sys(c,"Опыт: "+experience);
        if(bid) this.run("UPDATE chats SET bid_price=?,bid_days=? WHERE id=?",bid.amount,bid.days,c);
        this.run("UPDATE tasks SET responses=responses+1 WHERE id=?", t.id);
        this.countProduct("response_sent");
        this.sys(c, "Отклик на задачу «" + t.title + "». Общайся и договаривайся только здесь — так работает защита XORUS.");
        return c;
      });
      if (text) this.postMessage(me, this.one("SELECT * FROM chats WHERE id=?", chatId), text);
      this.notify(t.customer_id, (question ? "Вопрос от " : "Новый отклик от ") + me.name + " на «" + t.title + "»", "chat:" + chatId);
      return { chatId };
    }

    if ((r = m(/^\/tasks\/(\d+)\/respond\/withdraw$/)) && M === "POST") {
      if (me.role !== "teen") throw new HttpError(403, "Отозвать отклик может исполнитель");
      const t = this.one("SELECT * FROM tasks WHERE id=?", +r[1]);
      if (!t) throw new HttpError(404, "Задача не найдена");
      const c = this.one("SELECT * FROM chats WHERE task_id=? AND teen_id=?", t.id, me.id);
      if (!c || c.inquiry || c.withdrawn) throw bad("Активный отклик не найден");
      if (this.one("SELECT id FROM deals WHERE chat_id=?", c.id)) throw new HttpError(409, "Сделка уже заключена — отклик отозвать нельзя");
      const now = Date.now();
      this.tx(() => {
        this.run("UPDATE chats SET withdrawn=1, last_at=? WHERE id=?", now, c.id);
        this.run("UPDATE tasks SET responses=MAX(0, responses-1) WHERE id=?", t.id);
        this.run("UPDATE offers SET status='declined', decided_at=? WHERE chat_id=? AND status='sent'", now, c.id);
        this.sys(c.id, "Исполнитель отозвал отклик на задачу.");
      });
      this.notify(t.customer_id, "Исполнитель " + me.name + " отозвал отклик на «" + t.title + "»", "chat:" + c.id);
      const updated = this.one("SELECT responses FROM tasks WHERE id=?", t.id);
      return { ok: true, responses: updated?.responses ?? 0, chatId: c.id };
    }

    if ((p === "/chats" || p.startsWith("/chats/") || p.startsWith("/messages/")) && me.role === "parent") {
      throw new HttpError(403, "Родительский кабинет не имеет доступа к личной переписке");
    }
    if (p === "/chats" && M === "GET") {
      const onlyUnread = url.searchParams.get("unread") === "1";
      const rows = isMod ? [] : this.q(`SELECT c.*, t.title, t.status AS task_status, t.private_teen,
        (SELECT COUNT(*) FROM deals d WHERE d.customer_id=c.customer_id AND d.teen_id=c.teen_id AND d.stage IN ('paid','split')) AS pairCompletedDeals FROM chats c JOIN tasks t ON t.id=c.task_id WHERE c.teen_id=? OR c.customer_id=? ORDER BY c.last_at DESC`, me.id, me.id);
      let totalUnread = 0;
      let unreadChats = 0;
      const mapped = rows.map((c) => {
        const otherId = c.teen_id === me.id ? c.customer_id : c.teen_id; const o = this.one("SELECT name, role, avatar_id FROM users WHERE id=?", otherId);
        const last = this.one("SELECT * FROM messages WHERE chat_id=? AND deleted=0 AND (held=0 OR sender_id=?) ORDER BY id DESC LIMIT 1", c.id, me.id);
        const unreadCount = this.chatUnreadCount(c.id, me.id);
        if (unreadCount > 0) { totalUnread += unreadCount; unreadChats++; }
        return {pairCompletedDeals:c.pairCompletedDeals,isRepeatPair:c.pairCompletedDeals>=1,responseStatus:this.responseStatus(c), blocked:!!this.block(c.customer_id,c.teen_id), id: c.id, title: c.title, other: o?.name, otherRole: c.customer_id===me.id?"teen":"customer", otherAvatar: o?.avatar_id ?? null, frozen: !!c.frozen, unreadCount, last: last ? (last.kind === "offer" ? "Предложение сделки" : last.kind === "image" ? "Фото" : last.held ? "Сообщение на проверке" : last.shown) : "", lastAt: c.last_at };
      });
      return { chats: onlyUnread ? mapped.filter(c => c.unreadCount > 0) : mapped, totalUnread, unreadChats };
    }
    if (M==="POST" && (r=m(/^\/chats\/(\d+)\/(response-status|terms(?:\/propose|\/confirm)?)$/))) {
      const statusChange=r[2]==="response-status";
      if (statusChange && !this.one("SELECT 1 FROM chats WHERE id=? AND customer_id=?",+r[1],me.id))
        throw new HttpError(403,"Статус меняет только заказчик");
      const c=this.chatFor(me,+r[1]);
      this.assertOpen(me,c);
      const task=this.one("SELECT * FROM tasks WHERE id=?",c.task_id);
      const deal=this.one("SELECT * FROM deals WHERE chat_id=? AND stage!='cancelled' ORDER BY id DESC LIMIT 1",c.id);
      if (c.inquiry || c.withdrawn || (deal ? statusChange || deal.stage!=="accepted" : !this.taskOpen(task)))
        throw new HttpError(409,"Обсуждение условий уже недоступно");
      if (statusChange) {
        if (task.private_teen || !["new","viewed","shortlisted","declined"].includes(b.status)) throw bad("Проверь статус отклика");
        this.run("UPDATE chats SET response_status=? WHERE id=?",b.status,c.id);
        return {ok:true,responseStatus:b.status};
      }
      this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",this.peerId(me,c)));
      let terms=JSON.parse(c.terms_json || "null");
      if (r[2]==="terms/confirm") {
        if (!terms) throw bad("Сначала предложи условия");
        if (terms.proposedBy===me.id) throw new HttpError(403,"Подтвердить условия должен собеседник");
        if (b.proposedAt !== undefined && b.proposedAt !== terms.proposedAt)
          throw new HttpError(409,"Условия изменились. Проверь их ещё раз");
        terms.confirmedAt ??= Date.now();
        terms.confirmedBy=me.id;
      } else {
        const {price=b.amount,days,revisions}=b;
        const scope=this.safeResponseField(b.scope===undefined ? b.result : b.scope,600);
        if (!scope || scope.length<5 || fold(scope).trim().length<5 || !Number.isInteger(price) || price<TASK_MIN || price>50000 ||
            !Number.isInteger(days) || days<1 || days>90 || !Number.isInteger(revisions) || revisions<0 || revisions>20)
          throw bad("Проверь результат, сумму, срок и число правок");
        terms={scope,price,days,revisions,proposedBy:me.id,proposedAt:Date.now(),confirmedAt:null,confirmedBy:null};
      }
      if (deal && (deal.amount!==terms.price || deal.days!==terms.days)) throw bad("Сумма и срок должны совпадать со сделкой");
      this.tx(()=>{
        this.run("UPDATE chats SET terms_json=? WHERE id=?",JSON.stringify(terms),c.id);
        if (deal && terms.confirmedAt) this.run("UPDATE deals SET terms_json=? WHERE id=?",JSON.stringify(terms),deal.id);
      });
      return {ok:true,terms};
    }
    if ((r = m(/^\/chats\/(\d+)\/read$/)) && M === "POST") {
      const c = this.chatFor(me, +r[1]);
      const latest = this.one("SELECT COALESCE(MAX(id),0) AS m FROM messages WHERE chat_id=? AND deleted=0 AND (held=0 OR sender_id=?)", c.id, me.id).m;
      const reqId = b.lastMessageId != null ? Math.min(latest, Math.max(0, integer(b.lastMessageId))) : latest;
      const prev = this.one("SELECT last_read_id FROM chat_reads WHERE chat_id=? AND user_id=?", c.id, me.id)?.last_read_id || 0;
      const next = Math.max(prev, reqId);
      this.run("INSERT INTO chat_reads(chat_id,user_id,last_read_id,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_id,user_id) DO UPDATE SET last_read_id=MAX(chat_reads.last_read_id,excluded.last_read_id), updated_at=excluded.updated_at", c.id, me.id, next, Date.now());
      return { ok: true, chatId: c.id, lastReadId: next, unreadCount: this.chatUnreadCount(c.id, me.id) };
    }
    if ((r = m(/^\/chats\/(\d+)$/)) && M === "GET") {
      const c = this.chatFor(me, +r[1]);
      if (me.id===c.customer_id && c.response_status==="new" && this.responseStatus(c,this.one("SELECT status,private_teen FROM tasks WHERE id=?",c.task_id))==="new") {
        this.run("UPDATE chats SET response_status='viewed' WHERE id=?",c.id);
        c.response_status="viewed";
      }
      const after = +(url.searchParams.get("after") || 0);
      return this.chatOut(me, c, after);
    }
    if ((r = m(/^\/chats\/(\d+)\/messages$/)) && M === "POST") {
      const c = this.chatFor(me, +r[1]);
      const text = String(b.text || "").trim().slice(0, 2000); if (!text) throw bad("Пустое сообщение");
      const rawClientId = typeof b.clientMsgId === "string" ? b.clientMsgId.trim() : "";
      const clientMsgId = rawClientId && /^[A-Za-z0-9._:-]{4,80}$/.test(rawClientId) ? rawClientId : null;
      if (clientMsgId) {
        const existing = this.one("SELECT * FROM messages WHERE chat_id=? AND sender_id=? AND client_msg_id=?", c.id, me.id, clientMsgId);
        if (existing) {
          if (existing.body !== text || existing.reply_id !== (b.replyId == null ? null : integer(b.replyId)))
            throw new HttpError(409,"Повтор с другим сообщением. Проверь чат перед отправкой.");
          return { ok: true, id: existing.id, duplicate: true, kupol: existing.held ? "held" : "ok", chat: this.chatOut(me, this.one("SELECT * FROM chats WHERE id=?", c.id), +(b.after || 0)) };
        }
      }
      this.burst("msg:" + me.id, 30, 60000);
      const reply=b.replyId==null ? null : this.visibleText(c.id,b.replyId).id;
      const res = this.postMessage(me, c, text, reply, clientMsgId);
      this.typing.delete(c.id+":"+me.id);
      return { ...res, chat: this.chatOut(me, this.one("SELECT * FROM chats WHERE id=?", c.id), +(b.after || 0)) };
    }
    if ((r = m(/^\/messages\/(\d+)\/delete$/)) && M === "POST") {
      const msg = this.one("SELECT * FROM messages WHERE id=? AND sender_id=?", +r[1], me.id); if (!msg) throw new HttpError(404, "Сообщение не найдено");
      if (msg.locked) throw new HttpError(409, "Сообщение прикреплено к проверке и не может быть удалено, пока она идёт");
      this.run("UPDATE messages SET deleted=1 WHERE id=? AND deleted IS NOT 1", msg.id); return { ok: true };
    }
    if ((r = m(/^\/chats\/(\d+)\/offers$/)) && M === "POST") {
      const c = this.chatFor(me, +r[1]);
      if (me.id !== c.customer_id) throw new HttpError(403, "Предложение отправляет заказчик");
      this.burst("offer:" + me.id, 20, 3600000);
      const t = this.one("SELECT * FROM tasks WHERE id=?", c.task_id);
      if (!this.taskOpen(t)) throw bad("Задача уже закрыта");
      this.assertOpen(me, c);
      if (this.one("SELECT id FROM offers WHERE chat_id=? AND status='sent'", c.id)) throw bad("Уже есть активное предложение. Отзови его, чтобы отправить новое.");
      if (this.one("SELECT id FROM deals WHERE chat_id=? AND stage NOT IN ('paid','refunded','cancelled','split')", c.id)) throw bad("По этому чату уже идёт сделка");
      const {fee:pct,terms_version}=this.platform();
      if((b.feePercent??5)!==pct)throw new HttpError(409,"Комиссия изменилась. Открой оффер заново.");
      const amount = b.amount === undefined ? t.price : integer(b.amount); const days = b.days === undefined ? t.days : integer(b.days);
      if (!(amount >= TASK_MIN && amount <= 50000)) throw bad("Сумма от " + TASK_MIN + " до 50 000 ₽");
      const terms = JSON.parse(c.terms_json || "null");
      const agreed = terms?.confirmedAt && terms.price===amount && terms.days===days;
      const done = String(b.doneText || "").trim().slice(0, agreed ? 600 : 300);
      if (!(days >= 1 && days <= (agreed ? 90 : 30))) throw bad("Срок от 1 до 30 дней");
      if(unsupportedResult(done)) throw bad(deliveryHelp);
      if (done.length < 5) throw bad("Напиши, что будет считаться «готово»");
      const kv = check(done, this.rules);
      if (kv.severity) throw bad("В предложении не должно быть контактов, ссылок и личных просьб");
      const now = Date.now();
      const id = this.tx(() => {
        const o = this.run("INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,created_at,fee_percent,terms_version) VALUES(?,?,?,?,?,?,?,?,?,?)", c.id, c.task_id, c.customer_id, c.teen_id, amount, days, done, now,pct,terms_version);
        this.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,offer_id,created_at) VALUES(?,?,?,?,?,?,?)", c.id, me.id, "offer", "Предложение сделки", "Предложение сделки", o, now);
        this.run("UPDATE chats SET last_at=?1 WHERE id=?2 AND last_at IS NOT ?1", now, c.id);
        return o;
      });
      this.notify(c.teen_id, "Новое предложение сделки: " + amount + " ₽", "chat:" + c.id);
      return { ok: true, offerId: id };
    }
    if ((r = m(/^\/offers\/(\d+)\/edit$/)) && (M === "POST" || M === "PATCH")) {
      const o = this.one("SELECT * FROM offers WHERE id=?", +r[1]);
      if (!o) throw new HttpError(404, "Предложение не найдено");
      this.chatFor(me, o.chat_id);
      if (o.status !== "sent") throw new HttpError(409, "Условия уже принятого или завершённого оффера нельзя изменить без согласия обеих сторон");
      throw new HttpError(409, "Чтобы изменить условия до принятия, отзови предложение и отправь новое");
    }
    if ((r = m(/^\/offers\/(\d+)\/(accept|decline|withdraw)$/)) && M === "POST") {
      const o = this.one("SELECT * FROM offers WHERE id=?", +r[1]); if (!o) throw new HttpError(404, "Предложение не найдено");
      const c = this.chatFor(me, o.chat_id); this.assertOpen(me, c);
      if (o.status !== "sent") throw bad("Предложение уже неактивно");
      const act = r[2]; const now = Date.now();
      if (act === "withdraw") { if (me.id !== o.customer_id) throw new HttpError(403, "Нельзя"); this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE id=?", now, o.id); this.sys(c.id, "Заказчик отозвал предложение"); return { ok: true }; }
      if (me.id !== o.teen_id) throw new HttpError(403, "Отвечает исполнитель");
      if (o.customer_id === o.teen_id) throw new HttpError(403, "Нельзя заключить сделку с самим собой");
      if (act === "decline") { this.run("UPDATE offers SET status='declined', decided_at=? WHERE id=?", now, o.id); this.sys(c.id, "Предложение отклонено"); this.notify(o.customer_id, "Предложение отклонено", "chat:" + c.id); return { ok: true }; }
      if (!me.consent) throw new HttpError(403, "Нужно согласие родителя");
      if (me.status !== "active") throw new HttpError(423, "Аккаунт на проверке");
      this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",o.customer_id));
      if (!this.taskOpen(this.one("SELECT status,expires_at FROM tasks WHERE id=?", o.task_id))) throw bad("Задача уже закрыта");
      const terms = JSON.parse(c.terms_json || "null");
      if (terms?.confirmedAt && (terms.price!==o.amount || terms.days!==o.days)) throw bad("Сумма и срок должны совпадать с подтверждёнными условиями");
      const dealId = this.tx(() => {
        const fee = Math.round(o.amount*(o.fee_percent??5)/100);
        const payDueAt = now + this.economy().paymentWindowMinutes * MINUTE;
        const d = this.run("INSERT INTO deals(offer_id,chat_id,task_id,customer_id,teen_id,amount,fee,payout,days,done_text,stage,created_at,updated_at,due_at,pay_due_at,terms_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", o.id, o.chat_id, o.task_id, o.customer_id, o.teen_id, o.amount, fee, o.amount, o.days, o.done_text, "accepted", now, now, now + o.days * DAY, payDueAt, o.terms_version ?? 1);
        if (terms?.confirmedAt) this.run("UPDATE deals SET terms_json=? WHERE id=?",c.terms_json,d);
        this.sql.exec("UPDATE offers SET status='accepted', decided_at=?, deal_id=? WHERE id=? AND status='sent'", now, d, o.id);
        if (this.one("SELECT changes() AS n").n !== 1) throw new HttpError(409, "Предложение уже неактивно");
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d, me.id, "accepted", "Предложение принято исполнителем", now);
        this.sys(c.id, "Сделка заключена. Ждём, когда заказчик внесёт деньги на удержание.");
        this.notifyParent(o.teen_id, "Новая сделка: «" + (this.one("SELECT title FROM tasks WHERE id=?", o.task_id)?.title || "") + "» (" + o.amount + " ₽)");
        // задача закрывается после первого принятого оффера; остальные ждущие офферы снимаются
        this.run("UPDATE tasks SET status='closed' WHERE id=? AND status IS NOT 'closed'", o.task_id);
        for (const x of this.q("SELECT * FROM offers WHERE task_id=? AND status='sent' AND id<>?", o.task_id, o.id)) {
          this.run("UPDATE offers SET status='declined', decided_at=? WHERE id=?", now, x.id);
          this.sys(x.chat_id, "Задача закрыта: исполнитель уже выбран. Предложение снято.");
          this.notify(x.teen_id, "Задача закрыта: исполнитель уже выбран. Твоё предложение снято", "chat:" + x.chat_id);
        }
        for (const x of this.q("SELECT id FROM chats WHERE task_id=? AND id<>? AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.chat_id=chats.id AND o.status='declined' AND o.decided_at=?)", o.task_id, c.id, now)) this.sys(x.id, "Задача закрыта: исполнитель уже выбран.");
        return d;
      });
      await this.scheduleAlarm();
      this.notify(o.customer_id, "Предложение принято — внеси оплату на удержание", "deal:" + dealId);
      return { ok: true, dealId };
    }

    if ((r = m(/^\/deals\/(\d+)\/portfolio-consent$/)) && M === "POST") {
      const d = this.dealFor(me, +r[1]);
      if (me.id !== d.customer_id) throw new HttpError(403, "Разрешение на публикацию материалов даёт заказчик");
      if (!["paid", "split"].includes(d.stage)) throw bad("Разрешение можно дать только по завершённой сделке");
      const consent = b.consent === true ? 1 : 0;
      this.tx(() => {
        this.run("UPDATE deals SET portfolio_consent=? WHERE id=?", consent, d.id);
        this.run("UPDATE portfolio_items SET client_consent=? WHERE deal_id=?", consent, d.id);
      });
      if (consent) this.notify(d.teen_id, "Заказчик разрешил добавить работу «" + d.title + "» в твоё портфолио", "deal:" + d.id);
      return { ok: true, portfolioConsent: !!consent };
    }
    if ((r = m(/^\/deals\/(\d+)\/(review|portfolio)$/)) && M === "POST") {
      const d = this.dealFor(me, +r[1]);
      if (r[2] === "portfolio" && me.id === d.teen_id && b.visible === false) {
        this.run("DELETE FROM showcase WHERE deal_id=?", d.id);
        return { ok: true };
      }
      if (!["paid", "split"].includes(d.stage)) throw bad("Отзыв и публикация доступны только после завершённой сделки");
      if (r[2] === "review") this.assertOpen(me, this.chatFor(me, d.chat_id));
      if (r[2] === "portfolio") {
        this.assertOpen(me, this.chatFor(me, d.chat_id));
        if (me.id !== d.teen_id || !me.consent || b.visible !== true) throw new HttpError(403, "Только для исполнителя с согласием");
        this.run("INSERT OR IGNORE INTO showcase VALUES(?,?,?)", d.id, me.id, Date.now());
      } else {
        const recipient = me.id === d.customer_id ? d.teen_id : d.customer_id;
        if (!Number.isInteger(b.score) || b.score < 1 || b.score > 5 || !feedback.includes(b.note)) throw bad("Выбери оценку и отзыв");
        if (this.one("SELECT 1 FROM reviews WHERE deal_id=? AND author=?", d.id, me.id)) throw new HttpError(409, "Твой отзыв уже сохранён");
        this.run("INSERT INTO reviews VALUES(?,?,?,?,?,?)", d.id, me.id, recipient, b.score, b.note, Date.now());
      }
      return { ok: true };
    }
    if (p === "/deals" && M === "GET") {
      const rows = isMod ? [] : this.q("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.customer_id=? OR d.teen_id=? ORDER BY d.updated_at DESC", me.id, me.id);
      return { deals: rows.map((d) => this.dealOut(d, me)) };
    }
    if ((r = m(/^\/deals\/(\d+)$/)) && M === "GET") { const d = this.dealFor(me, +r[1]); return { deal: this.dealOut(d, me) }; }
    if ((r = m(/^\/deals\/(\d+)\/files$/)) && M === "GET") {
      if (me.role === "parent") throw new HttpError(403, "Нет доступа к файлам сделки");
      const d = this.dealFor(me, +r[1]);
      return { files: this.dealFilesList(d.id) };
    }
    if ((r = m(/^\/deals\/(\d+)\/files$/)) && M === "POST") {
      if (me.role === "parent") throw new HttpError(403, "Нет доступа к файлам сделки");
      const d = this.dealFor(me, +r[1]);
      if (!["accepted", "held", "delivered", "dispute"].includes(d.stage)) throw bad("Загрузка файлов недоступна для завершённой сделки");
      const c = this.one("SELECT * FROM chats WHERE id=?", d.chat_id);
      // The vault is another communication channel. Case evidence has a separate route.
      this.assertOpen(me, c);
      if (this.restrictedUntil(me.id) || this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_photos=1", d.teen_id))
        throw bad("Загрузка файлов ограничена");
      this.burst("upload:" + me.id, 40, 3600000);
      const roleParam = String(url.searchParams.get("role") || b.role || "source");
      const fileRole = roleParam === "delivery" ? "delivery" : "source";
      if (fileRole === "delivery" && me.id !== d.teen_id) throw new HttpError(403, "Результаты загружает исполнитель");
      const filename = String(url.searchParams.get("name") || b.name || b.filename || "");
      let bytes: Uint8Array;
      if (b._rawBytes instanceof Uint8Array) {
        bytes = b._rawBytes;
      } else {
        try {
          const bin = atob(String(b.data || "").replace(/^data:[^,]*,/, ""));
          bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        } catch { throw bad("Файл повреждён"); }
      }
      const guard = inspectDealFile(bytes, filename);
      if (!guard.ok) throw bad(guard.reason);
      if (guard.mime === "image/jpeg") {
        const image = inspectImageUpload(bytes, filename, this.rules, true);
        if (!image.ok) throw bad(image.reason);
      }
      const now = Date.now();
      const targetVersion = fileRole === "delivery" ? (Number(d.delivery_version || 0) + (d.stage === "delivered" ? 0 : 1)) : 0;
      const CHUNK = 256 * 1024;
      const uploadKey = url.searchParams.get("requestId");
      if (uploadKey !== null && !/^[a-f0-9-]{36}$/.test(uploadKey)) throw bad("Проверь идентификатор загрузки");
      // No await between authorization, lookup and insert. Compare even equal-length bodies.
      if (uploadKey) {
        const prior = this.one("SELECT id,size,mime,orig_name,file_role,file_version,created_at FROM files WHERE owner_id=? AND ref_id=? AND upload_key=? AND kind='deal_file'", me.id,d.id,uploadKey);
        if (prior) {
          const conflict = new HttpError(409,"Файл или версия изменились. Проверь файлы сделки.");
          if (prior.file_role!==fileRole || prior.file_version!==targetVersion || prior.orig_name!==guard.safeName ||
              prior.mime!==guard.mime || prior.size!==bytes.length) throw conflict;
          let offset=0;
          for (const part of this.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx",prior.id)) {
            const stored = new Uint8Array(part.data);
            if (!stored.every((v,i)=>bytes[offset+i]===v)) throw conflict;
            offset+=stored.length;
          }
          if (offset!==bytes.length) throw conflict;
          return {ok:true,duplicate:true,file:{id:prior.id,name:guard.safeName,ext:guard.ext,mime:guard.mime,size:bytes.length,
            role:fileRole,version:targetVersion,previewable:guard.previewable,at:prior.created_at}};
        }
      }
      const id = this.tx(() => {
        const fid = this.run(
          "INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,flagged,created_at,astatus,file_role,file_version,orig_name) VALUES(?,?,?,?,?,0,0,0,?,'approved',?,?,?)",
          me.id, "deal_file", d.id, guard.mime, bytes.length, now, fileRole, targetVersion, guard.safeName
        );
        if (uploadKey) this.sql.exec("UPDATE files SET upload_key=? WHERE id=?",uploadKey,fid);
        let idx = 0;
        for (let off = 0; off < bytes.length; off += CHUNK) {
          const slice = bytes.slice(off, Math.min(off + CHUNK, bytes.length));
          this.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)", fid, idx++, slice.buffer);
        }
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "file", (fileRole === "delivery" ? "Загружен результат v" + targetVersion : "Загружен исходник") + ": " + guard.safeName, now);
        return fid;
      });
      return { ok: true, file: { id, name: guard.safeName, ext: guard.ext, mime: guard.mime, size: bytes.length, role: fileRole, version: targetVersion, previewable: guard.previewable, at: now } };
    }
    if ((r = m(/^\/deals\/(\d+)\/(pay|deliver|revision|accept|dispute|cancel|expire|no-response|mutual-cancel)$/)) && M === "POST") {
      const d0 = this.dealFor(me, +r[1]);
      const act = r[2];
      const d = act === "pay" || act === "cancel" || act === "expire" ? d0 : this.autoAcceptIfDue(this.expireUnpaidIfDue(d0));
      const now = Date.now();
      const c = this.one("SELECT * FROM chats WHERE id=?", d.chat_id);
      const ev = (type: string, note: string) => this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, type, note, now);
      const stage = (s: string) => this.run("UPDATE deals SET stage=?, updated_at=? WHERE id=?", s, now, d.id);
      if (act === "expire") {
        const res = this.expireUnpaidIfDue(d);
        if (res.stage !== "cancelled") throw new HttpError(409, res.stage === "held" ? "Сделка уже оплачена" : "Срок оплаты ещё не истёк");
      } else if (act === "cancel") {
        if(this.one("SELECT 1 FROM payment_ops WHERE deal_id=? AND kind='hold' AND status='pending'",d.id)) throw new HttpError(409,"Оплата обрабатывается");
        const changed = this.tx(() => {
          this.sql.exec("UPDATE deals SET stage='cancelled', updated_at=? WHERE id=? AND stage='accepted'", now, d.id);
          const n = this.one("SELECT changes() AS n").n;
          if (!n) return false;
          if (!this.one("SELECT id FROM deals WHERE task_id=? AND id<>? AND stage<>'cancelled'", d.task_id, d.id)) {
            this.run("UPDATE tasks SET status='open' WHERE id=? AND status='closed'", d.task_id);
          }
          ev("cancelled", (me.id === d.teen_id ? "Исполнитель" : "Заказчик") + " отменил сделку до оплаты");
          this.run("UPDATE site_listings SET status='open', booked_deal_id=NULL, booked_by=NULL, updated_at=? WHERE booked_deal_id=?", now, d.id);
          this.sys(d.chat_id, "Сделка отменена до оплаты. Деньги не списывались.");
          return true;
        });
        if (!changed) {
          const cur = this.one("SELECT stage FROM deals WHERE id=?", d.id)?.stage;
          throw new HttpError(409, cur === "held" ? "Сделка уже оплачена — отменить до оплаты нельзя" : "Отменить можно только до оплаты. Если деньги уже на удержании — используй взаимное расторжение или спор");
        }
        this.notify(me.id === d.teen_id ? d.customer_id : d.teen_id, "Сделка отменена до оплаты", "chat:" + d.chat_id);
      } else if (act === "pay") {
        if (me.id !== d.customer_id) throw new HttpError(403, "Оплачивает заказчик");
        const gateway=this.gateway();
        const previous=this.one("SELECT * FROM payment_ops WHERE deal_id=? AND kind='hold' ORDER BY id DESC LIMIT 1",d.id);
        if(gateway && previous && ["pending","succeeded"].includes(previous.status)) return this.opResult(previous);
        this.requirePilotWork(me);
        this.requirePilotWork(this.one("SELECT * FROM users WHERE id=?",d.teen_id));
        this.assertOpen(me, c);
        // Retry an ambiguous transport failure with the very same provider key.
        const retry=gateway && previous?.status==="failed" && !previous.provider_ref;
        const key=retry?previous.idempotency_key:"hold:deal:"+d.id+(previous?":after:"+previous.id:"");
        let op:any;
        const res = this.tx(() => {
          const cur = this.one("SELECT * FROM deals WHERE id=?", d.id);
          if (!cur || (cur.stage !== "accepted" && !(gateway && cur.stage==="awaiting_pay"))) {
            this.recordOps({ level: "warn", category: "finance", event: "duplicate_payment_blocked", message: "Повторная попытка оплаты сделки #" + d.id + " заблокирована", meta: { dealId: d.id, stage: cur?.stage || "none" } });
            return { ok: false, status: 409, error: cur?.stage === "cancelled" ? "Сделка уже отменена" : "Оплата уже внесена" };
          }
          if (cur.pay_due_at && now >= cur.pay_due_at) {
            this.sql.exec("UPDATE deals SET stage='cancelled', updated_at=? WHERE id=? AND stage IN ('accepted','awaiting_pay')", now, d.id);
            if (this.one("SELECT changes() AS n").n) {
              if (!this.one("SELECT id FROM deals WHERE task_id=? AND id<>? AND stage<>'cancelled'", d.task_id, d.id)) {
                this.run("UPDATE tasks SET status='open' WHERE id=? AND status='closed'", d.task_id);
              }
              ev("expired", "Срок оплаты истёк — сделка автоматически отменена, задача возвращена в ленту");
              this.sys(d.chat_id, "Срок оплаты истёк. Сделка отменена, задача снова открыта в ленте.");
            }
            return { ok: false, status: 409, error: "Срок оплаты истёк — сделка отменена, задача возвращена в ленту" };
          }
          if(gateway){
            if(retry){
              this.run("UPDATE payment_ops SET status='pending',error_code='',updated_at=? WHERE id=?",now,previous.id);
              op=previous;
            } else op=this.newOp(key,"hold",me.id,cur.amount,cur.fee,cur);
            return {ok:true,status:200,error:""};
          }
          if(previous) throw new HttpError(409,"Оплата уже внесена");
          const h = this.pay.hold(cur);
          if (!h.ok) return { ok: false, status: 400, error: h.error! };
          this.newOp(key,"hold",me.id,cur.amount,cur.fee,cur);
          this.sql.exec("UPDATE deals SET stage='held', updated_at=?, due_at=? WHERE id=? AND stage='accepted'", now, now + cur.days * DAY, d.id);
          if (!this.one("SELECT changes() AS n").n) {
        this.recordOps({ level: "warn", category: "finance", event: "concurrent_deal_conflict", message: "Параллельное изменение сделки #" + d.id + " заблокировано", meta: { dealId: d.id } });
        throw new HttpError(409, "Сделка уже изменена");
      }
          this.countProduct("deal_held");
          ev("held", "На удержании: " + cur.amount + " ₽ (комиссия сервиса " + cur.fee + " ₽)");
          this.sys(d.chat_id, "Деньги на удержании: " + cur.amount + " ₽. Можно приступать к работе.");
          return { ok: true, status: 200, error: "" };
        });
        if (!res.ok) throw new HttpError(res.status, res.error);
        if(gateway) return this.submitOp(op,()=>gateway.createHold({idempotencyKey:key,dealId:d.id,amount:d.amount,fee:d.fee,metadata:{terms_version:op.terms_version}}));
        this.notify(d.teen_id, "Деньги на удержании — можно начинать работу", "deal:" + d.id);
      } else if (act === "deliver") {
        if (me.id !== d.teen_id) throw new HttpError(403, "Сдаёт исполнитель");
        if (d.stage !== "held") throw bad(d.stage === "accepted" ? "Дождись, пока заказчик внесёт оплату на удержание" : "Работа уже сдана");
        if(this.block(c.customer_id,c.teen_id))throw bad("Общение ограничено. Открой спор по сделке.");
        const note = String(b.note || "").trim().slice(0, 600); if (note.length < 3) throw bad("Коротко опиши, что сдаёшь");
        const kv = check(note, this.rules);
        if(kv.severity && kv.severity!=="low")throw bad("Проверь описание работы. Укажи только результат задачи.");
        const shown = kv.masked;
        const attachments=this.deliveryFiles(me,d,c,b.files??[]);
        const format=this.one("SELECT delivery_format FROM tasks WHERE id=?",d.task_id)?.delivery_format;
        const nextVer = Number(d.delivery_version || 0) + 1;
        if (format && format !== "text" && !attachments.some(file => file.ext === format)) {
          // Only the current delivery counts. A source, an unrelated PDF or a
          // previous revision must never start the 72-hour acceptance window.
          const mime = DEAL_FILE_MIMES[format]?.mime;
          const uploaded = mime && this.one(`SELECT 1 FROM files WHERE ref_id=? AND owner_id=? AND mime=?
            AND (file_version=? OR (kind='deal' AND file_version=0 AND ?=1))
            AND (kind='deal' OR (kind='deal_file' AND file_role='delivery'))`,
            d.id, me.id, mime, nextVer, nextVer);
          if (!uploaded) throw bad(format === "jpg" ? "Добавь JPG результата на странице сделки перед сдачей" : "Прикрепи результат в формате "+format.toUpperCase());
        }
        this.tx(() => {
          for(const {ext,bytes} of attachments){
            const id=this.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,flagged,created_at,astatus,file_role,file_version,orig_name) VALUES(?,?,?,'application/octet-stream',?,0,0,0,?,'approved','delivery',?,?)",me.id,"result-"+ext,d.id,bytes.length,now,nextVer,"result-v"+nextVer+"."+ext);
            this.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,0,?)",id,bytes.buffer);
          }
          this.run("UPDATE deals SET delivery_note=?, delivered_at=?, delivery_version=?, stage='delivered', updated_at=? WHERE id=?", shown, now, nextVer, now, d.id);
          this.run("INSERT INTO deal_versions(deal_id,version,kind,author_id,note,created_at) VALUES(?,?,'delivery',?,?,?)", d.id, nextVer, me.id, shown, now);
          ev("delivered", "Версия v" + nextVer + ": " + shown);
          this.sys(d.chat_id, "Сдана версия работы v" + nextVer + ". Заказчик проверяет её по условию «готово». Через 72 часа без ответа и спора сработает автоприёмка.");
        });
        await this.scheduleAlarm();
        this.notify(d.customer_id, "Работа сдана (версия v" + nextVer + ") — проверь и прими", "deal:" + d.id);
      } else if (act === "revision") {
        if (me.id !== d.customer_id) throw new HttpError(403, "Вернуть на доработку может заказчик");
        if (d.stage !== "delivered") throw bad("Вернуть на доработку можно только сданную работу");
        const eco = this.economy(JSON.parse(d.terms_json || "null"));
        const curRev = Number(d.revision_count || 0);
        if (curRev >= eco.maxRevisions) {
          throw new HttpError(409, "Лимит доработок (" + eco.maxRevisions + ") исчерпан. Можно принять работу или открыть спор.");
        }
        const note = String(b.note || "").trim().slice(0, 800);
        if (note.length < 10) throw bad("Укажи конкретные замечания по ТЗ (минимум 10 символов)");
        const kv = check(note, this.rules);
        if (kv.severity && kv.severity !== "low") throw bad("Убери контакты и нарушения из замечаний по доработке.");
        const shown = kv.masked;
        const revDue = now + eco.revisionHours * 3600000;
        const nextRev = curRev + 1;
        this.tx(() => {
          this.run("UPDATE deals SET stage='held', revision_count=?, revision_due_at=?, due_at=?, last_revision_note=?, updated_at=? WHERE id=?", nextRev, revDue, revDue, shown, now, d.id);
          this.run("INSERT INTO deal_versions(deal_id,version,kind,author_id,note,created_at) VALUES(?,?,'revision',?,?,?)", d.id, nextRev, me.id, shown, now);
          ev("revision", "Доработка №" + nextRev + " (срок " + eco.revisionHours + " ч): " + shown);
          this.sys(d.chat_id, "Заказчик вернул работу на доработку (" + nextRev + "/" + eco.maxRevisions + "). Деньги остаются на удержании. Замечания: " + shown);
        });
        this.notify(d.teen_id, "Работа возвращена на доработку (" + nextRev + "/" + eco.maxRevisions + "): " + shown.slice(0, 120), "deal:" + d.id);
      } else if (act === "mutual-cancel") {
        if (!["held", "delivered"].includes(d.stage)) throw bad("Взаимное расторжение доступно, пока деньги на удержании и нет открытого спора");
        const sub = String(b.action || "propose");
        const existing = this.one("SELECT * FROM deal_mutual_cancels WHERE deal_id=?", d.id);
        if (sub === "propose") {
          if (existing && existing.status === "pending") throw new HttpError(409, "Предложение о взаимном расторжении уже ожидает ответа");
          const teenAmt = integer(b.teenAmount);
          if (!Number.isFinite(teenAmt) || teenAmt < 0 || teenAmt > d.amount) throw bad("Укажи сумму исполнителю от 0 до " + d.amount + " ₽");
          const reason = String(b.reason || "").trim().slice(0, 400);
          if (reason.length < 5) throw bad("Коротко укажи причину взаимного расторжения (минимум 5 символов)");
          const sp = computeSplit(d, { teenAmount: teenAmt });
          this.tx(() => {
            this.run("DELETE FROM deal_mutual_cancels WHERE deal_id=?", d.id);
            this.run(
              "INSERT INTO deal_mutual_cancels(deal_id,initiator_id,teen_amount,customer_refund,fee_amount,reason,status,created_at) VALUES(?,?,?,?,?,?,'pending',?)",
              d.id, me.id, sp.teenPayout, sp.customerRefund, sp.fee, reason, now
            );
            ev("mutual_cancel_proposed", "Предложено взаимное расторжение: исполнителю " + sp.teenPayout + " ₽, возврат заказчику " + sp.customerRefund + " ₽. Причина: " + reason);
            this.sys(d.chat_id, (me.id === d.teen_id ? "Исполнитель" : "Заказчик") + " предложил взаимное расторжение: исполнителю " + sp.teenPayout + " ₽, возврат заказчику " + sp.customerRefund + " ₽. Требуется подтверждение второй стороны.");
          });
          const otherId = me.id === d.teen_id ? d.customer_id : d.teen_id;
          this.notify(otherId, "Предложение взаимного расторжения по сделке: исполнителю " + sp.teenPayout + " ₽, возврат " + sp.customerRefund + " ₽", "deal:" + d.id);
        } else if (sub === "accept") {
          if (!existing || existing.status !== "pending") throw bad("Нет активного предложения о расторжении");
          if (existing.initiator_id === me.id) throw new HttpError(403, "Подтвердить должна вторая сторона сделки");
          let refund: ReturnType<XorusDB["reserveRefund"]>;
          this.tx(() => {
            const cur = this.one("SELECT * FROM deals WHERE id=?", d.id);
            if (!["held", "delivered"].includes(cur.stage)) throw new HttpError(409, "Статус сделки уже изменился");
            const nextStage = existing.teen_amount === 0 ? "refunded" : existing.teen_amount === cur.amount ? "paid" : "split";
            this.sql.exec("UPDATE deal_mutual_cancels SET status='accepted', responded_by=?, resolved_at=? WHERE id=? AND status='pending'", me.id, now, existing.id);
            if (!this.one("SELECT changes() AS n").n) throw new HttpError(409, "Предложение уже обработано");
            this.sql.exec("UPDATE deals SET stage=?, updated_at=? WHERE id=? AND stage IN ('held','delivered')", nextStage, now, d.id);
            if (!this.one("SELECT changes() AS n").n) throw new HttpError(409, "Статус сделки уже изменился");
            if (existing.teen_amount > 0 || existing.fee_amount > 0) {
              this.escrow.releaseExact(cur, existing.teen_amount, existing.fee_amount);
            }
            if (existing.customer_refund > 0) {
              refund=this.reserveRefund(cur,existing.customer_refund);
            }
            ev("mutual_cancel_accepted", "Взаимное расторжение подтверждено обеими сторонами: исполнителю " + existing.teen_amount + " ₽, возврат заказчику " + existing.customer_refund + " ₽, комиссия " + existing.fee_amount + " ₽");
            this.sys(d.chat_id, "Взаимное расторжение подтверждено обеими сторонами. Исполнителю: " + existing.teen_amount + " ₽, возврат заказчику: " + existing.customer_refund + " ₽.");
          });
          await refund?.();
          const otherId = me.id === d.teen_id ? d.customer_id : d.teen_id;
          this.notify(otherId, "Взаимное расторжение подтверждено. Средства распределены.", "deal:" + d.id);
        } else if (sub === "decline" || sub === "withdraw") {
          if (!existing || existing.status !== "pending") throw bad("Нет активного предложения о расторжении");
          if (sub === "withdraw" && existing.initiator_id !== me.id) throw new HttpError(403, "Отозвать может автор предложения");
          if (sub === "decline" && existing.initiator_id === me.id) throw new HttpError(403, "Отклонить может вторая сторона");
          const st = sub === "withdraw" ? "withdrawn" : "declined";
          this.tx(() => {
            this.run("UPDATE deal_mutual_cancels SET status=?, responded_by=?, resolved_at=? WHERE id=?", st, me.id, now, existing.id);
            ev("mutual_cancel_" + st, sub === "withdraw" ? "Предложение о взаимном расторжении отозвано" : "Предложение о взаимном расторжении отклонено");
            this.sys(d.chat_id, sub === "withdraw" ? "Предложение о взаимном расторжении отозвано. Сделка продолжается." : "Предложение о взаимном расторжении отклонено. Сделка продолжается.");
          });
        } else {
          throw bad("Неизвестное действие");
        }
      } else if (act === "accept") {
        if (me.id !== d.customer_id) throw new HttpError(403, "Принимает заказчик");
        const nr = d.stage === "dispute" && d.case_id ? this.one("SELECT * FROM cases WHERE id=? AND type='no_response' AND status='open'", d.case_id) : null;
        if (d.stage !== "delivered" && !nr) throw bad("Принять можно только сданную работу");
        const res = this.tx(() => {
          this.sql.exec("UPDATE deals SET stage='paid', updated_at=? WHERE id=? AND stage IN ('delivered','dispute')", now, d.id);
          if (!this.one("SELECT changes() AS n").n) throw new HttpError(409, "Сделка уже принята или изменена");
          const x = this.escrow.release(d); this.countProduct("deal_finished");
          if (nr) { this.run("UPDATE cases SET status='decided', decision='pay_teen', decision_reason=?, decided_at=?, updated_at=? WHERE id=?", "Заказчик принял работу после жалобы «Заказчик не отвечает»", now, now, nr.id); this.caseLog(nr.id, me.id, "accepted_by_customer", "Заказчик принял работу — выплата исполнителю, дело закрыто"); } ev("paid", "Выплачено " + x.payout + " ₽ (комиссию сервиса " + x.fee + " ₽ оплатил заказчик)"); this.sys(d.chat_id, "Работа принята. Исполнителю выплачено " + x.payout + " ₽. Комиссию сервиса (" + x.fee + " ₽) оплатил заказчик."); this.run("UPDATE tasks SET status='closed' WHERE id=? AND status IS NOT 'closed'", d.task_id); return x; });
        this.notify(d.teen_id, "Выплачено " + res.payout + " ₽", "deal:" + d.id);
      } else if (act === "no-response") {
        if (me.id !== d.teen_id) throw new HttpError(403, "Сообщить может только исполнитель");
        if (d.stage !== "delivered") throw bad(d.stage === "dispute" ? "По этой сделке уже идёт проверка" : "Кнопка доступна после сдачи работы");
        const dl = this.deliveredAt(d); const ready = dl + NO_RESPONSE_AFTER;
        if (now < ready) throw bad("Кнопка станет доступна через " + Math.ceil((ready - now) / 3600000) + " ч после сдачи работы");
        const note = String(b.note || "").trim().slice(0, 300);
        const caseId = this.openCase({ level: "normal", type: "no_response", chat: c, deal: d, reporter: me.id, reason: "Заказчик не отвечает после сдачи работы" + (note ? ": " + note : ""), freeze: false });
        this.tx(() => { this.run("UPDATE deals SET stage='dispute', updated_at=?, case_id=? WHERE id=?", now, caseId, d.id); ev("no_response", "Исполнитель сообщил: заказчик не отвечает. Дело №" + caseId); this.sys(d.chat_id, "Исполнитель сообщил, что заказчик не отвечает после сдачи работы. Деньги остаются на удержании. Заказчик всё ещё может принять работу."); });
        this.notify(d.customer_id, "Исполнитель сообщил, что ты не отвечаешь после сдачи работы. Ты всё ещё можешь принять работу в сделке — тогда оплата уйдёт исполнителю. Если не ответишь, решит модератор.", "deal:" + d.id);
      } else if (act === "dispute") {
        if (!["held", "delivered"].includes(d.stage)) throw bad("Спор можно открыть, когда деньги на удержании");
        const urgent = b.urgent === true;
        const reason = String(b.reason || "").trim().slice(0, 400);
        if (d.stage === "held" && me.id === d.customer_id && Date.now() < d.due_at && !this.block(c.customer_id, c.teen_id)) {
          if (!urgent) throw bad("Спор до сдачи работы можно открыть после истечения срока или как досрочное обращение при серьёзной проблеме/мошенничестве");
          if (reason.length < 10) throw bad("Для досрочного обращения подробно опиши проблему или признаки мошенничества (минимум 10 символов)");
        }
        const finalReason = reason || "Спор по сделке";
        const caseId = this.openCase({ level: urgent ? "high" : "normal", type: "dispute", chat: c, deal: d, reporter: me.id, reason: (urgent ? "[Досрочное обращение] " : "") + finalReason, freeze: false });
        this.tx(() => { this.run("UPDATE deals SET stage='dispute', updated_at=?, case_id=? WHERE id=?", now, caseId, d.id); ev("dispute", (urgent ? "Досрочный спор" : "Открыт спор") + ", дело №" + caseId); this.sys(d.chat_id, (urgent ? "Открыто досрочное обращение в арбитраж. " : "Открыт спор. ") + "Деньги остаются заморожены на удержании, пока модератор не примет решение."); });
      }
      return { deal: this.dealOut(this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", d.id), me) };
    }

    if (p === "/wallet") {
      const page = Math.min(10000, Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)) || 1));
      const limit = Math.min(50, Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 20)) || 20));
      const dealFilter = Math.floor(Number(url.searchParams.get("dealId") || 0)) || 0;
      const typeFilter = String(url.searchParams.get("type") || "").trim();
      const where = ["l.user_id=?","l.test=?"];
      const params: unknown[] = [me.id,Number(this.paymentMode()==="test")];
      if (dealFilter > 0) { where.push("l.deal_id=?"); params.push(dealFilter); }
      if (typeFilter && /^[a-z_]{2,30}$/.test(typeFilter)) { where.push("l.type=?"); params.push(typeFilter); }
      const total = Number(this.one("SELECT COUNT(*) AS n FROM ledger l WHERE " + where.join(" AND "), ...params).n);
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const offset = (page - 1) * limit;
      const rows = this.q(
        "SELECT l.*, t.title, d.terms_version, d.fee AS deal_fee, d.amount AS deal_amount FROM ledger l LEFT JOIN deals d ON d.id=l.deal_id LEFT JOIN tasks t ON t.id=d.task_id WHERE " + where.join(" AND ") + " ORDER BY l.id DESC LIMIT ? OFFSET ?",
        ...params, limit, offset
      );
      const heldIn = this.one("SELECT COALESCE(SUM(payout),0) AS s FROM deals WHERE teen_id=? AND stage IN ('held','delivered','dispute')", me.id).s;
      const heldOut = this.one("SELECT COALESCE(SUM(amount+fee),0) AS s FROM deals WHERE customer_id=? AND stage IN ('held','delivered','dispute')", me.id).s;
      const userDeals = this.q("SELECT DISTINCT d.id, t.title FROM ledger l JOIN deals d ON d.id=l.deal_id JOIN tasks t ON t.id=d.task_id WHERE l.user_id=? ORDER BY d.id DESC LIMIT 50", me.id);
      return {
        balance: this.balance(me.id), heldIn, heldOut, test: this.paymentMode()==="test",
        economy: this.economy(),
        withdraw: { rate: 0, min: WITHDRAW_MIN },
        page, limit, total, totalPages, hasMore: page < totalPages,
        deals: userDeals.map((x: any) => ({ id: x.id, title: x.title })),
        items: rows.map((l) => this.walletItemOut(l)),
      };
    }
    if ((r = m(/^\/wallet\/receipt\/(\d+)$/)) && M === "GET") {
      const row = this.one("SELECT l.*, t.title, d.terms_version, d.fee AS deal_fee, d.amount AS deal_amount, d.stage AS deal_stage FROM ledger l LEFT JOIN deals d ON d.id=l.deal_id LEFT JOIN tasks t ON t.id=d.task_id WHERE l.id=?", +r[1]);
      if (!row) throw new HttpError(404, "Квитанция не найдена");
      if (row.user_id !== me.id && (!isMod || this.modRole(me)==="support")) throw new HttpError(403, "Нет доступа к чужой квитанции");
      const owner = this.one("SELECT name, login FROM users WHERE id=?", row.user_id);
      return { receipt: { ...this.walletItemOut(row), ownerName: owner?.name || "", ownerLogin: owner?.login || "", dealStage: row.deal_stage || null, mode: this.paymentMode() } };
    }
    if (p === "/wallet/topup" && M === "POST") {
      if (me.role !== "customer") throw new HttpError(403, "Пополнять может заказчик");
      if (!isolatedTest(this.env) || this.paymentMode() !== "test") throw new HttpError(403, "Пополнение баланса скоро будет доступно");
      this.limit("topup:" + me.id, 10, 3600000);
      const a = integer(b.amount); if (!(a >= 100 && a <= 100000)) throw bad("От 100 до 100 000 ₽");
      this.ledgerAdd(me.id, null, "topup", a, "Пополнение баланса"); return { balance: this.balance(me.id) };
    }
    if (p === "/wallet/withdraw" && M === "POST") {
      const gateway=this.gateway();
      if (!gateway && !isolatedTest(this.env)) throw new HttpError(403,"Выплаты через СБП подключаются и скоро будут доступны");
      const a = integer(b.amount); const bal = this.balance(me.id);
      if (!Number.isFinite(a)) throw bad("Укажи сумму в рублях");
      if (a < WITHDRAW_MIN) throw bad("Минимальный вывод — " + WITHDRAW_MIN + " ₽");
      const header=req.headers.get("Idempotency-Key");
      if(header!==null && !/^[!-~]{1,128}$/.test(header)) throw bad("Проверь ключ операции");
      const prefix="payout:"+this.paymentMode()+":"+me.id+":";
      const key=prefix+(header?"key:"+header:"wallet:"+(b.walletVersion??this.one("SELECT MAX(id) n FROM ledger WHERE user_id=?",me.id).n));
      const prior=this.one("SELECT * FROM payment_ops WHERE idempotency_key=?",key);
      if(prior && (gateway || header)){
        if(prior.amount+prior.fee!==a) throw new HttpError(409,"Сумма операции изменилась");
        return {...this.opResult(prior),balance:bal,fee:prior.fee,net:prior.amount};
      }
      if (a > bal) throw bad("Сумма больше баланса: доступно " + bal + " ₽");
      this.requirePilotWork(me);
      if (me.status !== "active") throw new HttpError(423, "Вывод недоступен, пока аккаунт на проверке. Деньги никуда не денутся");
      // Последняя операция - версия кошелька, которую видел клиент.
      // Для старых клиентов без версии отсекаем подряд идущие одинаковые списания.
      const last = this.one("SELECT id, type, amount FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 1", me.id);
      const stale = !last
        ? true
        : b.walletVersion === undefined
          ? last.type === "withdraw" && last.amount === -a
          : b.walletVersion !== last.id;
      if (stale) throw new HttpError(409, "Проверь последние операции и баланс перед выводом");
      if((b.rate??0)!==0) throw new HttpError(409,"Комиссия изменилась. Проверь сумму заново.");
      this.limit("wd:" + me.id, 10, DAY);
      const op=this.tx(() => {
        if (this.balance(me.id) < a) throw new HttpError(409, "Баланс изменился, недостаточно средств для вывода");
        this.ledgerAdd(me.id,null,"withdraw",-a,"Вывод через СБП "+a+" ₽");
        return this.newOp(key,"payout",me.id,a,0);
      });
      const result=gateway?await this.submitOp(op,()=>gateway.createPayout({idempotencyKey:key,userId:me.id,amount:a,fee:0,
        destination:typeof b.destination==="string"?b.destination:undefined})):{};
      return { ...result, balance:this.balance(me.id), fee:0, net:a };
    }

    if (p === "/reports" && M === "POST") {

      const reason = String(b.reason || "Другое").slice(0, 80); const note = String(b.note || "").slice(0, 300);
      let c: any = null; let task: any = null;
      if (b.chatId) c = this.chatFor(me, +b.chatId);
      else if (b.taskId) task = this.one("SELECT * FROM tasks WHERE id=?", +b.taskId);
      if (!c && !this.canReadTask(me, task)) throw bad("Не понятно, на что жалоба");
      if(task?.customer_id===me.id)throw bad("Это твоя задача.");
      const message=b.messageId!=null&&c?this.visibleText(c.id,b.messageId):null;
      if(b.messageId!=null&&(!message||message.sender_id===me.id))throw bad("Выбери сообщение собеседника");
      const details=reason+(note?": "+note:"")+(message?" · Сообщение № "+message.id:"");
      const prior=this.one(`SELECT x.id FROM cases x JOIN my_reports m ON m.case_id=x.id
        WHERE m.user_id=? AND x.status='open' AND (x.chat_id=? OR x.task_id=?)
        AND (x.reason=? OR EXISTS(SELECT 1 FROM case_log l WHERE l.case_id=x.id AND l.actor_id=m.user_id
          AND l.action='signal' AND l.detail=?))`,me.id,c?.id??null,task?.id??null,details,details);
      if(prior)return {ok:true,caseId:prior.id,frozen:!!c?.frozen,help:!!c&&me.role==="teen"};
      // Routine reports must not exhaust the emergency stop allowance.
      this.limit((c && reason==="Мне небезопасно" ? "stop:" : "report:") + me.id, 6, 3600000);
      this.run("UPDATE users SET reports_made=reports_made+1 WHERE id=?", me.id);
      if (c) {
        const critical = REPORT_CRITICAL.includes(reason);
        const caseId = this.openCase({ level: critical ? "critical" : "high", type: "report", chat: c, reporter: me.id, reason:details, triggerMsg:message?.id, freeze:true });
        this.run("INSERT OR IGNORE INTO my_reports VALUES(?,?)",me.id,caseId);
        return { ok: true, caseId, frozen: true, help: me.role === "teen" };
      }
      const caseId = this.openCase({ level: REPORT_CRITICAL.includes(reason)?"high":"normal", type: "task_report", task, reporter: me.id, reason: reason + (note ? ": " + note : ""), freeze: false });
      this.run("INSERT OR IGNORE INTO my_reports VALUES(?,?)",me.id,caseId);
      return { ok: true, caseId, frozen: false };
    }
    if (p === "/questions" && M === "GET") {
      const rows = this.q("SELECT q.*, c.type, c.level FROM case_questions q JOIN cases c ON c.id=q.case_id WHERE q.user_id=? AND q.answered_at IS NULL AND q.declined=0 AND c.status='open' ORDER BY q.id DESC", me.id);
      return { questions: rows.map((x) => ({ id: x.id, caseId: x.case_id, gentle: !!x.gentle, dueAt: x.due_at, items: QSETS[x.qset], neutral: x.qset === "neutral", intro: x.qset === "neutral" ? "Это обычная проверка переписки: тебя ни в чём не обвиняют. Ответь, как было, — или выбери «Не хочу отвечать»." : x.gentle ? "Если хочешь, расскажи, что случилось. Можно не отвечать — защита уже включена." : "Модератор разбирается в ситуации. Ответь на пару коротких вопросов — у тебя 24 часа. Второй стороне задают такие же вопросы." })) };
    }
    if ((r = m(/^\/questions\/(\d+)$/)) && M === "POST") {
      const x = this.one("SELECT * FROM case_questions WHERE id=? AND user_id=?", +r[1], me.id); if (!x) throw new HttpError(404, "Нет такого вопроса");
      if (x.answered_at || x.declined) throw bad("Ответ уже отправлен");
      const now = Date.now();
      if (b.declined) { this.run("UPDATE case_questions SET declined=1, answered_at=? WHERE id=?", now, x.id); this.caseLog(x.case_id, me.id, "answer_declined", x.side === "teen" ? "Ответ подростка — «Не хочу отвечать»" : "Сторона отказалась отвечать"); }
      else {
        const ans = Array.isArray(b.answers) ? b.answers.slice(0, 5).map((a: any) => String(a).slice(0, 60)) : [];
        const own = String(b.ownWords || "").slice(0, 600);
        const kv = check(own, this.rules);
        this.run("UPDATE case_questions SET answers=?, own_words=?, answered_at=? WHERE id=?", JSON.stringify(ans), kv.rules.includes("contact") ? kv.masked : own, now, x.id);
        this.caseLog(x.case_id, me.id, "answered", (x.side === "teen" ? "Подросток" : "Заказчик") + ": ответ на вопросы получен");
      }
      this.recomputeSuggestion(x.case_id);
      return { ok: true };
    }
    if ((r = m(/^\/cases\/(\d+)\/evidence$/)) && M === "POST") {
      const cs = this.one("SELECT * FROM cases WHERE id=?", +r[1]);
      const isSide = !!cs && (cs.teen_id === me.id || cs.adult_id === me.id);
      if (!cs || !isSide || !cs.deal_id || !["hold_ban", "dispute", "no_response"].includes(cs.type)) throw new HttpError(404, "Дело не найдено");
      if (cs.status !== "open") throw bad("Дело уже решено, доказательства больше не принимаются");
      this.limit("ev:" + me.id, 30, 3600000);
      const text = String(b.text || "").trim().slice(0, 1000);
      const fileId = b.fileId ? integer(b.fileId) : null;
      if (fileId) {
        const f = this.one("SELECT * FROM files WHERE id=?", fileId);
        if (!f || !this.canSee(me, f)) throw new HttpError(403, "Файл недоступен");
      }
      if (text.length < 3 && !fileId) throw bad("Опиши доказательство или прикрепи файл");
      const n = this.one("SELECT COUNT(*) AS n FROM case_evidence WHERE case_id=? AND user_id=?", cs.id, me.id).n;
      if (n >= 15) throw bad("Достаточно: можно добавить до 15 доказательств");
      const sideLabel = me.id === cs.teen_id ? "Исполнитель" : "Заказчик";
      this.tx(() => {
        this.run("INSERT INTO case_evidence(case_id,user_id,text,file_id,created_at) VALUES(?,?,?,?,?)", cs.id, me.id, text || "Приложен файл", fileId || null, Date.now());
        this.caseLog(cs.id, me.id, "evidence", sideLabel + " добавил доказательство № " + (n + 1));
        this.recomputeSuggestion(cs.id);
      });
      this.tgMods("Дело №" + cs.id + ": " + sideLabel.toLowerCase() + " добавил доказательство", "mod:" + cs.id);
      return { ok: true, evidence: this.caseEvidenceOut(cs) };
    }
    if (p === "/files" && M === "POST") return this.upload(me, b);
    if ((r = m(/^\/files\/(\d+)$/)) && M === "GET") {
      const f = this.one("SELECT * FROM files WHERE id=?", +r[1]);
      if (!f) throw new HttpError(404, "Файл не найден");
      if (!this.canSee(me, f)) {
        if (f.kind === "deal_file" || f.kind === "deal" || f.kind.startsWith("result-")) {
          throw new HttpError(403, "Нет доступа к файлу сделки");
        }
        throw new HttpError(404, "Файл не найден");
      }
      const parts = this.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx", f.id).map((x) => new Uint8Array(x.data));
      const out = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; }
      const sandboxCsp = "sandbox; default-src 'none'";
      if (f.kind === "deal_file" || f.kind === "chat_file") {
        const safeAscii = String(f.orig_name || ("file-" + f.id)).replace(/[^a-zA-Z0-9._-]/g, "_");
        const wantInline = f.kind === "deal_file" && url.searchParams.get("inline") === "1" && url.searchParams.get("download") !== "1";
        const previewableMime = /^(?:image\/(?:png|jpeg|webp)|video\/(?:mp4|webm|quicktime)|application\/pdf)$/.test(f.mime);
        const disp = wantInline && previewableMime ? "inline" : 'attachment; filename="' + safeAscii + '"';
        return new Response(out, {
          headers: {
            "Content-Type": wantInline && previewableMime ? f.mime : "application/octet-stream",
            "Content-Disposition": disp,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": sandboxCsp,
          },
        });
      }
      if (f.kind.startsWith("result-")) return new Response(out,{headers:{
        "Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="result-'+f.id+'.'+f.kind.slice(7)+'"',
        "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":sandboxCsp
      }});
      return new Response(out, { headers: { "Content-Type": f.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": sandboxCsp, "Content-Disposition": "inline" } });
    }
    if (p === "/parent/my-invite" && M === "POST") {
      if (me.role !== "teen" && !(me.role==="customer" && this.workEligibility(me).underage)) throw new HttpError(403, "Ссылка доступна в профиле подростка");
      if (this.one("SELECT 1 AS x FROM parent_links WHERE teen_id=?", me.id)) return { linked: true };
      this.limit("pinv:" + me.id, 20, 3600000);
      let inv = this.one("SELECT * FROM parent_invites WHERE teen_id=? AND used_at IS NULL AND expires_at>? ORDER BY created_at DESC", me.id, Date.now() + DAY);
      if (!inv) { const token = tokenStr().slice(0, 32); this.run("INSERT INTO parent_invites(token,teen_id,created_at,expires_at) VALUES(?,?,?,?)", token, me.id, Date.now(), Date.now() + 7 * DAY); inv = { token, expires_at: Date.now() + 7 * DAY }; }
      return { linked: false, url: SITE + "#/parent/" + inv.token, expiresAt: inv.expires_at };
    }
    if (p.startsWith("/parent/")) {
      if (me.role !== "parent") throw new HttpError(403, "Только для родителя");
      if (p === "/parent/overview") return this.parentOverview(me);
      if (p === "/parent/link" && M === "POST") {
        this.limit("plinkip:" + ipKey, 30, 3600000);
        this.limit("plink:" + me.id, 10, 3600000);
        const inv = this.one("SELECT * FROM parent_invites WHERE token=?", String(b.token || ""));
        if (!inv || inv.used_at || inv.expires_at < Date.now()) throw new HttpError(404, "Ссылка устарела");
        if (this.one("SELECT 1 AS x FROM parent_links WHERE teen_id=?", inv.teen_id)) throw new HttpError(409, "У этого аккаунта родитель уже подключён");
        const now = Date.now(); const consent = b.consent ? 1 : 0;
        this.tx(() => { this.run("INSERT INTO parent_links(parent_id,teen_id,consent,consent_at,created_at) VALUES(?,?,?,?,?)", me.id, inv.teen_id, consent, consent ? now : null, now); this.run("UPDATE parent_invites SET used_at=? WHERE token=?", now, inv.token); if (consent) this.run("UPDATE users SET consent=1 WHERE id=? AND consent IS NOT 1", inv.teen_id); });
        this.notify(inv.teen_id, consent ? (this.strictAccess ? "Родитель дал согласие. Статус проверки доступен в профиле." : "Родитель дал согласие. Теперь можно откликаться и получать выплаты.") : "Родитель подключился, но согласие пока не дал.");
        return this.parentOverview(me);
      }
      const teenId = +b.teenId || 0; const pl = teenId ? this.one("SELECT * FROM parent_links WHERE parent_id=? AND teen_id=?", me.id, teenId) : null;
      if (p === "/parent/consent" && M === "POST") {
        if (!pl) throw new HttpError(404, "Аккаунт не найден"); const c = b.consent ? 1 : 0;
        this.tx(() => { this.run("UPDATE parent_links SET consent=?, consent_at=? WHERE id=?", c, Date.now(), pl.id); this.run("UPDATE users SET consent=?1 WHERE id=?2 AND consent IS NOT ?1", c, teenId); });
        this.notify(teenId, c ? (this.strictAccess ? "Родитель дал согласие. Статус проверки доступен в профиле." : "Родитель дал согласие. Теперь можно откликаться и получать выплаты.") : "Родитель отозвал согласие. Начатые сделки можно завершить, новые отклики и вывод денег недоступны.");
        return this.parentOverview(me);
      }
      if (p === "/parent/block" && M === "POST") {
        if (!pl) throw new HttpError(404, "Аккаунт не найден"); const days = Math.floor(+b.days || 0);
        if (![0, 1, 3, 7].includes(days)) throw bad("Срок: 1, 3 или 7 дней");
        const until = days ? Date.now() + days * DAY : 0;
        this.run("UPDATE parent_links SET blocked_until=? WHERE id=?", until, pl.id);
        if (days) { this.run("DELETE FROM sessions WHERE user_id=?", teenId); this.live.close(teenId); }
        this.notify(teenId, days ? "Родитель временно приостановил аккаунт на " + days + " " + (days === 1 ? "день" : "дня") + ". Деньги на удержании никуда не денутся." : "Родитель снял приостановку аккаунта.");
        return this.parentOverview(me);
      }
      if ((r = m(/^\/parent\/cases\/(\d+)$/))) {
        throw new HttpError(404,"Личная переписка недоступна");
      }
      throw new HttpError(404, "Нет такого адреса");
    }
    if (p === "/appeals" && M === "GET") return this.appealsFor(me);
    if (p === "/appeals" && M === "POST") return this.fileAppeal(me, b);
    if ((r = m(/^\/notifications\/(\d+)\/read$/)) && M === "POST") {
      this.run("UPDATE notifications SET read=1 WHERE id=? AND user_id=?", +r[1], me.id);
      return { ok: true };
    }
    if (p === "/notifications") {
      const rows = this.q("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40", me.id);
      if (M === "POST") this.run("UPDATE notifications SET read=1 WHERE user_id=? AND read IS NOT 1", me.id);
      return { items: rows.map((n) => ({ id: n.id, text: n.text, link: n.link, read: !!n.read, at: n.created_at })) };
    }

    if (p === "/ai/task-draft" && M === "POST") {
      this.burst("ai-draft:" + me.id, 30, 3600000);
      try {
        return await handleAiTaskDraft(this.env, String(b.idea || ""), b.answers, this.platform().cats);
      } catch (e: any) {
        throw bad(e?.message || "Опиши идею задачи");
      }
    }
    if (p === "/ai/kupol-check" && M === "POST") {
      this.burst("ai-kupol:" + me.id, 30, 3600000);
      const rawText = [b.title, b.desc, b.text].filter((x) => typeof x === "string" && x.trim()).join("\n");
      const result = await handleAiKupolCheck(this.env, rawText, this.rules);
      let queuedCaseId: number | null = null;
      if (result.flagged && b.enqueue !== false) {
        const rawTaskRow = b.taskId ? this.one("SELECT * FROM tasks WHERE id=?", integer(b.taskId)) : null;
        const taskRow = rawTaskRow && (rawTaskRow.customer_id === me.id || rawTaskRow.private_teen == null) ? rawTaskRow : null;
        // Never auto-ban or freeze accounts: strictly enqueue for moderator review with explanation
        queuedCaseId = this.openCase({
          level: result.riskLevel === "high" ? "high" : "normal",
          type: "kupol",
          task: taskRow || undefined,
          reporter: me.id,
          reason: "ИИ Купол: " + result.explanation,
          freeze: false,
        });
      }
      return { ...result, queuedCaseId };
    }
    if ((r = m(/^\/ai\/arbitration\/(\d+)$/)) && M === "POST") {
      if (!isMod || !me.s_mfa || this.modRole(me)==="support") throw new HttpError(403, "ИИ-помощник арбитража доступен только подтверждённому модератору");
      const dealId = +r[1];
      const d = this.one("SELECT * FROM deals WHERE id=?", dealId);
      if (!d) throw new HttpError(404, "Сделка не найдена");
      const offer = this.one("SELECT * FROM offers WHERE id=?", d.offer_id);
      const files = this.q("SELECT id, kind, mime, size, created_at FROM files WHERE ref_id=? AND kind IN ('deal_source','deal_delivery','result','delivery') ORDER BY id ASC", dealId)
        .map((f: any) => ({ id: f.id, role: f.kind === "deal_source" ? "source" : "delivery", name: (f.kind || "file") + "-" + f.id + " (" + (f.mime || "bin") + ")", size: f.size || 0, version: 1, createdAt: f.created_at }));
      const events = this.q("SELECT note, created_at FROM deal_events WHERE deal_id=? ORDER BY id ASC", dealId)
        .map((e: any) => ({ note: e.note, at: e.created_at }));
      const revisions = this.q("SELECT version, kind, note, created_at FROM deal_versions WHERE deal_id=? AND kind='revision' ORDER BY id ASC", dealId)
        .map((rv: any, idx: number) => ({ number: idx + 1, reason: rv.note || "", status: rv.kind, createdAt: rv.created_at }));
      const cs = this.one("SELECT * FROM cases WHERE deal_id=? ORDER BY id DESC LIMIT 1", dealId);
      const partyAnswers = cs
        ? this.q("SELECT side, qset, answers FROM case_questions WHERE case_id=? AND answered_at IS NOT NULL", cs.id)
            .map((q: any) => ({ side: q.side, question: q.qset, answer: String(q.answers || "").slice(0, 600) }))
        : [];
      const dueAt = d.paid_at ? d.paid_at + (d.days || 1) * DAY : null;
      const ctx: ArbitrationContext = {
        deal: {
          id: d.id,
          title: d.title,
          stage: d.stage,
          amount: d.amount,
          fee: d.fee,
          days: d.days,
          doneText: offer?.done_text || d.done_text || "",
          deliveryNote: d.delivery_note || null,
          deliveredAt: d.delivered_at || null,
          createdAt: d.created_at,
          dueAt,
          overdue: Boolean(dueAt && Date.now() > dueAt && !d.delivered_at),
        },
        files,
        events,
        revisions,
        partyAnswers,
        chatExcerpt: [],
        caseReason: cs?.reason || undefined,
      };
      return await handleAiArbitration(this.env, ctx);
    }

    if((r=m(/^\/radar\/companies\/(\d+)\/studio(?:\/(save|publish|revoke|asset(?:\/\d+)?))?$/))){
      if(!["customer","teen"].includes(me.role)||me.status!=="active")throw new HttpError(403,"Нет доступа");
      if(M==="POST"&&["publish","asset"].includes(r[2])){
        if(this.restrictedUntil(me.id)||this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_photos=1",me.id))
          throw new HttpError(403,"Публикация медиа ограничена");
        this.requirePilotWork(me);
      }
      return studioRoute(this,me.id,+r[1],r[2]||"",M,b);
    }
    if (p === "/radar/companies" && M === "GET") {
      if (!["teen","customer"].includes(me.role)) throw new HttpError(403, "Радар доступен только участникам рынка");
      const city = (url.searchParams.get("city") || "").trim().toLowerCase();
      const niche = (url.searchParams.get("niche") || "").trim();
      const stage = (url.searchParams.get("stage") || "").trim();
      const siteStatus = (url.searchParams.get("siteStatus") || "").trim();
      const qStr = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 80);
      const nowR = Date.now();
      const conditions=["user_id=?"],args:any[]=[me.id];
      for(const [col,val] of [["niche",niche],["site_status",siteStatus],["stage",stage]]){
        if(val){conditions.push(col+"=?");args.push(val)}
      }
      if(city){conditions.push("city GLOB ?");args.push(matchWord(city.replace(/[^\p{L}\d -]/gu,"")).slice(1,-1))}
      for(const word of qStr.match(/[\p{L}\d]+/gu)?.slice(0,8)??[]){
        conditions.push("(name||' '||city||' '||coalesce(address,'')||' '||niche||' '||coalesce(contact_name,'')||' '||coalesce(notes,'')||' '||coalesce(phone,'')) GLOB ?");args.push(matchWord(word))
      }
      const cursor= /^(\d+)-(\d+)$/.exec(url.searchParams.get("cursor")||"");
      if(cursor){conditions.push("(updated_at,id)<(?,?)");args.push(+cursor[1],+cursor[2])}
      const rows=this.q("SELECT * FROM radar_companies WHERE "+conditions.join(" AND ")+" ORDER BY updated_at DESC,id DESC LIMIT 41",...args);
      const more=rows.length>40;
      if(more)rows.pop();
      const last=rows.at(-1);
      const counts=Object.fromEntries(this.q("SELECT stage,count(*) n FROM radar_companies WHERE user_id=? GROUP BY stage",me.id).map(c=>[c.stage,c.n]));
      const cities=this.q("SELECT DISTINCT city FROM radar_companies WHERE user_id=? ORDER BY city LIMIT 300",me.id).map(c=>c.city);
      const previewsByCompany = new Map<number, any[]>();
      for (const pv of this.q(`SELECT * FROM (SELECT p.*,row_number() OVER(PARTITION BY company_id ORDER BY id DESC) rn
        FROM radar_previews p WHERE user_id=? AND company_id IN (SELECT value FROM json_each(?))) WHERE rn<=10 ORDER BY id DESC`,me.id,JSON.stringify(rows.map(c=>c.id)))) {
        const list = previewsByCompany.get(pv.company_id) || [];
        list.push({
          id: pv.id,
          token: pv.token,
          theme: pv.theme,
          accent: pv.accent,
          format: pv.format,
          headline: pv.headline,
          expiresAt: pv.expires_at,
          revokedAt: pv.revoked_at || null,
          active: !pv.revoked_at && pv.expires_at > nowR,
          views: pv.views || 0,
          lastViewedAt: pv.last_viewed_at || null,
          createdAt: pv.created_at,
        });
        previewsByCompany.set(pv.company_id, list);
      }
      const companies = rows.map((c: any) => ({
        id: c.id,
        name: c.name,
        city: c.city,
        address: c.address,
        niche: c.niche,
        siteStatus: c.site_status,
        websiteUrl: c.website_url,
        phone: c.phone,
        contactName: c.contact_name,
        stage: c.stage,
        issues: safeJsonArray<string>(c.issues),
        notes: c.notes,
        hours: c.hours,
        services: safeJsonArray<{ service: string; price: number }>(c.services_json),
        previews: previewsByCompany.get(c.id) || [],
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      }));
      return {companies,counts,cities,next:more?last.updated_at+"-"+last.id:null,studio:this.env.XORUS_STUDIO==="1"};
    }
    if (p === "/radar/companies" && M === "POST") {
      if (!["teen","customer"].includes(me.role)) throw new HttpError(403, "Радар доступен только участникам рынка");
      this.limit("radar-add:" + me.id, 60, DAY);
      const name = cleanText(b.name, 120);
      const city = cleanText(b.city, 60);
      const niche = cleanText(b.niche, 60);
      if (name.length < 2) throw bad("Укажи название компании (от 2 символов)");
      if (city.length < 2) throw bad("Укажи город");
      if (niche.length < 2) throw bad("Укажи нишу компании");
      const address = cleanText(b.address, 160);
      const siteStatus = (RADAR_SITE_STATUSES as readonly string[]).includes(String(b.siteStatus || ""))
        ? String(b.siteStatus)
        : "Нет сайта";
      const urlCheck = sanitizeHttpUrl(b.websiteUrl, 200);
      if (!urlCheck.ok) throw bad(urlCheck.error);
      const websiteUrl = urlCheck.url;
      const phone = cleanText(b.phone, 40);
      const contactName = cleanText(b.contactName, 80);
      const stage = (RADAR_STAGES as readonly string[]).includes(String(b.stage || "")) ? String(b.stage) : "saved";
      const issues = parseIssues(b.issues);
      const notes = cleanText(b.notes, 1000);
      const hours = cleanText(b.hours, 60);
      const services = parseServices(b.services);
      const nowR = Date.now();
      const id = this.run(
        `INSERT INTO radar_companies(user_id,name,city,address,niche,site_status,website_url,phone,contact_name,stage,issues,notes,hours,services_json,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        me.id, name, city, address, niche, siteStatus, websiteUrl, phone, contactName, stage,
        JSON.stringify(issues), notes, hours, JSON.stringify(services), nowR, nowR
      );
      return {
        ok: true,
        id,
        company: {
          id, name, city, address, niche, siteStatus, websiteUrl, phone, contactName,
          stage, issues, notes, hours, services, previews: [], createdAt: nowR, updatedAt: nowR,
        },
      };
    }
    if ((r = m(/^\/radar\/companies\/(\d+)$/)) && (M === "PATCH" || M === "PUT")) {
      const id = +r[1];
      const existing = this.one("SELECT * FROM radar_companies WHERE id=? AND user_id=?", id, me.id);
      if (!existing) throw new HttpError(404, "Компания не найдена");
      const name = b.name !== undefined ? cleanText(b.name, 120) : existing.name;
      const city = b.city !== undefined ? cleanText(b.city, 60) : existing.city;
      const niche = b.niche !== undefined ? cleanText(b.niche, 60) : existing.niche;
      if (name.length < 2 || city.length < 2 || niche.length < 2) throw bad("Название, город и ниша обязательны");
      const address = b.address !== undefined ? cleanText(b.address, 160) : existing.address;
      const siteStatus = b.siteStatus !== undefined
        ? ((RADAR_SITE_STATUSES as readonly string[]).includes(String(b.siteStatus)) ? String(b.siteStatus) : existing.site_status)
        : existing.site_status;
      let websiteUrl = existing.website_url;
      if (b.websiteUrl !== undefined) {
        const urlCheck = sanitizeHttpUrl(b.websiteUrl, 200);
        if (!urlCheck.ok) throw bad(urlCheck.error);
        websiteUrl = urlCheck.url;
      }
      const phone = b.phone !== undefined ? cleanText(b.phone, 40) : existing.phone;
      const contactName = b.contactName !== undefined ? cleanText(b.contactName, 80) : existing.contact_name;
      const stage = b.stage !== undefined
        ? ((RADAR_STAGES as readonly string[]).includes(String(b.stage)) ? String(b.stage) : (() => { throw bad("Неверный статус"); })())
        : existing.stage;
      const issues = b.issues !== undefined ? parseIssues(b.issues) : safeJsonArray<string>(existing.issues);
      const notes = b.notes !== undefined ? cleanText(b.notes, 1000) : existing.notes;
      const hours = b.hours !== undefined ? cleanText(b.hours, 60) : existing.hours;
      const services = b.services !== undefined ? parseServices(b.services) : safeJsonArray<{ service: string; price: number }>(existing.services_json);
      const nowR = Date.now();
      this.run(
        `UPDATE radar_companies SET name=?,city=?,address=?,niche=?,site_status=?,website_url=?,phone=?,contact_name=?,stage=?,issues=?,notes=?,hours=?,services_json=?,updated_at=?
         WHERE id=? AND user_id=?`,
        name, city, address, niche, siteStatus, websiteUrl, phone, contactName, stage,
        JSON.stringify(issues), notes, hours, JSON.stringify(services), nowR, id, me.id
      );
      return {
        ok: true,
        company: {
          id, name, city, address, niche, siteStatus, websiteUrl, phone, contactName,
          stage, issues, notes, hours, services, createdAt: existing.created_at, updatedAt: nowR,
        },
      };
    }
    if ((r = m(/^\/radar\/companies\/(\d+)$/)) && M === "DELETE") {
      const id = +r[1];
      const existing = this.one("SELECT id FROM radar_companies WHERE id=? AND user_id=?", id, me.id);
      if (!existing) throw new HttpError(404, "Компания не найдена");
      this.tx(() => {
        removeStudio(this,me.id,id);
        this.run("DELETE FROM radar_previews WHERE company_id=? AND user_id=?", id, me.id);
        this.run("DELETE FROM radar_companies WHERE id=? AND user_id=?", id, me.id);
      });
      return { ok: true };
    }
    if ((r = m(/^\/radar\/companies\/(\d+)\/previews$/)) && M === "POST") {
      if (this.env.XORUS_STUDIO === "1") {
        throw new HttpError(409, "Создай новую ссылку в Студии превью. Выпущенные ссылки доступны в карточке компании.");
      }
      const companyId = +r[1];
      const company = this.one("SELECT * FROM radar_companies WHERE id=? AND user_id=?", companyId, me.id);
      if (!company) throw new HttpError(404, "Компания не найдена");
      this.limit("radar-pv:" + me.id, 60, DAY);
      const theme = Object.hasOwn(RADAR_THEMES, String(b.theme || "")) ? String(b.theme) : "white";
      const accent = Object.hasOwn(RADAR_ACCENTS, String(b.accent || "")) ? String(b.accent) : "monochrome";
      const format = Object.hasOwn(RADAR_FORMATS, String(b.format || "")) ? String(b.format) : "demo";
      const headline = cleanText(b.headline, 140);
      const rawTtlHours = Number(b.ttlHours ?? 72);
      const ttlHours = Number.isFinite(rawTtlHours) ? Math.min(24 * 30, Math.max(1, Math.round(rawTtlHours))) : 72;
      const nowR = Date.now();
      const expiresAt = nowR + ttlHours * 3600 * 1000;
      const token = randomPreviewToken();
      const revokePrevious = b.revokePrevious !== false;
      const id = this.tx(() => {
        if (revokePrevious) {
          this.run("UPDATE radar_previews SET revoked_at=? WHERE company_id=? AND user_id=? AND revoked_at IS NULL", nowR, companyId, me.id);
        }
        return this.run(
          "INSERT INTO radar_previews(token,company_id,user_id,theme,accent,format,headline,expires_at,created_at,public_name) VALUES(?,?,?,?,?,?,?,?,?,?)",
          token, companyId, me.id, theme, accent, format, headline, expiresAt, nowR, company.name
        );
      });
      return {
        ok: true,
        preview: {
          id, token, companyId, theme, accent, format, headline,
          expiresAt, revokedAt: null, active: true, views: 0, createdAt: nowR,
          path: "/preview/" + token,
        },
      };
    }
    if ((r = m(/^\/radar\/previews\/(\d+)\/revoke$/)) && M === "POST") {
      const pvId = +r[1];
      const pv = this.one("SELECT * FROM radar_previews WHERE id=? AND user_id=?", pvId, me.id);
      if (!pv) throw new HttpError(404, "Ссылка не найдена");
      const nowR = Date.now();
      if (!pv.revoked_at) this.run("UPDATE radar_previews SET revoked_at=? WHERE id=? AND user_id=?", nowR, pvId, me.id);
      return { ok: true, revokedAt: pv.revoked_at || nowR };
    }

    if (p === "/sites" && M === "POST") {
      if (me.role === "parent") throw new HttpError(403, "Раздел «Сайты» недоступен в режиме родителя");
      if (me.status !== "active") throw new HttpError(423, "Аккаунт на проверке");
      this.limit("sites-add:" + me.id, 30, DAY);
      const kind = b.kind === "order" ? "order" : b.kind === "asset" ? "asset" : "";
      if (!kind) throw bad("Укажи тип лота: готовый сайт или заказ");
      const title = cleanText(b.title, 120);
      const description = cleanText(b.description, 1500);
      const city = cleanText(b.city, 60);
      const niche = (SITE_NICHES as readonly string[]).includes(String(b.niche || "")) ? String(b.niche) : "Другое";
      const price = integer(b.price);
      const days = b.days !== undefined ? integer(b.days) : (kind === "asset" ? 3 : 7);
      if (title.length < 5) throw bad("Заголовок слишком короткий (от 5 символов)");
      if (description.length < 15) throw bad("Добавь описание лота (от 15 символов)");
      if (city.length < 2) throw bad("Укажи город");
      if (!Number.isSafeInteger(price) || price < TASK_MIN || price > 50_000_000) throw bad("Укажи корректную цену (от " + TASK_MIN + " ₽)");
      if (!Number.isSafeInteger(days) || days < 1 || days > 180) throw bad("Укажи срок от 1 до 180 дней");
      const revenue = kind === "asset" ? Math.max(0, Math.min(50_000_000, Math.round(Number(b.revenue) || 0))) : 0;
      const leads = cleanText(b.leads, 60);
      const baseInfo = cleanText(b.base, 60);
      const bundle = cleanText(b.bundle, 160);
      const stack = cleanText(b.stack, 80);
      const sources = cleanText(b.sources, 200);
      const cover = (SITE_COVERS as readonly string[]).includes(String(b.cover || "")) ? String(b.cover) : "detailing";
      const nowS = Date.now();
      const id = this.run(
        `INSERT INTO site_listings(owner_id,kind,title,niche,city,price,days,revenue,leads,base_info,bundle,stack,sources,description,cover,status,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'open',?,?)`,
        me.id, kind, title, niche, city, price, days, revenue, leads, baseInfo, bundle, stack, sources, description, cover, nowS, nowS
      );
      return { ok: true, id };
    }
    if ((r = m(/^\/sites\/(\d+)$/)) && (M === "PATCH" || M === "PUT")) {
      const id = +r[1];
      const s = this.one("SELECT * FROM site_listings WHERE id=?", id);
      if (!s) throw new HttpError(404, "Лот не найден");
      if (s.owner_id !== me.id) throw new HttpError(403, "Редактировать лот может только его автор");
      if (s.status === "booked") throw new HttpError(409, "Лот уже забронирован в сделке и не может быть изменён");
      const status = b.status === "closed" ? "closed" : b.status === "open" ? "open" : s.status;
      const title = b.title !== undefined ? cleanText(b.title, 120) : s.title;
      const description = b.description !== undefined ? cleanText(b.description, 1500) : s.description;
      const price = b.price !== undefined ? integer(b.price) : s.price;
      const days = b.days !== undefined ? integer(b.days) : s.days;
      if (title.length < 5 || description.length < 15) throw bad("Заголовок и описание слишком короткие");
      if (!Number.isSafeInteger(price) || price < TASK_MIN || price > 50_000_000) throw bad("Некорректная цена");
      if (!Number.isSafeInteger(days) || days < 1 || days > 180) throw bad("Некорректный срок");
      this.run("UPDATE site_listings SET title=?,description=?,price=?,days=?,status=?,updated_at=? WHERE id=?", title, description, price, days, status, Date.now(), id);
      return { ok: true, status };
    }
    if ((r = m(/^\/sites\/(\d+)\/book$/)) && M === "POST") {
      if (me.role === "parent") throw new HttpError(403, "Бронирование недоступно в режиме родителя");
      if (me.status !== "active") throw new HttpError(423, "Аккаунт на проверке");
      this.limit("sites-book:" + me.id, 30, DAY);
      const listingId = +r[1];
      const s = this.one("SELECT * FROM site_listings WHERE id=?", listingId);
      if (!s) throw new HttpError(404, "Лот не найден");
      if (s.owner_id === me.id) throw new HttpError(403, "Нельзя бронировать собственный лот");
      if (s.status !== "open") throw new HttpError(409, "Этот лот уже забронирован или закрыт");
      if (this.blockedPair(me.id, s.owner_id)) throw new HttpError(403, "Общение между аккаунтами ограничено");
      const price = b.price !== undefined ? integer(b.price) : s.price;
      const days = b.days !== undefined ? integer(b.days) : s.days;
      const message = cleanText(b.message, 700);
      if (!Number.isSafeInteger(price) || price < TASK_MIN || price > 50_000_000) throw bad("Укажи корректную сумму");
      if (!Number.isSafeInteger(days) || days < 1 || days > 180) throw bad("Укажи срок от 1 до 180 дней");
      if (message.length < 5) throw bad("Напиши короткий комментарий (от 5 символов)");
      const nowS = Date.now();
      const bookingId = this.tx(() => {
        const cur = this.one("SELECT status FROM site_listings WHERE id=?", listingId);
        if (!cur || cur.status !== "open") throw new HttpError(409, "Этот лот уже забронирован или закрыт");
        const dup = this.one("SELECT id FROM site_bookings WHERE listing_id=? AND applicant_id=? AND status='pending'", listingId, me.id);
        if (dup) throw new HttpError(409, "Твоя заявка на этот лот уже отправлена");
        return this.run(
          "INSERT INTO site_bookings(listing_id,applicant_id,price,days,message,status,created_at) VALUES(?,?,?,?,?,'pending',?)",
          listingId, me.id, price, days, message, nowS
        );
      });
      this.notify(s.owner_id, "Новая заявка по лоту «" + s.title + "» (" + price + " ₽)", "sites:" + s.id);
      return { ok: true, bookingId, listingId };
    }
    if ((r = m(/^\/sites\/bookings\/(\d+)\/confirm$/)) && M === "POST") {
      if (me.status !== "active") throw new HttpError(423, "Аккаунт на проверке");
      const bookingId = +r[1];
      const bk = this.one("SELECT * FROM site_bookings WHERE id=?", bookingId);
      if (!bk) throw new HttpError(404, "Заявка не найдена");
      const s = this.one("SELECT * FROM site_listings WHERE id=?", bk.listing_id);
      if (!s) throw new HttpError(404, "Лот не найден");
      if (s.owner_id !== me.id) throw new HttpError(403, "Подтвердить бронирование может только владелец лота");
      if (bk.applicant_id === me.id) throw new HttpError(403, "Нельзя создать сделку с самим собой");
      const applicant = this.one("SELECT * FROM users WHERE id=?", bk.applicant_id);
      if (!applicant || applicant.status !== "active") throw new HttpError(403, "Аккаунт участника сейчас недоступен");

      const nowS = Date.now();
      // For 'asset' (ready website): applicant buys -> customer_id = applicant, teen_id = owner (seller).
      // For 'order' (custom website order): owner orders -> customer_id = owner, teen_id = applicant (developer).
      const customerId = s.kind === "asset" ? bk.applicant_id : s.owner_id;
      const teenId = s.kind === "asset" ? s.owner_id : bk.applicant_id;
      const doneText = s.kind === "asset"
        ? ("Передача сайта «" + s.title + "»" + (s.bundle ? " (" + s.bundle + ")" : "") + " через сейф XORUS")
        : ("Разработка по заказу «" + s.title + "»: " + bk.message.slice(0, 260));

      const created = this.tx(() => {
        const curListing = this.one("SELECT status FROM site_listings WHERE id=?", s.id);
        if (!curListing || curListing.status !== "open") throw new HttpError(409, "Этот лот уже забронирован");
        const curBk = this.one("SELECT status FROM site_bookings WHERE id=?", bk.id);
        if (!curBk || curBk.status !== "pending") throw new HttpError(409, "Эта заявка уже обработана");

        this.sql.exec("UPDATE site_listings SET status='booked', updated_at=? WHERE id=? AND status='open'", nowS, s.id);
        if (!this.one("SELECT changes() AS n").n) throw new HttpError(409, "Этот лот уже забронирован");

        const taskId = this.run(
          "INSERT INTO tasks(customer_id,title,descr,cat,price,days,status,responses,created_at,private_teen,delivery_format) VALUES(?,?,?,?,?,?,'closed',1,?,?,?)",
          customerId,
          (s.kind === "asset" ? "Сайт: " : "Заказ сайта: ") + s.title,
          s.description + "\n\nКомментарий к брони: " + bk.message,
          "Сайты",
          bk.price,
          bk.days,
          nowS,
          teenId,
          "text"
        );
        const chatId = this.run(
          "INSERT INTO chats(task_id,teen_id,customer_id,created_at,last_at) VALUES(?,?,?,?,?)",
          taskId, teenId, customerId, nowS, nowS
        );
        const {fee:feePct, terms_version} = this.platform();
        const fee = Math.round(bk.price * feePct / 100);
        const payDueAt = nowS + this.economy().paymentWindowMinutes * MINUTE;
        const offerId = this.run(
          "INSERT INTO offers(chat_id,task_id,customer_id,teen_id,amount,days,done_text,status,created_at,decided_at,fee_percent,terms_version) VALUES(?,?,?,?,?,?,?,'accepted',?,?,?,?)",
          chatId, taskId, customerId, teenId, bk.price, bk.days, doneText, nowS, nowS, feePct, terms_version
        );
        const dealId = this.run(
          "INSERT INTO deals(offer_id,chat_id,task_id,customer_id,teen_id,amount,fee,payout,days,done_text,stage,created_at,updated_at,due_at,pay_due_at,terms_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          offerId, chatId, taskId, customerId, teenId, bk.price, fee, bk.price, bk.days, doneText, "accepted", nowS, nowS, nowS + bk.days * DAY, payDueAt, terms_version
        );
        this.run("UPDATE offers SET deal_id=? WHERE id=?", dealId, offerId);
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", dealId, me.id, "accepted", "Бронирование в разделе «Сайты» подтверждено — создана сделка XORUS", nowS);
        this.sys(chatId, "Бронирование подтверждено. Создана сделка №" + dealId + " — внеси сумму в сейф XORUS для старта.");
        this.run("UPDATE site_bookings SET status='confirmed', deal_id=?, chat_id=?, decided_at=? WHERE id=?", dealId, chatId, nowS, bk.id);
        this.run("UPDATE site_bookings SET status='declined', decided_at=? WHERE listing_id=? AND status='pending' AND id<>?", nowS, s.id, bk.id);
        this.run("UPDATE site_listings SET booked_deal_id=?, booked_by=?, updated_at=? WHERE id=?", dealId, bk.applicant_id, nowS, s.id);
        return { dealId, chatId, taskId };
      });
      await this.scheduleAlarm();
      this.notify(customerId, "Бронирование подтверждено — внеси оплату в сейф по сделке №" + created.dealId, "deal:" + created.dealId);
      if (teenId !== me.id) this.notify(teenId, "Бронирование подтверждено — открыта сделка №" + created.dealId, "deal:" + created.dealId);
      return { ok: true, dealId: created.dealId, chatId: created.chatId, bookingId: bk.id, listingId: s.id };
    }
    if ((r = m(/^\/sites\/bookings\/(\d+)\/decline$/)) && M === "POST") {
      const bookingId = +r[1];
      const bk = this.one("SELECT * FROM site_bookings WHERE id=?", bookingId);
      if (!bk) throw new HttpError(404, "Заявка не найдена");
      const s = this.one("SELECT * FROM site_listings WHERE id=?", bk.listing_id);
      if (!s) throw new HttpError(404, "Лот не найден");
      if (s.owner_id !== me.id && bk.applicant_id !== me.id) throw new HttpError(403, "Нет доступа к этой заявке");
      if (bk.status !== "pending") throw new HttpError(409, "Заявка уже обработана");
      const nextStatus = bk.applicant_id === me.id ? "cancelled" : "declined";
      this.run("UPDATE site_bookings SET status=?, decided_at=? WHERE id=?", nextStatus, Date.now(), bk.id);
      if (s.owner_id === me.id) this.notify(bk.applicant_id, "Заявка по лоту «" + s.title + "» отклонена", "sites:" + s.id);
      return { ok: true, status: nextStatus };
    }

    if (p.startsWith("/mod/")) {
      if (!isMod) throw new HttpError(403, "Только для модератора");
      const role=this.modRole(me);
      if(p==="/mod/overview" && M==="GET") return this.dashboard(me);
      if(p==="/mod/platform"){
        if(role==="support") throw new HttpError(403,"Нужен арбитр");
        if(M==="GET") return {...this.platform(),...this.totpStatus(me.id)};
      }
      if(p.startsWith("/mod/2fa/")){
        if(p==="/mod/2fa/status" && M==="GET") return this.totpStatus(me.id);
        this.requireConfirmedStaff(me);
        if(p==="/mod/2fa/setup" && M==="POST"){
          if(this.totpStatus(me.id).totp_enabled) throw new HttpError(409,"2FA уже включена");
          const setup=setupTotp(me.login);
          this.run("INSERT INTO mod_totp(user_id,pending_secret) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET pending_secret=excluded.pending_secret",me.id,setup.secret);
          return setup;
        }
        if(p==="/mod/2fa/confirm" && M==="POST") return this.verifyFactor(me,req,b.code,"confirm");
        if(p==="/mod/2fa/disable" && M==="POST") return this.verifyFactor(me,req,b.code,"disable");
      }
      if(p==="/mod/finance/reconcile"){
        this.requireConfirmedStaff(me);
        if(role!=="owner" && role!=="arbiter") throw new HttpError(403,"Нужен арбитр");
        if(M==="GET") return this.financeSummary();
        if(M==="POST") return this.reconcile(b.records);
      }
      if (role==="support" && (p==="/mod/appeals" || p.startsWith("/mod/appeals/") || p.endsWith("/split-preview")
        || p.endsWith("/share-parent") || p==="/mod/quarantine" || p.startsWith("/mod/backups")
        || /^\/mod\/users\/\d+\/(verify|case)$/.test(p)))
        throw new HttpError(403,"Нужен арбитр");
      if (p==="/mod/role" && M==="POST") {
        this.requireConfirmedStaff(me);
        if (role!=="owner") throw new HttpError(403,"Только для владельца");
        if (!Number.isSafeInteger(b.userId) || !["owner","arbiter","support"].includes(b.role)) throw bad("Проверь модератора и роль");
        const u=this.one("SELECT id,role,mod_role FROM users WHERE role='moderator' AND id=?",b.userId);
        if (!u || u.id===me.id || String(u.id)===this.env.XORUS_OWNER_ID) throw bad("Нельзя изменить эту роль");
        this.tx(()=>{
          this.run("UPDATE users SET mod_role=? WHERE id=?",b.role,u.id);
          this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,'mod_role',?,?)",me.id,
            "Модератор №"+u.id+": "+this.modRole(u)+" → "+b.role,Date.now());
        });
        return {ok:true};
      }
      if (p === "/mod/ops/health" && M === "GET") {
        const backupStatus = (await this.metaGet("backup-status")) ?? null;
        return getOpsHealthSummary(this, { version: VERSION, backupStatus });
      }
      if (p.startsWith("/mod/backups")) {
        const isOwnerMod = role==="owner";
        if (!isOwnerMod && !isAdmin(req, this.env)) throw new HttpError(403, "Только для владельца платформы");
        if (p === "/mod/backups/export" && M === "POST") {
          const chunkBytes = b.chunkSizeBytes ? Number(b.chunkSizeBytes) : undefined;
          return await this.exportChunkedBackup(chunkBytes);
        }
        if (p === "/mod/backups" && M === "GET") {
          const listed = await this.env.PRIV.list({ prefix: "cbk-manifest-" });
          return {
            backups: listed.keys.map((k: any) => ({
              backupId: k.name.replace(/^cbk-manifest-/, ""),
              ...(k.metadata || {}),
              expires: k.expiration ? k.expiration * 1000 : null,
            })),
          };
        }
        if ((r = m(/^\/mod\/backups\/(cbk-\d{8}-[a-f0-9]{24})\/manifest$/)) && M === "GET") {
          const raw = await this.env.PRIV.get("cbk-manifest-" + r[1]);
          if (!raw) throw new HttpError(404, "Манифест бэкапа не найден");
          return { manifest: JSON.parse(raw) };
        }
        if ((r = m(/^\/mod\/backups\/(cbk-\d{8}-[a-f0-9]{24})\/chunk\/([a-z0-9_-]{3,80})$/)) && M === "GET") {
          const raw = await this.env.PRIV.get("cbk-chunk-" + r[1] + "-" + r[2]);
          if (typeof raw !== "string") throw new HttpError(404, "Чанк бэкапа не найден");
          return { backupId: r[1], chunkId: r[2], payload: raw };
        }
        if (p === "/mod/backups/stage/manifest" && M === "POST") {
          const mf = b.manifest;
          if (!mf || !/^cbk-\d{8}-[a-f0-9]{24}$/.test(String(mf.backupId || ""))) throw bad("Некорректный манифест бэкапа");
          await this.env.PRIV.put("cbk-manifest-" + mf.backupId, JSON.stringify(mf), { expirationTtl: 86400 });
          return { ok: true, backupId: mf.backupId };
        }
        if (p === "/mod/backups/stage/chunk" && M === "POST") {
          const bid = String(b.backupId || "");
          const cid = String(b.chunkId || "");
          if (!/^cbk-\d{8}-[a-f0-9]{24}$/.test(bid) || !/^[a-z0-9_-]{3,80}$/.test(cid) || typeof b.payload !== "string") {
            throw bad("Некорректные параметры чанка");
          }
          await this.env.PRIV.put("cbk-chunk-" + bid + "-" + cid, b.payload, { expirationTtl: 86400 });
          return { ok: true, backupId: bid, chunkId: cid };
        }
        if (p === "/mod/backups/restore" && M === "POST") {
          if (b.confirm !== "RESTORE") throw bad("Нужно явное подтверждение confirm='RESTORE'");
          return await this.restoreChunked({
            backupId: b.backupId ? String(b.backupId) : undefined,
            manifest: b.manifest,
            chunks: b.chunks,
          });
        }
      }
      if (p==="/mod/release" && M==="GET") {
        this.requireConfirmedStaff(me);
        if (role !== "owner") throw new HttpError(403,"Только для владельца");
        const backup=await this.metaGet("backup-status");
        return {version:VERSION,now:Date.now(),backup:backup??null,
          metrics:this.q("SELECT event,SUM(n) AS n FROM product_counts WHERE day>=? GROUP BY event ORDER BY event",Math.floor(Date.now()/DAY)-6),
          rules:validRules(this.rules),fresh:this.rulesFresh,db:!!this.one("SELECT 1 AS ok"),
          checks:typeof __XORUS_PREFLIGHT__==="undefined" ? null : __XORUS_PREFLIGHT__};
      }
      if(p==="/mod/dashboard" && M==="GET")return this.dashboard(me);
      if(p==="/mod/platform" && (M==="POST" || M==="PATCH"))return this.updatePlatform(me,b);
      if(p==="/mod/quarantine" && M==="POST"){
        if(!me.staff_confirmed || !me.s_mfa)throw new HttpError(403,"Нужен подтверждённый модератор");
        const cs=this.one("SELECT * FROM cases WHERE id=? AND status='open'",integer(b.caseId));
        if(!cs||this.isParty(cs,me)||!cs.adult_id||!["manual","report","task_report","kupol","spam","repeat","intervention"].includes(cs.type))
          throw bad("Выбери открытое дело заказчика");
        const reason=String(b.reason||"").trim().slice(0,300);
        if(![0,1,6,24].includes(b.hours)||reason.length<5)throw bad("Укажи срок и причину");
        this.quarantine(cs.id,cs.adult_id,b.hours,reason,me.id);
        return {ok:true};
      }
      if (p === "/mod/cases") {
        const st = url.searchParams.get("status") === "decided" ? "decided" : "open";
        const fc = Number(url.searchParams.get("chat") || 0), fd = Number(url.searchParams.get("deal") || 0);
        const filters = ["status=?"], params: (string | number)[] = [st];
        if(role==="support") filters.push("type IN ('report','task_report','support','quiet')");
        if (fc) { filters.push("chat_id=?"); params.push(Math.floor(fc)); }
        if (fd) { filters.push("deal_id=?"); params.push(Math.floor(fd)); }
        const type = url.searchParams.get("type") || "";
        if (/^[a-z_]{3,20}$/.test(type)) { filters.push("type=?"); params.push(type); }
        const rows = this.q("SELECT * FROM cases WHERE " + filters.join(" AND ") + " ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, night DESC, created_at ASC LIMIT 100", ...params);
        if (st === "decided") rows.sort((a, b) => b.decided_at - a.decided_at);
        return { cases: rows.map((c) => this.caseBrief(c)) };
      }
      if ((r = m(/^\/mod\/cases\/(\d+)$/))) {
        const c = this.one("SELECT * FROM cases WHERE id=?", +r[1]); if (!c) throw new HttpError(404, "Дело не найдено");
        if (this.isParty(c, me)) throw new HttpError(403, "Нельзя разбирать дело, где ты сторона");
        if(role==="support" && !["report","task_report","support","quiet"].includes(c.type))
          throw new HttpError(403,"Нужен арбитр");
        return { case: {...this.staffCase(c,me),canQuarantine:role!=="support"&&!!me.staff_confirmed&&!!c.adult_id&&["manual","report","task_report","kupol","spam","repeat","intervention"].includes(c.type)}, decisions: DECISIONS };
      }
      if (p === "/mod/support" && M === "GET") {
        const rows = url.searchParams.get("guest")==="1"
          ? this.q("SELECT * FROM support_tickets WHERE guest_contact IS NOT NULL AND status='open' ORDER BY created_at LIMIT 100")
          : this.q("SELECT * FROM support_tickets ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'answered' THEN 1 ELSE 2 END, updated_at DESC LIMIT 100");
        return { tickets: rows.map((t: any) => this.supportTicketOut(t)) };
      }
      if ((r = m(/^\/mod\/support\/(\d+)\/reply$/)) && M === "POST") {
        const t = this.one("SELECT * FROM support_tickets WHERE id=?", +r[1]);
        if (!t) throw new HttpError(404, "Обращение не найдено");
        const text = String(b.text || "").trim().slice(0, 1500);
        if (text.length < 2) throw bad("Напиши ответ пользователю");
        const nextStatus = ["open", "answered", "closed"].includes(b.status) ? b.status : "answered";
        const now = Date.now();
        this.tx(() => {
          this.run("INSERT INTO support_messages(ticket_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?)", t.id, me.id, "moderator", text, now);
          this.run("UPDATE support_tickets SET status=?, updated_at=? WHERE id=?", nextStatus, now, t.id);
          if (t.case_id) {
            this.caseLog(t.case_id, me.id, "support_answer", "Ответ поддержки (" + nextStatus + ")");
            if (nextStatus === "closed") this.run("UPDATE cases SET status='decided', decision='close', decision_reason=?, decided_by=?, decided_at=?, updated_at=? WHERE id=?", text.slice(0, 300), me.id, now, now, t.case_id);
          }
        });
        if (t.user_id) this.notify(t.user_id, "Ответ поддержки по обращению №" + t.id + " (" + t.topic + ")", "support:" + t.id);
        return { ok: true, ticket: this.supportTicketOut(this.one("SELECT * FROM support_tickets WHERE id=?", t.id)) };
      }
      if ((r = m(/^\/mod\/cases\/(\d+)\/split-preview$/)) && M === "POST") {
        const c = this.one("SELECT * FROM cases WHERE id=?", +r[1]); if (!c || !c.deal_id) throw new HttpError(404, "Дело со сделкой не найдено");
        const d = this.one("SELECT * FROM deals WHERE id=?", c.deal_id); if (!d) throw new HttpError(404, "Сделка не найдена");
        try { return { split: computeSplit(d, { teenPercent: b.teenPercent != null ? Number(b.teenPercent) : undefined, teenAmount: b.teenAmount != null ? Number(b.teenAmount) : undefined }) }; }
        catch (e: any) { throw bad(String(e?.message || "Проверь пропорцию")); }
      }
      if ((r = m(/^\/mod\/cases\/(\d+)\/decide$/)) && M === "POST") return this.decide(me, +r[1], b);
      if ((r = m(/^\/mod\/cases\/(\d+)\/share-parent$/)) && M === "POST") {
        throw new HttpError(404,"Личная переписка недоступна");
      }
      if (p === "/mod/appeals") {
        const st = url.searchParams.get("status") === "decided" ? "decided" : "open";
        const rows = this.q("SELECT * FROM appeals WHERE status=? ORDER BY " + (st === "open" ? "created_at ASC" : "decided_at DESC") + " LIMIT 100", st);
        return { appeals: rows.map((a) => this.appealMod(a, me, false)) };
      }
      if ((r = m(/^\/mod\/appeals\/(\d+)$/)) && M === "GET") { const a = this.one("SELECT * FROM appeals WHERE id=?", +r[1]); if (!a) throw new HttpError(404, "Апелляция не найдена"); return { appeal: this.appealMod(a, me, true) }; }
      if ((r = m(/^\/mod\/appeals\/(\d+)\/decide$/)) && M === "POST") return this.decideAppeal(me, +r[1], b);
      if (p === "/mod/log") return { log: this.q("SELECT l.*, u.name AS actor, u.role AS arole FROM case_log l LEFT JOIN users u ON u.id=l.actor_id ORDER BY l.id DESC LIMIT 100").map((l) => ({ id: l.id, caseId: l.case_id, actor: l.actor || "Система", actorRole: l.arole || null, action: l.action, detail: l.detail, at: l.created_at })) };
      if ((r = m(/^\/mod\/users\/(\d+)\/case$/)) && M === "POST") {
        // дело по аккаунту без жалобы: модератор сам заметил подделку возраста, мошенника, подозрительное поведение
        const u = this.one("SELECT * FROM users WHERE id=? AND role IN ('teen','customer')", +r[1]); if (!u) throw new HttpError(404, "Аккаунт не найден");
        const reason = String(b.reason || "").trim().slice(0, 300); if (reason.length < 5) throw bad("Напиши, что насторожило: минимум 5 символов");
        if (this.one("SELECT id FROM cases WHERE type='manual' AND status='open' AND (teen_id=? OR adult_id=?)", u.id, u.id)) throw new HttpError(409, "По этому аккаунту дело уже открыто");
        const now = Date.now();
        const id = this.tx(() => { const id = this.run("INSERT INTO cases(level,type,status,teen_id,adult_id,reason,night,created_at,updated_at) VALUES('normal','manual','open',?,?,?,?,?,?)", u.role === "teen" ? u.id : null, u.role === "teen" ? null : u.id, reason, offShift(now) ? 1 : 0, now, now); this.caseLog(id, me.id, "opened", "Дело по аккаунту открыл модератор: " + reason); this.recomputeSuggestion(id); return id; });
        return { ok: true, id };
      }
      if ((r = m(/^\/mod\/users\/(\d+)\/verify$/)) && M === "POST") {
        if (typeof b.verified !== "boolean") throw bad("Укажи результат проверки");
        const customer = this.one("SELECT id, verified_by FROM users WHERE id=? AND role='customer' AND status='active'", +r[1]);
        if (!customer) throw bad("Нужен активный заказчик");
        if (!!customer.verified_by === b.verified) return { ok: true };
        this.tx(() => {
          this.run("UPDATE users SET verified_by=? WHERE id=?", b.verified ? me.id : null, customer.id);
          this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,?,?,?)", me.id, b.verified ? "verify_customer" : "unverify_customer", "Заказчик №" + customer.id, Date.now());
        });
        return { ok: true };
      }
      if ((r = m(/^\/mod\/users\/(\d+)\/review-age$/)) && M === "POST") {
        this.requireConfirmedStaff(me);
        if(role!=="owner" || !readEmail(this.env.XORUS_SUPPORT_EMAIL))throw new HttpError(403,"Проверки доступны владельцу после настройки контакта поддержки");
        const account = this.one("SELECT * FROM users WHERE id=? AND status='active'",+r[1]);
        if (!account || account.role === "moderator" || account.demo || typeof b.approved !== "boolean")
          throw bad("Нужен обычный активный аккаунт и решение проверки");
        if (b.approved && !["under18","14-15","16-17","18+"].includes(account.age_band)
          ) throw bad("Возрастная группа отсутствует");
        const now = Date.now();
        this.tx(() => {
          this.run("UPDATE users SET age_verified_at=?,consent=? WHERE id=?",b.approved ? now : null,
            +(b.approved && account.age_band === "18+"),account.id);
          if (!b.approved) this.run("UPDATE parent_links SET guardian_verified_at=NULL WHERE parent_id=? OR teen_id=?",account.id,account.id);
          this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,?,?,?)",me.id,b.approved ? "age_approved" : "age_revoked","Аккаунт №"+account.id,Date.now());
        });
        return {ok:true};
      }
      if ((r = m(/^\/mod\/users\/(\d+)\/review-guardian$/)) && M === "POST") {
        this.requireConfirmedStaff(me);
        if(role!=="owner" || !readEmail(this.env.XORUS_SUPPORT_EMAIL))throw new HttpError(403,"Проверки доступны владельцу после настройки контакта поддержки");
        const link = this.one(`SELECT l.*, p.age_verified_at AS adultVerified, c.age_verified_at AS childVerified
          FROM parent_links l JOIN users p ON p.id=l.parent_id JOIN users c ON c.id=l.teen_id
          WHERE l.teen_id=? AND p.role='parent' AND p.age_band='18+' AND p.status='active' AND c.status='active'
          AND c.age_band IN ('under18','14-15','16-17') AND p.demo=0 AND c.demo=0`,+r[1]);
        if (!link || typeof b.approved !== "boolean") throw bad("Проверь связь с родителем");
        if (b.approved && (!link.adultVerified || !link.childVerified)) throw bad("Сначала подтверди возраст обоих участников");
        this.tx(() => {
          if (b.approved) this.run("UPDATE parent_links SET guardian_verified_at=? WHERE id=?",Date.now(),link.id);
          else this.run("UPDATE parent_links SET guardian_verified_at=NULL WHERE id=?",link.id);
          this.run("UPDATE users SET consent=? WHERE id=?",+(b.approved && !!link.consent),link.teen_id);
          this.run("INSERT INTO case_log(actor_id,action,detail,created_at) VALUES(?,?,?,?)",me.id,b.approved ? "guardian_approved" : "guardian_revoked","Семейная связь №"+link.id,Date.now());
        });
        return {ok:true};
      }
      if (p === "/mod/users") return { users: this.q("SELECT * FROM users ORDER BY id").map((u) => ({ ...this.pub(u), verified: !!u.verified_by, demo:!!u.demo, ageVerified:!!u.age_verified_at, guardianVerified:!!this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND guardian_verified_at IS NOT NULL",u.id), identityReviewer:role==="owner" && !!me.staff_confirmed && !!readEmail(this.env.XORUS_SUPPORT_EMAIL), falseReports: u.false_reports, reportsMade: u.reports_made, warnings: u.warnings })) };
      if ((r = m(/^\/mod\/users\/(\d+)\/consent$/)) && M === "POST") { throw new HttpError(403, "Согласие родителя может дать только подтверждённый родитель в родительском кабинете."); }
    }
    throw new HttpError(404, "Нет такого адреса");
  }

  typing=new Map<string,number>();
  safeResponseField(value:unknown, max=300) {
    if (value === undefined) return null;
    if (typeof value !== "string" || value.length>max || fold(value).length>max || /[<>]/.test(value) || this.listingRisk(value,""))
      throw bad("Проверь текст, убери контакты и ссылки. До "+max+" символов");
    return value.trim() || null;
  }
  terms(price:unknown,duration:unknown,maxDays=30){
    const amount=integer(price),days=integer(duration);
    if(!(amount>=TASK_MIN&&amount<=50000&&days>=1&&days<=maxDays)) throw bad("Укажи от " + TASK_MIN + " до 50 000 ₽ и от 1 до "+maxDays+" дней");
    return {amount,days};
  }
  listingRisk(title:string,desc:string){
    const value=title+" "+desc;
    return checkTask(value,this.rules) || listingWarning(value) || (check(value,this.rules).severity ? "Материал не прошёл проверку Купола" : "");
  }
  availableTeen(id:number) {
    return this.one(`SELECT 1 FROM users u WHERE u.id=? AND u.role IN ('customer','teen') AND u.status='active' AND u.consent=1
      AND NOT EXISTS (SELECT 1 FROM parent_links WHERE teen_id=u.id AND (blocked_until>? OR no_orders=1))`,id,Date.now());
  }
  blockedPair(customer:number,teen:number){
    return this.block(customer,teen)||this.restrictedUntil(customer)||this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_orders=1",teen)||this.one("SELECT 1 FROM chats WHERE customer_id=? AND teen_id=? AND (frozen=1 OR restricted=1)",customer,teen);
  }
  consultCriteria(alias:"s"|"t",filter?:ConsultFilter){
    const conditions=["1=1"],args:(string|number)[]=[];
    if(filter?.category){conditions.push(alias+".cat=?");args.push(filter.category)}
    if(filter?.days){conditions.push(alias+".days<=?");args.push(filter.days)}
    if(filter?.min){conditions.push(alias+".price>=?");args.push(filter.min)}
    if(filter?.max){conditions.push(alias+".price<=?");args.push(filter.max)}
    const matches=(filter?.traits??[]).slice(0,8).map(word=>{
      args.push(matchWord(word));
      return "(("+alias+".title||' '||"+alias+".descr) GLOB ?)";
    });
    return {where:conditions.join(" AND "),args,rank:matches.length?matches.join("+")+" DESC,":""};
  }
  services(owner=0, stats=false, serviceId?:number, params=new URLSearchParams(), customer=false,consult?:ConsultFilter){
    const conditions=["s.active=1","(COALESCE(s.paused,0)=0 OR s.teen_id=?)","u.status='active'","u.consent=1",
      "NOT EXISTS(SELECT 1 FROM parent_links WHERE teen_id=u.id AND (blocked_until>? OR (no_orders=1 AND u.id<>?)))"];
    const args:any[]=[owner,Date.now(),owner];
    if(serviceId!==undefined){conditions.push("s.id=?");args.push(serviceId)}
    if(customer){
      conditions.push("NOT EXISTS(SELECT 1 FROM blocks WHERE (owner=? AND peer=u.id) OR (peer=? AND owner=u.id))",
        "NOT EXISTS(SELECT 1 FROM chats WHERE customer_id=? AND teen_id=u.id AND (frozen=1 OR restricted=1))");
      args.push(owner,owner,owner);
    }
    if(owner&&params.get("mine")==="1"){conditions.push("s.teen_id=?");args.push(owner)}
    if(params.get("cat")){conditions.push("s.cat=?");args.push(params.get("cat"))}
    if(Number(params.get("days"))>0){conditions.push("s.days<=?");args.push(Number(params.get("days")))}
    const budget=params.get("budget");
    if(budget==="lt1")conditions.push("s.price<1000");
    if(budget==="1-3")conditions.push("s.price>=1000 AND s.price<3000");
    if(budget==="gt3")conditions.push("s.price>=3000");
    for(const word of params.get("q")?.slice(0,100).match(/[\p{L}\d]+/gu)?.slice(0,8)??[]){
      conditions.push("(s.title||' '||s.descr||' '||s.cat) GLOB ?");args.push(matchWord(word.toLowerCase()));
    }
    const c=this.consultCriteria("s",consult);
    if(consult){conditions.push("s.teen_id<>?",c.where);args.push(owner,...c.args)}
    const sort=params.get("sort");
    const order=sort==="price"?"s.price DESC,":sort==="cheap"?"s.price,":sort==="fast"?"s.days,":"";
    const page=Math.min(5000,Math.max(1,parseInt(params.get("page")||"1")||1));
    const size=params.has("page")?24:100;
    return this.q(`SELECT s.*,u.name,count(*) OVER() total ${stats ? `,
      (SELECT ROUND(AVG(score),1) FROM reviews WHERE recipient=u.id) rating,
      (SELECT COUNT(*) FROM deals WHERE teen_id=u.id AND stage='paid') deals` : ""} FROM services s JOIN users u ON u.id=s.teen_id
      WHERE ${conditions.join(" AND ")} ORDER BY ${c.rank}${order}s.id DESC LIMIT ? OFFSET ?`,...args,size,(page-1)*size);
  }
  serviceCard(s:any){
    return {id:s.id,title:s.title,desc:s.descr,cat:s.cat,price:s.price,days:s.days,paused:!!s.paused};
  }
  visibleText(chat:number,id:unknown){
    const mid=integer(id);
    const message=mid>0 && this.one("SELECT id,sender_id FROM messages WHERE id=? AND chat_id=? AND kind='text' AND held=0 AND deleted=0",mid,chat);
    if(!message) throw bad("Сообщение недоступно");
    return message;
  }
  experience(uid:number){ return this.q("SELECT t.cat,COUNT(*) n FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.teen_id=? AND d.stage='paid' GROUP BY t.cat",uid); }
  insights(uid:number){
    const since=Date.now()-366*DAY;
    return {
      earnings:this.q("SELECT CAST((created_at+10800000)/86400000 AS INTEGER) AS day, SUM(amount) AS amount FROM ledger WHERE user_id=? AND type='release' AND created_at>=? GROUP BY day ORDER BY day",uid,since),
      actions:this.q("SELECT CAST((created_at+10800000)/86400000 AS INTEGER) AS day, COUNT(*) AS count FROM chats WHERE teen_id=? AND inquiry=0 AND created_at>=? GROUP BY day ORDER BY day",uid,since),
      categories:this.experience(uid)
    };
  }
  customerCards(id?: number | number[]) {
    const ids=id==null ? undefined : Array.isArray(id) ? [...new Set(id)] : [id];
    if(ids?.length===0)return new Map<number, any>();
    // All cards in one query. Only moderated avatars are eligible.
    const paidFilter=this.env.DEMO_LOGIN==="1" ? "" : ` AND u.demo=0
      AND EXISTS(SELECT 1 FROM ledger l WHERE l.deal_id=deals.id AND l.test=0 AND l.type IN ('hold','release'))
      AND EXISTS(SELECT 1 FROM users performer WHERE performer.id=deals.teen_id AND performer.demo=0)`;
    const rows = this.q(`SELECT u.id, f.id AS customerAvatar, u.verified_by IS NOT NULL AS verified,
      (SELECT COUNT(*) FROM deals WHERE customer_id=u.id AND stage='paid'${paidFilter}) AS customerDeals,
      (SELECT COUNT(*) FROM deals WHERE customer_id=u.id AND stage IN ('held','delivered','dispute','paid','split')${paidFilter}) AS customerPaidDeals,
      (SELECT CAST(ROUND(AVG(m.created_at-prior.created_at)/60000.0) AS INTEGER)
       FROM chats c JOIN messages m ON m.chat_id=c.id
       -- Seek the preceding visible turn, including consecutive replies from the customer.
       JOIN messages prior ON prior.id=(
         SELECT p.id FROM messages p WHERE p.chat_id=c.id AND p.id<m.id
           AND p.deleted=0 AND p.held=0 AND p.sender_id IN (c.teen_id,c.customer_id)
         ORDER BY p.id DESC LIMIT 1)
       WHERE c.customer_id=u.id AND m.sender_id=c.customer_id AND m.deleted=0 AND m.held=0
         AND prior.sender_id=c.teen_id AND m.created_at>=prior.created_at) AS customerAvgReplyMin,
      (SELECT ROUND(AVG(score),1) FROM reviews WHERE recipient=u.id) AS rating
      FROM users u LEFT JOIN files f ON f.id=u.avatar_id AND f.astatus='approved'
      WHERE u.role IN ('customer','teen') AND u.status='active' AND ` +
      (ids ? "u.id IN (SELECT value FROM json_each(?))" : "u.id IN (SELECT customer_id FROM tasks WHERE status='open')"), ...(ids ? [JSON.stringify(ids)] : []));
    return new Map(rows.map(({id,...card}) => [id, card]));
  }

  reputation(id: number, role: string): Reputation | undefined {
    if(!["customer","teen"].includes(role))return;
    const user = this.one("SELECT created_at, verified_by, consent,cover FROM users WHERE id=? AND role IN ('customer','teen') AND status='active'", id);
    if (!user) return;
    const customer = role === "customer";
    const stats = this.one("SELECT COUNT(*) AS count, ROUND(AVG(score),1) AS rating FROM reviews WHERE recipient=?", id);
    stats.repeatDeals = this.one("SELECT COUNT(*)-COUNT(DISTINCT customer_id) n FROM deals WHERE teen_id=? AND stage IN ('paid','split')",id).n;
    const recent = this.q("SELECT score,note FROM reviews WHERE recipient=? ORDER BY created_at DESC LIMIT 5", id);
    const completed = this.one("SELECT COUNT(*) AS n FROM deals WHERE stage='paid' AND " + (customer ? "customer_id" : "teen_id") + "=?", id).n;
    const style=this.one("SELECT layout,badge FROM profile_style WHERE user_id=?",id);
    const badge=badges({...stats,completed}).find(x=>x.unlocked && x.label===style?.badge)?.label;
    if (customer) return { ...stats, cover:user.cover, completed, recent, badge, since: user.created_at, verified: !!user.verified_by };
    // Never return the delivery, attachments, other party, payment amount or chat in a portfolio.
    const portfolio = user.consent ? this.q(`SELECT t.title,t.cat FROM showcase s JOIN deals d ON s.deal_id=d.id
      JOIN tasks t ON t.id=d.task_id JOIN chats c ON c.id=d.chat_id
      WHERE s.teen_id=? AND d.stage='paid' AND c.frozen=0 AND c.restricted=0 AND d.teen_id=s.teen_id ORDER BY s.added_at DESC LIMIT 12`, id) : [];
    return { ...stats, cover:user.cover, completed, recent, portfolio, badge, layout:style?.layout };
  }

  /** Гостям не передаём идентификаторы людей, аватары и контакты. */
  rates() {
    const {fee,withdraw}=this.platform();
    return {fee,withdraw};
  }
  get taskVisibility() {
    return this.env.DEMO_LOGIN==="1" ? "1" : "coalesce(u.demo,0)=0";
  }
  publicPaid() {
    return this.one("SELECT coalesce(sum(amount),0) s FROM ledger WHERE type='release'" +
      (this.env.DEMO_LOGIN==="1" ? "" : ` AND test=0 AND deal_id IN (
        SELECT d.id FROM deals d JOIN users c ON c.id=d.customer_id JOIN users t ON t.id=d.teen_id
        WHERE c.demo=0 AND t.demo=0)`)).s;
  }
  catalogPage(params:URLSearchParams,me?:any){
    const page=this.taskFeed(params,me,100);
    return {...page,market:true,testMoney:this.paymentMode()==="test",experience:me?.role==="teen"?this.experience(me.id):[],
      cats:[...new Set([...this.platform().cats,...Object.keys(page.counts)])],platform:this.platform(),
      stats:{open:page.total,avg:page.average,paid:this.publicPaid()}};
  }
  taskFeed(params: URLSearchParams, me?: any,limit?:number) {
    const {where:filters,args,order,page:requested,size:batch}=taskFeedQuery(params,me);
    const size=limit??batch;
    const where=this.taskVisibility+" AND ("+filters+")";
    // One pass over the same visibility/search predicate for category counts, total and mean.
    const groups=this.q("SELECT t.cat,count(*) AS n,total(t.price) AS amount,count(t.price) AS prices FROM tasks t JOIN users u ON u.id=t.customer_id WHERE "+where+" GROUP BY t.cat",...args);
    const counts=Object.fromEntries(groups.map(row=>[row.cat,row.n]));
    const total=groups.reduce((n,row)=>n+row.n,0);
    const priced=groups.reduce((n,row)=>n+row.prices,0);
    const average=priced?Math.round(groups.reduce((n,row)=>n+row.amount,0)/priced):0;
    const page=Math.min(requested,Math.max(1,Math.ceil(total/size)));
    const rows=this.q(TASK_SELECT+" WHERE "+where+" ORDER BY "+order+" LIMIT ? OFFSET ?",Date.now(),...args,size,(page-1)*size);
    const people=this.customerCards(rows.map(t=>t.customer_id));
    if(!me) {
      const tasks=rows.map(t=>this.publicTask(t,people.get(t.customer_id)));
      return {tasks,total,average,counts,page,size};
    }
    const mine = new Set(me.role==="teen" ? this.q("SELECT task_id FROM chats WHERE teen_id=? AND inquiry=0 AND withdrawn=0",me.id).map(x=>x.task_id) : []);
    const tasks=rows.map(t=>({
      ...this.taskOut(t,mine.has(t.id)),
      ...people.get(t.customer_id)
    }));
    return {tasks,total,average,counts,page,size};
  }
  responseCounts(t:any) {
    const responsesCount = t.active_responses ?? this.one("SELECT COUNT(*) n FROM chats WHERE task_id=? AND inquiry=0 AND withdrawn=0",t.id).n;
    return {responsesCount, responsesLimit:MAX_TASK_RESPONSES, responsesFull:responsesCount>=MAX_TASK_RESPONSES};
  }
  publicTask(t: any, card: any) {
    const {customerDeals=0,customerPaidDeals=0,customerAvgReplyMin=null}=card ?? {};
    // Ники, зарегистрированные до проверки контактов.
    const nickname = check(t.cust_name, this.rules);
    const customer = nickname.rules.includes("contact") ? nickname.masked : t.cust_name;
    return { id: t.id, shareUrl:publicTaskAddress(t.id), title: t.title, desc: t.descr, deliveryFormat:t.delivery_format ?? null, cat: t.cat, price: t.price, days: t.days, customer, customerPresence: presence(t), customerDeals, customerPaidDeals, customerAvgReplyMin, responses: t.responses, ...this.responseCounts(t), createdAt: t.created_at };
  }
  // Legacy listings without an explicit TTL remain available, as in taskFeedQuery.
  taskOpen(t: any) {
    return t?.status === "open" && (t.expires_at == null || t.expires_at > Date.now());
  }
  taskOut(t: any, responded: boolean) {
    const expiresAt = t.expires_at ?? null;
    const expired = t.status === "open" && !this.taskOpen(t);
    return { id: t.id, shareUrl:t.private_teen || t.status!=="open" || expired ? undefined : publicTaskAddress(t.id), title: t.title, desc: t.descr, deliveryFormat:t.delivery_format ?? null, cat: t.cat, price: t.price, days: t.days, customer: t.cust_name, customerPresence: presence(t), customerId: t.customer_id, privateOrder:!!t.private_teen, responses: t.responses, ...this.responseCounts(t), createdAt: t.created_at, expiresAt, expired, status: t.status, responded, online: true };
  }
  canReadTask(me: any, t: any): boolean {
    return !!t && ((this.taskOpen(t) && !t.private_teen) || t.customer_id === me.id || me.role === "moderator" || !!this.one("SELECT id FROM chats WHERE task_id=? AND teen_id=?", t.id, me.id));
  }
  chatFor(me: any, id: number) {
    const c = this.one("SELECT * FROM chats WHERE id=?", id);
    if (!c || (c.teen_id !== me.id && c.customer_id !== me.id)) throw new HttpError(404, "Чат не найден");
    return c;
  }
  dealFor(me: any, id: number) {
    const d = this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", id);
    if (!d || (d.teen_id !== me.id && d.customer_id !== me.id)) throw new HttpError(404, "Сделка не найдена");
    return d;
  }
  assertOpen(me: any, c: any) {
    if(this.block(c.customer_id,c.teen_id))throw new HttpError(423,"Общение между аккаунтами ограничено");
    if (c.frozen || c.restricted) throw new HttpError(423, "Чат на проверке");
    if (me.status !== "active") throw new HttpError(423, "Аккаунт на проверке");
  }
  // A closed deal's original quote is not its settlement. Only report posted entries.
  settlement(d: any) {
    if (!d || !["paid","split","refunded"].includes(d.stage)) return null;
    const rows = this.q("SELECT type,SUM(amount) AS amount FROM ledger WHERE deal_id=? AND type IN ('release','refund','fee') GROUP BY type", d.id);
    const sums = new Map(rows.map(r => [r.type, r.amount]));
    const external=this.one("SELECT SUM(amount) n FROM payment_ops WHERE deal_id=? AND kind='refund' AND status='succeeded' AND provider_ref NOT LIKE 'test-refund-%'",d.id);
    if(external?.n) sums.set("refund",external.n);
    if (d.stage !== "refunded" && !sums.has("release") || d.stage !== "paid" && !sums.has("refund")) return null;
    return { paid: sums.get("release") ?? 0, refunded: sums.get("refund") ?? 0, fee: sums.get("fee") ?? 0 };
  }
  offerOut(o: any) {
    const fee = Math.round(o.amount*(o.fee_percent??5)/100); const d = o.deal_id ? this.one("SELECT * FROM deals WHERE id=?", o.deal_id) : null;
    return { id: o.id, settlement: this.settlement(d),feePercent:o.fee_percent??5, termsVersion:o.terms_version ?? 1, amount: o.amount, fee, total: o.amount + fee, payout: o.amount, days: o.days, doneText: o.done_text, status: o.status, createdAt: o.created_at, decidedAt: o.decided_at, dealId: o.deal_id, dealStage: d?.stage ?? null, dueAt: d?.due_at ?? null, deliveryNote: d?.delivery_note ?? null };
  }
  deliveredAt(d: any): number { return d.delivered_at || this.one("SELECT created_at FROM deal_events WHERE deal_id=? AND type='delivered' ORDER BY id DESC", d.id)?.created_at || d.updated_at; }
  autoAcceptIfDue(d: any) {
    if (!d || d.stage !== "delivered" || d.case_id) return d;
    const now = Date.now();
    if (now < this.deliveredAt(d) + AUTO_ACCEPT_AFTER) return d;
    const res = this.tx(() => {
      this.sql.exec("UPDATE deals SET stage='paid', updated_at=? WHERE id=? AND stage='delivered' AND case_id IS NULL", now, d.id);
      if (!this.one("SELECT changes() AS n").n) return null;
      const x = this.escrow.release(d);
      this.countProduct("deal_finished");
      this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, d.customer_id, "paid", "Автоприёмка через 72 ч: выплачено " + x.payout + " ₽", now);
      this.sys(d.chat_id, "Прошло 72 часа после сдачи работы без спора — сработала автоприёмка. Исполнителю выплачено " + x.payout + " ₽.");
      this.run("UPDATE tasks SET status='closed' WHERE id=? AND status IS NOT 'closed'", d.task_id);
      return x;
    });
    if (!res) return this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", d.id) || d;
    this.notify(d.teen_id, "Автоприёмка 72 ч: выплачено " + res.payout + " ₽", "deal:" + d.id);
    this.notify(d.customer_id, "Сделка автоматически принята спустя 72 часа после сдачи работы.", "deal:" + d.id);
    return this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", d.id) || d;
  }
  expireUnpaidIfDue(d: any) {
    if (!d || d.stage !== "accepted" || !d.pay_due_at) return d;
    const now = Date.now();
    if (now < d.pay_due_at || this.one("SELECT 1 FROM payment_ops WHERE deal_id=? AND kind='hold' AND status='pending'",d.id)) return d;
    const changed = this.tx(() => {
      this.sql.exec("UPDATE deals SET stage='cancelled', updated_at=? WHERE id=? AND stage='accepted'", now, d.id);
      if (!this.one("SELECT changes() AS n").n) return false;
      if (!this.one("SELECT id FROM deals WHERE task_id=? AND id<>? AND stage<>'cancelled'", d.task_id, d.id)) {
        this.run("UPDATE tasks SET status='open' WHERE id=? AND status='closed'", d.task_id);
      }
      this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, 0, "expired", "Срок оплаты истёк — сделка автоматически отменена, задача возвращена в ленту", now);
      this.sys(d.chat_id, "Срок оплаты истёк. Сделка отменена, задача возвращена в ленту.");
      return true;
    });
    if (changed) {
      this.notify(d.customer_id, "Срок оплаты истёк — сделка отменена, задача снова в ленте", "chat:" + d.chat_id);
      this.notify(d.teen_id, "Заказчик не успел оплатить в срок — сделка отменена", "chat:" + d.chat_id);
    }
    return this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", d.id) || d;
  }
  walletItemOut(l: any) {
    const labels: Record<string, string> = {
      topup: "Пополнение кошелька",
      hold: "На удержании",
      release: "Выплата за сделку",
      refund: "Возврат средств",
      withdraw: "Вывод через СБП",
      fee: "Комиссия сервиса",
      appeal_adjust: "Корректировка по апелляции",
      account_close_forfeit: "Аннулирование малого остатка",
    };
    const dt = new Date(l.created_at || Date.now());
    const receiptNo = "XOR-" + dt.getUTCFullYear() + "-" + String(l.id).padStart(6, "0");
    let fee = 0;
    if (l.type === "hold" && l.deal_fee) fee = Number(l.deal_fee);
    else if (l.type === "withdraw") {
      const mFee = String(l.note || "").match(/комиссия (\d+) ₽/);
      if (mFee) fee = Number(mFee[1]);
    }
    return {
      id: l.id,
      receiptNo,
      termsVersion: l.deal_id == null ? null : l.terms_version ?? 1,
      dealId: l.deal_id ?? null,
      type: l.type,
      typeLabel: labels[l.type] || l.type,
      amount: l.amount,
      fee,
      net: l.type === "withdraw" ? Math.abs(l.amount) - fee : l.amount,
      status: "Проведено",
      note: l.note,
      title: l.title || null,
      at: l.created_at,
      test: !!l.test,
    };
  }
  caseEvidenceOut(cs: any) {
    return this.q("SELECT e.id, e.user_id, e.text, e.file_id, e.created_at, u.name AS author, f.orig_name AS file_name, f.mime AS file_mime FROM case_evidence e LEFT JOIN users u ON u.id=e.user_id LEFT JOIN files f ON f.id=e.file_id WHERE e.case_id=? ORDER BY e.id", cs.id)
      .map((e: any) => ({
        id: e.id,
        side: e.user_id === cs.teen_id ? "teen" : "customer",
        author: e.author || (e.user_id === cs.teen_id ? "Исполнитель" : "Заказчик"),
        text: e.text,
        fileId: e.file_id ?? null,
        fileName: e.file_name ?? null,
        fileMime: e.file_mime ?? null,
        at: e.created_at,
      }));
  }
  dealFilesList(dealId: number) {
    return this.q("SELECT f.id, f.owner_id, f.mime, f.size, f.created_at, f.file_role, f.file_version, f.orig_name, u.name AS owner_name FROM files f LEFT JOIN users u ON u.id=f.owner_id WHERE f.ref_id=? AND f.kind='deal_file' ORDER BY f.id DESC", dealId)
      .map((f: any) => {
        const name = f.orig_name || ("file-" + f.id);
        const dot = name.lastIndexOf(".");
        const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
        const previewable = /^(?:image\/(?:png|jpeg|webp)|video\/(?:mp4|webm|quicktime)|application\/pdf)$/.test(f.mime || "");
        return {
          id: f.id,
          name,
          ext,
          mime: f.mime,
          size: f.size,
          role: f.file_role || "source",
          version: Number(f.file_version || 0),
          previewable,
          ownerId: f.owner_id,
          ownerName: f.owner_name || "",
          at: f.created_at,
        };
      });
  }
  resultFiles(id:number) {
    return this.q("SELECT id,kind,size,file_version,orig_name FROM files WHERE ref_id=? AND kind LIKE 'result-%' ORDER BY id",id)
      .map(f=>({id:f.id,ext:f.kind.slice(7),size:f.size,version:Number(f.file_version||1),name:f.orig_name||("result-"+f.id+"."+f.kind.slice(7))}));
  }
  dealStatusView(d: any, me: any, mc: any) {
    const isTeen = me.id === d.teen_id;
    const isCust = me.id === d.customer_id;
    const dl = d.stage === "delivered" || d.stage === "dispute" ? this.deliveredAt(d) : null;
    if (d.stage === "accepted") {
      return {
        stageLabel: "Ожидает оплаты",
        nextActor: isCust ? "me" : "customer",
        nextStepLabel: isCust ? "Твой шаг: внести оплату на удержание" : "Ждём заказчика: оплата на удержание",
        fundsState: "awaiting_payment",
        fundsLabel: "Ожидает оплаты",
        timer: d.pay_due_at ? { kind: "pay", dueAt: d.pay_due_at, label: "Срок оплаты" } : null,
        primaryAction: isCust ? { id: "pay", label: "Внести " + (d.amount + d.fee) + " ₽ на удержание" } : null,
      };
    }
    if (d.stage === "held") {
      const inRev = Number(d.revision_count || 0) > 0;
      if (mc && mc.status === "pending" && mc.initiator_id !== me.id) {
        return {
          stageLabel: "Предложено расторжение",
          nextActor: "me",
          nextStepLabel: "Твой шаг: ответить на предложение о расторжении",
          fundsState: "held",
          fundsLabel: "На удержании",
          timer: { kind: inRev ? "revision" : "work", dueAt: d.due_at, label: inRev ? "Срок доработки" : "Срок работы" },
          primaryAction: { id: "mutual_cancel_review", label: "Рассмотреть расторжение" },
        };
      }
      return {
        stageLabel: inRev ? "На доработке" : "В работе",
        nextActor: isTeen ? "me" : "teen",
        nextStepLabel: isTeen ? (inRev ? "Твой шаг: сдать исправленную версию" : "Твой шаг: выполнить и сдать работу") : (inRev ? "Ждём исполнителя: доработка по замечаниям" : "Ждём исполнителя: сдача работы"),
        fundsState: "held",
        fundsLabel: "На удержании",
        timer: { kind: inRev ? "revision" : "work", dueAt: d.due_at, label: inRev ? "Срок доработки" : "Дедлайн работы" },
        primaryAction: isTeen ? { id: "deliver", label: inRev ? "Сдать версию v" + (Number(d.delivery_version || 0) + 1) : "Сдать работу" } : null,
      };
    }
    if (d.stage === "delivered") {
      return {
        stageLabel: "Работа сдана (v" + Math.max(1, Number(d.delivery_version || 1)) + ")",
        nextActor: isCust ? "me" : "customer",
        nextStepLabel: isCust ? "Твой шаг: проверить и принять работу" : "Ждём заказчика: проверка результата",
        fundsState: "held",
        fundsLabel: "На удержании",
        timer: dl ? { kind: "auto_accept", dueAt: dl + AUTO_ACCEPT_AFTER, label: "Автоприёмка через 72 ч" } : null,
        primaryAction: isCust ? { id: "accept", label: "Принять работу и выплатить " + d.payout + " ₽" } : null,
      };
    }
    if (d.stage === "dispute") {
      return {
        stageLabel: "Спор / проверка",
        nextActor: "moderator",
        nextStepLabel: "На проверке арбитража",
        fundsState: "dispute_frozen",
        fundsLabel: "Заморожено в споре",
        timer: null,
        primaryAction: { id: "evidence", label: "Добавить доказательства" },
      };
    }
    if (d.stage === "paid") {
      return { stageLabel: "Завершена", nextActor: "none", nextStepLabel: "Сделка завершена", fundsState: "paid", fundsLabel: "Выплачено", timer: null, primaryAction: null };
    }
    if (d.stage === "refunded") {
      return { stageLabel: "Возврат", nextActor: "none", nextStepLabel: "Средства возвращены заказчику", fundsState: "refunded", fundsLabel: "Возвращено", timer: null, primaryAction: null };
    }
    if (d.stage === "split") {
      return { stageLabel: "Разделена", nextActor: "none", nextStepLabel: "Средства распределены", fundsState: "split", fundsLabel: "Разделено", timer: null, primaryAction: null };
    }
    return { stageLabel: "Отменена", nextActor: "none", nextStepLabel: "Сделка отменена", fundsState: "cancelled", fundsLabel: "Не оплачено", timer: null, primaryAction: null };
  }
  dealOut(d: any, me: any) {
    d = this.autoAcceptIfDue(this.expireUnpaidIfDue(d));
    const other = this.one("SELECT name, role FROM users WHERE id=?", me.id === d.teen_id ? d.customer_id : d.teen_id);
    let hold: any = null;
    if (d.case_id) {
      const cs = this.one("SELECT * FROM cases WHERE id=?", d.case_id);
      if (cs) {
        const isParty = me.id === d.teen_id || me.id === d.customer_id;
        const ap = this.one("SELECT * FROM appeals WHERE case_id=?", cs.id);
        const canAppealFinancial = isParty && cs.status === "decided" && FINANCIAL_DECISIONS.includes(cs.decision) && !ap;
        hold = {
          caseId: cs.id,
          type: cs.type,
          status: cs.status,
          banned: cs.type === "hold_ban",
          canAdd: isParty && cs.status === "open" && ["hold_ban", "dispute", "no_response"].includes(cs.type),
          decision: cs.decision || null,
          decisionLabel: cs.decision ? DECISIONS[cs.decision] : null,
          decisionReason: cs.decision_reason || null,
          canAppeal: canAppealFinancial,
          appeal: ap ? this.appealOut(ap) : null,
          evidence: isParty || me.role === "moderator" ? this.caseEvidenceOut(cs) : [],
        };
      }
    }
    const events = this.q("SELECT * FROM deal_events WHERE deal_id=? ORDER BY id", d.id).map((e) => ({ type: e.type, note: e.note, at: e.created_at }));
    const versions = this.q("SELECT v.*, u.name AS author FROM deal_versions v LEFT JOIN users u ON u.id=v.author_id WHERE v.deal_id=? ORDER BY v.id DESC", d.id)
      .map((v: any) => ({ id: v.id, version: v.version, kind: v.kind, author: v.author || "", note: v.note, at: v.created_at }));
    const mcRow = this.one("SELECT * FROM deal_mutual_cancels WHERE deal_id=?", d.id);
    const mutualCancel = mcRow ? {
      id: mcRow.id,
      status: mcRow.status,
      initiatorId: mcRow.initiator_id,
      byMe: mcRow.initiator_id === me.id,
      teenAmount: mcRow.teen_amount,
      customerRefund: mcRow.customer_refund,
      feeAmount: mcRow.fee_amount,
      reason: mcRow.reason,
      createdAt: mcRow.created_at,
      resolvedAt: mcRow.resolved_at ?? null,
    } : null;
    const c = this.one("SELECT frozen FROM chats WHERE id=?", d.chat_id);
    const review = ["paid", "split"].includes(d.stage) ? this.one("SELECT score,note FROM reviews WHERE deal_id=? AND author=?", d.id, me.id) : null;
    const featured = ["paid", "split"].includes(d.stage) && me.id === d.teen_id && !!this.one("SELECT 1 FROM showcase WHERE deal_id=?", d.id);
    const supportTicket = this.one("SELECT id, status FROM support_tickets WHERE user_id=? AND deal_id=? ORDER BY id DESC LIMIT 1", me.id, d.id);
    const results = this.resultFiles(d.id);
    const dealFiles = this.dealFilesList(d.id);
    const terms = JSON.parse(d.terms_json || "null");
    const eco = this.economy(terms);
    const statusView = this.dealStatusView(d, me, mcRow);
    return {
      terms, review, featured, portfolioConsent: !!d.portfolio_consent, supportTicketId: supportTicket?.id ?? null, results, dealFiles, versions, mutualCancel, statusView, economy: eco,
      deliveryFormat: d.delivery_format ?? null,
      deliveryVersion: Number(d.delivery_version || 0),
      revisionCount: Number(d.revision_count || 0),
      maxRevisions: eco.maxRevisions,
      revisionDueAt: d.revision_due_at ?? null,
      lastRevisionNote: d.last_revision_note ?? null,
      payDueAt: d.pay_due_at ?? null,
      settlement: this.settlement(d),
      id: d.id, termsVersion: d.terms_version ?? 1, title: d.title, amount: d.amount, fee: d.fee, total: d.amount + d.fee, payout: d.payout,
      days: d.days, doneText: d.done_text, stage: d.stage, chatId: d.chat_id, offerId: d.offer_id,
      role: me.id === d.teen_id ? "teen" : "customer", other: other?.name, otherRole: d.customer_id===me.id?"teen":"customer",
      hold, photos: this.q("SELECT id, created_at FROM files WHERE kind='deal' AND ref_id=? ORDER BY id", d.id).map((f) => ({ id: f.id, at: f.created_at })),
      dueAt: d.due_at, deliveryNote: d.delivery_note, events, frozen: !!c?.frozen, test: this.paymentMode()==="test",
      createdAt: d.created_at, overdue: d.stage === "held" && Date.now() > d.due_at,
      deliveredAt: d.stage === "delivered" || d.stage === "dispute" ? this.deliveredAt(d) : null,
      noResponseAt: d.stage === "delivered" ? this.deliveredAt(d) + NO_RESPONSE_AFTER : null,
      autoAcceptAt: d.stage === "delivered" ? this.deliveredAt(d) + AUTO_ACCEPT_AFTER : null,
      noResponse: hold?.type === "no_response",
    };
  }
  responseStatus(c:any, task=c) {
    if (c.inquiry || task.private_teen) return null;
    if (c.withdrawn || ((task.task_status ?? task.status)!=="open" && !this.one("SELECT 1 FROM deals WHERE chat_id=? AND stage IN ('accepted','held','delivered','dispute')",c.id))) return "closed";
    return c.response_status;
  }
  chatOut(me: any, c: any, after: number) {
    const isTeen = me.id === c.teen_id;
    const t = this.one("SELECT * FROM tasks WHERE id=?", c.task_id);
    const other = this.one("SELECT id, name, role, avatar_id FROM users WHERE id=?", isTeen ? c.customer_id : c.teen_id);
    if(other)other.role=isTeen?"customer":"teen";
    const reporterIsCustomer = !!this.one("SELECT id FROM cases WHERE id=? AND reporter_id=?", c.case_id, c.customer_id);
    const reactions=new Map<number,{emoji:string;mine:boolean}[]>();
    for(const row of this.q("SELECT r.* FROM reactions r JOIN messages m ON m.id=r.message_id WHERE m.chat_id=? AND m.id>? AND m.deleted=0 AND m.held=0 ORDER BY m.id LIMIT 600",c.id,after)){
      const list=reactions.get(row.message_id)||[];
      list.push({emoji:row.emoji,mine:row.user_id===me.id});reactions.set(row.message_id,list);
    }
    const msgs = this.q("SELECT m.*, f.orig_name, f.size AS file_size FROM messages m LEFT JOIN files f ON m.kind='file' AND f.id=m.body AND f.kind='chat_file' AND f.ref_id=m.chat_id WHERE m.chat_id=? AND m.id>? AND m.deleted=0 ORDER BY m.id LIMIT 300", c.id, after)
      .filter((x) => !x.held || x.sender_id === me.id)
      .map((x) => ({ id: x.id, replyId:x.reply_id, reactions:reactions.get(x.id)||[], interactive:!x.held, pending:!!x.held, mine: x.sender_id === me.id, kind: x.kind, fileId: x.kind === "image" || x.orig_name ? +x.body : null, fileName:x.orig_name, fileSize:x.file_size, pre: x.kind === "image" && /^image_(prepay|qr)$/.test(x.rules || "") && x.sender_id !== me.id, text: x.kind === "image" ? "Фото" : x.held ? "Сообщение на проверке" : x.shown, hint: !!x.hint && x.sender_id !== me.id, offerId: x.offer_id, at: x.created_at }));
    const offers = this.q("SELECT * FROM offers WHERE chat_id=? ORDER BY id", c.id).map((o) => this.offerOut(o));
    const deal = this.one("SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.chat_id=? ORDER BY d.id DESC LIMIT 1", c.id);
    // Подозреваемый взрослый видит только «Аккаунт на проверке»; подросток - экран помощи
    const frozen = !!c.frozen;
    // Подросток видит экран помощи, только если угроза исходит от взрослого или подросток сам пожаловался.
    // Если пожаловался заказчик, подросток видит нейтральное «Чат на проверке».
    const needsHelp = isTeen && frozen && this.teenNeedsHelp(c);
    const blocked=!!this.block(c.customer_id,c.teen_id);
    const blockedByMe=!!this.one("SELECT 1 FROM blocks WHERE owner=? AND peer=?",me.id,this.peerId(me,c));
    const view = frozen ? (isTeen ? (needsHelp ? "help" : "paused") : (reporterIsCustomer ? "paused" : "review")) : blocked?"paused":me.status === "review" || this.restrictedUntil(me.id) ? "review" : "open";
    const paused=blocked&&!frozen?{title:blockedByMe?"Собеседник заблокирован":"Общение недоступно",text:"Новые сообщения и заказы между этими аккаунтами отключены. По активной сделке можно открыть спор."}:view === "paused" ? { title: "Чат на проверке", text: isTeen ? "Переписка в этом чате ненадолго приостановлена: модератор смотрит, всё ли в порядке. Сообщения никуда не пропадут. Мы напишем, когда проверка закончится." : "Жалоба принята, переписка приостановлена. Мы разберёмся и напишем тебе. Другой стороне не показывается, кто пожаловался." } : null;
    const receipt = view === "open" && !c.restricted
      ? this.one("SELECT updated_at,last_read_id FROM chat_reads WHERE chat_id=? AND user_id=?", c.id, other.id)
      : null;
    const previousDeals=this.one("SELECT COUNT(*) n FROM deals WHERE customer_id=? AND teen_id=? AND stage IN ('paid','split')",c.customer_id,c.teen_id).n;
    return {
      pairCompletedDeals:previousDeals, isRepeatPair:previousDeals>=1, withdrawn:!!c.withdrawn,
      previousDeals, repeatClient:previousDeals>0, responseStatus:this.responseStatus(c,t),
      terms:JSON.parse(c.terms_json || "null"), responseSample:c.response_sample, responseQuestion:c.response_question, responsePlan:c.response_plan, responseExperience:c.response_experience,
      otherReadAt: receipt?.updated_at ?? null, otherReadId: receipt?.last_read_id ?? null,
      id: c.id, task: { id: t.id, title: t.title, price: t.price, days: t.days, cat: t.cat }, role: isTeen ? "teen" : "customer",
      other: { reputation: view === "open" && !c.restricted ? this.reputation(other.id, other.role) : undefined, name: other.name, role: other.role, avatar: other.avatar_id ?? null, status: view === "open" && !c.restricted ? "active" : undefined },
      market:true, kupolVersion:4,blockedByMe,blocked,feePercent:this.platform().fee, bid:c.bid_price ? {amount:c.bid_price,days:c.bid_days} : null,
      negotiable:!c.inquiry && t.status==="open" && (!deal || deal.stage==="cancelled"),
      saved:!isTeen && !!this.one("SELECT 1 FROM favorite_people WHERE customer_id=? AND teen_id=?",me.id,c.teen_id),
      typing:view==="open" && !c.restricted && (this.typing.get(c.id+":"+other.id)??0)>Date.now(),
      frozen, view, paused, restricted: !!c.restricted, messages: msgs, offers, deal: deal ? this.dealOut(deal, me) : null,
      help: needsHelp ? { title: "Чат на проверке", text: "Пока идёт проверка, собеседник не может писать в этом чате. Твоей вины здесь нет.", phones: [{ n: "112", d: "Экстренные службы — если есть угроза жизни" }, { n: "124", d: "Детский телефон доверия, короткий номер" }, { n: "8-800-2000-122", d: "Телефон доверия для детей и подростков, бесплатно, анонимно" }] } : null,
    };
  }

  teenNeedsHelp(c:any):boolean {
    const current=this.one("SELECT reporter_id,decision FROM cases WHERE id=?",c.case_id);
    if(current?.reporter_id!==c.customer_id)return true;
    if(["ban","hide_profile","police"].includes(current.decision))return true;
    if(this.one("SELECT 1 FROM my_reports WHERE case_id=? AND user_id=?",c.case_id,c.teen_id))return true;
    return !!this.one("SELECT 1 FROM signals WHERE case_id=? AND sender_id=? AND severity IN ('critical','selfharm')",c.case_id,c.customer_id);
  }

  // A voluntary random browser key is only a lead. Never ban on a shared device or IP.
  async rememberBrowser(uid:number,key:unknown,newAccount:boolean) {
    if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))return;
    const digest=await sha256hex(key);
    const now=Date.now();
    const previous=newAccount && this.one(`SELECT 1 FROM browser_keys k JOIN users u ON u.id=k.user_id
      WHERE k.digest=? AND k.user_id<>? AND k.expires_at>? AND u.status='banned' AND u.demo=0`,digest,uid,now);
    this.run("INSERT OR REPLACE INTO browser_keys VALUES(?,?,?)",digest,uid,now+30*DAY);
    if(!previous)return;
    const user=this.one("SELECT role FROM users WHERE id=?",uid);
    const id=this.run(`INSERT INTO cases(type,level,status,adult_id,teen_id,reason,suggestion,suggestion_why,created_at,updated_at)
      VALUES('repeat','high','open',?,?,?,'close',?,?,?)`,user.role==="customer"?uid:null,user.role==="teen"?uid:null,
      "В этом браузере входили в заблокированный аккаунт.",
      "Возможен общий компьютер. Нужны независимые подтверждения. Без них закрой дело без мер.",now,now);
    this.caseLog(id,null,"opened","Совпадение браузера при регистрации. Автоматических ограничений нет.");
    this.alert(id,"high");
  }

  // A request for help belongs to the teen, never to the commercial dispute.
  privateHelp(teenId:number,masked:string) {
    return this.tx(()=>{
      const now=Date.now();
      const existing=this.one("SELECT id FROM cases WHERE type='selfharm' AND teen_id=? AND chat_id IS NULL AND status='open'",teenId);
      const id=existing?.id ?? this.run(`INSERT INTO cases(type,level,status,teen_id,reason,created_at,updated_at)
        VALUES('selfharm','critical','open',?,'Нужна поддержка подростку',?,?)`,teenId,now,now);
      this.run("INSERT INTO case_evidence(case_id,user_id,text,created_at) VALUES(?,?,?,?)",id,teenId,masked,now);
      this.caseLog(id,null,existing?"signal":"opened","Личное обращение за помощью. Не отправлено собеседнику.");
      this.run("UPDATE cases SET updated_at=? WHERE id=?",now,id);
      this.recomputeSuggestion(id);
      if(!existing){
        this.alert(id,"critical");
        this.notifyParent(teenId,"По аккаунту ребёнка открыта проверка № "+id+". Модератор разберётся.");
      }
      return {ok:true,kupol:"help",privateHelp:true};
    });
  }

  postMessage(me: any, c: any, text: string, reply: number | null = null, clientMsgId: string | null = null) {
    this.assertOpen(me, c);
    text = fold(text).trim(); if (!text) throw bad("Пустое сообщение");
    const isTeen = me.id === c.teen_id; const recipient = isTeen ? c.customer_id : c.teen_id;
    let v = check(text, this.rules);
    if(v.severity==="selfharm"){
      if(isTeen)return this.privateHelp(me.id,v.masked);
      v.severity="critical";
    }
    if(!isTeen && v.severity!=="critical"){
      const recent=this.q(`SELECT body FROM messages WHERE chat_id=? AND sender_id=? AND kind='text'
        AND deleted=0 AND created_at>=? ORDER BY id DESC LIMIT 5`,c.id,me.id,Date.now()-15*60000);
      const concern=contextRisk(recent.reverse().map(x=>x.body),text);
      if(concern){
        v.rules.push("context_"+concern);
        v.severity=concern==="threat"?"critical":"high";
      }
    }
    if(isTeen&&v.severity==="high")throw bad("Убери личные просьбы, переходы в другие сервисы и запросы денег.");
    const rules = this.rules ? rulesInfo(this.rules) : null;
    const digits = text.replace(/\D/g, "");
    if (!v.severity && digits.length >= 1 && text.replace(/[\d\s\-+().]/g, "").length <= 2) {
      const prev = this.q("SELECT body FROM messages WHERE chat_id=? AND sender_id=? AND kind='text' AND created_at>? ORDER BY id DESC LIMIT 11", c.id, me.id, Date.now() - 600000);
      let joined = digits;
      for (const pm of prev) { const pd = String(pm.body); if (pd.replace(/[\d\s\-+().]/g, "").length > 2) break; joined = pd.replace(/\D/g, "") + joined; }
      if (joined.length >= 10 && /^(7|8|9)/.test(joined)) v = { severity: "low", rules: ["contact", "split"], masked: "•••" };
    }
    const now = Date.now();
    let held = 0; let hint = 0; let shown = text; let action: string | null = null;
    // повтор одной и той же «заготовки» 5+ разным подросткам
    let spam = false;
    if (!isTeen && rules && text.length >= (rules.spamMinLen || 15)) {
      const k = templateKey(text);
      this.run("INSERT OR IGNORE INTO spam(sender_id,tkey,teen_id,created_at) VALUES(?,?,?,?)", me.id, k, recipient, now);
      const n = this.one("SELECT COUNT(DISTINCT teen_id) AS n FROM spam WHERE sender_id=? AND tkey=? AND created_at>?", me.id, k, now - DAY).n;
      if (n >= (rules.spamTeens || 5)) spam = true;
    }
    if (v.severity === "low") { shown = v.masked; hint = 1; }
    if (v.severity === "high" || spam) { held = isTeen ? 0 : 1; hint = 1; shown = v.masked; }
    if (v.severity === "critical") { held = 1; shown = v.masked; }

    const msgId = this.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,held,hint,rules,created_at,reply_id,client_msg_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)", c.id, me.id, "text", text, shown, held, hint, v.rules.join(","), now, reply, clientMsgId);
    this.run("UPDATE chats SET last_at=?1 WHERE id=?2 AND last_at IS NOT ?1", now, c.id);
    if (!held && !c.frozen && v.severity !== "critical") this.tgMsg(recipient, c, this.one("SELECT title FROM tasks WHERE id=?", c.task_id)?.title ?? "");
    if (v.severity || spam) this.run(`INSERT INTO signals(chat_id,sender_id,message_id,severity,rules,created_at,case_id)
      VALUES(?,?,?,?,?,?,(SELECT id FROM cases WHERE id=? AND status='open'))`, c.id, me.id, msgId, spam && v.severity!=="critical" ? "high" : v.severity, (spam ? "spam," : "") + v.rules.join(","), now,c.case_id??null);
    if (v.severity === "critical" && !isTeen) { this.openCase({ level: "critical", type: "kupol", chat: c, reason: "Купол: опасное сообщение взрослого", freeze: true, triggerMsg: msgId }); action = "frozen"; }
    else if (v.severity === "critical" && isTeen) { this.openCase({ level: "high", type: "kupol", chat: c, reason: "Купол: опасное сообщение в чате", freeze: true, triggerMsg: msgId }); action = "frozen"; }
    else if (!isTeen && v.severity==="high" && this.patternCount(me.id,msgId)>=3){
      const caseId=this.openCase({level:"high",type:"kupol",chat:c,reason:"Купол: опасные просьбы в разных чатах за сутки",freeze:true,triggerMsg:msgId});
      this.quarantine(caseId,me.id,1,"Повторные сигналы в разных чатах за сутки",null);
      action="frozen";
    }
    else if (spam) { this.openCase({ level: "high", type: "spam", chat: c, reason: "Купол: одна и та же заготовка отправлена 5+ подросткам", freeze: false, triggerMsg: msgId }); action = "held"; }
    else if (v.severity === "high" && !isTeen) { this.openCase({ level: "high", type: "kupol", chat: c, reason: "Купол: подозрительная просьба в чате", freeze: false, triggerMsg: msgId }); action = "held"; }
    else if (v.severity === "low") {
      const n = this.one("SELECT COUNT(*) AS n FROM signals WHERE chat_id=? AND sender_id=? AND severity='low'", c.id, me.id).n;
      if (rules && n >= (rules.lowEscalate || 3)) this.openCase({ level: "high", type: "kupol", chat: c, reason: "Купол: повторные попытки передать контакты", freeze: false, triggerMsg: msgId });
      action = "masked";
    }
    return { ok: true, id: msgId, kupol: action };
  }

  // Only the message currently being checked can count before a case is attached.
  // Orphaned legacy signals have no reliable decision or appeal history.
  patternCount(uid:number,currentMessage:number|null=null){
    return this.one(`SELECT COUNT(DISTINCT c.teen_id) AS n FROM signals s
      JOIN chats c ON c.id=s.chat_id LEFT JOIN cases x ON x.id=s.case_id
      LEFT JOIN appeals a ON a.case_id=s.case_id
      WHERE s.sender_id=? AND s.created_at>? AND s.severity IN ('high','critical')
      AND (x.id IS NOT NULL OR s.message_id=?)
      AND COALESCE(x.decision,'') NOT IN ('close','false_report') AND COALESCE(a.outcome,'')<>'lift'`,
      uid,Date.now()-DAY,currentMessage).n;
  }

  quarantine(id:number,user:number,hours:number,reason:string,actor:number|null){
    this.tx(()=>{
      this.run("UPDATE cases SET quarantine_user=?,quarantine_until=? WHERE id=? AND status='open'",user,hours?Date.now()+hours*3600000:0,id);
      this.caseLog(id,actor,"quarantine",(hours?"Ограничение на "+hours+" ч. ":"Ограничение снято. ")+reason);
      this.notify(user,hours?"Временная проверка. Новые заказы и сообщения приостановлены на срок до "+hours+" ч. Поддержка доступна.":"Ограничение по делу № "+id+" снято.","profile");
    });
  }
  /** Открыть или дополнить дело по паре. Защита (заморозка) - сразу, до любых вопросов */
  openCase(o: { level: string; type: string; chat?: any; deal?: any; task?: any; reporter?: number; reason: string; freeze: boolean; triggerMsg?: number }): number {
    const now = Date.now(); const c = o.chat;
    const rank = (l: string) => (l === "critical" ? 0 : l === "high" ? 1 : 2);
    return this.tx(() => {
      if (o.freeze && c && !c.frozen) { this.run("UPDATE chats SET frozen=1, frozen_at=? WHERE id=?", now, c.id); this.sys(c.id, "Чат на проверке. Писать в нём пока нельзя."); }
      let teenId = c?.teen_id ?? null; let adultId = c?.customer_id ?? o.task?.customer_id ?? null;
      if (o.task && !teenId) teenId = o.reporter && this.one("SELECT role FROM users WHERE id=?", o.reporter)?.role === "teen" ? o.reporter : null;
      const existing = c ? this.one("SELECT * FROM cases WHERE chat_id=? AND status='open'", c.id) : o.task ? this.one("SELECT * FROM cases WHERE task_id=? AND status='open'", o.task.id) : null;
      let caseId: number;
      if (existing) {
        caseId = existing.id;
        this.run("UPDATE cases SET updated_at=? WHERE id=?",now,caseId);
        if (rank(o.level) < rank(existing.level)) {
          this.run("UPDATE cases SET level=?, updated_at=? WHERE id=?", o.level, now, caseId);
          this.caseLog(caseId, null, "escalated", "Уровень поднят до «" + (o.level === "critical" ? "критический" : "высокий") + "»");
          if (o.level === "critical") {
            // взрослого в критическом деле о сути не спрашиваем: снимаем его неотвеченные вопросы
            this.run("DELETE FROM case_questions WHERE case_id=? AND side='adult' AND answered_at IS NULL", caseId);
            if (existing.adult_id && o.reporter!==existing.adult_id && o.type!=="selfharm") { this.run("UPDATE users SET status='review' WHERE id=? AND status='active'", existing.adult_id); this.notify(existing.adult_id, "Аккаунт на проверке"); }
            this.alert(caseId, o.level);
          }
        }
        const lvlNow = rank(o.level) < rank(existing.level) ? o.level : existing.level;
        if (existing.teen_id && !this.one("SELECT id FROM case_questions WHERE case_id=? AND side='teen' AND answered_at IS NULL AND declined=0", caseId) && (o.reporter === existing.teen_id || lvlNow === "critical")) {
          const gentle = lvlNow === "critical" && o.reporter!==existing.adult_id ? 1 : 0;
          this.run("INSERT INTO case_questions(case_id,user_id,side,qset,gentle,asked_at,due_at) VALUES(?,?,?,?,?,?,?)", caseId, existing.teen_id, "teen", gentle ? "gentle" : o.reporter===existing.adult_id?"neutral":"talk", gentle, now, now + DAY);
          this.notify(existing.teen_id, gentle ? "Если хочешь, расскажи, что случилось. Можно не отвечать." : "Ответь на пару вопросов по проверке — у тебя 24 часа", "questions");
        }
        if (o.type === "report" && existing.type !== "report") this.run("UPDATE cases SET type='report', reason=? WHERE id=?", o.reason + " · до этого: " + existing.reason, caseId);
        if (o.reporter) { this.run("UPDATE cases SET reporter_id=? WHERE id=? AND reporter_id IS NULL", o.reporter, caseId); this.notify(o.reporter, "Жалоба принята. Модератор проверит обращение № " + caseId + "."); }
        if (o.deal && !existing.deal_id) this.run("UPDATE cases SET deal_id=? WHERE id=?", o.deal.id, caseId);
        this.caseLog(caseId, o.reporter ?? null, "signal", o.reason);
      } else {
        caseId = this.run("INSERT INTO cases(level,type,chat_id,deal_id,task_id,teen_id,adult_id,reporter_id,reason,night,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
          o.level, o.type, c?.id ?? null, o.deal?.id ?? (c ? this.one("SELECT id FROM deals WHERE chat_id=? ORDER BY id DESC LIMIT 1", c.id)?.id ?? null : null), o.task?.id ?? null, teenId, adultId, o.reporter ?? null, o.reason, offShift(now) ? 1 : 0, now, now);
        this.caseLog(caseId, null, "opened", "Открыто: " + o.reason + (o.freeze ? ". Чат пары заморожен сразу" : ""));
        if (c) this.run("UPDATE chats SET case_id=? WHERE id=?", caseId, c.id);
        // вопросы сторонам
        const lvl = o.level; const due = now + DAY;
        const ask = (uid: number | null, side: string, qset: string, gentle = 0) => { if (uid) { this.run("INSERT INTO case_questions(case_id,user_id,side,qset,gentle,asked_at,due_at) VALUES(?,?,?,?,?,?,?)", caseId, uid, side, qset, gentle, now, due); this.notify(uid, qset === "neutral" ? "Модератор проверяет переписку. Тебя ни в чём не обвиняют — ответь на пару коротких вопросов, если хочешь." : gentle ? "Если хочешь, расскажи, что случилось. Можно не отвечать." : "Ответь на пару вопросов по проверке — у тебя 24 часа", "questions"); } };
        if (lvl === "critical" && o.reporter===adultId) { ask(teenId, "teen", "neutral", 0); }
        else if (lvl === "critical") { ask(teenId, "teen", "gentle", 1); }
        else if (o.type === "dispute" || o.type === "no_response") { ask(teenId, "teen", "dispute", 0); ask(adultId, "adult", "dispute"); }
        else if (o.type === "spam" || o.type === "kupol") { ask(adultId, "adult", "talk"); }
        else if (o.type === "image" || o.type==="intervention") { /* ручная проверка без вопросов */ }
        else { const custRep = !!o.reporter && o.reporter === adultId; ask(teenId, "teen", custRep ? "neutral" : "talk", 0); ask(adultId, "adult", "talk"); }
        if (lvl === "critical" && adultId && o.type !== "selfharm" && o.reporter !== adultId) { this.run("UPDATE users SET status='review' WHERE id=? AND status='active'", adultId); this.notify(adultId, "Аккаунт на проверке"); }
        if (o.reporter) this.notify(o.reporter, "Жалоба принята. Модератор проверит обращение № " + caseId + ".");
        this.alert(caseId, lvl);
        if (teenId) this.notifyParent(teenId, "По аккаунту ребёнка открыта проверка № " + caseId + ". Модератор разберётся; переписку тебе покажут, только если это нужно.");
      }
      // доказательства блокируются от удаления: 20 сообщений до и после сигнала, вся сделка
      if (c) {
        // The triggering message may predate the opening of its case by a few milliseconds.
        this.run(`UPDATE signals SET case_id=? WHERE chat_id=? AND case_id IS NULL AND
          (message_id=? OR created_at>COALESCE((SELECT MAX(decided_at) FROM cases WHERE chat_id=?),0))`,
          caseId,c.id,o.triggerMsg??null,c.id);
        const pivot = o.triggerMsg ?? this.one("SELECT COALESCE(MAX(id),0) AS m FROM messages WHERE chat_id=?", c.id).m;
        this.run("UPDATE messages SET locked=1 WHERE locked IS NOT 1 AND chat_id=? AND id IN (SELECT id FROM messages WHERE chat_id=? AND id<=? ORDER BY id DESC LIMIT 21)", c.id, c.id, pivot);
        this.run("UPDATE messages SET locked=1 WHERE locked IS NOT 1 AND chat_id=? AND id IN (SELECT id FROM messages WHERE chat_id=? AND id>? ORDER BY id LIMIT 20)", c.id, c.id, pivot);
      }
      this.recomputeSuggestion(caseId);
      return caseId;
    });
  }
  /** Заказчика заблокировали: деньги НЕ возвращаются сами. По каждой сделке с деньгами на удержании открывается дело, модератор решает: выплата, 50/50 или возврат */
  holdDealsOfBanned(customerId: number, fromCase: number, me: any) {
    const now = Date.now();
    this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE customer_id=? AND status='sent'", now, customerId);
    for (const d of this.q("SELECT * FROM deals WHERE customer_id=? AND stage IN ('accepted','held','delivered','dispute')", customerId)) {
      if (d.stage === "accepted") {
        this.run("UPDATE deals SET stage='cancelled', updated_at=? WHERE id=?", now, d.id);
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "cancelled", "Заказчик заблокирован, сделка отменена до оплаты", now);
        this.sys(d.chat_id, "Сделка отменена до оплаты. Деньги не списывались.");
        this.notify(d.teen_id, "Сделка отменена до оплаты: заказчик заблокирован. Деньги не списывались", "deal:" + d.id);
        continue;
      }
      const open = this.one("SELECT id FROM cases WHERE deal_id=? AND status='open'", d.id);
      if (open) {
        this.caseLog(open.id, me.id, "customer_banned", "Заказчик заблокирован (дело №" + fromCase + "). Деньги остаются на удержании до решения по этому делу");
        this.notify(d.teen_id, "Заказчик заблокирован. Деньги остаются на удержании, решение примет модератор. Добавь доказательства работы", "deal:" + d.id);
        continue;
      }
      const caseId = this.run("INSERT INTO cases(level,type,status,chat_id,deal_id,task_id,teen_id,adult_id,reason,night,created_at,updated_at) VALUES('normal','hold_ban','open',?,?,?,?,?,?,?,?,?)", d.chat_id, d.id, d.task_id, d.teen_id, d.customer_id, "Заказчик заблокирован по делу №" + fromCase + ", на удержании " + d.amount + " ₽ (сделка № " + d.id + ")", offShift(now) ? 1 : 0, now, now);
      this.run("UPDATE deals SET stage='dispute', case_id=?, updated_at=? WHERE id=?", caseId, now, d.id);
      this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, null, "dispute", "Заказчик заблокирован. Деньги остаются на удержании, дело № " + caseId, now);
      this.caseLog(caseId, null, "opened", "Заказчик заблокирован (дело №" + fromCase + "). На удержании " + d.amount + " ₽: автоматически деньги никому не уходят, решает модератор");
      this.sys(d.chat_id, "Заказчик заблокирован. Деньги остаются на удержании, пока модератор не решит, как их разделить.");
      this.recomputeSuggestion(caseId);
      this.notify(d.teen_id, "Заказчик заблокирован. Деньги (" + d.amount + " ₽) остаются на удержании: модератор решит, сколько тебе выплатить. Добавь доказательства работы", "deal:" + d.id);
      this.alert(caseId, "normal", "заказчик заблокирован, на удержании " + d.amount + " ₽");
    }
  }
  /** Мера к подростку (подделка возраста, мошенник под видом подростка): сделки не исчезают, деньги по ним решает модератор */
  sanctionTeen(c: any, decision: string, fromCase: number, me: any) {
    const tid = c.teen_id; const now = Date.now();
    this.run("UPDATE users SET status=? WHERE id=?", decision === "ban" ? "banned" : "hidden", tid);
    if (decision === "ban") { this.run("DELETE FROM sessions WHERE user_id=?", tid); this.live.close(tid); }
    this.run("UPDATE offers SET status='withdrawn', decided_at=? WHERE teen_id=? AND status='sent'", now, tid);
    for (const ch of this.q("SELECT id FROM chats WHERE teen_id=? AND frozen=0", tid)) { this.run("UPDATE chats SET frozen=1, frozen_at=? WHERE id=?", now, ch.id); this.sys(ch.id, "Чат закрыт: аккаунт исполнителя ограничен после проверки."); }
    for (const d of this.q("SELECT * FROM deals WHERE teen_id=? AND stage IN ('accepted','held','delivered','dispute')", tid)) {
      if (d.stage === "accepted") {
        this.run("UPDATE deals SET stage='cancelled', updated_at=? WHERE id=?", now, d.id);
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "cancelled", "Аккаунт исполнителя ограничен, сделка отменена до оплаты", now);
        if (!this.one("SELECT id FROM deals WHERE task_id=? AND id<>? AND stage<>'cancelled'", d.task_id, d.id)) this.run("UPDATE tasks SET status='open' WHERE id=? AND status='closed'", d.task_id);
        this.notify(d.customer_id, "Сделка отменена до оплаты: аккаунт исполнителя ограничен. Деньги не списывались, задача снова открыта", "deal:" + d.id);
        continue;
      }
      const open = this.one("SELECT id FROM cases WHERE deal_id=? AND status='open'", d.id);
      if (open) { this.caseLog(open.id, me.id, "teen_sanctioned", "Аккаунт исполнителя ограничен (дело №" + fromCase + "). Деньги остаются на удержании до решения по этому делу"); this.notify(d.customer_id, "Аккаунт исполнителя ограничен. Деньги остаются на удержании, решение примет модератор", "deal:" + d.id); continue; }
      const caseId = this.run("INSERT INTO cases(level,type,status,chat_id,deal_id,task_id,teen_id,adult_id,reason,night,created_at,updated_at) VALUES('normal','hold_ban_teen','open',?,?,?,?,?,?,?,?,?)", d.chat_id, d.id, d.task_id, d.teen_id, d.customer_id, "Исполнитель ограничен по делу №" + fromCase + ", на удержании " + d.amount + " ₽ (сделка № " + d.id + ")", offShift(now) ? 1 : 0, now, now);
      this.run("UPDATE deals SET stage='dispute', case_id=?, updated_at=? WHERE id=?", caseId, now, d.id);
      this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, null, "dispute", "Аккаунт исполнителя ограничен. Деньги остаются на удержании, дело № " + caseId, now);
      this.caseLog(caseId, null, "opened", "Исполнитель ограничен (дело №" + fromCase + "). На удержании " + d.amount + " ₽: автоматически деньги никому не уходят, решает модератор");
      this.sys(d.chat_id, "Аккаунт исполнителя ограничен. Деньги остаются на удержании, пока модератор не решит, как их вернуть или выплатить.");
      this.recomputeSuggestion(caseId);
      this.notify(d.customer_id, "Аккаунт исполнителя ограничен после проверки. Твои деньги (" + (d.amount + d.fee) + " ₽) остаются на удержании, модератор решит вопрос", "deal:" + d.id);
      this.alert(caseId, "normal", "исполнитель ограничен, на удержании " + d.amount + " ₽");
    }
    this.notify(tid, decision === "ban" ? "Аккаунт заблокирован. Если это ошибка, подай апелляцию" : "Профиль скрыт после проверки. Если это ошибка, подай апелляцию в профиле", "appeal");
    this.notifyParent(tid, "К аккаунту подростка применена мера модератора. Подробности — в разделе проверок");
  }
  parentWhat(c: any) { return c.type === "dispute" || c.type === "no_response" ? "Спор по сделке" : c.type === "hold_ban" ? "Спор по сделке" : c.type === "selfharm" ? "Проверка безопасности" : c.type === "image" ? "Проверка фото в чате" : "Проверка переписки"; }
  notifyParent(teenId: number, text: string) { const pl = this.one("SELECT parent_id FROM parent_links WHERE teen_id=?", teenId); if (pl) this.notify(pl.parent_id, text, "parent"); }
  parentOverview(me: any) {
    const STAGE: Record<string, string> = { accepted: "Ждёт оплаты", held: "Деньги на удержании", delivered: "Работа сдана", paid: "Выплачено", dispute: "На проверке", refunded: "Возврат заказчику", split: "Разделено 50/50", cancelled: "Отменена" };
    const LT: Record<string, string> = { payout: "Выплата за сделку", release: "Выплата за сделку", split: "Выплата (50/50)", withdraw: "Вывод", withdraw_fee: "Комиссия за вывод" };
    const teens = this.q("SELECT l.*, u.name, u.age_band, u.consent AS ucons FROM parent_links l JOIN users u ON u.id=l.teen_id WHERE l.parent_id=?", me.id).map((l) => ({
      limits:{orders:!l.no_orders,photos:!l.no_photos},
      alerts:this.q("SELECT id,level,created_at AS at,status FROM cases WHERE teen_id=? AND created_at>=? AND type IN ('report','kupol','image','intervention','spam') ORDER BY id DESC LIMIT 8",l.teen_id,l.created_at),
      insights:this.insights(l.teen_id), id: l.teen_id, name: l.name, ageBand: l.age_band, consent: !!l.ucons, blockedUntil: l.blocked_until > Date.now() ? l.blocked_until : null,
      deals: this.q("SELECT d.id, d.stage, d.amount, d.created_at, t.title, u.name AS cust FROM deals d JOIN tasks t ON t.id=d.task_id JOIN users u ON u.id=d.customer_id WHERE d.teen_id=? ORDER BY d.id DESC LIMIT 50", l.teen_id).map((d) => ({ id: d.id, title: d.title, customer: d.cust, amount: d.amount, stage: d.stage, status: STAGE[d.stage] || d.stage, at: d.created_at })),
      payouts: this.q("SELECT type, amount, note, created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 50", l.teen_id).map((x) => ({ type: x.type, label: LT[x.type] || x.note || x.type, amount: x.amount, at: x.created_at })),
      cases: this.q("SELECT id,type,status,created_at FROM cases WHERE teen_id=? AND status='open' ORDER BY id DESC",l.teen_id).map(c=>({id:c.id,what:this.parentWhat(c),at:c.created_at})),
      sharedCases: [],
    }));
    return { teens, privateChatsHidden: true };
  }

  sanctionWhat(c: any) { return c.target === "teen" ? "Нарушение правил площадки: возраст или поведение аккаунта вызвали сомнения" : c.type === "spam" ? "Массовая рассылка одинаковых сообщений" : c.type === "task_report" ? "Задача нарушает правила" : c.type === "dispute" || c.type === "hold_ban" ? "Спор по сделке" : "Нарушение правил общения с исполнителями"; }
  appealOut(a: any) {
    return {
      id: a.id, caseId: a.case_id, kind: a.kind || "sanction", text: a.text, status: a.status,
      outcome: a.outcome,
      outcomeLabel: a.outcome ? OUTCOMES[a.outcome] + (a.reduce_to ? ": " + DECISIONS[a.reduce_to] : a.new_decision ? ": " + DECISIONS[a.new_decision] : "") : null,
      newDecision: a.new_decision || null,
      newTeenAmount: a.new_teen_amount ?? null,
      newCustomerRefund: a.new_customer_refund ?? null,
      newFee: a.new_fee ?? null,
      reason: a.reason, createdAt: a.created_at, decidedAt: a.decided_at,
      photos: this.q("SELECT id FROM files WHERE kind='appeal' AND ref_id=? ORDER BY id", a.id).map((f) => f.id),
    };
  }
  appealsFor(me: any) {
    const rows = this.q(
      "SELECT * FROM cases WHERE status='decided' AND ((((adult_id=? AND COALESCE(target,'adult')<>'teen') OR (teen_id=? AND target='teen')) AND decision IN ('ban','hide_profile','police','warn')) OR ((adult_id=? OR teen_id=?) AND decision IN ('pay_teen','refund','split','split_custom'))) ORDER BY decided_at DESC",
      me.id, me.id, me.id, me.id
    );
    return {
      status: me.status,
      items: rows.map((c) => {
        const a = this.one("SELECT * FROM appeals WHERE case_id=?", c.id);
        const fin = FINANCIAL_DECISIONS.includes(c.decision);
        return {
          caseId: c.id, dealId: c.deal_id ?? null, kind: fin ? "financial" : "sanction",
          decision: c.decision, decisionLabel: DECISIONS[c.decision],
          what: fin ? "Финансовое решение по сделке №" + c.deal_id : this.sanctionWhat(c),
          at: c.decided_at, appeal: a ? this.appealOut(a) : null, canAppeal: !a,
        };
      }),
    };
  }
  fileAppeal(me: any, b: any) {
    this.limit("appeal:" + me.id, 5, 3600000);
    const cs = this.one("SELECT * FROM cases WHERE id=?", +b.caseId || 0);
    if (!cs || cs.status !== "decided" || !APPEALABLE.includes(cs.decision)) throw new HttpError(404, "Решение не найдено");
    const isFinancial = FINANCIAL_DECISIONS.includes(cs.decision);
    if (isFinancial) {
      if (cs.teen_id !== me.id && cs.adult_id !== me.id) throw new HttpError(404, "Решение не найдено");
    } else {
      if ((cs.target === "teen" ? cs.teen_id : cs.adult_id) !== me.id) throw new HttpError(404, "Решение не найдено");
    }
    if (this.one("SELECT id FROM appeals WHERE case_id=?", cs.id)) throw new HttpError(409, "По этому решению апелляция уже подана. Подать можно один раз");
    const text = String(b.text || "").trim().slice(0, 2000);
    if (text.length < 20) throw bad("Опиши подробнее, почему решение неверное: минимум 20 символов");
    const kind = isFinancial ? "financial" : "sanction";
    const id = this.tx(() => {
      const aid = this.run("INSERT INTO appeals(user_id,case_id,text,status,created_at,kind) VALUES(?,?,?,'open',?,?)", me.id, cs.id, text, Date.now(), kind);
      this.caseLog(cs.id, me.id, "appeal_filed", "Подана " + (isFinancial ? "финансовая " : "") + "апелляция №" + aid + ". Средства не изменены автоматически; пересмотр выполняет другой модератор");
      if (isFinancial && cs.deal_id) {
        this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", cs.deal_id, me.id, "appeal_filed", "Подана апелляция №" + aid + " на финансовое решение (ожидает пересмотра другим модератором)", Date.now());
      }
      return aid;
    });
    this.tgMods("Новая апелляция №" + id + " (дело №" + cs.id + ")", "appeal:" + id);
    return { ok: true, appeal: this.appealOut(this.one("SELECT * FROM appeals WHERE id=?", id)) };
  }
  appealMod(a: any, me: any, full: boolean) {
    const cs = this.one("SELECT * FROM cases WHERE id=?", a.case_id); const u = this.one("SELECT name, role, status FROM users WHERE id=?", a.user_id);
    const by = cs?.decided_by ? this.one("SELECT name FROM users WHERE id=?", cs.decided_by) : null;
    const decider = a.decided_by ? this.one("SELECT name FROM users WHERE id=?", a.decided_by) : null;
    const canDecide = a.status === "open" && cs && !this.isParty(cs, me) && cs.decided_by !== me.id;
    return { ...this.appealOut(a), user: u ? { name: u.name, role: u.role, status: u.status } : null, decision: cs?.decision, decisionLabel: cs ? DECISIONS[cs.decision] : null, decidedBy: by?.name || null, decidedByMe: cs?.decided_by === me.id,
      appealDecidedBy: decider?.name || null, canDecide, whyNot: a.status === "open" && !canDecide ? "Решение по делу принимал ты. Апелляцию разбирает другой модератор" : null,
      case: full && cs ? this.caseFull(cs) : null };
  }
  /** Итоговый статус аккаунта по всем решениям с учётом апелляций */
  effectiveStatus(uid: number): string {
    let top = 0;
    for (const c of this.q("SELECT id, decision FROM cases WHERE ((adult_id=? AND COALESCE(target,'adult')<>'teen') OR (teen_id=? AND target='teen')) AND status='decided' AND decision IN ('ban','hide_profile','police')", uid, uid)) {
      const a = this.one("SELECT outcome, reduce_to FROM appeals WHERE case_id=? AND status='decided'", c.id);
      const eff = !a || a.outcome === "uphold" ? c.decision : a.outcome === "reduce" ? a.reduce_to : null;
      top = Math.max(top, eff ? SEV[eff] || 0 : 0);
    }
    return top >= 3 ? "banned" : top === 2 ? "hidden" : "active";
  }
  async decideAppeal(me: any, id: number, b: any) {
    const a = this.one("SELECT * FROM appeals WHERE id=?", id); if (!a) throw new HttpError(404, "Апелляция не найдена");
    if (a.status !== "open") throw bad("Апелляция уже рассмотрена");
    const cs = this.one("SELECT * FROM cases WHERE id=?", a.case_id);
    if (!cs || this.isParty(cs, me) || cs.decided_by === me.id) throw new HttpError(403, "Передай апелляцию другому модератору");
    const outcome = String(b.outcome || ""); if (!Object.hasOwn(OUTCOMES, outcome)) throw bad("Выбери итог: оставить, снять, смягчить или изменить финансовое решение");
    const reason = String(b.reason || "").trim().slice(0, 1000); if (reason.length < 5) throw bad("Напиши причину — её увидит автор апелляции");
    const isFinancial = a.kind === "financial" || FINANCIAL_DECISIONS.includes(cs.decision);
    if (isFinancial) {
      if (!["uphold", "adjust"].includes(outcome)) throw bad("Для финансовой апелляции выбери «Оставить в силе» или «Изменить решение»");
      const d = cs.deal_id ? this.one("SELECT * FROM deals WHERE id=?", cs.deal_id) : null;
      if (!d) throw bad("Сделка по делу не найдена");
      let newDec: string | null = null;
      let sp: { teenPayout: number; fee: number; customerRefund: number; teenPercent: number } | null = null;
      if (outcome === "adjust") {
        newDec = String(b.decision || "split_custom");
        if (!FINANCIAL_DECISIONS.includes(newDec)) throw bad("Выбери финансовое решение");
        if (newDec === "pay_teen") sp = computeSplit(d, { teenAmount: d.amount });
        else if (newDec === "refund") sp = computeSplit(d, { teenAmount: 0 });
        else if (newDec === "split") sp = computeSplit(d, { teenPercent: 50 });
        else {
          try { sp = computeSplit(d, { teenPercent: b.teenPercent != null ? Number(b.teenPercent) : undefined, teenAmount: b.teenAmount != null ? Number(b.teenAmount) : undefined }); }
          catch (e: any) { throw bad(String(e?.message || "Проверь пропорцию")); }
        }
      }
      const now = Date.now();
      let refund: ReturnType<XorusDB["reserveRefund"]>;
      this.tx(() => {
        if (outcome === "adjust" && sp && newDec) {
          if(this.one("SELECT 1 FROM payment_ops WHERE deal_id=? AND kind='refund' AND status<>'succeeded'",d.id))
            throw new HttpError(409,"Сначала сверь возврат с провайдером");
          const prev = this.settlement(d) || { paid: 0, refunded: 0, fee: 0 };
          const dTeen = sp.teenPayout - prev.paid;
          const dCust = sp.customerRefund - prev.refunded;
          const dFee = sp.fee - prev.fee;
          if (dTeen !== 0) this.ledgerAdd(d.teen_id, d.id, "appeal_adjust", dTeen, "Корректировка по апелляции №" + id + " (" + DECISIONS[newDec] + ")");
          if(dCust>0) refund=this.reserveRefund(d,dCust,id);
          if(dCust<0 && this.paymentMode()==="live") throw new HttpError(409,"Нельзя отозвать возврат провайдера");
          if (dCust !== 0 && this.paymentMode()==="test") this.ledgerAdd(d.customer_id, d.id, "appeal_adjust", dCust, "Корректировка по апелляции №" + id + " (" + DECISIONS[newDec] + ")");
          if (dFee !== 0) this.ledgerAdd(-1, d.id, "appeal_adjust", dFee, "Корректировка комиссии по апелляции №" + id);
          const nextStage = sp.teenPayout === 0 ? "refunded" : sp.teenPayout === d.amount ? "paid" : "split";
          this.run("UPDATE deals SET stage=?, updated_at=? WHERE id=?", nextStage, now, d.id);
          this.run("UPDATE cases SET split_teen_amount=?, split_customer_refund=?, split_fee=? WHERE id=?", sp.teenPayout, sp.customerRefund, sp.fee, cs.id);
          this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "appeal_adjusted", "Пересмотр другим модератором: исполнителю " + sp.teenPayout + " ₽, возврат заказчику " + sp.customerRefund + " ₽. Причина: " + reason, now);
          this.sys(d.chat_id, "Финансовая апелляция рассмотрена другим модератором: исполнителю " + sp.teenPayout + " ₽, возврат заказчику " + sp.customerRefund + " ₽.");
        }
        this.run(
          "UPDATE appeals SET status='decided', outcome=?, new_decision=?, new_teen_amount=?, new_customer_refund=?, new_fee=?, reason=?, decided_by=?, decided_at=? WHERE id=? AND status='open'",
          outcome, newDec, sp?.teenPayout ?? null, sp?.customerRefund ?? null, sp?.fee ?? null, reason, me.id, now, id
        );
        this.caseLog(cs.id, me.id, "appeal_decided", "Финансовая апелляция №" + id + ": " + OUTCOMES[outcome] + (sp ? " (исполнителю " + sp.teenPayout + " ₽, заказчику " + sp.customerRefund + " ₽)" : "") + ". Причина: " + reason);
        for (const uid of [d.teen_id, d.customer_id]) {
          this.notify(uid, "Финансовая апелляция рассмотрена другим модератором: " + OUTCOMES[outcome] + ". " + reason, "deal:" + d.id);
        }
      });
      await refund?.();
      return { ok: true, appeal: this.appealMod(this.one("SELECT * FROM appeals WHERE id=?", id), me, true) };
    }
    let to: string | null = null;
    if (outcome === "reduce") { to = String(b.reduceTo || ""); if (!["hide_profile", "warn"].includes(to) || SEV[to] >= (SEV[cs.decision] || 0)) throw bad("Выбери меру мягче прежней"); }
    const now = Date.now();
    this.tx(() => {
      this.run("UPDATE appeals SET status='decided', outcome=?, reduce_to=?, reason=?, decided_by=?, decided_at=? WHERE id=? AND status='open'", outcome, to, reason, me.id, now, id);
      this.caseLog(cs.id, me.id, "appeal_decided", "Апелляция №" + id + ": " + OUTCOMES[outcome] + (to ? " (" + DECISIONS[to] + ")" : "") + ". Причина: " + reason);
      const uid = a.user_id; const u = this.one("SELECT status FROM users WHERE id=?", uid);
      if(outcome==="reduce" && to==="warn")this.run("UPDATE users SET warnings=warnings+1 WHERE id=?",uid);
      if (outcome==="lift" && cs.decision==="warn")this.run("UPDATE users SET warnings=MAX(0,warnings-1) WHERE id=?",uid);
      if(outcome!=="uphold"){
        for(const open of this.q("SELECT id FROM cases WHERE adult_id=? AND status='open' AND type IN ('kupol','report','spam')",uid))
          this.recomputeSuggestion(open.id);
      }
      if (outcome !== "uphold" && u && ["banned", "hidden"].includes(u.status)) {
        const effective=this.effectiveStatus(uid);
        const st=effective==="active" && this.one("SELECT 1 FROM cases WHERE adult_id=? AND status='open' AND level='critical' AND reporter_id IS NOT ?",uid,uid)?"review":effective;
        if (st !== u.status) {
          this.run("UPDATE users SET status=? WHERE id=?", st, uid);
          // задачи: с живой сделкой - «закрыта», остальные снова видны (при скрытом профиле остаются скрытыми)
          this.run("UPDATE tasks SET status='closed' WHERE customer_id=? AND status='hidden' AND EXISTS(SELECT 1 FROM deals d WHERE d.task_id=tasks.id AND d.stage<>'cancelled')", uid);
          if (st === "active") {
            this.run("UPDATE tasks SET status='open' WHERE customer_id=? AND status='hidden'", uid);
            // чаты без дел размораживаем; чаты, по которым были жалобы, остаются закрытыми - подростку так спокойнее
            this.run("UPDATE chats SET frozen=0 WHERE (customer_id=? OR teen_id=?) AND frozen=1 AND NOT EXISTS(SELECT 1 FROM cases c WHERE c.chat_id=chats.id)", uid, uid);
          }
          this.caseLog(cs.id, me.id, "status_restored", "Статус аккаунта после апелляции: " + (st === "active" ? "активен" : st === "hidden" ? "профиль скрыт" : "заблокирован"));
        }
      }
      this.notify(a.user_id, "Апелляция рассмотрена: " + OUTCOMES[outcome] + (to ? " — " + DECISIONS[to] : "") + ". " + reason, "appeal");
    });
    return { ok: true, appeal: this.appealMod(this.one("SELECT * FROM appeals WHERE id=?", id), me, true) };
  }

  // Store the submitted version only, in the same transaction as the delivery.
  deliveryFiles(me:any,d:any,c:any,files:unknown) {
    if(!Array.isArray(files)||files.length>5) throw bad(deliveryHelp);
    if(!files.length)return [];
    this.assertOpen(me,c);
    this.burst("upload:"+me.id,40,3600000);
    if(this.restrictedUntil(me.id)||this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_photos=1",me.id))
      throw bad("Загрузка файлов ограничена");
    return files.map(file=>{
      const checked = inspectDeliveryAttachment(file as any, this.rules);
      if (!checked.ok) throw bad(checked.reason);
      return { ext: checked.ext, bytes: checked.bytes };
    });
  }
  getUserSync(uid: number) {
    const row = this.one("SELECT * FROM user_sync WHERE user_id=?", uid);
    if (!row) return { favorites: [], interests: [], settings: {}, drafts: {}, updatedAt: 0 };
    const parse = <T,>(s: unknown, fallback: T): T => { try { return JSON.parse(String(s || "")); } catch { return fallback; } };
    return {
      favorites: parse<number[]>(row.favorites, []),
      interests: parse<string[]>(row.interests, []),
      settings: parse<Record<string, unknown>>(row.settings, {}),
      drafts: parse<Record<string, unknown>>(row.drafts, {}),
      updatedAt: Number(row.updated_at || 0),
    };
  }
  saveUserSync(uid: number, b: any) {
    const cur = this.getUserSync(uid);
    if(b.expectedAt!==undefined && b.expectedAt!==cur.updatedAt) throw new HttpError(409,"Другой сеанс изменил данные. Обнови страницу.");

    const favorites = Array.isArray(b.favorites) ? [...new Set(b.favorites.map((x: unknown) => Number(x)).filter((n: number) => Number.isSafeInteger(n) && n > 0))].slice(0, 200) : cur.favorites;
    const interests = Array.isArray(b.interests) ? [...new Set(b.interests.map((x: unknown) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, 24) : cur.interests;
    const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
    const cleanObj = (src: Record<string, unknown>, maxKeys: number) => {
      const out: Record<string, unknown> = {};
      let n = 0;
      for (const [k, v] of Object.entries(src)) {
        if (FORBIDDEN_KEYS.has(k) || k.length > 80) continue;
        if (v === null || v === undefined || v === "") continue;
        if (n++ >= maxKeys) break;
        out[k] = v;
      }
      return out;
    };
    const settings = b.settings && typeof b.settings === "object" && !Array.isArray(b.settings)
      ? cleanObj({ ...cur.settings, ...cleanObj(b.settings, 30) }, 30)
      : cur.settings;
    if (JSON.stringify(settings).length > 16384) throw bad("Слишком большой объём настроек");
    let drafts = cur.drafts;
    if (b.drafts && typeof b.drafts === "object" && !Array.isArray(b.drafts)) {
      const merged: Record<string, unknown> = b.replaceDrafts ? {} : { ...cur.drafts };
      for (const [k, v] of Object.entries(b.drafts)) {
        if (FORBIDDEN_KEYS.has(k) || k.length > 80) continue;
        if (k.startsWith("reply:")) {
          const draft = v as Record<string,unknown>;
          const updatedAt = typeof draft?.updatedAt==="number" ? draft.updatedAt : NaN;
          if (!/^reply:[1-9]\d{0,14}$/.test(k) || !Number.isSafeInteger(updatedAt) || updatedAt<=0 || updatedAt>Date.now()+60000)
            throw bad("Проверь черновик отклика");
          if (Number((merged[k] as any)?.updatedAt)>=updatedAt) continue;
          const fields:Record<string,string>={};
          for(const [name,max] of Object.entries({reply:500,inquiry:500,sample:300,clarification:300,amount:9,days:2})) {
            const value=draft[name]??"";
            if(typeof value!=="string" || value.length>max || (["amount","days"].includes(name) && !/^\d*$/.test(value)))
              throw bad("Проверь поля отклика");
            fields[name]=value.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,"");
          }
          merged[k]={...fields,updatedAt};
          continue;
        }
        if (v === null || v === undefined || v === "") delete merged[k];
        else merged[k] = v;
      }
      const replies=Object.keys(merged).filter(k=>k.startsWith("reply:"))
        .sort((a,b)=>Number((merged[b] as any)?.updatedAt)-Number((merged[a] as any)?.updatedAt));
      for(const key of replies.slice(18))delete merged[key];
      drafts = cleanObj(merged, 40);
      if (JSON.stringify(drafts).length > 65536) throw bad("Слишком большой объём черновиков");
    }
    const now = Math.max(cur.updatedAt+1,Date.now());
    this.run(
      "INSERT INTO user_sync(user_id,favorites,interests,settings,drafts,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET favorites=excluded.favorites,interests=excluded.interests,settings=excluded.settings,drafts=excluded.drafts,updated_at=excluded.updated_at",
      uid, JSON.stringify(favorites), JSON.stringify(interests), JSON.stringify(settings), JSON.stringify(drafts), now
    );
    return { ok: true, favorites, interests, settings, drafts, updatedAt: now };
  }
  taskRevisionsOut(taskId: number) {
    return this.q("SELECT * FROM task_revisions WHERE task_id=? ORDER BY id DESC LIMIT 20", taskId).map((r: any) => ({
      id: r.id,
      changes: (() => { try { return JSON.parse(r.changes); } catch { return []; } })(),
      at: r.created_at,
    }));
  }
  portfolioFor(userId: number, viewer?: any) {
    const isOwnerOrMod = viewer && (viewer.id === userId || viewer.role === "moderator");
    const rows = this.q("SELECT * FROM portfolio_items WHERE user_id=? ORDER BY id DESC LIMIT 3", userId);
    return rows
      .filter((p: any) => isOwnerOrMod || !p.deal_id || p.client_consent === 1)
      .map((p: any) => ({
        id: p.id,
        userId: p.user_id,
        dealId: p.deal_id ?? null,
        title: p.title,
        descr: p.descr || "",
        fileId: p.file_id ?? null,
        mediaType: p.media_type,
        mime: p.mime,
        voluntary: !!p.voluntary,
        clientConsent: !!p.client_consent,
        verifiedDeal: !!(p.deal_id && p.client_consent),
        createdAt: p.created_at,
      }));
  }
  addPortfolioItem(me: any, b: any) {
    this.burst("upload:" + me.id, 40, 3600000);
    if (me.role !== "teen" && me.role !== "customer") throw new HttpError(403, "Портфолио доступно для исполнителей");
    if (me.status !== "active") throw new HttpError(403, "Аккаунт недоступен");
    if (b.voluntary !== true) throw bad("Подтверди, что публикуешь пример в портфолио добровольно");
    const count = this.one("SELECT COUNT(*) AS n FROM portfolio_items WHERE user_id=?", me.id).n;
    if (count >= 3) throw bad("В портфолио можно опубликовать не больше 3 примеров");
    const title = String(b.title || "").trim().slice(0, 80);
    const descr = String(b.descr ?? b.desc ?? "").trim().slice(0, 300);
    if (title.length < 3) throw bad("Укажи название примера (от 3 символов)");
    const risk = this.listingRisk(title, descr || "Пример работы в портфолио");
    if (risk) throw bad(risk);
    let dealId: number | null = null;
    let clientConsent = 0;
    if (b.dealId != null && b.dealId !== "") {
      const d = this.one("SELECT * FROM deals WHERE id=?", integer(b.dealId));
      if (!d || d.teen_id !== me.id) throw new HttpError(404, "Сделка не найдена");
      if (!["paid", "split"].includes(d.stage)) throw bad("В портфолио можно привязать только завершённую сделку");
      if (!d.portfolio_consent) throw new HttpError(403, "Нельзя публиковать материалы клиента без его разрешения");
      dealId = d.id;
      clientConsent = 1;
    }
    const rawData = typeof b.data === "string" ? b.data : "";
    const fileName = String(b.fileName || b.name || "example.png");
    const mime = String(b.mime || "");
    if (!rawData) throw bad("Прикрепи фото (PNG/JPG/WebP) или видео (MP4/WebM/MOV)");
    const b64 = rawData.includes(",") ? rawData.slice(rawData.indexOf(",") + 1) : rawData;
    let bytes: Uint8Array;
    try {
      const bin = atob(b64.replace(/\s+/g, ""));
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch { throw bad("Не удалось прочитать файл"); }
    const checked = inspectDealFile(bytes, fileName);
    if (!checked.ok) throw bad(checked.reason);
    const mediaType = checked.mime.startsWith("video/") ? "video" : checked.mime.startsWith("image/") ? "image" : "";
    if (!mediaType) throw bad("Для портфолио подходят только фото (PNG/JPG/WebP) или видео (MP4/WebM/MOV)");
    const now = Date.now();
    const itemId = this.tx(() => {
      const fileId = this.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,flagged,created_at,astatus,orig_name) VALUES(?,?,?,?,?,?,?,?,?,?,?)", me.id, "portfolio", dealId || 0, checked.mime, bytes.length, 0, 0, 0, now, "approved", checked.safeName);
      for (let i = 0, idx = 0; i < bytes.length; i += 65536, idx++) {
        this.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)", fileId, idx, bytes.subarray(i, i + 65536));
      }
      return this.run("INSERT INTO portfolio_items(user_id,deal_id,title,descr,file_id,media_type,mime,voluntary,client_consent,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", me.id, dealId, title, descr, fileId, mediaType, checked.mime, 1, clientConsent, now);
    });
    return { ok: true, id: itemId, items: this.portfolioFor(me.id, me) };
  }
  chatUnreadCount(chatId: number, userId: number): number {
    const lastRead = this.one("SELECT last_read_id FROM chat_reads WHERE chat_id=? AND user_id=?", chatId, userId)?.last_read_id || 0;
    return this.one("SELECT COUNT(*) AS n FROM messages WHERE chat_id=? AND sender_id<>? AND deleted=0 AND held=0 AND kind<>'system' AND id>?", chatId, userId, lastRead).n;
  }
  chatUnreadSummary(userId: number) {
    const chats = this.q("SELECT id FROM chats WHERE teen_id=? OR customer_id=?", userId, userId);
    let unreadMessages = 0;
    let unreadChats = 0;
    for (const c of chats) {
      const n = this.chatUnreadCount(c.id, userId);
      if (n > 0) { unreadMessages += n; unreadChats++; }
    }
    return { unreadMessages, unreadChats };
  }
  supportTicketOut(t: any) {
    const msgs = this.q("SELECT m.*, u.name AS sender_name FROM support_messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.ticket_id=? ORDER BY m.id ASC", t.id)
      .map((m: any) => ({ id: m.id, senderId: m.sender_id, senderRole: m.sender_role, senderName: m.sender_role === "moderator" ? "Поддержка XORUS" : (m.sender_name || "Пользователь"), body: m.body, at: m.created_at }));
    const deal = t.deal_id ? this.one("SELECT d.id, t.title FROM deals d JOIN tasks t ON t.id=d.task_id WHERE d.id=?", t.deal_id) : null;
    const owner = this.one("SELECT name FROM users WHERE id=?", t.user_id);
    return {
      id: t.id,
      userId: t.user_id,
      is_guest:!!t.guest_contact, guest_contact:t.guest_contact,
      userName: t.guest_contact ? "Гость" : owner?.name || "",
      dealId: t.deal_id ?? null,
      dealTitle: deal?.title ?? null,
      topic: t.topic,
      status: t.status,
      caseId: t.case_id ?? null,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
      messageCount: msgs.length,
      lastMessage: msgs.length ? msgs[msgs.length - 1].body : "",
      messages: msgs,
    };
  }
  canSee(me: any, f: any): boolean {
    if(this.modRole(me)==="support" && f.owner_id!==me.id && f.kind!=="avatar" && f.kind!=="portfolio") return false;
    if(f.kind.startsWith("result-")){
      if(me.role==="moderator")return true;
      const d=this.dealFor(me,f.ref_id);
      const chat=this.chatFor(me,d.chat_id);
      return !chat.frozen && !chat.restricted && !this.block(d.customer_id,d.teen_id) && me.status==="active";
    }
    if (me.role === "moderator" || f.owner_id === me.id) return true;
    if (f.kind === "chat_file") {
      if (me.role === "parent") return false;
      const chat = this.chatFor(me, f.ref_id);
      return !chat.frozen && !chat.restricted && !this.block(chat.customer_id,chat.teen_id) && me.status==="active" &&
        !!this.one("SELECT 1 FROM messages WHERE chat_id=? AND kind='file' AND body=? AND deleted=0 AND held=0", chat.id, String(f.id));
    }
    if (f.kind === "chat") {
      if (me.role === "parent") return false;
      return !!this.one("SELECT 1 FROM chats c JOIN messages m ON m.chat_id=c.id WHERE c.id=? AND (c.teen_id=? OR c.customer_id=?) AND m.kind='image' AND m.body=? AND m.deleted=0 AND m.held=0", f.ref_id, me.id, me.id, String(f.id));
    }
    if (f.kind === "deal" || f.kind === "deal_file") {
      if (me.role === "parent") return false;
      const d = this.one("SELECT teen_id, customer_id FROM deals WHERE id=?", f.ref_id);
      return !!d && (d.teen_id === me.id || d.customer_id === me.id);
    }
    if (f.kind === "evidence") {
      if (me.role === "parent") return false;
      const cs = this.one("SELECT teen_id, adult_id FROM cases WHERE id=?", f.ref_id);
      return !!cs && (cs.teen_id === me.id || cs.adult_id === me.id);
    }
    if (f.kind === "portfolio") {
      const pi = this.one("SELECT * FROM portfolio_items WHERE file_id=?", f.id);
      if (!pi) return false;
      if (pi.deal_id && !pi.client_consent) return false;
      return true;
    }
    if (f.kind === "avatar") {
      if (f.astatus !== "approved") return false;
      if (this.one("SELECT 1 AS x FROM chats WHERE (teen_id=? AND customer_id=?) OR (teen_id=? AND customer_id=?)", f.owner_id, me.id, me.id, f.owner_id)) return true;
      return this.isParentOf(me.id, f.owner_id);
    }
    return false; // evidence, appeal - только владелец и модераторы
  }
  isParentOf(parentId: number, teenId: number): boolean { return !!this.one("SELECT 1 AS x FROM parent_links WHERE parent_id=? AND teen_id=?", parentId, teenId); }
  upload(me: any, b: any) {
    this.burst("upload:" + me.id, 40, 3600000);
    const kind = String(b.kind || ""); const refId = +b.refId || 0;
    if (me.status === "banned" && kind !== "appeal") throw new HttpError(403, "Аккаунт заблокирован");
    if((b.qr||b.photoContact)&&["chat","avatar","deal"].includes(kind))throw bad("Закрой QR-код и контакты на фото.");
    if(["chat","deal","avatar"].includes(kind)){
      if(this.restrictedUntil(me.id))throw bad("Загрузка приостановлена на время проверки");
      const pair=kind==="chat"?this.chatFor(me,refId):kind==="deal"?this.dealFor(me,refId):null;
      if(pair&&this.block(pair.customer_id,pair.teen_id))throw bad("Общение ограничено");
      if(this.one("SELECT 1 FROM parent_links WHERE teen_id=? AND no_photos=1",pair?.teen_id??me.id))throw bad("Родитель ограничил фотографии");
    }
    let bytes: Uint8Array;
    try { const bin = atob(String(b.data || "").replace(/^data:[^,]*,/, "")); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } catch { throw bad("Файл повреждён"); }
    if (kind === "chat" && typeof b.data === "string" && b.data.startsWith("data:") &&
        !b.data.startsWith("data:" + (b.document === true ? b.mime : "image/jpeg") + ";base64,")) throw bad("Неверный тип файла");
    if (kind === "chat" && b.document === true) {
      const chat = this.chatFor(me, refId);
      this.assertOpen(me, chat);
      this.burst("msg:" + me.id, 30, 60000);
      if (!this.one("SELECT 1 FROM deals WHERE chat_id=? AND stage IN ('held','delivered','dispute','paid','split')", chat.id))
        throw bad("Документы можно отправить после оплаты сделки");
      const file = inspectChatFile(bytes,b.filename,b.mime,this.rules);
      if (!file.ok) throw bad(file.reason);
      const now = Date.now();
      const id = this.tx(() => {
        const fid = this.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,flagged,created_at,orig_name) VALUES(?,'chat_file',?,?,?,0,0,0,?,?)",me.id,chat.id,file.mime,bytes.length,now,file.name);
        for (let i=0; i<bytes.length; i+=262144)
          this.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)",fid,i/262144,bytes.slice(i,i+262144).buffer);
        this.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,rules,created_at) VALUES(?,?,'file',?,?,'',?)",chat.id,me.id,String(fid),file.name,now);
        this.run("UPDATE chats SET last_at=? WHERE id=?",now,chat.id);
        return fid;
      });
      this.tgMsg(this.peerId(me,chat),chat,this.one("SELECT title FROM tasks WHERE id=?",chat.task_id)?.title ?? "");
      return {ok:true,id};
    }
    if (kind === "chat" && ((b.mime != null && b.mime !== "image/jpeg") ||
        ((b.filename ?? b.name) != null && !/\.jpe?g$/i.test(b.filename ?? b.name)))) throw bad("Нужен файл JPEG");
    if (bytes.length < 100) throw bad("Это не картинка");
    if (bytes.length > 1200000) throw bad("Фото слишком большое: максимум 1 МБ после сжатия");
    const guard = inspectImageUpload(bytes, b.filename ?? b.name, this.rules, ["chat", "avatar", "deal"].includes(kind));
    if (!guard.ok) throw bad(guard.reason);
    const img = jpegClean(bytes); if (!img) throw bad("Это не картинка. Поддерживаются фото (JPG, PNG, HEIC — приложение само переводит в JPG)");
    // проверка, куда можно прикрепить
    let chat: any = null; let deal: any = null; let cs: any = null; let flagged = 0;
    if (kind === "chat") { chat = this.chatFor(me, refId); this.assertOpen(me, chat); this.burst("msg:" + me.id, 30, 60000);
      const paid = this.one("SELECT 1 AS x FROM deals WHERE chat_id=? AND stage IN ('held','delivered','dispute','paid','split')", chat.id); flagged = paid ? 0 : 1; }
    else if (kind === "deal") { deal = this.dealFor(me, refId); if (me.id !== deal.teen_id) throw new HttpError(403, "Фото результата добавляет исполнитель"); if (!["held", "delivered", "dispute"].includes(deal.stage)) throw bad("Фото результата можно добавить, пока сделка идёт"); }
    else if (kind === "evidence") { cs = this.one("SELECT * FROM cases WHERE id=?", refId); if (!cs || (cs.teen_id !== me.id && cs.adult_id !== me.id) || !cs.deal_id || !["hold_ban", "dispute", "no_response"].includes(cs.type)) throw new HttpError(404, "Дело не найдено"); if (cs.status !== "open") throw bad("Дело уже решено"); if (this.one("SELECT COUNT(*) AS n FROM case_evidence WHERE case_id=?", cs.id).n >= 15) throw bad("Можно добавить до 15 доказательств"); }
    else if (kind === "appeal") { const ap = this.one("SELECT * FROM appeals WHERE id=? AND user_id=?", refId, me.id); if (!ap) throw new HttpError(404, "Апелляция не найдена"); if (ap.status !== "open") throw bad("Апелляция уже рассмотрена"); if (this.one("SELECT COUNT(*) AS n FROM files WHERE kind='appeal' AND ref_id=?", ap.id).n >= 5) throw bad("К апелляции можно приложить до 5 фото"); }
    else if (kind !== "avatar") throw bad("Не понятно, куда прикрепить фото");
    const now = Date.now();
    const id = this.tx(() => {
      const id = this.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,w,h,flagged,created_at,astatus) VALUES(?,?,?,?,?,?,?,?,?,?)", me.id, kind, kind === "avatar" ? me.id : refId, "image/jpeg", img.bytes.length, img.w, img.h, flagged, now, kind === "avatar" ? (me.role === "moderator" ? "approved" : "pending") : null);
      if (kind === "deal") {
        const version = Number(deal.delivery_version || 0) + (deal.stage === "held" ? 1 : 0);
        this.run("UPDATE files SET file_version=? WHERE id=?", version, id);
      }
      const CH = 262144; for (let i = 0, k = 0; i < img.bytes.length; i += CH, k++) this.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)", id, k, img.bytes.slice(i, i + CH).buffer);
      if (kind === "avatar") {
        const isM = me.role === "moderator";
        // старые фото профиля стираем; открытую проверку прошлого фото закрываем
        for (const o of this.q("SELECT id FROM files WHERE owner_id=? AND kind='avatar' AND id<>?", me.id, id)) { this.run("DELETE FROM file_chunks WHERE file_id=?", o.id); this.run("DELETE FROM files WHERE id=?", o.id); }
        for (const oc of this.q("SELECT id FROM cases WHERE type='avatar' AND status='open' AND (teen_id=? OR adult_id=?)", me.id, me.id)) { this.run("UPDATE cases SET status='decided', decision='avatar_no', decision_reason='Заменено новым фото', decided_at=?, updated_at=? WHERE id=?", now, now, oc.id); this.caseLog(oc.id, null, "replaced", "Пользователь загрузил другое фото, это снято с проверки"); }
        this.run("UPDATE users SET avatar_id=? WHERE id=?", id, me.id);
        if (!isM) {
          const cid = this.run("INSERT INTO cases(level,type,status,teen_id,adult_id,reason,suggestion,suggestion_why,file_id,night,created_at,updated_at) VALUES('normal','avatar','open',?,?,?,?,?,?,?,?,?)", me.role === "teen" ? me.id : null, me.role === "teen" ? null : me.id, "Новое фото профиля", "avatar_ok", "Проверь, что на фото нет лиц других людей, контактов, QR-кодов, неприличного. Пока ты не одобришь, другие видят только инициалы", id, offShift(now) ? 1 : 0, now, now);
          this.caseLog(cid, me.id, "opened", "Новое фото профиля на проверке. Остальные пользователи его не видят, пока модератор не одобрит");
        }
      }
      if (kind === "chat") {
        const msg = this.run("INSERT INTO messages(chat_id,sender_id,kind,body,shown,rules,created_at) VALUES(?,?,?,?,?,?,?)", chat.id, me.id, "image", String(id), "Фото", flagged ? ("image_prepay") : "", now);
        this.run("UPDATE chats SET last_at=?1 WHERE id=?2 AND last_at IS NOT ?1", now, chat.id);
        if (flagged) {
          // не блокируем: показываем модератору фото, которое ушло между подростком и взрослым до оплаты сделки
          this.run("INSERT INTO signals(chat_id,sender_id,message_id,severity,rules,created_at) VALUES(?,?,?,?,?,?)", chat.id, me.id, msg, "low", "image_prepay", now);
          if (!this.one("SELECT id FROM cases WHERE chat_id=? AND status='open'", chat.id)) this.openCase({ level: "normal", type: "image", chat, reason: "Фото в чате до оплаты сделки — посмотри, всё ли в порядке", freeze: false, triggerMsg: msg });
          else {
            this.run("UPDATE signals SET case_id=? WHERE message_id=?",chat.case_id,msg);
            this.run("UPDATE messages SET locked=1 WHERE id=?",msg);
            this.caseLog(chat.case_id,null,"image","В чате отправлено фото до оплаты сделки");
          }
        }
      }
      if (kind === "deal") { this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", deal.id, me.id, "photo", "Исполнитель приложил фото результата", now); this.sys(deal.chat_id, "Исполнитель приложил фото результата к сделке."); }
      if (kind === "evidence") { const txt = String(b.text || "").trim().slice(0, 1000) || "Фото"; const sl = me.id === cs.teen_id ? "Исполнитель" : "Заказчик"; this.run("INSERT INTO case_evidence(case_id,user_id,text,file_id,created_at) VALUES(?,?,?,?,?)", cs.id, me.id, txt, id, now); this.caseLog(cs.id, me.id, "evidence", sl + " добавил фото-доказательство"); this.recomputeSuggestion(cs.id); }
      if (kind === "appeal") this.caseLog(this.one("SELECT case_id FROM appeals WHERE id=?", refId).case_id, me.id, "appeal_photo", "К апелляции приложено фото");
      return id;
    });
    if (kind === "avatar" && me.role !== "moderator") this.tgMods("Новое фото профиля на проверке", "");
    if (kind === "chat") this.tgMsg(me.id === chat.teen_id ? chat.customer_id : chat.teen_id, chat, this.one("SELECT title FROM tasks WHERE id=?", chat.task_id)?.title ?? "");
    if (kind === "deal") this.notify(deal.customer_id, "Исполнитель приложил фото результата", "deal:" + deal.id);
    if (kind === "evidence") this.tgMods("Дело №" + cs.id + ": исполнитель добавил фото-доказательство", "mod:" + cs.id);
    return { ok: true, id, w: img.w, h: img.h, flagged: !!flagged };
  }
  caseLog(caseId: number, actor: number | null, action: string, detail: string) { this.run("INSERT INTO case_log(case_id,actor_id,action,detail,created_at) VALUES(?,?,?,?,?)", caseId, actor, action, detail, Date.now()); }

  /** Оповещение модераторам в Telegram (у кого подключён бот): только номер дела и уровень */
  alert(caseId: number, level: string, what = "") {
    const lv = level === "critical" ? "КРИТИЧЕСКОЕ" : level === "high" ? "высокий" : "обычный";
    const n = this.tgMods("Дело №" + caseId + " · уровень: " + lv + (what ? " · " + what : ""), "mod:" + caseId);
    if (n) this.caseLog(caseId, null, "alert_sent", "Оповещение отправлено модераторам в Telegram: " + n);
  }

  /** Подсказка по правилам. Решает человек */
  recomputeSuggestion(caseId: number) {
    const c = this.one("SELECT * FROM cases WHERE id=?", caseId); if (!c || c.status !== "open") return;
    const prior=c.adult_id?this.one(`SELECT COUNT(*) AS n FROM cases x LEFT JOIN appeals a ON a.case_id=x.id
      WHERE x.adult_id=? AND x.id<>? AND COALESCE(x.target,'adult')='adult'
      AND x.decision IN ('warn','restrict_pair','hide_profile','ban','police')
      AND COALESCE(a.outcome,'')<>'lift' AND COALESCE(a.status,'')<>'open'`,c.adult_id,c.id).n:0;
    const teensReporting = c.adult_id ? this.one("SELECT COUNT(DISTINCT teen_id) AS n FROM cases WHERE adult_id=? AND type IN ('report','kupol') AND reporter_id=teen_id AND COALESCE(decision,'') NOT IN ('false_report','close') AND NOT EXISTS(SELECT 1 FROM appeals a WHERE a.case_id=cases.id AND (a.outcome='lift' OR a.status='open'))", c.adult_id).n : 0;
    const signals = c.chat_id ? this.q("SELECT severity,rules,sender_id FROM signals WHERE case_id=? ORDER BY id DESC", c.id) : [];
    const reporter = c.reporter_id ? this.one("SELECT false_reports FROM users WHERE id=?", c.reporter_id) : null;
    const ans = this.q("SELECT side, answers, declined FROM case_questions WHERE case_id=? AND answered_at IS NOT NULL", caseId);
    const a = (side: string) => { const x = ans.find((y) => y.side === side && !y.declined); return x ? JSON.parse(x.answers || "[]") : null; };
    let s = "warn"; let why = "Небольшое нарушение и первое дело";
    if(["repeat","quiet"].includes(c.type))return;
    if (c.type === "selfharm") { s = "close"; why = "Проверь, что подросток в безопасности. Обращение за помощью не требует наказания."; }
    else if ((c.type==="report" && c.reporter_id===c.adult_id && !signals.some(x=>x.sender_id===c.adult_id && x.severity==="critical")) ||
             (c.type==="kupol" && signals[0]?.sender_id===c.teen_id && c.level!=="critical")) {
      s="close"; why="Проверь переписку и автора сообщения. Без подтверждения нарушения закрой дело без санкций.";
    }
    else if (c.level === "critical") {
      if (prior > 0 || teensReporting >= 2) { s = "ban"; why = "Критический сигнал и " + (prior > 0 ? "уже были меры к этому взрослому" : "сигналы от разных подростков"); }
      else { s = "hide_profile"; why = "Критический сигнал, первое дело: скрыть профиль, по плану действий решить про полицию и родителей"; }
    } else if (c.type === "spam") { s = "hide_profile"; why = "Одна и та же заготовка ушла 5+ подросткам — массовая рассылка"; }
    else if (c.type === "no_response") {
      const dl = c.deal_id ? this.one("SELECT delivery_note, stage FROM deals WHERE id=?", c.deal_id) : null;
      s = "pay_teen"; why = "Исполнитель сдал работу" + (dl?.delivery_note ? "" : " (описания сдачи нет)") + ", заказчик не принял её и не ответил за 48 часов. Если работа сделана — выплатить исполнителю; если сделана частично — 50/50; если не сделана — возврат заказчику";
    } else if (c.type === "dispute") {
      const t = a("teen"); const cu = a("adult");
      if (t && cu && t[0] === "Да, полностью" && cu[0] === "Да, полностью") { s = "pay_teen"; why = "Обе стороны подтверждают, что работа сдана полностью"; }
      else if (t && cu && t[0] === "Нет" && cu[0] === "Нет") { s = "refund"; why = "Обе стороны подтверждают, что работа не сдана"; }
      else if (t && cu && (t[0] === "Частично" || cu[0] === "Частично")) { s = "split"; why = "Работа сдана частично по словам одной из сторон"; }
      else if (t && !cu) { s = t[0] === "Да, полностью" ? "pay_teen" : "split"; why = "Заказчик не ответил; решение по доказательствам и ответу исполнителя"; }
      else if (!t && cu) { s = cu[0] === "Нет" ? "refund" : "split"; why = "Исполнитель не ответил; решение по доказательствам и ответу заказчика"; }
      else { s = "split"; why = "Ответов пока нет. Посмотри сданную работу и переписку"; }
    } else if (c.type === "image") { s = "close"; why = "Посмотри фото в переписке: если всё в порядке — закрой без мер";
    } else if (c.type === "hold_ban") {
      const dl = c.deal_id ? this.one("SELECT delivery_note FROM deals WHERE id=?", c.deal_id) : null;
      const ev = this.one("SELECT COUNT(*) AS n FROM case_evidence WHERE case_id=?", caseId).n;
      if (dl?.delivery_note) { s = "pay_teen"; why = "Заказчик заблокирован. Исполнитель сдал работу" + (ev ? " и приложил доказательства (" + ev + ")" : "") + ": проверь сданное"; }
      else if (ev > 0) { s = "split"; why = "Заказчик заблокирован. Работа не сдана, но есть доказательства (" + ev + "): оцени объём сделанного. Мало — 50/50, всё готово — выплата"; }
      else { s = "refund"; why = "Заказчик заблокирован. Ни сдачи, ни доказательств нет — по умолчанию вернуть деньги заказчику"; }
    } else if (c.type === "hold_ban_teen") {
      const dl = c.deal_id ? this.one("SELECT delivery_note FROM deals WHERE id=?", c.deal_id) : null;
      s = "refund"; why = "Исполнитель заблокирован" + (dl?.delivery_note ? ". Работа сдана: убедись, что её сделал не мошенник, иначе возврат заказчику" : " и работа не сдана") + ". По умолчанию деньги возвращаются заказчику вместе с комиссией; спросить заказчика о сделанном можно кнопкой «Нужен ещё ответ»";
    } else if (c.type === "report" || c.type === "task_report") {
      if (reporter && reporter.false_reports >= 2 && signals.length === 0) { s = "false_report"; why = "На стороне пожаловавшегося уже " + reporter.false_reports + " ложных жалоб, сигналов Купола в чате нет"; }
      else if (signals.some((x) => x.severity === "high" || x.severity === "critical")) { s = prior ? "hide_profile" : "restrict_pair"; why = "Жалоба подтверждается сигналами Купола в переписке"; }
      else if (prior) { s = "restrict_pair"; why = "Повтор после прошлых мер"; }
      else if (signals.length === 0) { s = "close"; why = "Сигналов Купола нет — проверь переписку; если жалоба не подтверждается, закрой"; }
    } else if(c.type==="intervention"){
      s="close";why="Проверь переписку и авторство сообщений. Без подтверждения нарушения закрой дело без санкций.";
    } else if (c.type === "kupol") { s = prior ? "restrict_pair" : "warn"; why = prior ? "Повтор после прошлых мер" : "Первое срабатывание Купола у этого взрослого"; }
    this.run("UPDATE cases SET suggestion=?1, suggestion_why=?2 WHERE id=?3 AND (suggestion IS NOT ?1 OR suggestion_why IS NOT ?2)", s, why, caseId);
  }

  caseBrief(c: any) {
    const name = (id: number | null) => (id ? this.one("SELECT name FROM users WHERE id=?", id)?.name : null);
    const qs = this.q("SELECT answered_at, declined FROM case_questions WHERE case_id=?", c.id);
    return { id: c.id, chatId: c.chat_id, dealId: c.deal_id, level: c.level, type: c.type, status: c.status, reason: c.reason, teen: name(c.teen_id), adult: name(c.adult_id), night: !!c.night, nightHours: !!c.night && nightHours(c.created_at), createdAt: c.created_at, suggestion: c.suggestion, suggestionLabel: DECISIONS[c.suggestion] || c.suggestion, decision: c.decision, decisionLabel: c.decision ? DECISIONS[c.decision] : null, decidedAt: c.decided_at, answers: qs.filter((x) => x.answered_at).length, asked: qs.length, frozen: c.chat_id ? !!this.one("SELECT frozen FROM chats WHERE id=?", c.chat_id)?.frozen : false };
  }
  caseDeal(c: any) {
    const select = "SELECT d.*, t.title,t.delivery_format FROM deals d JOIN tasks t ON t.id=d.task_id WHERE ";
    if (c.deal_id) return this.one(select + "d.id=?", c.deal_id);
    // A chat may have been flagged before the offer was accepted.
    if (c.chat_id && c.status === "open") return this.one(select + "d.chat_id=? AND d.stage IN ('held','delivered','dispute') ORDER BY d.id DESC LIMIT 1", c.chat_id);
    return null;
  }
  staffCase(c:any,me:any){
    const data=this.caseFull(c);
    if(this.modRole(me)!=="support") return data;
    // Primary review can use the reported messages, without the linked contract.
    return {...data,deal:null,dealResults:[],dealFiles:[],dealVersions:[],dealOffers:[],dealPhotos:[],
      partyEvidence:[],evidenceFiles:[],splitInfo:null,appeal:null};
  }

  caseFull(c: any) {
    const u = (id: number | null) => (id ? this.one("SELECT * FROM users WHERE id=?", id) : null);
    const teen = u(c.teen_id); const adult = u(c.adult_id);
    const signal = c.chat_id ? this.one("SELECT * FROM signals WHERE case_id=? ORDER BY id DESC LIMIT 1", c.id) : null;
    const msgs = c.chat_id ? this.q("SELECT * FROM messages WHERE chat_id=? AND locked=1 ORDER BY id", c.chat_id).map((m) => ({ id: m.id, from: m.sender_id === 0 ? "Система" : m.sender_id === c.teen_id ? "Подросток" : "Заказчик", kind: m.kind, fileId: m.kind === "image" ? +m.body : null, text: m.kind === "image" ? "Фото" : m.body, held: !!m.held, flagged: !!m.rules, rules: m.rules, at: m.created_at, deleted: !!m.deleted })) : [];
    const deal = this.caseDeal(c);
    const task = c.task_id ? this.one("SELECT * FROM tasks WHERE id=?", c.task_id) : c.chat_id ? this.one("SELECT t.* FROM tasks t JOIN chats ch ON ch.task_id=t.id WHERE ch.id=?", c.chat_id) : null;
    const pastCases=(id:number|null)=>id?this.q(`SELECT c.id,c.type,c.decision,a.status AS appeal,a.outcome,a.reduce_to
      FROM cases c LEFT JOIN appeals a ON a.case_id=c.id WHERE (c.adult_id=? OR c.teen_id=?) AND c.id<>?
      AND c.type<>'selfharm' ORDER BY c.id DESC LIMIT 10`,id,id,c.id).map(x=>({
        id:x.id,type:x.type,decision:x.outcome==="lift"?"Мера снята":x.appeal==="open"?"На пересмотре":
          x.decision?DECISIONS[x.reduce_to||x.decision]:"открыто"
      })):[];
    const qs = this.q("SELECT * FROM case_questions WHERE case_id=? ORDER BY id", c.id).map((x) => ({ id: x.id, side: x.side, gentle: !!x.gentle, items: QSETS[x.qset].map((i) => i.q), answers: x.answers ? JSON.parse(x.answers) : null, ownWords: x.own_words, declined: !!x.declined, askedAt: x.asked_at, dueAt: x.due_at, answeredAt: x.answered_at }));
    const reporter = c.reporter_id ? this.one("SELECT role, false_reports, reports_made FROM users WHERE id=?", c.reporter_id) : null;
    const signals = c.chat_id ? this.q("SELECT severity, rules, created_at FROM signals WHERE case_id=? ORDER BY id", c.id) : [];
    const what = (c.type === "dispute" ? "Спор по сделке" : c.type === "no_response" ? "Заказчик не отвечает после сдачи" : c.type === "report" ? "Жалоба в чате" : c.type === "task_report" ? "Жалоба на задачу" : c.type === "spam" ? "Массовая рассылка" : c.type === "hold_ban" ? "Заказчик заблокирован, деньги на удержании" : c.type === "hold_ban_teen" ? "Исполнитель заблокирован, деньги на удержании" : c.type === "avatar" ? "Новое фото профиля" : c.type === "manual" ? "Дело по аккаунту (открыл модератор)" : c.type === "image" ? "Фото в чате до оплаты" : c.type === "selfharm" ? "Подростку может быть плохо" : c.type === "support" ? "Обращение в поддержку" : "Сигнал Купола") + (task ? " · «" + task.title + "»" : "");
    return {
      ...this.caseBrief(c),quarantineUntil:c.quarantine_until,what:c.type==="quiet"?"Тихая проверка":c.type==="repeat"?"Проверка регистрации":c.type==="intervention"?"Проверка модератором":what,
      review:c.type==="quiet"?JSON.parse(c.review_snapshot||"[]"):undefined,
      patternCount:c.adult_id?this.patternCount(c.adult_id):0,
      suggestionWhy: c.suggestion_why, decisionReason: c.decision_reason,
      teenInfo: teen ? { name: teen.name, role: teen.role, age: teen.age_band, status: teen.status } : null,
      adultInfo: adult ? { name: adult.name, role: adult.role, status: adult.status } : null,
      evidenceFiles: this.q("SELECT e.id, e.text, e.file_id, e.created_at FROM case_evidence e WHERE e.case_id=? ORDER BY e.id", c.id).map((e) => ({ id: e.id, text: e.text, fileId: e.file_id ?? null, at: e.created_at })),
      parentSnapshot:false, teenHasParent: c.chat_id && c.teen_id && c.type!=="selfharm" ? !!this.one("SELECT 1 AS x FROM parent_links WHERE teen_id=?", c.teen_id) : false,
      parentShared: !!this.one("SELECT 1 FROM case_shares s JOIN parent_links p ON s.parent_id=p.parent_id WHERE s.case_id=? AND p.teen_id=? AND p.created_at<=s.created_at",c.id,c.teen_id),
      appeal: (() => { const a = this.one("SELECT * FROM appeals WHERE case_id=?", c.id); return a ? this.appealOut(a) : null; })(),
      dealResults: c.deal_id ? this.resultFiles(c.deal_id) : [],
      dealFiles: c.deal_id ? this.dealFilesList(c.deal_id) : [],
      dealVersions: c.deal_id ? this.q("SELECT v.*, u.name AS author FROM deal_versions v LEFT JOIN users u ON u.id=v.author_id WHERE v.deal_id=? ORDER BY v.id", c.deal_id).map((v: any) => ({ version: v.version, kind: v.kind, author: v.author || "", note: v.note, at: v.created_at })) : [],
      dealOffers: c.chat_id ? this.q("SELECT * FROM offers WHERE chat_id=? ORDER BY id", c.chat_id).map((o: any) => this.offerOut(o)) : [],
      partyEvidence: this.caseEvidenceOut(c),
      splitInfo: c.split_teen_amount != null ? { teenAmount: c.split_teen_amount, customerRefund: c.split_customer_refund, fee: c.split_fee } : null,
      dealPhotos: c.deal_id ? this.q("SELECT id FROM files WHERE kind='deal' AND ref_id=? ORDER BY id", c.deal_id).map((f) => f.id) : [],
      reporterSide: reporter ? (c.reporter_id === c.teen_id ? "подросток" : "заказчик") : null,
      reporterFalse: reporter?.false_reports ?? 0, reporterTotal: reporter?.reports_made ?? 0,
      firstSignal: signal ? { severity: signal.severity, rules: signal.rules, at: signal.created_at } : null,
      fileId: c.file_id ?? null, target: c.target || null, signals, messages: msgs, evidenceLocked: true,
      deal: deal ? { terms:JSON.parse(deal.terms_json || "null"), moneyHeld: hasHeldMoney(deal), id: deal.id, title: deal.title, amount: deal.amount, stage: deal.stage, doneText: deal.done_text, deliveryNote: deal.delivery_note, events: this.q("SELECT type, note, created_at FROM deal_events WHERE deal_id=? ORDER BY id", deal.id) } : null,
      questions: qs, pastTeen: pastCases(c.teen_id), pastAdult: pastCases(c.adult_id),
      log: this.q("SELECT l.*, u.name AS actor, u.role AS arole FROM case_log l LEFT JOIN users u ON u.id=l.actor_id WHERE case_id=? ORDER BY l.id", c.id).map((l) => ({ actor: l.actor || "Система", actorRole: l.arole || null, action: l.action, detail: l.detail, at: l.created_at })),
    };
  }

  isParty(c: any, me: any): boolean {
    // Повторная жалоба попадает в журнал уже открытого дела.
    return c.adult_id === me.id || c.teen_id === me.id || c.reporter_id === me.id ||
      !!this.one("SELECT 1 FROM case_log WHERE case_id=? AND actor_id=? AND action='signal'", c.id, me.id);
  }
  async decide(me: any, id: number, b: any) {
    const c = this.one("SELECT * FROM cases WHERE id=?", id); if (!c) throw new HttpError(404, "Дело не найдено");
    if (this.modRole(me)==="support") {
      const decision=b.action==="approve" ? c.suggestion : String(b.decision || "");
      const primary=["report","task_report","support","quiet"].includes(c.type);
      const allowed=b.action==="more" || c.type==="quiet" || ["close","warn","false_report"].includes(decision);
      if (!primary || !allowed || b.money!==undefined || hasHeldMoney(this.caseDeal(c)))
        throw new HttpError(403,"Нужен арбитр");
    }
    if (this.isParty(c, me)) throw new HttpError(403, "Нельзя разбирать дело, где ты сторона");
    if (c.status !== "open") throw bad("Дело уже решено");
    const reason = String(b.reason || "").trim();
    if (reason.length < 3) throw bad("Причина обязательна");
    const now = Date.now();
    if(c.type==="quiet"){
      if(!["approve","escalate"].includes(b.action))throw bad("Ответь автору или останови чат");
      const escalate=b.action==="escalate";
      this.tx(()=>{
        const chat=this.one("SELECT * FROM chats WHERE id=?",c.review_chat);
        if(escalate && !chat)throw bad("Чат уже недоступен.");
        this.run("UPDATE cases SET status='decided',decision='close',decision_reason=?,decided_by=?,decided_at=?,updated_at=? WHERE id=?",reason,me.id,now,now,id);
        if(escalate){
          const next=this.openCase({chat,level:"high",type:"intervention",reason:"Модератор остановил чат для проверки",freeze:true});
          this.caseLog(id,me.id,"escalated","Открыто дело № "+next);
        }
        this.caseLog(id,me.id,"answered",reason);
        this.notify(c.reporter_id,"Ответ по обращению № "+id+". "+reason);
      });
      return {ok:true,case:this.staffCase(this.one("SELECT * FROM cases WHERE id=?",id),me)};
    }
    if(c.type==="repeat" && b.action!=="approve" && (!["ban","hide_profile","warn","close"].includes(b.decision) || b.action!=="change" || b.decision!=="close" && reason.length<20))
      throw bad("Для меры укажи независимое подтверждение нарушения, минимум 20 символов.");
    if (b.money !== undefined && (c.type === "avatar" || b.action === "more")) throw bad("Для этого действия не выбирай выплату");
    if (c.type === "avatar") {
      const dec = b.action === "approve" ? c.suggestion : String(b.decision || "");
      if (b.action === "more" || !["avatar_ok", "avatar_no"].includes(dec)) throw bad("Для фото профиля: одобрить или отклонить");
      const owner = c.teen_id || c.adult_id;
      this.tx(() => {
        this.run("UPDATE cases SET status='decided', decision=?, decision_reason=?, decided_by=?, decided_at=?, updated_at=? WHERE id=?", dec, reason, me.id, now, now, id);
        this.caseLog(id, me.id, b.action === "approve" ? "approved" : "changed", DECISIONS[dec] + ". Причина: " + reason);
        if (dec === "avatar_ok") { this.run("UPDATE files SET astatus='approved' WHERE id=?", c.file_id); this.notify(owner, "Фото профиля одобрено. Теперь его видят другие"); }
        else { this.run("DELETE FROM file_chunks WHERE file_id=?", c.file_id); this.run("DELETE FROM files WHERE id=?", c.file_id); this.run("UPDATE users SET avatar_id=NULL WHERE id=? AND avatar_id=?", owner, c.file_id); this.notify(owner, "Фото профиля не прошло проверку: " + reason + ". Загрузи другое — без лиц других людей, контактов и QR-кодов"); }
      });
      return { ok: true, case: this.staffCase(this.one("SELECT * FROM cases WHERE id=?", id),me) };
    }
    if(c.type==="selfharm" && !c.chat_id && (b.action==="more" || (b.action!=="approve" && b.decision!=="close")))
      throw bad("Обращение за помощью можно только закрыть после проверки.");
    if (b.action === "more") {
      const side = b.side === "teen" ? "teen" : "adult"; if (c.type === "hold_ban" && side === "adult") throw bad("Заказчик заблокирован, ему вопросы не задаём"); if (c.type === "hold_ban_teen" && side === "teen") throw bad("Исполнитель заблокирован, ему вопросы не задаём"); const uid = side === "teen" ? c.teen_id : c.adult_id;
      if (!uid) throw bad("Этой стороны в деле нет");
      if (c.level === "critical" && side === "adult") throw bad("В критическом деле заказчика о сути не спрашиваем");
      const qset = c.type === "dispute" || c.type === "no_response" || c.type === "hold_ban" || c.type === "hold_ban_teen" ? "dispute" : c.level === "critical" ? "gentle" : side === "teen" && c.reporter_id && c.reporter_id === c.adult_id ? "neutral" : "talk";
      this.tx(() => { this.run("INSERT INTO case_questions(case_id,user_id,side,qset,gentle,asked_at,due_at) VALUES(?,?,?,?,?,?,?)", id, uid, side, qset, qset === "gentle" ? 1 : 0, now, now + DAY); this.caseLog(id, me.id, "more_info", "Нужен ещё ответ от стороны «" + (side === "teen" ? "подросток" : "заказчик") + "». Причина: " + reason); this.notify(uid, "Модератору нужен ещё один ответ по проверке", "questions"); });
      return { ok: true, case: this.staffCase(this.one("SELECT * FROM cases WHERE id=?", id),me) };
    }
    const decision = b.action === "approve" ? c.suggestion : String(b.decision || "");
    if (!Object.hasOwn(DECISIONS, decision) || decision.startsWith("avatar_")) throw bad("Выбери решение");
    const tgtTeen = (b.target === "teen" || !c.adult_id) && !!c.teen_id && decision!=="close";
    if (tgtTeen && !["warn", "hide_profile", "ban"].includes(decision)) throw bad("К подростку можно применить только предупреждение, скрытие профиля или бан");
    if (!tgtTeen && ["ban", "hide_profile", "warn"].includes(decision) && !c.adult_id) throw bad("В деле нет заказчика: мера применяется к подростку");
    const sid = tgtTeen ? c.teen_id : c.adult_id;
    if ((c.type === "hold_ban" || c.type === "hold_ban_teen" || c.type === "no_response") && !FINANCIAL_DECISIONS.includes(decision)) throw bad("В этом деле решается только судьба денег: выплата исполнителю, пропорциональное разделение или возврат заказчику");
    const appeal = c.type === "hold_ban" || c.type === "hold_ban_teen" ? "" : " Можно обжаловать один раз.";
    let refund: ReturnType<XorusDB["reserveRefund"]>;
    const direct = FINANCIAL_DECISIONS.includes(decision);
    this.tx(() => {
      const d = this.caseDeal(c);
      const held = hasHeldMoney(d);
      if (direct && !held) throw bad("По сделке нет денег на удержании");
      if (b.money !== undefined && (direct || !held)) throw bad("Для этого решения не выбирай отдельную выплату");
      const settlement = direct ? decision : b.money === "teen" ? "pay_teen" : b.money === "customer" ? "refund" : b.money === "split" ? "split" : b.money === "split_custom" ? "split_custom" : null;
      if (held && !settlement) throw bad("Выбери, куда пойдут деньги: исполнителю, пополам, по пропорции или вернуть заказчику");
      if (held && !c.deal_id) this.run("UPDATE cases SET deal_id=? WHERE id=?", d.id, id);
      this.run("UPDATE cases SET status='decided', decision=?, decision_reason=?, decided_by=?, decided_at=?, updated_at=?, target=? WHERE id=?", decision, reason, me.id, now, now, tgtTeen ? "teen" : null, id);
      this.caseLog(id, me.id, b.action === "approve" ? "approved" : "changed", (b.action === "approve" ? "Утверждено: " : "Решение изменено на: ") + DECISIONS[decision] + (tgtTeen ? " (к подростку)" : "") + ". Причина: " + reason);
      const chat = c.chat_id ? this.one("SELECT * FROM chats WHERE id=?", c.chat_id) : null;
      const unfreeze = () => { if (chat?.frozen) { this.run("UPDATE chats SET frozen=0 WHERE id=?", chat.id); this.sys(chat.id, "Проверка завершена. Чат снова открыт."); this.caseLog(id, me.id, "unfrozen", "Заморозку снял человек с записью"); } };
      const restore = () => { if (c.adult_id) this.run("UPDATE users SET status='active' WHERE id=? AND status='review' AND NOT EXISTS(SELECT 1 FROM cases WHERE adult_id=? AND level='critical' AND status='open' AND type<>'selfharm' AND reporter_id IS NOT ?)", c.adult_id,c.adult_id,c.adult_id); };
      // Settle first so account sanctions only open holds for other deals.
      if (settlement) {
        const claimDealStage = (targetStage: string) => {
          this.sql.exec("UPDATE deals SET stage=?, updated_at=? WHERE id=? AND stage IN ('held','delivered','dispute')", targetStage, now, d.id);
          if (!this.one("SELECT changes() AS n").n) throw new HttpError(409, "Средства по сделке уже распределены");
        };
        if (settlement === "pay_teen") { claimDealStage("paid"); const x = this.escrow.release(d); this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "paid", "Решение модератора: выплачено " + x.payout + " ₽", now); }
        if (settlement === "refund") { claimDealStage("refunded"); const s=d.amount+d.fee; refund=this.reserveRefund(d,s); this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "refunded", "Решение модератора: возврат " + s + " ₽", now); }
        if (settlement === "split") { claimDealStage("split"); const x = this.escrow.release(d, 0.5); const s=d.amount+d.fee-x.payout-x.fee; refund=this.reserveRefund(d,s); this.run("UPDATE cases SET split_teen_amount=?, split_customer_refund=?, split_fee=? WHERE id=?", x.payout, s, x.fee, id); this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "split", "Решение модератора: исполнителю " + x.payout + " ₽, возврат " + s + " ₽", now); }
        if (settlement === "split_custom") {
          if (reason.length < 10) throw bad("Для произвольного разделения напиши подробное обоснование (минимум 10 символов)");
          let sp;
          try { sp = computeSplit(d, { teenPercent: b.teenPercent != null ? Number(b.teenPercent) : undefined, teenAmount: b.teenAmount != null ? Number(b.teenAmount) : undefined }); }
          catch (e: any) { throw bad(String(e?.message || "Проверь пропорцию разделения")); }
          const nextStage = sp.teenPayout === 0 ? "refunded" : sp.teenPayout === d.amount ? "paid" : "split";
          claimDealStage(nextStage);
          if (sp.teenPayout > 0 || sp.fee > 0) this.escrow.releaseExact(d, sp.teenPayout, sp.fee);
          if (sp.customerRefund > 0) refund=this.reserveRefund(d,sp.customerRefund);
          this.run("UPDATE cases SET split_teen_amount=?, split_customer_refund=?, split_fee=? WHERE id=?", sp.teenPayout, sp.customerRefund, sp.fee, id);
          this.run("INSERT INTO deal_events(deal_id,actor_id,type,note,created_at) VALUES(?,?,?,?,?)", d.id, me.id, "split", "Пропорциональное решение (" + sp.teenPercent + "%/" + (100 - sp.teenPercent) + "%): исполнителю " + sp.teenPayout + " ₽, возврат заказчику " + sp.customerRefund + " ₽, комиссия " + sp.fee + " ₽", now);
        }
        const result = "По сделке принято решение: " + DECISIONS[settlement] + ".";
        this.sys(d.chat_id, result + appeal);
        if (!direct) {
          this.caseLog(id, me.id, "settlement", result);
          for (const uid of [d.teen_id, d.customer_id]) this.notify(uid, result, "deal:" + d.id);
        } else if (c.type !== "hold_ban") unfreeze();
      }
      if (decision === "close" || decision === "warn" || decision === "false_report") { unfreeze(); restore(); }
      if (decision === "warn" && sid) { this.run("UPDATE users SET warnings=warnings+1 WHERE id=?", sid); this.notify(sid, "Предупреждение: соблюдай правила XORUS. Повтор — ограничение аккаунта."); }
      if (decision === "false_report" && c.reporter_id) this.run("UPDATE users SET false_reports=false_reports+1 WHERE id=?", c.reporter_id);
      if (decision === "restrict_pair" && chat) { this.run("UPDATE chats SET frozen=1, restricted=1 WHERE id=?", chat.id); restore(); }
      if ((decision === "hide_profile" || decision === "police") && c.adult_id && !tgtTeen) { this.run("UPDATE users SET status='hidden' WHERE id=?", c.adult_id); this.run("UPDATE tasks SET status='hidden' WHERE customer_id=? AND status='open'", c.adult_id); this.run("UPDATE chats SET frozen=1 WHERE customer_id=? AND frozen IS NOT 1", c.adult_id); }
      if (["ban", "hide_profile", "police"].includes(decision) && c.adult_id && !tgtTeen) this.holdDealsOfBanned(c.adult_id, id, me);
      if (tgtTeen && ["ban", "hide_profile"].includes(decision)) this.sanctionTeen(c, decision, id, me);
      if (decision === "police") this.caseLog(id, me.id, "escalation", "Эскалация по плану действий: полиция и родители (вручную, вне системы)");
      if (decision === "ban" && c.adult_id && !tgtTeen) { this.run("UPDATE users SET status='banned' WHERE id=?", c.adult_id); this.run("DELETE FROM sessions WHERE user_id=?", c.adult_id); this.live.close(c.adult_id); this.run("UPDATE tasks SET status='hidden' WHERE customer_id=? AND status IS NOT 'hidden'", c.adult_id); this.run("UPDATE chats SET frozen=1 WHERE customer_id=? AND frozen IS NOT 1", c.adult_id); }
      this.run("UPDATE messages SET locked=0 WHERE locked IS NOT 0 AND chat_id=? AND ? NOT IN ('restrict_pair','hide_profile','ban','police')", c.chat_id, decision);
      if (c.reporter_id) this.notify(c.reporter_id, c.type === "support" ? "Ответ поддержки по обращению № " + c.id + ": " + reason : c.type === "dispute" ? "Спор разобран: " + DECISIONS[decision] + "." : "Мы проверили твою жалобу. Проверка завершена — спасибо за сигнал.");
      const other = [c.teen_id, c.adult_id].filter((x) => x && x !== c.reporter_id);
      for (const o of other) if (decision !== "ban" && decision !== "hide_profile" && decision !== "police") this.notify(o, "По проверке принято решение: " + DECISIONS[decision] + "." + appeal, c.deal_id ? "deal:" + c.deal_id : "");
    });
    await refund?.();
    return { ok: true, case: this.staffCase(this.one("SELECT * FROM cases WHERE id=?", id),me) };
  }
}
