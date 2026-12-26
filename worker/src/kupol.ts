import {contactWarning,riskWarning} from "../../shared/listing";
// Купол L1. Сами списки фраз и пороги НЕ лежат в репозитории:
// они приходят из Cloudflare KV (kupol-rules). Здесь только движок.
export type Severity = "low" | "high" | "critical" | "selfharm";
export interface Rules {
  contact: string[]; link: string[]; offplatform: string[]; grooming: string[]; critical: string[]; selfharm: string[];
  spamTeens: number; lowEscalate: number; spamMinLen: number;
  task: { re: string; reason: string }[];
}
export interface Verdict { severity: Severity | null; rules: string[]; masked: string; }

const EMPTY: Rules = { contact: [], link: [], offplatform: [], grooming: [], critical: [], selfharm: [], spamTeens: 5, lowEscalate: 3, spamMinLen: 15, task: [] };
const groups = ["contact","link","offplatform","grooming","critical","selfharm"] as const;
function compile(raw:string,rules:Rules) {
  const re:Record<string,RegExp[]>={};
  for(const key of groups) re[key]=rules[key].map(pattern=>new RegExp(pattern,"giu"));
  return {raw,rules,re,task:rules.task.map(t=>({re:new RegExp(t.re,"iu"),reason:t.reason}))};
}
let cache=compile("",EMPTY);

// Never replace a working set with a malformed or incomplete KV update.
export function validRules(raw:unknown):raw is string {
  if(typeof raw!=="string"||!raw)return false;
  if(cache.raw===raw)return true;
  try {
    const rules={...EMPTY,...JSON.parse(raw)};
    const pattern=(v:unknown)=>typeof v==="string"&&v.trim().length>0;
    for(const key of groups){
      if(!Array.isArray(rules[key])||!rules[key].length||!rules[key].every(pattern))return false;
    }
    if(!Array.isArray(rules.task)||!rules.task.length||
       !rules.task.every((t:any)=>pattern(t?.re)&&pattern(t?.reason)))return false;
    for(const v of [rules.spamTeens,rules.lowEscalate,rules.spamMinLen]) if(!Number.isSafeInteger(v)||v<1)return false;
    const candidate=compile(raw,rules);
    if(candidate.task.some(t=>t.re.test(""))||Object.values(candidate.re).some(list=>list.some(r=>r.test(""))))return false;
    cache=candidate;
    return true;
  }catch{return false;}
}
const fallback=compile("",EMPTY);
export function loadRules(raw:string|undefined){
  return validRules(raw)?cache:fallback;
}

const LAT: Record<string, string> = { a: "а", e: "е", o: "о", p: "р", c: "с", x: "х", y: "у", k: "к", m: "м", t: "т", b: "в", h: "н", "0": "о", "1": "и", "3": "з", "4": "ч", "6": "б" };
/** NFKC: полноширинные цифры «８９１８», жирные 𝐭𝐠, буквы в кружках ⓣⓖ → обычные; убираем невидимые символы и «зачёркивания» */
export function fold(s: string) {
  return s.normalize("NFKC").replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u206a-\u206f\u3164\ufeff\uffa0]/g, "").replace(/\p{M}+/gu, "");
}
export function norm(s: string) {
  return fold(s).toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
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
  text = fold(text);
  const n = norm(text); const q = squash(text);
  const rules: string[] = [];
  let severity: Severity | null = null;
  const bump = (s: Severity) => { const order = { low: 1, high: 2, critical: 3, selfharm: 3 } as const; if (!severity || order[s] > order[severity]) severity = s; };
  if (hit(c.re.selfharm, n, q)) { rules.push("selfharm"); bump("selfharm"); }
  if (hit(c.re.critical, n, q)) { rules.push("critical"); bump("critical"); }
  if (hit(c.re.grooming, n, q)) { rules.push("grooming"); bump("high"); }
  if (hit(c.re.offplatform, n, q)) { rules.push("offplatform"); bump("high"); }
  if(riskWarning(text)){ rules.push("unsafe_request"); bump("high"); }
  let masked = text;
  for (const r of [...c.re.contact, ...c.re.link]) { r.lastIndex = 0; masked = masked.replace(r, "•••"); }
  // A direct match and a second contact split with spaces can occur in one message.
  const remaining=norm(masked);
  if(contactWarning(remaining)||hit(c.re.contact,remaining.replace(/[\s\-().]/g,""))||hit(c.re.link,remaining.replace(/\s/g,"")))
    masked="••• (часть сообщения скрыта)";
  if(masked!==text){rules.push("contact");bump("low");}
  return { severity, rules, masked };
}

export function checkTask(text: string, raw: string | undefined): string | null {
  const c = loadRules(raw);
  const n = norm(text);
  for (const t of c.task) if (t.re.test(n)) return t.reason;
  return null;
}
export function rulesInfo(raw: string | undefined) { const c = loadRules(raw); return c.rules; }
