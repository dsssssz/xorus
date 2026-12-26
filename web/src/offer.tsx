import {PriceInput} from "./Money";
import React, { useEffect, useState } from "react";
import { rub, num, dateShort, dateTime, plural } from "./ui";

import { fileUrl } from "./api";
import { toast } from "./ui";
import { resultLimit, resultTypes, TASK_MIN, isTaskDeliveryFormat, taskDeliveryLabel, deliveryHelp, unsupportedResult } from "../../shared/delivery";
type Settlement = {paid:number; refunded:number; fee:number};
export function closed(stage:string|null) { return !!stage && ["cancelled","paid","split","refunded"].includes(stage); }
export function dealCaption(d:Deal) {
  if (d.stage==="cancelled") return "Без оплаты";
  if (!closed(d.stage)) return d.role==="teen" ? "тебе "+rub(d.payout) : "итого "+rub(d.total);
  if (!d.settlement) return "Итог в истории";
  return d.role==="customer" && d.settlement.refunded ? "возврат "+rub(d.settlement.refunded) : "выплата "+rub(d.settlement.paid);
}
export type Offer = { settlement?:Settlement|null; feePercent?:number; id: number; amount: number; fee: number; total: number; payout: number; days: number; doneText: string; status: string; createdAt: number; decidedAt: number | null; dealId: number | null; dealStage: string | null; dueAt: number | null; deliveryNote: string | null };
export type DeliveryFile = {ext:string; text:string};
export type Deal = { mutualCancel?: { status: string } | null; terms?: import("./api").DealTerms | null; portfolioConsent?: boolean; supportTicketId?: number | null; deliveryFormat?:string|null; results?:{id:number;ext:string;size:number}[]; settlement?:Settlement|null; autoAcceptAt?:number|null; review?: { score: number; note: string } | null; featured?: boolean; id: number; title: string; amount: number; fee: number; total: number; payout: number; days: number; doneText: string; stage: string; chatId: number; offerId: number; role: "teen" | "customer"; other: string; dueAt: number; deliveryNote: string | null; events: { type: string; note: string; at: number }[]; frozen: boolean; createdAt: number; overdue?: boolean; otherRole?: string; hold?: { caseId: number; type: string; status: string; banned: boolean; canAdd: boolean; decisionLabel: string | null; evidence: { id: number; text: string; fileId: number | null; at: number }[] } | null; photos?: { id: number; at: number }[]; deliveredAt?: number | null; noResponseAt?: number | null; noResponse?: boolean };

const STEPS = ["Принят", "На удержании", "Сдано", "Принято", "Выплачено"];
function stepOf(stage: string | null) {
  switch (stage) { case "accepted": return 1; case "held": return 2; case "delivered": return 3; case "dispute": return 3; case "paid": case "split": return 5; case "refunded": return 5; default: return 0; }
}

