import React, { useEffect, useState } from "react";
import { XEmblem, Icon, rub, num, dateShort, dateTime, plural } from "./ui";

export type Offer = { feePercent?:number; id: number; amount: number; fee: number; total: number; payout: number; days: number; doneText: string; status: string; createdAt: number; decidedAt: number | null; dealId: number | null; dealStage: string | null; dueAt: number | null; deliveryNote: string | null };
export type Deal = { review?: { score: number; note: string } | null; featured?: boolean; id: number; title: string; amount: number; fee: number; total: number; payout: number; days: number; doneText: string; stage: string; chatId: number; offerId: number; role: "teen" | "customer"; other: string; dueAt: number; deliveryNote: string | null; events: { type: string; note: string; at: number }[]; frozen: boolean; createdAt: number; overdue?: boolean; otherRole?: string; hold?: { caseId: number; type: string; status: string; banned: boolean; canAdd: boolean; decisionLabel: string | null; evidence: { id: number; text: string; fileId: number | null; at: number }[] } | null; photos?: { id: number; at: number }[]; deliveredAt?: number | null; noResponseAt?: number | null; noResponse?: boolean };

const STEPS = ["Принят", "На удержании", "Сдано", "Принято", "Выплачено"];
function stepOf(stage: string | null) {
  switch (stage) { case "accepted": return 1; case "held": return 2; case "delivered": return 3; case "dispute": return 3; case "paid": case "split": return 5; case "refunded": return 5; default: return 0; }
}

