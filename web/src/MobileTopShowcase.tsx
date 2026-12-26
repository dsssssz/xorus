import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { X_OUTLINES } from "./ui";
import { Icon, plural, rub } from "./ui";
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


// Original «Стык» geometry, viewBox 57 179 862 625 — do not distort.
function TopMark() {
  const id = useId();
  return <svg className="mobile-top-mark" viewBox="57 179 862 625" aria-hidden="true" focusable="false">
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

// Feed already chooses this component below the desktop breakpoint.
export function MobileTopShowcase(props: Props) {
  if (!props.items.length) return null;
  const items = props.items.slice(0, 5);
  return <Deck key={String(props.services) + items.map(item => item.id).join(",")} {...props} items={items} />;
}

type Drag = {
  id: number;
  x: number;
  y: number;
  width: number;
  origin: number;
  lastX: number;
  time: number;
  velocity: number;
  axis?: "x" | "y";
};

const wrap = (value: number, size: number) => ((value % size) + size) % size;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Deck({ items, services, onOpen }: Props) {
  const count = items.length;
  // With two listings, the same neighbour must be available on both sides.
  const cards = count === 2 ? [...items, ...items] : items;
  const size = cards.length;
  const [active, setActive] = useState(0);
  const drag = useRef<Drag | null>(null);
  const deck = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);
  const motion = useRef({ position: 0, target: 0, speed: 0, frame: 0 });

  // One continuous coordinate in card widths, shared by dragging and settling.
  // Recycle offscreen cards only. No content swap at the end of a swipe.
  function paint(position: number) {
    motion.current.position = position;
    const nodes = deck.current?.children;
    if (!nodes) return;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i] as HTMLElement;
      const offset = wrap(i - position + size / 2, size) - size / 2;
      const away = Math.min(1, Math.abs(offset));
      node.style.transform = `translate3d(${offset * 102}%,0,0) perspective(760px) rotateY(${-offset * 9}deg) scale(${1 - .04 * away})`;
      node.style.opacity = String(1 - .24 * away);
    }
  }

  function stop() {
    cancelAnimationFrame(motion.current.frame);
    motion.current.frame = 0;
  }

  function settle(target: number, speed = 0) {
    stop();
    const m = motion.current;
    m.target = target;
    m.speed = speed;
    setActive(wrap(target, size));
    if (reduced() || m.position === target) return paint(target);
    let last = performance.now();
    // Critically damped spring, integrated in real time for 60/120 Hz screens.
    function tick(now: number) {
      const dt = Math.max(0, now - last) / 1000;
      last = now;
      const distance = m.position - target;
      const decay = Math.exp(-21 * dt);
      const impulse = m.speed + 21 * distance;
      const remaining = (distance + impulse * dt) * decay;
      m.speed = (m.speed - 21 * impulse * dt) * decay;
      if (Math.abs(remaining) < .0007 && Math.abs(m.speed) < .02) {
        m.frame = 0;
        paint(target);
        return;
      }
      paint(target + remaining);
      m.frame = requestAnimationFrame(tick);
    }
    m.frame = requestAnimationFrame(tick);
  }

  useLayoutEffect(() => {
    paint(0);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (media.matches) {
        stop();
        paint(motion.current.target);
      }
    };
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      stop();
    };
  }, []);

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || drag.current || count === 1) return;
    const m = motion.current;
    suppressClick.current = Math.abs(m.position - m.target) > .08;
    stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY, width: e.currentTarget.clientWidth,
      origin: m.position, lastX: e.clientX, time: e.timeStamp, velocity: 0
    };
  }

  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
      suppressClick.current = true;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (d.axis !== "x") return;
    const dt = e.timeStamp - d.time;
    if (dt > 0 && e.clientX !== d.lastX) {
      const velocity = (d.lastX - e.clientX) / dt;
      d.velocity = dt > 80 ? velocity : .65 * velocity + .35 * d.velocity;
      d.lastX = e.clientX;
      d.time = e.timeStamp;
    }
    if (!reduced()) paint(d.origin - dx / d.width);
  }

  function end(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const released = e.type === "pointerup";
    if (released) move(e);
    else suppressClick.current = true;
    drag.current = null;
    const m = motion.current;
    if (!released || d.axis !== "x") {
      if (m.position !== m.target) settle(m.target);
      return;
    }
    const dx = d.x - e.clientX;
    const velocity = e.timeStamp - d.time < 85 ? d.velocity : 0;
    const flick = Math.abs(dx) >= 16 && velocity * Math.sign(dx) > .42;
    const commit = flick || Math.abs(dx) > d.width * .22;
    const destination = commit
      ? (dx > 0 ? Math.floor(d.origin + .1) + 1 : Math.ceil(d.origin - .1) - 1)
      : Math.round(d.origin);
    const speed = Math.max(-6, Math.min(6, velocity * 1000 / d.width));
    settle(destination, speed);
  }

  function advance(step: number) {
    if (drag.current || count < 2) return;
    const {position, target, speed, frame} = motion.current;
    // Rapid taps retarget the running spring instead of queuing transitions.
    settle(target + step, frame && speed * (target + step - position) > 0 ? speed : 0);
  }

  const index = active % count;

  return <section className="mobile-top" aria-label={services ? "Топ услуг" : "Топ задач"}
    onKeyDown={e => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      advance(e.key === "ArrowRight" ? 1 : -1);
    }}>
    <button ref={deck} type="button" className="mobile-top-deck"
      onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={end} onLostPointerCapture={end}
      onClick={e => {
        if (!e.detail || !suppressClick.current) onOpen(items[index].id);
      }}>
      {cards.map((item, i) => {
        return <span key={i} className="mobile-top-card" aria-hidden={i !== active}>
          <TopMark/>
          <span className="mobile-top-meta">
            <span className="mobile-top-kicker">Топ</span>
            <span className="mobile-top-brand">XORUS</span>
            <span className="mobile-top-cat">{item.cat}</span>
            <span className="mobile-top-safe"><Icon n="lock" s={12} />Сейф 72ч</span>
            <span className="mobile-top-go" aria-hidden="true"><Icon n="arrow" s={14} sw={2} style={{transform:"rotate(-45deg)"}}/></span>
          </span>
          <span className="mobile-top-title">{item.title.replace(/(\d) (?=\d{3}\b)/g, "$1\u00a0")}</span>
          <span className="mobile-top-price num">
            <strong>{rub(item.price)}</strong>
            {item.days != null && item.days > 0 && <span>{item.days} {plural(item.days, "день", "дня", "дней")}</span>}
          </span>
        </span>;
      })}
    </button>
    {count > 1 && <div className="mobile-top-dots" aria-hidden="true">
      {items.map((item, i) => <i key={item.id} data-current={i === index} />)}
    </div>}
    <span className="mobile-top-sr" aria-live="polite" aria-atomic="true">{(services ? "Топ услуг: " : "Топ задач: ") + (index + 1) + " из " + count}</span>
  </section>;
}
