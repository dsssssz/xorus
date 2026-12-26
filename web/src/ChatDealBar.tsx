import { useEffect, useState } from "react";
import { AuthImg, dateTime, rub, Sheet } from "./ui";
import { ResultDownloads, useDeliveryFiles, type Deal, type DeliveryFile } from "./offer";
import { deliveryHelp, resultTypes } from "../../shared/delivery";

const paths = {
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  work: "M3 7h18v13H3zM9 7V4h6v3M3 12h18M12 11v3",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-4",
  check: "m4 12 5 5L20 6",
  doc: "M14 2H5v20h14V7l-5-5v5h5M8 14l3 3 5-6",
  back: "M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3",
  cancel: "M6 6l12 12M6 18 18 6",
};
function Glyph({ name }: { name: keyof typeof paths }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

const stages: Record<string, [string, keyof typeof paths, number, string]> = {
  accepted: ["Ожидает оплаты", "clock", 1, "К оплате"],
  held: ["В работе", "work", 2, "В резерве"],
  delivered: ["На проверке", "doc", 3, "В резерве"],
  paid: ["Завершена", "check", 4, "Выплата"],
  split: ["Завершена", "check", 4, "Сумма"],
  dispute: ["Спор", "shield", 3, "В резерве"],
  refunded: ["Возврат", "back", 3, "Сумма"],
  cancelled: ["Отменена", "cancel", 0, "Сумма"],
};

function Countdown({ until, compact }: { until: number; compact?: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return <span role="timer">{Math.floor(seconds / 3600)}ч {pad(Math.floor(seconds / 60) % 60)}м
    {!compact && " " + pad(seconds % 60) + "с"}</span>;
}

function DealLink({ id, short }: { id: number; short?: boolean }) {
  return <a href={"#/deal/" + id}>{short ? "Сделка" : "Открыть сделку"}<Glyph name="arrow" /></a>;
}

type Controls = { deal: Deal; active: boolean; busy: boolean };

export function ChatDealBar({ deal: d, active, busy, onDeliver }: Controls & { onDeliver: () => void }) {
  const [label, icon, step, amount] = stages[d.stage] ?? [d.stage, "doc", 0, "Сумма"];
  return <section className="cd cd-bar" aria-label="Сделка">
    <div className="cd-summary">
      <div className="cd-title"><b>Сделка №{String(d.id).padStart(4, "0")}</b>
        <span title={d.title}>{d.title}</span></div>
      <div className="cd-amount">{amount}<b>{rub(d.role === "teen" ? d.payout : d.total)}</b></div>
    </div>
    <div className="cd-actions">
      <span className="cd-pill"><Glyph name={icon} />{label}</span>
      {active && d.role === "teen" && d.stage === "held" &&
        <button className="cd-primary deal-positive" disabled={busy} onClick={onDeliver}>Сдать работу</button>}
      <DealLink id={d.id} short />
    </div>
    {d.terms && <details className="deal-terms">
      <summary>Зафиксированные условия (база для Купола)</summary>
      <p>{d.terms.scope}</p>
      <b>{d.terms.price} ₽ · {d.terms.days} дн. · Правок: {d.terms.revisions}</b>
    </details>}
    <div className="cd-track" role="progressbar" aria-label="Этап сделки" aria-valuenow={step} aria-valuemax={4} aria-valuetext={label}>
      {["Оплата", "В работе", "Проверка", "Выплата"].map((stage, i) =>
        <i key={stage} title={stage} className={i < step ? "filled" : ""} />)}
    </div>
    {d.stage === "delivered" && d.autoAcceptAt != null &&
      <div className="cd-info"><Glyph name="clock" />Автоприёмка через <Countdown until={d.autoAcceptAt} /></div>}
  </section>;
}

export function ChatDeliveryCard({ deal: d, active, busy, at, onAccept, onDispute }: Controls & {
  at?: number; onAccept: () => void; onDispute: (reason: string) => void;
}) {
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState("");
  const review = d.stage === "delivered";
  const stamp = d.deliveredAt ?? at;
  const status = review ? "Сдано на проверку" : d.stage === "paid" ? "Принято" : d.stage === "dispute" ? "Спор" : "Завершена";
  return <article className="cd cd-card">
    <div className="cd-row">
      <strong><Glyph name="doc" />Результат сдан</strong>
      <span className="cd-pill">{status}</span>
    </div>
    {stamp != null && <time>{dateTime(stamp)}</time>}
    {d.deliveryNote && <div className="cd-note">{d.deliveryNote}</div>}
    <ResultDownloads files={d.results} />
    {!!d.photos?.length && <div className="pgrid">{d.photos.map(photo =>
      <AuthImg key={photo.id} id={photo.id} alt="Фото результата" className="pimg" zoom />)}</div>}
    {review && d.autoAcceptAt != null && <div className="cd-info"><Glyph name="shield" />
      <span>Защита сделки · автоприёмка через <Countdown until={d.autoAcceptAt} compact /></span></div>}
    {d.stage === "paid" && <div className="cd-info"><Glyph name="check" />Выплата зачислена на карту XORUS</div>}
    {d.stage === "dispute" && <div className="cd-info"><Glyph name="shield" />Спор на рассмотрении модератора</div>}
    {active && review && d.role === "customer" ?
      disputing ? <>
        <textarea autoFocus aria-label="Причина спора" rows={3} maxLength={300} value={reason} disabled={busy}
          onChange={e => setReason(e.target.value)} placeholder="Что не совпало с условиями сделки?" />
        {reason.trim().length < 3 && <div className="cd-info" role="status">Укажи причину спора — минимум 3 символа.</div>}
        <div className="cd-row">
          <button className="cd-primary" disabled={busy || reason.trim().length < 3} onClick={() => onDispute(reason.trim())}>Открыть спор</button>
          <button className="deal-negative" disabled={busy} onClick={() => setDisputing(false)}>Отмена</button>
        </div>
      </> : <div className="cd-row">
        <button className="cd-primary deal-positive" disabled={busy} onClick={onAccept}>Принять и выплатить</button>
        <button disabled={busy} onClick={() => setDisputing(true)}>Спор</button>
      </div>
      : <div className="cd-row">
        {review && d.role === "teen" && <span>Ожидает проверки заказчика</span>}
        <DealLink id={d.id} />
      </div>}
  </article>;
}

export function ChatDeliverSheet({ busy, close, submit }: {
  busy: boolean; close: () => void; submit: (note: string, files: DeliveryFile[]) => void;
}) {
  const [note, setNote] = useState("");
  const { files, attach, reading, pick } = useDeliveryFiles();
  return <Sheet open label="Сдать работу" onClose={close}>
    <div className="cd cd-sheet">
      <h2 className="h2">Сдать работу</h2>
      <textarea rows={4} maxLength={600} aria-label="Описание результата" placeholder="Опиши, что получилось и какие файлы ты прикрепляешь"
        value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
      <span>{deliveryHelp}</span>
      <label>Файлы результата
        <input type="file" multiple accept={resultTypes.map(t => "." + t).join(",")}
          disabled={busy || reading || files.length >= 5} onChange={e => pick(e.currentTarget)} />
      </label>
      {files.map((file, i) => <button key={i} disabled={busy || reading} onClick={() => attach(files.filter((_, n) => n !== i))}>
        Файл {i + 1} · {file.ext.toUpperCase()} · Убрать</button>)}
      <button className="cd-primary deal-positive" disabled={busy || reading || note.trim().length < 3}
        onClick={() => submit(note.trim(), files)}>Сдать работу</button>
      <button className="deal-negative" disabled={busy} onClick={close}>Отмена</button>
    </div>
  </Sheet>;
}
