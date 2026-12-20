import { useEffect, useRef, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";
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

const desktop = "(min-width: 768px)";
const pad = (n: number) => String(n).padStart(2, "0");

export function MobileTopShowcase(props: Props) {
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && !matchMedia(desktop).matches);
  useEffect(() => {
    const media = matchMedia(desktop);
    const update = () => setMobile(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  if (!mobile || !props.items.length) return null;
  const items = props.items.slice(0, 5);
  return <Deck key={String(props.services) + items.map(item => item.id).join(",")} {...props} items={items} />;
}

type Drag = {
  id: number;
  x: number;
  y: number;
  lastX: number;
  time: number;
  velocity: number;
  axis?: "x" | "y";
};

function Deck({ items, services, onOpen }: Props) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(1);
  const drag = useRef<Drag | null>(null);
  const front = useRef<HTMLSpanElement>(null);
  const rear = useRef<HTMLSpanElement>(null);
  const motion = useRef<{ finish: () => void; cancel: () => void } | null>(null);
  const suppressClick = useRef(false);
  const count = items.length;
  const adjacent = (direction: number) => (index + direction + count) % count;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (!media.matches) return;
      motion.current?.finish();
      if (front.current) front.current.style.transform = "";
      if (rear.current) rear.current.style.transform = rear.current.style.opacity = "";
    };
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      motion.current?.cancel();
    };
  }, []);

  function settle(direction: number) {
    const card = front.current;
    const back = rear.current;
    if (!card || !back || drag.current) return;
    // Finish the previous move before responding to another tap, without queuing swipes.
    motion.current?.finish();
    const animations: Animation[] = [];
    const cancel = () => {
      motion.current = null;
      for (const animation of animations) {
        animation.onfinish = null;
        animation.cancel();
      }
      card.style.transform = back.style.transform = back.style.opacity = "";
    };
    const finish = () => {
      cancel();
      if (direction) {
        flushSync(() => {
          setIndex(i => (i + direction + count) % count);
          setStep(1);
        });
      }
    };
    if (reduced() || !card.animate) return finish();

    if (direction) setStep(direction);
    const progress = Number(back.style.opacity || .16);
    const timing: KeyframeAnimationOptions = {
      duration: direction ? 255 - 105 * progress : 240,
      easing: direction ? "cubic-bezier(.22,.72,.24,1)" : "cubic-bezier(.2,1.12,.36,1)",
      fill: "both",
    };
    // Two stable layers. React replaces their content only at the handoff.
    animations.push(card.animate([
      { transform: card.style.transform || "none" },
      { transform: direction ? `translate3d(${-direction * 110}%,0,0) rotate(${-direction * 4}deg)` : "none" },
    ], timing));
    animations.push(back.animate([
      { transform: back.style.transform || rearPose(0), opacity: progress },
      { transform: rearPose(direction ? 1 : 0), opacity: direction ? 1 : .16 },
    ], timing));
    motion.current = { finish, cancel };
    animations[0].onfinish = finish;
  }

  function rearPose(progress: number) {
    return `translate3d(0,${7 * (1 - progress)}px,0) scale(${.955 + .045 * progress})`;
  }

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    suppressClick.current = Boolean(motion.current);
    motion.current?.finish();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      lastX: e.clientX, time: e.timeStamp, velocity: 0
    };
  }

  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      suppressClick.current = true;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (d.axis !== "x" || count === 1) return;
    const elapsed = e.timeStamp - d.time;
    if (elapsed >= 8 && e.clientX !== d.lastX) {
      d.velocity = (e.clientX - d.lastX) / elapsed;
      d.lastX = e.clientX;
      d.time = e.timeStamp;
    }
    const direction = dx < 0 ? 1 : -1;
    if (direction !== step) setStep(direction);
    if (reduced()) return;
    const progress = Math.min(1, Math.abs(dx) / (e.currentTarget.clientWidth * .6));
    if (rear.current) {
      rear.current.style.transform = rearPose(progress);
      rear.current.style.opacity = String(.16 + .84 * progress);
    }
    const angle = Math.max(-3, Math.min(3, dx / 65));
    if (front.current) front.current.style.transform = `translate3d(${dx}px,0,0) rotate(${angle}deg)`;
  }

  function end(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const released = e.type === "pointerup";
    if (released) move(e);
    else suppressClick.current = true;
    drag.current = null;
    if (d.axis !== "x") return;
    const dx = e.clientX - d.x;
    const flick = e.timeStamp - d.time < 85 && Math.abs(dx) >= 16 && d.velocity * Math.sign(dx) > .5;
    const commit = released && (flick || Math.abs(dx) > e.currentTarget.clientWidth * .22);
    settle(commit ? -Math.sign(dx) : 0);
  }

  const label = services ? "услуга" : "задача";
  return <section className="mobile-top" aria-label={services ? "Топ услуг" : "Топ задач"}
    onKeyDown={e => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      if (!drag.current) settle(e.key === "ArrowRight" ? 1 : -1);
    }}>
    <div className="mobile-top-head">
      <strong>Топ сейчас</strong>
      <span className="num" aria-live="polite" aria-atomic="true">{pad(index + 1)} / {pad(count)}</span>
      {count > 1 && <button type="button" aria-label={"Следующая " + label}
        onClick={() => { if (!drag.current) settle(1); }}>
        {items.map((item, i) => <i key={item.id} data-current={i === index} />)}
      </button>}
    </div>
    <button type="button" className="mobile-top-deck" data-stack={count > 1}
      onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={end} onLostPointerCapture={end}
      onClick={e => {
        if (!motion.current && (!e.detail || !suppressClick.current)) onOpen(items[index].id);
      }}>
      {(count > 1 ? [index, adjacent(step)] : [index]).map(i => {
        const item = items[i];
        return <span key={i === index ? "front" : "back"} className="mobile-top-card" aria-hidden={i !== index}
          ref={i === index ? front : rear}>
          <span className="mobile-top-meta">
            <span>{item.cat}</span>
            <span><Icon n="lock" s={12} />Сейф 72ч</span>
            <span aria-hidden="true"><Icon n="arrow" s={14} sw={2} style={{transform:"rotate(-45deg)"}}/></span>
          </span>
          <span className="mobile-top-title">{item.title}</span>
          <span className="mobile-top-price num">
            <strong>{rub(item.price)}</strong>
            {item.days != null && item.days > 0 && <span>{item.days} {plural(item.days, "день", "дня", "дней")}</span>}
          </span>
        </span>;
      })}
    </button>
  </section>;
}
