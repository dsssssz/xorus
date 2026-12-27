// Структурированный кольцевой журнал мониторинга и санитайзер (без утечки секретов и ПДн).

export type OpsLevel = "info" | "warn" | "error" | "critical";
export type OpsCategory = "api_error" | "backup" | "finance" | "payments" | "ai" | "security" | "system";

export interface OpsEventInput {
  level: OpsLevel;
  category: OpsCategory;
  event: string;
  message: string;
  meta?: Record<string, unknown>;
  path?: string;
}

export interface OpsEventRow {
  id: number;
  level: OpsLevel;
  category: OpsCategory;
  event: string;
  message: string;
  meta_json: string;
  path: string;
  created_at: number;
}

export interface OpsDbLike {
  one(sql: string, ...args: unknown[]): any;
  q(sql: string, ...args: unknown[]): any[];
  run(sql: string, ...args: unknown[]): number;
}

const SENSITIVE_KEY_RE = /(pass(word|wd)?|secret|token|api[_-]?key|nvidia|resend|auth|cookie|session|otp|pin|code|pw_hash|pw_salt|private[_-]?key|phone|email|mail)/i;

export function sanitizeForLog(input: unknown, maxLen = 500): string {
  let s = String(input ?? "");
  // 1. Authorization / Bearer / known API key prefixes
  s = s.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, "Bearer [REDACTED]");
  s = s.replace(/\b(?:nvapi-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{8,}|re_[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_-]{8,})\b/g, "[REDACTED_KEY]");
  // 2. Key=value or JSON "key":"value" for sensitive fields
  s = s.replace(
    /("(?:password|passwd|secret|token|api_key|apiKey|nvidia_api_key|NVIDIA_API_KEY|resend_api_key|code|otp|pin|authorization|cookie|pw_hash|pw_salt)"\s*:\s*)"[^"]*"/gi,
    '$1"[REDACTED]"'
  );
  s = s.replace(
    /\b(password|passwd|secret|token|api_key|apikey|nvidia_api_key|resend_api_key|x-admin-key|authorization|code|otp)\s*[:=]\s*[^\s,;}"'&]+/gi,
    "$1=[REDACTED]"
  );
  // 3. 6-digit verification / MFA codes in Russian or English context
  s = s.replace(/((?:код|code|otp|pin)[^\d]{0,12})\b\d{6}\b/gi, "$1[CODE]");
  // 4. Email addresses
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]");
  // 5. Phone numbers (+7..., 8 (9xx)..., +375..., etc.)
  s = s.replace(/(?:\+\d{1,3}|\b8)[\s().-]*\d{3}[\s().-]*\d{3}[\s().-]*\d{2}[\s().-]*\d{2}\b/g, "[PHONE]");
  // 6. Long hex or base64url tokens (>= 24 chars)
  s = s.replace(/\b[0-9a-f]{24,}\b/gi, "[TOKEN]");
  s = s.replace(/\b[A-Za-z0-9_-]{36,}\b/g, (m) => (/[0-9]/.test(m) && /[a-zA-Z]/.test(m) ? "[TOKEN]" : m));
  // 7. Strip control chars and truncate
  s = s.replace(/[\r\n\t]+/g, " ").trim();
  return s.length > maxLen ? s.slice(0, maxLen) + "…" : s;
}

export function sanitizeMeta(meta: unknown, depth = 0): Record<string, unknown> {
  if (!meta || typeof meta !== "object" || Array.isArray(meta) || depth > 3) return {};
  const out: Record<string, unknown> = {};
  let keys = 0;
  for (const [k, v] of Object.entries(meta as Record<string, unknown>)) {
    if (keys++ >= 24) break;
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (v === null || typeof v === "boolean" || typeof v === "number") {
      out[k] = v;
    } else if (typeof v === "string") {
      out[k] = sanitizeForLog(v, 180);
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 10).map((item) =>
        typeof item === "number" || typeof item === "boolean" ? item : sanitizeForLog(item, 80)
      );
    } else if (typeof v === "object") {
      out[k] = sanitizeMeta(v, depth + 1);
    }
  }
  return out;
}

