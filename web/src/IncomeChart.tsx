import {NumberFlip} from "./NumberFlip";
import { WalletAmount, WalletPanel } from "./WalletPanel";
import {useMoney} from "./Money";
import { useCompactLayout } from "./useCompactLayout";
import { SilverBubble } from "./SilverBubble";
import React, { useId, useMemo, useState } from "react";
import { plural, rub } from "./ui";
import "./income-chart.css";

type Operation = { id?: number; at: number; amount: number; type: string; title?: string | null; note?: string | null };
const statuses: Record<string, string> = {
  release: "Зачислено", hold: "В резерве", withdraw: "Вывод",
  topup: "Пополнение", refund: "Возврат", withdraw_fee: "Комиссия"
};
const date = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "Europe/Moscow" });
const shortDate = (at: number) => date.format(at).replace(/\.$/, "");
const title = (op: Operation) => op.title?.trim() || op.note?.trim() ||
  (op.type === "release" ? "Выплата за сделку" : statuses[op.type] || "Операция");
const compact = (n: number) => n >= 10000 ? Math.round(n / 1000) + "k ₽" : rub(Math.round(n));

// Fritsch–Carlson monotone cubic: no overshoot, no humps between points.
function monotone(p: { x: number; y: number }[]) {
  const n = p.length;
  if (!n) return "";
  if (n === 1) return "M" + p[0].x + " " + p[0].y;
  const d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1].y - p[i].y) / (p[i + 1].x - p[i].x));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let out = "M" + p[0].x.toFixed(2) + " " + p[0].y.toFixed(2);
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1].x - p[i].x) / 3;
    out += " C" + (p[i].x + h).toFixed(2) + " " + (p[i].y + m[i] * h).toFixed(2) + "," +
      (p[i + 1].x - h).toFixed(2) + " " + (p[i + 1].y - m[i + 1] * h).toFixed(2) + "," +
      p[i + 1].x.toFixed(2) + " " + p[i + 1].y.toFixed(2);
  }
  return out;
}

const TOP = 10, BOTTOM = 92;
type IncomeProps = { compact?:boolean; items: Operation[]; held?: number };

export function IncomeChart(props: IncomeProps) {
  return useCompactLayout() || props.compact ? <MobileIncome {...props}/> : <DesktopIncome {...props}/>;
}

const moscowDay = (at: number) => Math.floor((at + 3 * 3600000) / 86400000);

function MobileIncome({ items, held }: IncomeProps) {
  const money=useMoney(rub);
  const [days, setDays] = useState(30);
  const gradient = useId();
  const today = moscowDay(Date.now());
  const daily = new Map<number, number>();
  let total = 0, count = 0, withdrawn = 0;
  let latest: Operation | undefined;
  for (const op of items) {
    if (op.type === "withdraw") withdrawn += Math.abs(op.amount);
    if (op.type !== "release") continue;
    if (!latest || op.at > latest.at) latest = op;
    const day = moscowDay(op.at);
    if (days && day <= today - days) continue;
    total += op.amount;
    count++;
    daily.set(day, (daily.get(day) ?? 0) + op.amount);
  }
  const dates = [...daily.keys()].sort((a,b) => a-b);
  const start = days ? today - days : (dates[0] ?? today) - 1;
  const points = [{ x: 2, y: 42 }];
  let sum = 0;
  const x = (day: number) => 2 + 97 * (day - start) / (today - start);
  for (const day of dates) {
    const prev = points[points.length - 1];
    if (x(day - 1) > prev.x) points.push({ x: x(day - 1), y: prev.y });
    sum += daily.get(day)!;
    points.push({ x: x(day), y: 42 - 37 * sum / (total || 1) });
  }
  const end = total ? 5 : 42;
  if (points[points.length - 1].x < 99) points.push({ x: 99, y: end });
  const line = monotone(points);
  const ink = count ? "#0B0C0E" : "#B8BEC7";
  return <section className="income-kpi num" aria-label="Доход">
    <WalletPanel id="income" title="Доход" summary={<>
      <WalletAmount value={money(total)}/>
      <svg className="wallet-spark" viewBox="0 0 104 48" preserveAspectRatio="none" aria-hidden="true">
        <path d={line} fill="none" stroke="#828b98" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
        <ellipse cx="99" cy={end} rx="2" ry="5" fill="#525b68"/>
      </svg>
      <span>В резерве {held == null ? "—" : money(held)}</span>
    </>}
      header={<div className="kpi-head"><h2>Доход</h2>За {days ? days + " дней" : "всё время"}</div>}>
      <div className="kpi-summary" aria-live="polite">
        <div>
          <strong><NumberFlip value={total} format={money}/></strong>
          <b>{count} {plural(count, "сделка", "сделки", "сделок")}</b>
          {count > 0 && <> · ср. чек {money(Math.round(total / count))}</>}
        </div>
        <svg width="104" height="48" viewBox="0 0 104 48" aria-hidden="true">
          {count > 0 && <>
            <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#8E959F" stopOpacity=".32"/>
              <stop offset="1" stopColor="#8E959F" stopOpacity="0"/>
            </linearGradient></defs>
            <path d={line + "V48H2Z"} fill={`url(#${gradient})`}/>
          </>}
          <path d={line} fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round"/>
          <circle cx="99" cy={end} r={count ? 4 : 3} fill={ink} stroke="white" strokeWidth="1.5"/>
        </svg>
      </div>
      <div className="kpi-period" role="group" aria-label="Период">
        {[7,30,0].map(n => <button key={n} type="button" aria-pressed={days === n}
          onClick={() => setDays(n)}>{n ? n + " дней" : "Всё время"}</button>)}
      </div>
      <div className="kpi-chips">
        <span>Последняя<b>{latest ? "+" + money(latest.amount) : "—"}</b></span>
        <span>В резерве<b>{held == null ? "—" : money(held)}</b></span>
        <span>Выведено<b>{money(withdrawn)}</b></span>
      </div>
    </WalletPanel>
  </section>;
}

