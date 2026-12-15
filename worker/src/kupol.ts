// Купол L1. Сами списки фраз и пороги НЕ лежат в репозитории:
// они приходят из секрета Worker KUPOL_RULES (JSON). Здесь только движок.
export type Severity = "low" | "high" | "critical" | "selfharm";
export interface Rules {
  contact: string[]; link: string[]; offplatform: string[]; grooming: string[]; critical: string[]; selfharm: string[];
  spamTeens: number; lowEscalate: number; spamMinLen: number;
  task: { re: string; reason: string }[];
}
export interface Verdict { severity: Severity | null; rules: string[]; masked: string; }

const EMPTY: Rules = { contact: [], link: [], offplatform: [], grooming: [], critical: [], selfharm: [], spamTeens: 5, lowEscalate: 3, spamMinLen: 15, task: [] };
let cache: { raw: string; rules: Rules; re: Record<string, RegExp[]>; task: { re: RegExp; reason: string }[] } | null = null;

export function loadRules(raw: string | undefined) {
  const src = raw || "";
  if (cache && cache.raw === src) return cache;
  let rules = EMPTY;
  try { if (src) rules = { ...EMPTY, ...JSON.parse(src) }; } catch { rules = EMPTY; }
  const mk = (a: string[]) => a.map((s) => { try { return new RegExp(s, "giu"); } catch { return null; } }).filter(Boolean) as RegExp[];
  cache = {
    raw: src, rules,
    re: { contact: mk(rules.contact), link: mk(rules.link), offplatform: mk(rules.offplatform), grooming: mk(rules.grooming), critical: mk(rules.critical), selfharm: mk(rules.selfharm) },
    task: rules.task.map((t) => { try { return { re: new RegExp(t.re, "iu"), reason: t.reason }; } catch { return null; } }).filter(Boolean) as { re: RegExp; reason: string }[],
  };
  return cache;
}

const LAT: Record<string, string> = { a: "а", e: "е", o: "о", p: "р", c: "с", x: "х", y: "у", k: "к", m: "м", t: "т", b: "в", h: "н", "0": "о", "1": "и", "3": "з", "4": "ч", "6": "б" };
export function norm(s: string) {
  return s.toLowerCase().replace(/ё/g, "е").replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();
}
/** «т е л е г р а м», «t.e.l.e» и латиница вместо кириллицы — сжимаем для второй проверки */
export function squash(s: string) {
  return norm(s).replace(/[a-z01346]/g, (ch) => LAT[ch] ?? ch).replace(/[^a-zа-я0-9@]/g, "");
}
export function templateKey(s: string) { return norm(s).replace(/[0-9]/g, "#").replace(/[^a-zа-я#]/g, ""); }

function hit(list: RegExp[], ...texts: string[]) {
  for (const r of list) for (const t of texts) { r.lastIndex = 0; if (r.test(t)) return true; }
  return false;
}

export function check(text: string, raw: string | undefined): Verdict {
  const c = loadRules(raw);
  const n = norm(text); const q = squash(text);
  const rules: string[] = [];
  let severity: Severity | null = null;
  const bump = (s: Severity) => { const order = { low: 1, high: 2, critical: 3, selfharm: 3 } as const; if (!severity || order[s] > order[severity]) severity = s; };
  if (hit(c.re.selfharm, n, q)) { rules.push("selfharm"); bump("selfharm"); }
  if (hit(c.re.critical, n, q)) { rules.push("critical"); bump("critical"); }
  if (hit(c.re.grooming, n, q)) { rules.push("grooming"); bump("high"); }
  if (hit(c.re.offplatform, n, q)) { rules.push("offplatform"); bump("high"); }
  let masked = text;
  for (const r of [...c.re.contact, ...c.re.link]) { r.lastIndex = 0; masked = masked.replace(r, "•••"); }
  if (masked !== text) { rules.push("contact"); bump("low"); }
  else if (hit(c.re.contact, n.replace(/[\s\-().]/g, "")) || hit(c.re.link, n.replace(/\s/g, ""))) { rules.push("contact"); bump("low"); masked = "••• (часть сообщения скрыта)"; }
  return { severity, rules, masked };
}

export function checkTask(text: string, raw: string | undefined): string | null {
  const c = loadRules(raw);
  const n = norm(text);
  for (const t of c.task) if (t.re.test(n)) return t.reason;
  return null;
}
export function rulesInfo(raw: string | undefined) { const c = loadRules(raw); return c.rules; }
