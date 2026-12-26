import {Cover} from "./Platform";
import {badges} from "../../shared/reviews";
import React, { useState } from "react";
import { feedback, type Reputation } from "../../shared/reviews";
import { call } from "./api";
import { Sheet, toast, plural } from "./ui";
import type { Deal } from "./offer";

export function History({ info, own = false, compact = false }: { info?: Reputation; own?: boolean; compact?: boolean }) {
  const [open, show] = useState(false);
  if (!info) return null;
  const title = info.portfolio ? "Отзывы и портфолио" : "Репутация заказчика";
  const summary = info.count ? "★ " + info.rating + " · " + info.count + " " + plural(info.count, "отзыв", "отзыва", "отзывов") : "Пока нет оценок";
  return <>
    <button className="show-history" onClick={() => show(true)}>{compact ? (info.portfolio ? title : "Открыть отзывы") : title + " · " + summary}</button>
    <Sheet open={open} onClose={() => show(false)} label={title}>
      <div className="sect"><h2 className="h2">{title}</h2><button className="btn ghost sm" onClick={() => show(false)}>Закрыть</button></div>
      <Cover name={info.cover}/>
      {info.badge && <p>★ {badges(info).find(x=>x.label===info.badge && x.unlocked)?.name}</p>}
      {info.verified && <p>✓ Профиль проверен модератором XORUS</p>}
      {info.since && <p>На XORUS с {new Date(info.since).toLocaleDateString("ru-RU", {month:"long",year:"numeric"})}</p>}
      <p>Завершено сделок — {info.completed}. {summary}</p>
      {info.recent.map((review,i) => <p className="note" key={i}>★ {review.score} · {review.note}</p>)}
      {info.portfolio && <>
        <h3>Портфолио</h3>
        {own && <p className="mut">В завершённой сделке нажми «В портфолио». Заказчики в твоих чатах увидят названия и категории последних 12 выбранных работ.</p>}
        {!info.portfolio.length && <p>Работ пока нет.</p>}
        <div className={info.layout==="tiles"?"portfolio-tiles":""}>{info.portfolio.map((item,i) => <p key={i} className="card"><b>{item.title}</b><br/>{item.cat}</p>)}</div>
      </>}
    </Sheet>
  </>;
}

export function DealFeedback({ deal, reload }: { deal: Deal; reload: () => void }) {
  const [score, rate] = useState(0);
  const [note, select] = useState("");
  const [busy, setBusy] = useState(false);
  // Older Workers do not return review. Never promise a save they cannot perform.
  if ((deal.stage !== "paid" && deal.stage !== "split") || deal.review === undefined) return null;
  async function submit(action: string, body: unknown) {
    setBusy(true);
    try {
      await call("/deals/" + deal.id + "/" + action, body);
      await reload();
      toast(action === "review" ? "Отзыв сохранён" : "Портфолио обновлено");
    } catch (e) { toast(e instanceof Error ? e.message : "Не удалось сохранить"); }
    finally { setBusy(false); }
  }
  return <section className="card feedback">
    {deal.review ? <b>Твой отзыв · ★ {deal.review.score} · {deal.review.note}</b> : !deal.frozen && <>
      <b>Как прошла работа с {deal.role === "teen" ? "заказчиком" : "исполнителем"}?</b>
      <div className="stars">{[1,2,3,4,5].map(n => <button key={n} onClick={() => rate(n)} aria-label={n + " из 5"} aria-pressed={score === n}>{n <= score ? "★" : "☆"}</button>)}</div>
      <select className="input" aria-label="Отзыв" value={note} onChange={e => select(e.target.value)}>
        <option value="">Выбери отзыв</option>
        {feedback.map(v => <option key={v}>{v}</option>)}
      </select>
      <p className="mut">Оценку и отзыв можно оставить один раз. Они появятся в профиле участника без твоего имени.</p>
      <button className="btn black sm btn-action" disabled={busy || !score || !note} onClick={() => submit("review",{score,note})}>Оставить отзыв</button>
    </>}
    {deal.role === "teen" && (!deal.frozen || deal.featured) && <div>
      <p className="mut">Заказчики в твоих чатах увидят только название задачи и категорию.</p>
      <button className="btn line sm" disabled={busy} onClick={() => submit("portfolio",{visible:!deal.featured})}>{deal.featured ? "Убрать из портфолио" : "В портфолио"}</button>
    </div>}
  </section>;
}