export function Lock(p: { open?: boolean; s?: number }) {
  return (
    <svg className={"lock" + (p.open ? " open" : "")} width={p.s ?? 14} height={p.s ?? 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path className="shackle" d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function ResultDownloads({files}:{files:Deal["results"]}) {
  return <>{files?.map((file,i)=><button className="btn line wide" key={file.id} onClick={async()=>{
    try {
      const link=document.createElement("a");
      link.href=await fileUrl(file.id);
      link.download="result-"+file.id+"."+file.ext;
      link.click();
    } catch {toast("Не удалось скачать результат")}
  }}>Скачать файл {i+1} · {file.ext.toUpperCase()} · {Math.ceil(file.size/1024)} КБ</button>)}</>;
}

export function Tracker(p: { stage: string }) {
  if(closed(p.stage)) return null;
  const k = stepOf(p.stage);
  return (
    <div aria-label="Этапы сделки">
      <div className="trk">{STEPS.map((s, i) => <div key={s} className={"trk-s" + (i < k ? " done" : i === k && k < 5 ? " cur" : "")} />)}</div>
      <div className="trk-l">{STEPS.map((s, i) => <span key={s} className={i < k || (i === k && k < 5) ? "on" : ""}>{s}</span>)}</div>
    </div>
  );
}

const NOW_TEXT: Record<string, { teen: [string, string]; customer: [string, string] }> = {
  accepted: { teen: ["Ждём оплату", "Заказчик вносит сумму на удержание. Работу начинай после этого."], customer: ["Внеси оплату", "Цена + комиссия из оффера. Деньги будут на удержании XORUS, пока ты не примешь работу."] },
  held: { teen: ["Можно работать", "Деньги уже на удержании. Сдай работу, когда всё будет по условию «готово»."], customer: ["Исполнитель работает", "Деньги на удержании. Ты примешь работу, когда она будет сдана."] },
  delivered: { teen: ["Работа сдана", "Заказчик проверяет по условию «готово»."], customer: ["Проверь работу", "Если всё по условию «готово» — прими. Если нет — открой спор."] },
  dispute: { teen: ["Идёт спор", "Деньги на удержании. Ответь на вопросы модератора — их задают обеим сторонам."], customer: ["Идёт спор", "Деньги на удержании. Ответь на вопросы модератора — их задают обеим сторонам."] },
  cancelled: { teen: ["Сделка отменена", "Отменена до оплаты, деньги не списывались."], customer: ["Сделка отменена", "Отменена до оплаты, деньги не списывались."] },
  paid: { teen: ["Выплачено", "Цена пришла в кошелёк XORUS целиком: комиссию сервиса оплатил заказчик."], customer: ["Сделка закрыта", "Спасибо! Деньги ушли исполнителю."] },
  split: { teen: ["Решение по спору", "Сумма разделена по решению модератора."], customer: ["Решение по спору", "Сумма разделена по решению модератора."] },
  refunded: { teen: ["Решение по спору", "Деньги вернулись заказчику."], customer: ["Решение по спору", "Деньги вернулись на твой кошелёк XORUS."] },
};

export type OfferHandlers = {
  onAccept?: () => void; onDecline?: () => void; onDiscuss?: () => void; onWithdraw?: () => void;
  onPay?: () => void; onCancel?: () => void; onDeliver?: (note: string, files:DeliveryFile[]) => void; onAcceptWork?: () => void; onDispute?: (reason: string) => void; onNoResponse?: () => void;
};

export function useDeliveryFiles(){
  const [files,attach]=useState<DeliveryFile[]>([]);
  const [reading,read]=useState(false);
  async function pick(input:HTMLInputElement){
    const selected=Array.from(input.files??[]);
    input.value="";
    if(!selected.length)return;
    read(true);
    try {
      if(files.length+selected.length>5)throw Error();
      const next=await Promise.all(selected.map(async file=>{
        const ext=file.name.split(".").pop()!.toLowerCase();
        if(!resultTypes.includes(ext)||!file.size||file.size>resultLimit)throw Error();
        return {ext,text:new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer())};
      }));
      attach([...files,...next]);
    }catch{toast("Проверь формат, размер и кодировку UTF-8. До 5 файлов по 64 КБ.")}
    finally{read(false)}
  }
  return {files,attach,reading,pick};
}

/** Условия, итог и действия в чате и на странице сделки */
export function OfferCard(p: { renderMenu?: (actions: React.ReactNode, closeDispute: () => void) => React.ReactNode; offer: Offer; deal?: Deal | null; role: "teen" | "customer"; title: string; customer: string; teen: string; frozen?: boolean; busy?: boolean; compact?: boolean; perfBg?: string } & OfferHandlers) {
  const o = p.offer; const stage = p.deal?.stage ?? o.dealStage; const signed = o.status === "accepted";
  const dead = o.status === "declined" || o.status === "withdrawn" || stage === "cancelled";
  const due = o.dueAt ?? (p.deal?.dueAt ?? null);
  const [mode, setMode] = useState<"" | "deliver" | "dispute">("");
  const [txt, setTxt] = useState("");
  const {files,attach,reading,pick}=useDeliveryFiles();
  useEffect(()=>{setMode("");setTxt("");attach([])},[stage,o.id]);
  const heldBan = stage === "dispute" && p.deal?.hold?.banned && p.deal.hold.status === "open";
  const noResp = stage === "dispute" && !!p.deal?.noResponse && p.deal.hold?.status === "open";
  const nrReady = !!p.deal?.noResponseAt && Date.now() >= p.deal.noResponseAt;
  const nrLeft = p.deal?.noResponseAt ? Math.max(1, Math.ceil((p.deal.noResponseAt - Date.now()) / 3600000)) : 0;
  const now = noResp
    ? (p.role === "teen" ? ["Заказчик не отвечает", "Жалоба «Заказчик не отвечает» отправлена. Деньги на удержании, модератор разберётся. Если заказчик примет работу раньше — выплата придёт сразу."] : ["Исполнитель сообщил, что ты не отвечаешь", "Ты всё ещё можешь принять работу — тогда оплата сразу уйдёт исполнителю. Если не ответишь, решит модератор."])
    : heldBan
    ? (p.role === "teen" ? ["Заказчик заблокирован", "Деньги остаются на удержании. Модератор решит: выплатить тебе, разделить 50/50 или вернуть заказчику. Добавь доказательства работы."] : ["Сделка на проверке", "Деньги остаются на удержании, пока модератор не решит."])
    : stage ? NOW_TEXT[stage]?.[p.role] : null;
  const final = p.deal?.settlement ?? o.settlement;
  const deadline = p.deal?.autoAcceptAt;
  const live = !p.frozen && !p.busy;
  const format=p.deal?.deliveryFormat;
  const cancel = <button className="btn text decline deal-negative" onClick={p.onCancel}>Отменить сделку</button>;
  const dispute = <button className="btn line deal-negative" onClick={() => setMode("dispute")}>Открыть спор</button>;
  const canDispute = (stage === "held" && (p.role === "teen" || p.deal?.overdue))
    || (p.role === "customer" && (stage === "delivered" || noResp));
  const closeDispute = () => {
    if (mode === "dispute") { setMode(""); setTxt(""); }
  };
  const terms = <>
    <div className="o-kv">
      <div><label>Срок</label><b>{o.days} {plural(o.days, "день", "дня", "дней")}{due ? " · до " + dateShort(due) : ""}</b></div>
      <div><label>Формат</label><b>Онлайн</b></div>
    </div>
    <div className="o-done"><label>Результат</label><p>{o.doneText}</p></div>
  </>;
  const noResponseAction = signed && live && stage === "delivered" && p.role === "teen" && mode === "" && (
    nrReady
      ? <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><button className="btn line" onClick={() => p.onNoResponse?.()}>Заказчик не отвечает</button><div className="mut" style={{ fontSize: 13 }}>Прошло 48 часов после сдачи, а работа не принята. Модератор посмотрит сделку и переписку и решит, что с деньгами.</div></div>
      : p.deal?.noResponseAt ? <div className="mut" style={{ marginTop: 10, fontSize: 13 }}>Если заказчик не примет работу и не ответит, через {nrLeft} ч можно будет нажать «Заказчик не отвечает».</div> : null
  );
  const form = mode && live && (
    <div style={{ marginTop: 12 }}>
      {mode==="deliver" && <>
        <p className="mut">{deliveryHelp}</p>
        <label className="field">Файлы результата<input type="file" multiple accept={resultTypes.map(t=>"."+t).join(",")} disabled={reading||files.length>=5} onChange={e=>pick(e.currentTarget)}/></label>
        {files.map((f,i)=><button className="btn text sm" key={i} onClick={()=>attach(files.filter((_,n)=>n!==i))}>Файл {i+1} · {f.ext} · Убрать</button>)}
      </>}
      <textarea className="input" rows={3} maxLength={mode === "deliver" ? 600 : 300} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={mode === "deliver" ? "Опиши результат работы и что приложено" : "Что не так? Деньги останутся на удержании, модератор спросит обе стороны"} />
      {txt.trim().length < 3 && <p className="mut" role="status">{mode === "deliver" ? "Опиши результат" : "Укажи причину спора"} — минимум 3 символа.</p>}
      <div className="o-act">
        <button className={"btn " + (mode === "deliver" ? "deal-positive" : "deal-negative-solid")} disabled={reading || txt.trim().length < 3} onClick={() => { mode === "deliver" ? p.onDeliver?.(txt.trim(),files) : p.onDispute?.(txt.trim()); }}>{mode === "deliver" ? "Сдать" : "Открыть спор"}</button>
        <button className="btn ghost deal-negative" disabled={reading} onClick={() => { setMode(""); setTxt(""); attach([]); }}>Отмена</button>
      </div>
    </div>
  );
  return (
    <article className={"offer" + (dead ? " dead" : "") + (signed ? " signed" : "") + (p.role === "customer" ? " mine" : "")} style={{ ["--perf-bg" as any]: p.perfBg ?? "#fff" }} aria-label={"Предложение на " + rub(o.amount)}>
      {o.status === "declined" && <div className="stamp">ОТКЛОНЁН</div>}
      {o.status === "withdrawn" && <div className="stamp">ОТОЗВАН</div>}
      {signed && stage === "cancelled" && <div className="stamp" style={{ top: 160 }}>ОТМЕНЁН</div>}
      <div className="o-sec">
        <div className="o-top"><span className="o-no">{signed ? "Условия сделки" : "Предложение"} № {String(o.id).padStart(4, "0")}</span><span className="tag">Защищённая сделка</span></div>
        {isTaskDeliveryFormat(format) && <p className="mut o-delivery-format">Формат результата · {taskDeliveryLabel(format)}</p>}
        <p className="mut">{p.customer} → {p.teen}</p>
        {!p.compact && <div className="o-title">{p.title}</div>}
        {closed(stage) ? <section className="outcome">
          <strong>{stage==="split"?"Итог спора · сумма разделена":stage==="refunded"?"Полный возврат":now?.[0]}</strong>
          <div>Цена работы <b>{rub(o.amount)}</b></div>
          {stage==="cancelled" ? "Деньги не списывались" : final ? <>
            <div>Выплачено исполнителю <b>{rub(final.paid)}</b></div>
            <div>Возвращено заказчику <b>{rub(final.refunded)}</b></div>
            <div>Комиссия сервиса <b>{rub(final.fee)}</b></div>
          </> : "Проверь итог в истории операций"}
        </section> : <div className="o-amt"><b className="num">{num(o.amount)}</b><i>₽</i></div>}
        {!p.renderMenu && terms}
      </div>

      <div className="o-sec">
        {!closed(stage) && !dead && <div className="offer-terms">
          <span>Комиссия заказчика · {o.feePercent??5}%</span><b>{rub(o.fee)}</b>
          <span>{!stage||stage==="accepted"?"Итого к оплате":"На удержании"}</span><b>{rub(o.total)}</b>
        </div>}
        {signed && stage && (
          <div style={{ marginTop: 16 }}>

            {stage==="delivered" && deadline && <div className="note auto-deadline"><b>Автоприёмка · {new Date(deadline).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})} МСК</b><br/>Сообщение в чате не останавливает автоприёмку. {p.role==="customer"?"При разногласиях открой спор до этого времени.":"Заказчик проверяет результат."}</div>}
            {!closed(stage) && stage!=="delivered" && now && <div className="trk-now"><b>{now[0]}</b><span className="sub">{now[1]}</span></div>}
            {p.deal?.deliveryNote && <div className="note" style={{ marginTop: 10 }}><b style={{ color: "var(--text)" }}>Что сдано:</b> {p.deal.deliveryNote}</div>}
          </div>
        )}
        <ResultDownloads files={p.deal?.results}/>
        {/* действия */}
        {o.status === "sent" && p.role === "teen" && live && (
          <div className="o-act">
            <button className="btn deal-positive" onClick={p.onAccept}>Принять</button>
            <button className="btn line" onClick={p.onDiscuss}>Предложить изменения</button>
            <button className="btn text decline deal-negative" onClick={p.onDecline}>Отклонить</button>
          </div>
        )}
        {o.status === "sent" && p.role === "customer" && live && (
          <div className="o-act" style={{ gridTemplateColumns: "1fr" }}>
            <div className="mut" style={{ textAlign: "center" }}>Ждём ответ исполнителя</div>
            <button className="btn text decline deal-negative" onClick={p.onWithdraw}>Отозвать предложение</button>
          </div>
        )}
        {signed && live && stage === "accepted" && (
          <div className="o-act" style={{ gridTemplateColumns: "1fr" }}>
            {p.role === "customer" && <button className="btn black" onClick={p.onPay}><Lock s={16} /> Внести {rub(o.total)} на удержание</button>}
            {!p.renderMenu && cancel}
          </div>
        )}
        {signed && live && stage === "held" && p.role === "customer" && p.deal?.overdue && mode === "" && <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><div className="mut">Срок сдачи прошёл, работы нет.</div>{!p.renderMenu && dispute}</div>}
        {signed && live && stage === "held" && p.role === "teen" && mode === "" && <div className="o-act"><button className="btn deal-positive" onClick={() => setMode("deliver")}>Сдать работу</button>{!p.renderMenu && <button className="btn line deal-negative" onClick={() => setMode("dispute")}>Спор</button>}</div>}
        {signed && live && stage === "delivered" && p.role === "customer" && mode === "" && <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><button className="btn deal-positive" onClick={p.onAcceptWork}>Принять работу</button>{!p.renderMenu && dispute}</div>}
        {!p.renderMenu && noResponseAction}
        {signed && live && noResp && p.role === "customer" && mode === "" && <div className="o-act"><button className="btn deal-positive" onClick={p.onAcceptWork}>Принять работу</button>{!p.renderMenu && dispute}</div>}
        {(!p.renderMenu || mode === "deliver") && form}
        {p.renderMenu?.(<>
          {signed && live && stage === "accepted" && cancel}
          {signed && live && mode === "" && canDispute && dispute}
          {noResponseAction}
          {mode === "dispute" && form}
          <details>
            <summary>Подробности договора</summary>
            {terms}
            {p.deal?.terms && <p>{p.deal.terms.scope} · Правок включено: {p.deal.terms.revisions}</p>}
          </details>
        </>, closeDispute)}
        {o.status === "declined" && <div className="mut" style={{ marginTop: 12 }}>Предложение отклонено {o.decidedAt ? dateTime(o.decidedAt) : ""}</div>}
      </div>
    </article>
  );
}

