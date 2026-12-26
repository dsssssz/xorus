// Stage 5: Radar (business CRM + protected client demo previews) & Sites (catalog + bookings -> unified XORUS deals)

export const RADAR_STAGES = ["saved", "working", "demo_sent", "meeting", "closed"] as const;
export type RadarStage = (typeof RADAR_STAGES)[number];

export const RADAR_SITE_STATUSES = [
  "Нет сайта",
  "Шаблон • Tilda",
  "Устаревший сайт",
  "Свой сайт",
] as const;

export const RADAR_THEMES: Record<string, { label: string; bg: string; surface: string; border: string }> = {
  white: { label: "Белый", bg: "#ffffff", surface: "#f8f9fb", border: "#e4e6ec" },
  porcelain: { label: "Фарфор", bg: "#fafafa", surface: "#f2f3f6", border: "#e2e4ea" },
  silver: { label: "Серебро", bg: "#f4f4f5", surface: "#ffffff", border: "#dcdfe6" },
};

export const RADAR_ACCENTS: Record<string, { label: string; color: string; text: string }> = {
  monochrome: { label: "Монохром", color: "#0a0a0c", text: "#ffffff" },
  titanium: { label: "Титан", color: "#29292b", text: "#ffffff" },
  steel: { label: "Сталь", color: "#3f434a", text: "#ffffff" },
  emerald: { label: "Изумруд", color: "#15803d", text: "#ffffff" },
};

export const RADAR_FORMATS: Record<string, { label: string; sectionTitle: string }> = {
  demo: { label: "Сайт-демо", sectionTitle: "Услуги и ориентиры" },
  proposal: { label: "КП", sectionTitle: "Коммерческое предложение" },
  presentation: { label: "Презентация", sectionTitle: "Ключевые направления" },
};

export const SITE_NICHES = [
  "Авто и детейлинг",
  "Бьюти и барбершопы",
  "Общепит",
  "Медицина",
  "E-commerce",
  "Образование",
  "Киберспорт и сервисы",
  "Другое",
] as const;

export const SITE_COVERS = [
  "detailing",
  "accessories",
  "barber",
  "dental",
  "gaming",
  "coffee",
  "auto",
  "school",
  "interior",
] as const;

export const PREVIEW_SEC_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function randomPreviewToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function cleanText(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/[\u0000-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .trim()
    .slice(0, max);
}

export function sanitizeHttpUrl(v: unknown, max = 200): { ok: true; url: string } | { ok: false; error: string } {
  const raw = cleanText(v, max);
  if (!raw) return { ok: true, url: "" };
  if (/^[\/\\]/.test(raw) || /\\/.test(raw)) return { ok: false, error: "Укажи корректную ссылку с http:// или https://" };
  if (/^(?:javascript|data|vbscript|file|blob):/i.test(raw)) return { ok: false, error: "Недопустимая схема ссылки" };
  const withScheme = /^https?:\/\//i.test(raw) ? raw : (raw.includes("://") ? raw : "https://" + raw);
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "Разрешены только http:// и https:// ссылки" };
    if (u.username || u.password) return { ok: false, error: "Ссылка не должна содержать логин и пароль" };
    if (!u.hostname || !u.hostname.includes(".")) return { ok: false, error: "Укажи корректный домен сайта" };
    return { ok: true, url: u.toString().slice(0, max) };
  } catch {
    return { ok: false, error: "Укажи корректную ссылку с http:// или https://" };
  }
}

export function parseIssues(v: unknown): string[] {
  const raw = Array.isArray(v)
    ? v.map((x) => cleanText(x, 80))
    : typeof v === "string"
      ? v.split(/[,;\n]/).map((x) => cleanText(x, 80))
      : [];
  const out: string[] = [];
  for (const item of raw) {
    if (item && !out.includes(item) && out.length < 8) out.push(item);
  }
  return out;
}

export interface RadarServiceItem {
  service: string;
  price: number;
}

export function parseServices(v: unknown): RadarServiceItem[] {
  if (!Array.isArray(v)) return [];
  const out: RadarServiceItem[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object") continue;
    const service = cleanText((item as any).service, 80);
    const rawPrice = Number((item as any).price);
    if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 50_000_000) continue;
    const price = Math.round(rawPrice);
    if (service && out.length < 10) {
      out.push({ service, price });
    }
  }
  return out;
}

export function safeJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function escHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRub(n: number): string {
  return Math.round(n).toLocaleString("ru-RU").replace(/\u00a0/g, " ") + " ₽";
}

function formatDateRu(ts: number): string {
  try {
    return new Date(ts).toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Moscow",
    }) + " МСК";
  } catch {
    return new Date(ts).toISOString();
  }
}

export interface PublicRadarPreviewData {
  companyName: string;
  city: string;
  address: string;
  niche: string;
  siteStatus: string;
  hours: string;
  issues: string[];
  services: RadarServiceItem[];
  theme: string;
  accent: string;
  format: string;
  headline: string;
  expiresAt: number;
}

