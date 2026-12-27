import { useId, useRef } from "react";
import { Icon, rub, X_OUTLINES } from "./ui";
import "./mobile-showcase.css";

export type MobileShowcaseItem = {
  id: number;
  title: string;
  price: number;
  cat: string;
  days?: number;
  responses?: number;
  verified?: boolean;
};

type Props = {
  items: MobileShowcaseItem[];
  services: boolean;
  onOpen: (id: number) => void;
};


// Original «Стык» geometry, viewBox 57 179 862 625 - do not distort.
function TopMark() {
  const id = useId();
  return <svg className="top-slide-mark" viewBox="57 179 862 625" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id} x1="12%" y1="8%" x2="86%" y2="92%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="48%" stopColor="#E3E6EA" />
        <stop offset="100%" stopColor="#AEB6C0" />
      </linearGradient>
    </defs>
    <g transform="translate(0 28)" fill="#050608" opacity="0.55">
      {X_OUTLINES.map((points, i) => <polygon key={"u" + i} points={points.map(pair => pair.join(",")).join(" ")} />)}
    </g>
    <g fill={`url(#${id})`} stroke="rgba(255,255,255,0.46)" strokeWidth="9" strokeLinejoin="miter">
      {X_OUTLINES.map((points, i) => <polygon key={i} points={points.map(pair => pair.join(",")).join(" ")} />)}
    </g>
  </svg>;
}

export function MobileTopShowcase({ items, services, onOpen }: Props) {
  const startX = useRef(0);
  const swiped = useRef(false);
  if (!items.length) return null;
  const slides = items.slice(0, 5);

  return <div className="mobile-top">
    <div className="mobile-top-deck top-rail" role="group"
      aria-label={services ? "Топ услуг" : "Топ задач"}
      key={String(services) + slides.map(item => item.id).join(",")}
      onPointerDown={event => {
        startX.current = event.clientX;
        swiped.current = false;
      }}
      onPointerMove={event => {
        if (event.buttons && Math.abs(event.clientX - startX.current) > 8) swiped.current = true;
      }}
      onPointerCancel={() => { swiped.current = true; }}>
      {slides.map(item => <button key={item.id} type="button" className="top-slide"
        aria-label={`${item.title}, ${rub(item.price)}`}
        onClick={event => {
          if (!event.detail || !swiped.current) onOpen(item.id);
        }}>
        <span className="top-slide-head">
          <span className="top-slide-chip">ТОП</span>
          <span className="top-slide-category">{item.cat}</span>
          <Icon n="arrow" s={16} sw={1.5} />
        </span>
        <span className="top-slide-title">{item.title}</span>
        <span className="top-slide-price">
          <strong className="num">{rub(item.price)}</strong>
          {item.days != null && item.days > 0 && <span>{item.days} дн.</span>}
        </span>
        <TopMark />
      </button>)}
    </div>
  </div>;
}