const OPS_RING_CAP = 1000;

export function recordOpsEvent(db: OpsDbLike, input: OpsEventInput): void {
  try {
    const now = Date.now();
    const level: OpsLevel = ["info", "warn", "error", "critical"].includes(input.level) ? input.level : "info";
    const category: OpsCategory = ["api_error", "backup", "finance", "payments", "ai", "security", "system"].includes(input.category)
      ? input.category
      : "system";
    const event = sanitizeForLog(input.event, 80);
    const message = sanitizeForLog(input.message, 500);
    const path = sanitizeForLog(input.path || "", 120);
    const metaJson = JSON.stringify(sanitizeMeta(input.meta || {})).slice(0, 1500);
    db.run(
      "INSERT INTO ops_events(level,category,event,message,meta_json,path,created_at) VALUES(?,?,?,?,?,?,?)",
      level,
      category,
      event,
      message,
      metaJson,
      path,
      now
    );
    db.run("DELETE FROM ops_events WHERE id < (SELECT MAX(id) - ? FROM ops_events)", OPS_RING_CAP);
  } catch {
    // Monitoring must never break main request flow.
  }
}

export function getOpsHealthSummary(
  db: OpsDbLike,
  opts: {
    version: string;
    backupStatus: Record<string, unknown> | null;
    recentLimit?: number;
  }
) {
  const now = Date.now();
  const since24h = now - 86_400_000;
  const dbOk = !!db.one("SELECT 1 AS ok");

  const catRows = db.q(
    "SELECT category, COUNT(*) AS n FROM ops_events WHERE created_at>=? GROUP BY category",
    since24h
  );
  const countsByCategory: Record<OpsCategory, number> = {
    api_error: 0,
    backup: 0,
    finance: 0,
    payments: 0,
    ai: 0,
    security: 0,
    system: 0,
  };
  for (const row of catRows) {
    const c = String(row.category) as OpsCategory;
    if (c in countsByCategory) countsByCategory[c] = Number(row.n || 0);
  }

  const opsErrors24h = Number(
    db.one("SELECT COUNT(*) AS n FROM ops_events WHERE level IN ('error','critical') AND created_at>=?", since24h)?.n || 0
  );
  const errlog24h = Number(
    db.one("SELECT COUNT(*) AS n FROM errlog WHERE src='api' AND created_at>=?", since24h)?.n || 0
  );
  const financeAnomalies24h = Number(
    db.one("SELECT COUNT(*) AS n FROM ops_events WHERE category='finance' AND level IN ('warn','error','critical') AND created_at>=?", since24h)?.n || 0
  );
  const aiErrors24h = Number(
    db.one("SELECT COUNT(*) AS n FROM ops_events WHERE category='ai' AND level IN ('warn','error','critical') AND created_at>=?", since24h)?.n || 0
  );

  const limit = Math.max(1, Math.min(100, opts.recentLimit ?? 25));
  const recentRows = db.q("SELECT * FROM ops_events ORDER BY id DESC LIMIT ?", limit);
  const recentEvents = recentRows.map((r: any) => ({
    id: r.id,
    level: r.level,
    category: r.category,
    event: r.event,
    message: r.message,
    meta: (() => {
      try { return JSON.parse(r.meta_json || "{}"); } catch { return {}; }
    })(),
    path: r.path || "",
    createdAt: r.created_at,
  }));

  return {
    ok: dbOk,
    version: opts.version,
    now,
    errors24h: Math.max(opsErrors24h, errlog24h),
    opsErrors24h,
    errlog24h,
    financeAnomalies24h,
    aiErrors24h,
    backup: opts.backupStatus ?? null,
    countsByCategory,
    recentEvents,
  };
}