/** Окно заказчика: собрать оффер с живым расчётом комиссии */
export function OfferComposer(p: { terms?: import("./api").DealTerms; feePercent?:number; price: number; days: number; title: string; onSend: (a: { amount: number; days: number; doneText: string }) => void; onClose: () => void; busy?: boolean }) {
  const [amount, setAmount] = useState(String(p.terms?.price ?? p.price));
  const [days, setDays] = useState(String(p.terms?.days ?? p.days ?? 3));
  const [done, setDone] = useState(p.terms?.scope ?? "");
  const a = Math.max(0, +amount || 0); const fee = Math.round(a * (p.feePercent??5)/100);
  const ok = !unsupportedResult(done) && a >= TASK_MIN && a <= 50000 && +days >= 1 && (p.terms ? +days===p.terms.days && a===p.terms.price : +days <= 30) && done.trim().length >= 5;
  return (
    <div>
      <div className="eyebrow">Новый оффер</div>
      <div className="h2" style={{ margin: "4px 0 2px" }}>{p.title}</div>
      <div className="mut">Исполнитель увидит карточку в чате и сможет принять, обсудить или отклонить.</div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10 }}>
        <label className="field"><span>Сумма, ₽</span><PriceInput className="input num" inputMode="numeric" readOnly={!!p.terms} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 5))} /></label>
        <label className="field"><span>Срок, дней</span><input className="input num" inputMode="numeric" readOnly={!!p.terms} value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
      </div>
      {a<TASK_MIN && <p role="alert">Минимум {rub(TASK_MIN)}</p>}
      <p className="mut">{deliveryHelp}</p>
      {unsupportedResult(done) && <p role="alert">Выбери доступный формат результата.</p>}
      <label className="field"><span>Результат и формат файла</span><textarea className="input" rows={3} maxLength={p.terms ? 600 : 300} value={done} onChange={(e) => setDone(e.target.value)} placeholder="Например, три файла SRT с таймкодами" /></label>
      <div className="ledger note" style={{ background: "var(--card)" }}>
        <div className="lr"><span>Цена работы</span><span className="dots" /><b className="num">{rub(a)}</b></div>
        <div className="lr"><span>Комиссия сервиса {p.feePercent??5}%</span><span className="dots" /><b className="num">+{rub(fee)}</b></div>
        <div className="lr total"><span>Итого ты внесёшь</span><span className="dots" /><b className="num">{rub(a + fee)}</b></div>
        <div className="lr"><span>Исполнитель получит</span><span className="dots" /><b className="num">{rub(a)}</b></div>
        <div style={{ marginTop: 6 }}><span className="tag">Защищённая сделка</span></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
        <button className="btn ghost" onClick={p.onClose}>Отмена</button>
        <button className="btn black" disabled={!ok || p.busy} onClick={() => p.onSend({ amount: a, days: +days, doneText: done.trim() })}>Отправить</button>
      </div>
    </div>
  );
}