export function Lock(p: { open?: boolean; s?: number }) {
  return (
    <svg className={"lock" + (p.open ? " open" : "")} width={p.s ?? 14} height={p.s ?? 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path className="shackle" d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** Индикатор удержания: оплата → деньги на удержании → выплачено */
export function EscrowRail(p: { stage: string | null; amount: number; payout: number }) {
  const st = p.stage;
  const pos = st === "held" || st === "delivered" || st === "dispute" ? 1 : st === "paid" || st === "split" ? 2 : st === "refunded" ? 0 : -1;
  const [shown, setShown] = useState(-1);
  useEffect(() => { const t = setTimeout(() => setShown(pos), 60); return () => clearTimeout(t); }, [pos]);
  const caption = st === "accepted" ? ["Ждём оплату заказчика", rub(p.amount)] : pos === 1 ? [st === "dispute" ? "Спор: деньги заморожены на удержании" : "Деньги на удержании", rub(p.amount)] : st === "paid" ? ["Выплачено исполнителю", rub(p.payout)] : st === "split" ? ["Разделено решением модератора", "50 / 50"] : st === "refunded" ? ["Возвращено заказчику", rub(p.amount)] : ["Деньги уйдут на удержание после принятия", rub(p.amount)];
  return (
    <div className="rail" aria-label={caption[0]}>
      <div className="rail-track">
        {shown >= 0 && <div className={"rail-slug" + (shown === 1 ? " hatch" : "")} style={{ transform: "translateX(calc(" + shown * 100 + "% + " + shown * 2 + "px))" }} />}
        <div className={"rail-seg" + (shown === 0 ? " on" : "")}>{st === "refunded" ? "Возврат" : "Оплата"}</div>
        <div className={"rail-seg" + (shown === 1 ? " on" : "")}><Lock open={!(shown === 1)} s={13} /> Удержание</div>
        <div className={"rail-seg" + (shown === 2 ? " on" : "")}>{shown === 2 ? <Icon n="check" s={14} sw={2.6} /> : null} Выплата</div>
      </div>
      <div className="rail-cap"><span>{caption[0]}</span><b className="num">{caption[1]}</b></div>
    </div>
  );
}

export function Tracker(p: { stage: string }) {
  const k = stepOf(p.stage);
  return (
    <div aria-label="Этапы сделки">
      <div className="trk">{STEPS.map((s, i) => <div key={s} className={"trk-s" + (i < k ? " done" : i === k && k < 5 ? " cur" : "")} />)}</div>
      <div className="trk-l">{STEPS.map((s, i) => <span key={s} className={i < k || (i === k && k < 5) ? "on" : ""}>{s}</span>)}</div>
    </div>
  );
}

const NOW_TEXT: Record<string, { teen: [string, string]; customer: [string, string] }> = {
  accepted: { teen: ["Ждём оплату", "Заказчик вносит тестовые деньги на удержание. Работу начинай после этого."], customer: ["Внеси оплату", "Цена + комиссия из оффера. Деньги будут на удержании XORUS, пока ты не примешь работу."] },
  held: { teen: ["Можно работать", "Деньги уже на удержании. Сдай работу, когда всё будет по условию «готово»."], customer: ["Исполнитель работает", "Деньги на удержании. Ты примешь работу, когда она будет сдана."] },
  delivered: { teen: ["Работа сдана", "Заказчик проверяет по условию «готово»."], customer: ["Проверь работу", "Если всё по условию «готово» — прими. Если нет — открой спор."] },
  dispute: { teen: ["Идёт спор", "Деньги на удержании. Ответь на вопросы модератора — их задают обеим сторонам."], customer: ["Идёт спор", "Деньги на удержании. Ответь на вопросы модератора — их задают обеим сторонам."] },
  cancelled: { teen: ["Сделка отменена", "Отменена до оплаты, деньги не списывались."], customer: ["Сделка отменена", "Отменена до оплаты, деньги не списывались."] },
  paid: { teen: ["Выплачено", "Цена пришла в тестовый кошелёк целиком: комиссию сервиса оплатил заказчик."], customer: ["Сделка закрыта", "Спасибо! Деньги ушли исполнителю."] },
  split: { teen: ["Решение по спору", "Модератор разделил сумму 50/50."], customer: ["Решение по спору", "Модератор разделил сумму 50/50."] },
  refunded: { teen: ["Решение по спору", "Деньги вернулись заказчику."], customer: ["Решение по спору", "Деньги вернулись на твой тестовый кошелёк."] },
};

export type OfferHandlers = {
  onAccept?: () => void; onDecline?: () => void; onDiscuss?: () => void; onWithdraw?: () => void;
  onPay?: () => void; onCancel?: () => void; onDeliver?: (note: string) => void; onAcceptWork?: () => void; onDispute?: (reason: string) => void; onNoResponse?: () => void;
};

/** Карточка оффера — предложение сделки в виде «договора-билета». После принятия превращается в трекер сделки */
export function OfferCard(p: { offer: Offer; deal?: Deal | null; role: "teen" | "customer"; title: string; customer: string; teen: string; frozen?: boolean; busy?: boolean; compact?: boolean; perfBg?: string } & OfferHandlers) {
  const o = p.offer; const stage = p.deal?.stage ?? o.dealStage; const signed = o.status === "accepted";
  const dead = o.status === "declined" || o.status === "withdrawn" || stage === "cancelled";
  const due = o.dueAt ?? (p.deal?.dueAt ?? null);
  const [mode, setMode] = useState<"" | "deliver" | "dispute">("");
  const [txt, setTxt] = useState("");
  const heldBan = stage === "dispute" && p.deal?.hold?.banned && p.deal.hold.status === "open";
  const noResp = stage === "dispute" && !!p.deal?.noResponse && p.deal.hold?.status === "open";
  const nrReady = !!p.deal?.noResponseAt && Date.now() >= p.deal.noResponseAt;
  const nrLeft = p.deal?.noResponseAt ? Math.max(1, Math.ceil((p.deal.noResponseAt - Date.now()) / 3600000)) : 0;
  const now = noResp
    ? (p.role === "teen" ? ["Заказчик не отвечает", "Жалоба «Заказчик не отвечает» отправлена. Деньги на удержании, модератор разберётся. Если заказчик примет работу раньше — выплата придёт сразу."] : ["Исполнитель сообщил, что ты не отвечаешь", "Ты всё ещё можешь принять работу — тогда оплата сразу уйдёт исполнителю. Если не ответишь, решит модератор."])
    : heldBan
    ? (p.role === "teen" ? ["Заказчик заблокирован", "Деньги остаются на удержании. Модератор решит: выплатить тебе, разделить 50/50 или вернуть заказчику. Добавь доказательства работы."] : ["Сделка на проверке", "Деньги остаются на удержании, пока модератор не решит."])
    : stage ? NOW_TEXT[stage]?.[p.role] : null;
  const live = !p.frozen && !p.busy;
  return (
    <article className={"offer" + (dead ? " dead" : "") + (signed ? " signed" : "") + (p.role === "customer" ? " mine" : "")} style={{ ["--perf-bg" as any]: p.perfBg ?? "#fff" }} aria-label={"Оффер на " + rub(o.amount)}>
      <XEmblem h={130} className="o-mark" />
      {signed && <div className="stamp">ПРИНЯТ<small>{o.decidedAt ? dateShort(o.decidedAt) : ""}</small></div>}
      {o.status === "declined" && <div className="stamp">ОТКЛОНЁН</div>}
      {o.status === "withdrawn" && <div className="stamp">ОТОЗВАН</div>}
      {signed && stage === "cancelled" && <div className="stamp" style={{ top: 160 }}>ОТМЕНЁН</div>}
      <div className="o-sec">
        <div className="o-top"><span className="o-no">ОФФЕР № {String(o.id).padStart(4, "0")}</span><span className="tag test">ТЕСТ</span></div>
        <div className="o-title">{p.title}</div>
        <div className="o-amt"><b className="num">{num(o.amount)}</b><i>₽</i></div>
        <div className="o-kv">
          <div><label>Срок</label><b>{o.days} {plural(o.days, "день", "дня", "дней")}{due ? " · до " + dateShort(due) : ""}</b></div>
          <div><label>Формат</label><b>Онлайн</b></div>
        </div>
        <div className="o-done"><label>Готово, когда</label><p>{o.doneText}</p></div>
      </div>
      <div className="perf" />
      <div className="o-sec">
        <div className="ledger">
          <div className="lr"><span>Цена работы</span><span className="dots" /><b className="num">{rub(o.amount)}</b></div>
          <div className="lr"><span>Комиссия сервиса {o.feePercent??5}%</span><span className="dots" /><b className="num">+{rub(o.fee)}</b></div>
          <div className="lr total"><span>{p.role === "customer" ? "Итого ты вносишь" : "Заказчик вносит"}</span><span className="dots" /><b className="num">{rub(o.total)}</b></div>
          <div className="lr"><span>Исполнитель получит</span><span className="dots" /><b className="num">{rub(o.payout)}</b></div>
        </div>
        <EscrowRail stage={dead ? null : stage} amount={o.total} payout={o.payout} />
        {signed && stage && (
          <div style={{ marginTop: 16 }}>
            <Tracker stage={stage} />
            {now && <div className="trk-now"><b>{now[0]}</b><span className="sub">{now[1]}</span></div>}
            {p.deal?.deliveryNote && <div className="note" style={{ marginTop: 10 }}><b style={{ color: "var(--text)" }}>Что сдано:</b> {p.deal.deliveryNote}</div>}
          </div>
        )}
        <div className="sigs">
          <div className="sig"><b>{p.customer}</b>Заказчик · подписал</div>
          <div className={"sig" + (signed ? "" : " blank")}><b>{signed ? p.teen : "—"}</b>{signed ? "Исполнитель · подписал" : "Исполнитель"}</div>
        </div>
        {/* действия */}
        {o.status === "sent" && p.role === "teen" && live && (
          <div className="o-act">
            <button className="btn black" onClick={p.onAccept}>Принять</button>
            <button className="btn line" onClick={p.onDiscuss}>Обсудить</button>
            <button className="btn text decline" onClick={p.onDecline}>Отклонить</button>
          </div>
        )}
        {o.status === "sent" && p.role === "customer" && live && (
          <div className="o-act" style={{ gridTemplateColumns: "1fr" }}>
            <div className="mut" style={{ textAlign: "center" }}>Ждём ответ исполнителя</div>
            <button className="btn text decline" onClick={p.onWithdraw}>Отозвать предложение</button>
          </div>
        )}
        {signed && live && stage === "accepted" && (
          <div className="o-act" style={{ gridTemplateColumns: "1fr" }}>
            {p.role === "customer" && <button className="btn black" onClick={p.onPay}><Lock s={16} /> Внести {rub(o.total)} на удержание</button>}
            <button className="btn text decline" onClick={p.onCancel}>Отменить сделку</button>
          </div>
        )}
        {signed && live && stage === "held" && p.role === "customer" && p.deal?.overdue && mode === "" && <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><div className="mut">Срок сдачи прошёл, работы нет.</div><button className="btn line" onClick={() => setMode("dispute")}>Открыть спор</button></div>}
        {signed && live && stage === "held" && p.role === "teen" && mode !== "deliver" && <div className="o-act"><button className="btn black" onClick={() => setMode("deliver")}>Сдать работу</button><button className="btn line" onClick={() => setMode("dispute")}>Спор</button></div>}
        {signed && live && stage === "delivered" && p.role === "customer" && mode === "" && <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><button className="btn black" onClick={p.onAcceptWork}>Принять работу</button></div>}
        {signed && live && stage === "delivered" && p.role === "teen" && mode === "" && (
          nrReady
            ? <div className="o-act" style={{ gridTemplateColumns: "1fr" }}><button className="btn line" onClick={() => p.onNoResponse?.()}>Заказчик не отвечает</button><div className="mut" style={{ fontSize: 13 }}>Прошло 48 часов после сдачи, а работа не принята. Модератор посмотрит сделку и переписку и решит, что с деньгами.</div></div>
            : p.deal?.noResponseAt ? <div className="mut" style={{ marginTop: 10, fontSize: 13 }}>Если заказчик не примет работу и не ответит, через {nrLeft} ч можно будет нажать «Заказчик не отвечает».</div> : null
        )}
        {signed && live && noResp && p.role === "customer" && mode === "" && <div className="o-act"><button className="btn black" onClick={p.onAcceptWork}>Принять работу</button><button className="btn line" onClick={() => setMode("dispute")}>Открыть спор</button></div>}
        {mode && live && (
          <div style={{ marginTop: 12 }}>
            <textarea className="input" rows={3} maxLength={mode === "deliver" ? 600 : 300} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={mode === "deliver" ? "Что сдаёшь: коротко, по условию «готово». Вложений в тесте нет" : "Что не так? Деньги останутся на удержании, модератор спросит обе стороны"} />
            <div className="o-act">
              <button className="btn black" disabled={txt.trim().length < 3} onClick={() => { mode === "deliver" ? p.onDeliver?.(txt.trim()) : p.onDispute?.(txt.trim()); setMode(""); setTxt(""); }}>{mode === "deliver" ? "Сдать" : "Открыть спор"}</button>
              <button className="btn ghost" onClick={() => { setMode(""); setTxt(""); }}>Отмена</button>
            </div>
          </div>
        )}
        {o.status === "declined" && <div className="mut" style={{ marginTop: 12 }}>Предложение отклонено {o.decidedAt ? dateTime(o.decidedAt) : ""}</div>}
      </div>
    </article>
  );
}

/** Окно заказчика: собрать оффер с живым расчётом комиссии */
export function OfferComposer(p: { feePercent?:number; price: number; days: number; title: string; onSend: (a: { amount: number; days: number; doneText: string }) => void; onClose: () => void; busy?: boolean }) {
  const [amount, setAmount] = useState(String(p.price));
  const [days, setDays] = useState(String(p.days || 3));
  const [done, setDone] = useState("");
  const a = Math.max(0, +amount || 0); const fee = Math.round(a * (p.feePercent??5)/100);
  const ok = a >= 300 && a <= 50000 && +days >= 1 && +days <= 30 && done.trim().length >= 5;
  return (
    <div>
      <div className="eyebrow">Новый оффер</div>
      <div className="h2" style={{ margin: "4px 0 2px" }}>{p.title}</div>
      <div className="mut">Исполнитель увидит карточку в чате и сможет принять, обсудить или отклонить.</div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10 }}>
        <label className="field"><span>Сумма, ₽</span><input className="input num" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 5))} /></label>
        <label className="field"><span>Срок, дней</span><input className="input num" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
      </div>
      <label className="field"><span>Что считается «готово»</span><textarea className="input" rows={3} maxLength={300} value={done} onChange={(e) => setDone(e.target.value)} placeholder="Например: два варианта в PNG 3000×3000, одна правка" /></label>
      <div className="ledger note" style={{ background: "var(--card)" }}>
        <div className="lr"><span>Цена работы</span><span className="dots" /><b className="num">{rub(a)}</b></div>
        <div className="lr"><span>Комиссия сервиса {p.feePercent??5}%</span><span className="dots" /><b className="num">+{rub(fee)}</b></div>
        <div className="lr total"><span>Итого ты внесёшь</span><span className="dots" /><b className="num">{rub(a + fee)}</b></div>
        <div className="lr"><span>Исполнитель получит</span><span className="dots" /><b className="num">{rub(a)}</b></div>
        <div style={{ marginTop: 6 }}><span className="tag test">ТЕСТОВЫЕ ДЕНЬГИ</span></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
        <button className="btn ghost" onClick={p.onClose}>Отмена</button>
        <button className="btn black" disabled={!ok || p.busy} onClick={() => p.onSend({ amount: a, days: +days, doneText: done.trim() })}>Отправить</button>
      </div>
    </div>
  );
}