function DesktopIncome({ items }: IncomeProps) {
  const uid = useId().replace(/:/g, "");
  const [days, setDays] = useState(0);
  const [index, select] = useState<number | null>(null);
  const sorted = useMemo(() => [...items].sort((a, b) => b.at - a.at), [items]);
  const chart = useMemo(() => {
    const start = days ? Date.now() - days * 86400000 : -Infinity;
    const releases = sorted.filter(op => op.type === "release" && op.at >= start).reverse();
    let run = 0;
    const raw = releases.map(op => ({ op, cumulative: (run += Math.max(0, op.amount)) }));
    const max = Math.max(1, run) * 1.08;
    const t0 = raw[0]?.op.at ?? 0, t1 = raw[raw.length - 1]?.op.at ?? 0, span = Math.max(1, t1 - t0);
    const base = raw.length === 1 ? [{ x: 0, y: BOTTOM }] : [];
    const points = raw.map((r, i) => ({ ...r, x: raw.length === 1 ? 100 : 2 + 96 * (raw.length > 1 && t1 > t0 ? (r.op.at - t0) / span : i / (raw.length - 1)),
      y: BOTTOM - (BOTTOM - TOP) * r.cumulative / max }));
    const line = monotone([...base, ...points]);
    const ticks = raw.length ? [t0, t0 + span / 2, t1].map(at => shortDate(at)) : [];
    return { points, line, total: run, max, ticks, avg: raw.length ? run / raw.length : 0 };
  }, [sorted, days]);

  const { points, line, total, max, ticks, avg } = chart;
  const count = points.length;
  const active = index === null ? undefined : points[index];
  const last = points[count - 1];
  const reset = () => select(null);
  function scrub(e: React.PointerEvent<HTMLDivElement>) {
    if (!count || !e.isPrimary || (e.pointerType !== "mouse" && !e.currentTarget.hasPointerCapture(e.pointerId))) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * 100;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(points[best].x - x)) best = i; });
    select(best);
  }
  const pointOf = (op: Operation) => points.findIndex(p => p.op === op);
  const cut = active ? active.x : 100;
  const pill = active ? Math.min(84, Math.max(16, active.x)) : 0;

  return <section className="card bento-card income-chart num" aria-label="Доход">
    <div className="income-head">
      <h2 className="h2">Доход</h2>
      <div role="group" aria-label="Период">
        <SilverBubble />
        {[7, 30, 0].map(n => <button key={n} aria-pressed={days === n}
          onClick={() => { reset(); setDays(n); }}>{n ? n + "Д" : "Всё"}</button>)}
      </div>
    </div>
    <div className="income-top">
      <div className="income-value">{rub(active ? active.cumulative : total)}</div>
      {count > 0 && <span className="income-badge">{active ? "+" + rub(active.op.amount) + " за сделку"
        : count > 1 ? "Средний чек · " + rub(Math.round(avg)) : "+" + rub(last.op.amount) + " последняя"}</span>}
    </div>
    <div className="income-caption">{active ? shortDate(active.op.at) + " · " + title(active.op)
      : (days ? "За " + days + " дней" : "За всё время") + " · " + count + " " + plural(count, "сделка", "сделки", "сделок")}</div>

    <div className={"income-plot" + (active ? " is-scrub" : "")} role={count ? "slider" : undefined} tabIndex={count ? 0 : undefined}
      aria-label="Выплаты по сделкам" aria-valuemin={count ? 1 : undefined} aria-valuemax={count || undefined}
      aria-valuenow={index !== null ? index + 1 : count || undefined}
      aria-valuetext={active && [shortDate(active.op.at), title(active.op), rub(active.cumulative)].join(", ")}
      onKeyDown={e => {
        if (e.key === "Escape") reset();
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          select(i => Math.max(0, Math.min(count - 1, (i ?? count - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
        }
      }}
      onFocus={() => select(count ? count - 1 : null)} onBlur={reset}
      onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
      onPointerMove={scrub} onPointerUp={reset} onPointerCancel={reset} onPointerLeave={reset}>
      <div className="income-grid" aria-hidden="true">
        {[1, .5, 0].map(f => <div key={f} style={{ top: (BOTTOM - (BOTTOM - TOP) * f) + "%" }}>
          <em>{f ? compact(max * f) : "0 ₽"}</em></div>)}
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {count ? <>
          <defs>
            <linearGradient id={"g" + uid} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".1"/>
              <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
            </linearGradient>
            <clipPath id={"l" + uid}><rect x="-1" y="-5" width={cut + 1} height="110"/></clipPath>
            <clipPath id={"r" + uid}><rect x={cut} y="-5" width={101 - cut} height="110"/></clipPath>
          </defs>
          <path d={line + " L" + (last.x) + " " + BOTTOM + " L" + (points[0].x) + " " + BOTTOM + " Z"} fill={"url(#g" + uid + ")"} clipPath={"url(#l" + uid + ")"}/>
          <path d={line} className="income-line" clipPath={"url(#l" + uid + ")"}/>
          <path d={line} className="income-line dim" clipPath={"url(#r" + uid + ")"}/>
          {active && <line x1={active.x} x2={active.x} y1="0" y2={BOTTOM} className="income-cross"/>}
        </> : <path d={"M0 " + BOTTOM + "H100"} className="income-line dim"/>}
      </svg>
      {active && <>
        <i className="income-dot" style={{ left: `calc((100% - 44px) * ${active.x / 100})`, top: active.y + "%" }}/>
        <b className="income-pill" style={{ left: `calc((100% - 44px) * ${pill / 100})` }}>{shortDate(active.op.at)} · +{rub(active.op.amount)}</b>
      </>}
      {!count && <span className="income-empty">Первая закрытая сделка появится на графике</span>}
    </div>
    <div className="income-axis" aria-hidden="true">{ticks.map((t, i) => <span key={i}>{t}</span>)}</div>

    <div className="income-list">
      {sorted.slice(0, 4).map((op, i) => {
        const pi = pointOf(op);
        return <div className={"income-row" + (active && active.op === op ? " is-on" : "")} key={op.id ?? i}
          onPointerEnter={() => pi >= 0 && select(pi)} onPointerLeave={reset}
          onClick={() => pi >= 0 && select(index === pi ? null : pi)}>
          <span>{shortDate(op.at)}</span><strong title={title(op)}>{title(op)}</strong>
          <small>{statuses[op.type] || "Операция"}</small>
          <b>{op.amount < 0 ? "−" : "+"}{rub(Math.abs(op.amount))}</b>
        </div>;
      })}
    </div>
  </section>;
}
