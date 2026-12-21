import {contactWarning,riskWarning} from "./listing";

const cues={
  secrecy:/никому не (?:говори|рассказывай|показывай)|между нами|наш секрет|не говори (?:маме|папе|родителям)|удали (?:чат|переписку)/u,
  leverage:/ты мне (?:должен|должна)|если доверяешь|докажи что доверяешь|я же тебе (?:плачу|заплачу)|иначе не заплачу|тебе же нужны деньги/u,
  personal:/где (?:жив[её]шь|учишься)|дома (?:один|одна)|пришли (?:сво[её] фото|селфи)|скинь (?:фото себя|селфи)|сколько тебе лет/u,
  private:/напиши (?:мне )?в личку|давай в (?:тг|телеграм|ватсап)|вне (?:сайта|площадки)|скинь (?:номер|контакт)/u
};
const clean=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\p{Cf}\p{M}]/gu,"").replace(/[^\p{L}\d]+/gu," ").trim();
export type Concern="threat"|"pressure"|"request"|"contact";
// Only compare the same sender's recent lines. An unrelated follow-up is never a new hit.
export function contextRisk(previous:string[],current:string):Concern|null {
  const now=clean(current);
  if(/(?:иначе|или я|а то я|если не .{1,40} я) (?:разошлю|выложу|солью|покажу всем)|я тебя (?:найду и|изобью|убью)|я знаю где ты жив[её]шь/u.test(now))return "threat";
  const recent=previous.slice(-5).map(clean);
  const hits=(s:string)=>Object.entries(cues).filter(([,re])=>re.test(s)).map(([k])=>k);
  const fresh=hits(now);
  if(fresh.length){
    const all=new Set([...fresh,...recent.flatMap(hits)]);
    if(all.size>=2&&(all.has("secrecy")||all.has("leverage")))return "pressure";
  }
  const last=recent.at(-1);
  if(last && now && !riskWarning(current) && !riskWarning(last) &&
    riskWarning(last.slice(-50)+" "+now.slice(0,50)))return "request";
  return null;
}
export function photoContact(text:string){
  const basic=text.normalize("NFKC").toLowerCase().replace(/[\p{Cf}\p{M}]/gu,"");
  const joined=basic.replace(/\s*([@.:/])\s*/gu,"$1");
  return !!contactWarning(joined) || /(?:t\.me|wa\.me|vk\.com)\/|[\p{L}\d-]+\.(?:ru|com|net|рф|org|me)(?![\p{L}])/u.test(joined)
    || /(?:\d[ \t().+–—-]*){10}/u.test(basic.replace(/[оo]/gu,"0").replace(/[il|]/gu,"1"));
}
export function advice(risk:Concern){
  switch(risk){
    case "threat": return "Похоже на угрозу. Останови чат и обратись за помощью. При непосредственной опасности звони 112.";
    case "pressure": return "Похоже на давление. Не храни опасные просьбы в тайне. Можно попросить модератора проверить чат.";
    case "contact": return "Не переходи в сторонний мессенджер и не отправляй контакты.";
    case "request": return "Не передавай деньги, коды и личные данные. Если сомневаешься, попроси проверить чат.";
  }
}

// Advice about starting work is only relevant while there is no escrow.
export function earlyWorkRequest(text:string) {
  const line=clean(text);
  if (/(?:не начинай|не приступай|не делай|не отправляй|не присылай|дождись оплаты)/u.test(line)) return false;
  return /(?:начинай|приступай|начни|приступи|начните|начинайте|приступайте|приступите)(?: уже)?(?: к)? (?:работ|делать|выполнять|сейчас|пока|сразу)/u.test(line)
    || /(?:сделай|сначала сделай|начинай|скинь|отправь|пришли|приступай).{0,55}(?:заплачу|оплачу|до оплаты|без оплаты|после заплачу|потом оплата|деньги потом)/u.test(line)
    || /(?:оплачу|заплачу|оплата будет|деньги) (?:потом|позже|после сдачи|после работы)/u.test(line);
}