export function renderRadarPreviewPage(data: PublicRadarPreviewData): Response {
  const theme = RADAR_THEMES[data.theme] ?? RADAR_THEMES.white;
  const accent = RADAR_ACCENTS[data.accent] ?? RADAR_ACCENTS.monochrome;
  const format = RADAR_FORMATS[data.format] ?? RADAR_FORMATS.demo;
  const headline = data.headline || ("Обновлённый сайт для «" + data.companyName + "»");
  const initials = data.companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "X";

  const servicesHtml = data.services.length
    ? data.services
        .map(
          (s) =>
            `<div class="svc"><span>${escHtml(s.service)}</span><strong>${s.price > 0 ? escHtml(formatRub(s.price)) : "По запросу"}</strong></div>`
        )
        .join("")
    : `<div class="svc"><span>Основной пакет услуг</span><strong>По запросу</strong></div>
       <div class="svc"><span>Онлайн-запись и расчёт стоимости</span><strong>Включено в концепт</strong></div>`;

  const issuesHtml = data.issues.length
    ? `<section class="card"><h3>Что улучшит новый сайт</h3><div class="chips">${data.issues
        .map((i) => `<span class="chip">${escHtml(i)}</span>`)
        .join("")}</div></section>`
    : "";

  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>${escHtml(data.companyName)} — Safe-View демо · XORUS</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;background:${theme.bg};color:#0a0a0c;line-height:1.5;-webkit-font-smoothing:antialiased}
  .topbar{border-bottom:1px solid ${theme.border};background:#fff;padding:12px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .brand{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:.04em;font-size:14px}
  .mark{width:26px;height:26px;border-radius:7px;background:#0a0a0c;color:#fff;display:inline-grid;place-items:center;font-weight:900;font-size:14px}
  .badge{font-size:12px;font-weight:600;padding:5px 10px;border-radius:999px;background:#f4f4f5;color:#27272a;border:1px solid #e4e4e7}
  .wrap{max-width:780px;margin:24px auto 40px;padding:0 16px}
  .hero{background:${theme.surface};border:1px solid ${theme.border};border-radius:20px;padding:28px 24px;box-shadow:0 10px 30px rgba(10,10,12,.04)}
  .meta{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;align-items:center}
  .avatar{width:40px;height:40px;border-radius:12px;background:${accent.color};color:${accent.text};display:inline-grid;place-items:center;font-weight:800;font-size:15px}
  .pill{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:#fff;border:1px solid ${theme.border};color:#3f3f46}
  h1{margin:0 0 10px;font-size:clamp(22px,4vw,30px);line-height:1.18;letter-spacing:-.02em}
  .sub{margin:0 0 18px;color:#52525b;font-size:15px}
  .cta-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
  .cta{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border-radius:12px;background:${accent.color};color:${accent.text};font-weight:700;font-size:14px;border:0;opacity:.92}
  .cta-note{font-size:12px;color:#71717a}
  .card{margin-top:16px;background:#fff;border:1px solid ${theme.border};border-radius:18px;padding:20px}
  h3{margin:0 0 12px;font-size:15px;letter-spacing:-.01em}
  .svc{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid #f1f2f5;font-size:14px}
  .svc:last-child{border-bottom:0;padding-bottom:0}
  .chips{display:flex;flex-wrap:wrap;gap:8px}
  .chip{font-size:13px;padding:6px 11px;border-radius:10px;background:#f4f4f5;color:#18181b;border:1px solid #e4e4e7}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:16px}
  .ph{background:#fff;border:1px dashed #d4d4d8;border-radius:14px;padding:14px;color:#52525b;font-size:13px}
  .ph strong{display:block;color:#18181b;margin-bottom:4px}
  .strip{margin-top:18px;padding:12px 16px;border-radius:14px;background:#f4f4f5;border:1px solid #e4e4e7;font-size:12px;color:#52525b;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand"><span class="mark">X</span><span>XORUS · ${escHtml(format.label)}</span></div>
    <span class="badge">Safe-View демо · защищённое превью</span>
  </header>
  <main class="wrap">
    <section class="hero">
      <div class="meta">
        <span class="avatar">${escHtml(initials)}</span>
        <span class="pill">${escHtml(data.niche)}</span>
        <span class="pill">${escHtml(data.city)}</span>
        ${data.hours ? `<span class="pill">${escHtml(data.hours)}</span>` : ""}
      </div>
      <h1>${escHtml(headline)}</h1>
      <p class="sub">${escHtml(data.companyName)}${data.address ? " · " + escHtml(data.address) : ""}</p>
      <div class="cta-row">
        <span class="cta">Записаться онлайн</span>
        <span class="cta-note">Интерактивная форма отключена в режиме Safe-View</span>
      </div>
    </section>

    <section class="card">
      <h3>${escHtml(format.sectionTitle)}</h3>
      ${servicesHtml}
    </section>

    ${issuesHtml}

    <div class="grid">
      <div class="ph"><strong>Отзывы клиентов</strong>Блок реальных отзывов после запуска сайта</div>
      <div class="ph"><strong>Фото работ и команда</strong>Галерея без тяжёлых шаблонных скриптов</div>
      <div class="ph"><strong>Карта и маршрут</strong>Быстрое открытие в навигаторе</div>
    </div>

    <div class="strip">
      <span>Safe-View демо · внутренние заметки, контакты, формы и оплата скрыты</span>
      <span>Действует до ${escHtml(formatDateRu(data.expiresAt))}</span>
    </div>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...PREVIEW_SEC_HEADERS,
    },
  });
}

export function renderInvalidPreviewPage(status: 404 | 410, reason: string): Response {
  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>Ссылка недействительна — XORUS</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;background:#f8f9fb;color:#0a0a0c}
  .box{max-width:440px;width:100%;background:#fff;border:1px solid #e4e6ec;border-radius:20px;padding:28px 24px;text-align:center;box-shadow:0 12px 32px rgba(10,10,12,.05)}
  .mark{width:40px;height:40px;margin:0 auto 14px;border-radius:11px;background:#0a0a0c;color:#fff;display:grid;place-items:center;font-weight:900;font-size:18px}
  h1{margin:0 0 8px;font-size:21px;letter-spacing:-.02em}
  p{margin:0;color:#52525b;font-size:14px;line-height:1.5}
</style>
</head>
<body>
  <main class="box">
    <div class="mark">X</div>
    <h1>Ссылка недействительна</h1>
    <p>${escHtml(reason)}</p>
  </main>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...PREVIEW_SEC_HEADERS,
    },
  });
}
