import {rememberCard} from "./motion";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { CARD_SKINS, useCardSkin } from "./cardSkins";
import { XorusCardVisual } from "./XorusWalletCard";
import { Icon, plural } from "./ui";

export type PassTask = {
  id: number;
  title: string;
  cat: string;
  price: number;
  days?: number;
};

type Props = {
  tasks: PassTask[];
  count: number;
  maxPrice: number;
  services?: boolean;
  tone: (cat: string) => string;
  onOpenTask: (id: number) => void;
  onHoverTask: (task: PassTask | null) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function HeroPassCarousel({ tasks, count, maxPrice, services, tone, onOpenTask, onHoverTask }: Props) {
  const [skinId] = useCardSkin();
  const skin = CARD_SKINS[skinId];
  const n = tasks.length;
  const [baseIdx, setBaseIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hovered, setHovered] = useState<PassTask | null>(null);
  const [interacted, setInteracted] = useState(false);

  const sceneRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const phys = useRef({
    pos: 0,
    vel: 0,
    target: 0,
    dragging: false,
    startX: 0,
    startPos: 0,
    lastX: 0,
    lastT: 0,
    moved: false,
    suppressUntil: 0,
    hoveredSlot: null as number | null,
    raf: 0,
    lastFrame: 0,
    wheelTimer: 0 as any,
    lastTap: null as Pick<PointerEvent,"timeStamp"|"clientX"|"clientY"|"pointerType"> | null,
    base: 0,
    rx: 256,
    ptrX: 0,
    ptrY: 0,
    smoothPtrX: 0,
    smoothPtrY: 0,
    gyroY: 0,
    gyroZ: 0,
  });

  const slots = useMemo(() => {
    if (!n) return [];
    const out: { slot: number; task: PassTask; key: string }[] = [];
    for (let s = baseIdx - Math.min(2,Math.floor((n-1)/2)), end=s+Math.min(n,6); s < end; s++) {
      const idx = ((s % n) + n) % n;
      const task = tasks[idx];
      out.push({ slot: s, task, key: n >= 6 ? String(task.id) : String(s) });
    }
    return out;
  }, [baseIdx, n, tasks]);

  const applyCardGyro = (dt: number) => {
    const st = phys.current;
    const tilt = tiltRef.current;
    if (!tilt) return;

    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const k = Math.min(1, dt * (reduced ? 18 : 8.5));
    st.smoothPtrX += (st.ptrX - st.smoothPtrX) * k;
    st.smoothPtrY += (st.ptrY - st.smoothPtrY) * k;

    const wantGyroY = reduced ? 0 : clamp(-st.vel * 4.2, -15, 15);
    const wantGyroZ = reduced ? 0 : clamp(-st.vel * 0.75, -2.8, 2.8);
    st.gyroY += (wantGyroY - st.gyroY) * Math.min(1, dt * 14);
    st.gyroZ += (wantGyroZ - st.gyroZ) * Math.min(1, dt * 14);

    const hasHover = !st.dragging && st.hoveredSlot !== null;
    const rotY = reduced ? 0 : (hasHover ? -3.5 : (-6 + st.smoothPtrX * 9.5 + st.gyroY));
    const rotX = reduced ? 0 : (hasHover ? 1.8 : (4.2 - st.smoothPtrY * 7.2));
    const rotZ = hasHover ? 0 : st.gyroZ;
    const tz = hasHover ? 8 : 26;
    const sc = hasHover ? 0.968 : 1;

    tilt.style.transform = `translateZ(${tz}px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${sc})`;

    const orbitSweep = ((st.pos * 38) % 100 + 100) % 100;
    const gx = clamp(-10 + st.smoothPtrX * 18 + clamp(-st.vel * 3.8, -20, 20) + Math.sin((orbitSweep / 100) * Math.PI * 2) * 10, -28, 28);
    const gy = clamp(-8 + st.smoothPtrY * 14, -22, 22);
    const sheens = tilt.querySelectorAll<HTMLElement>(".xcard-sheen");
    for (let i = 0; i < sheens.length; i++) {
      sheens[i].style.transform = `translate3d(${gx.toFixed(2)}%, ${gy.toFixed(2)}%, 0)`;
    }
  };

  const applyPoses = () => {
    const st = phys.current;
    const rx = st.rx;
    cardRefs.current.forEach((el, slot) => {
      const d = (slot - 0.5) - st.pos;
      const ad = Math.abs(d);
      const isHover = !st.dragging && st.hoveredSlot === slot && Math.abs(st.vel) < 0.35 && ad >= 0.32 && ad <= 0.72;

      const x = d * rx * 2.02 * (1 - 0.08 * Math.min(ad * ad, 2.2));
      const y = d * 32;
      const peak = Math.exp(-Math.pow((ad - 0.5) / 0.42, 2));
      const z = -92 + peak * 104;
      const rotY = -d * 22;
      const rotZ = d * 6.8;
      const scale = 0.84 + peak * 0.16;

      let opacity: number;
      if (ad > 1.32) opacity = 0;
      else if (ad > 0.65) opacity = Math.max(0, 1 - (ad - 0.65) / 0.67);
      else opacity = 0.44 + 0.56 * Math.min(1, ad / 0.42);

      if (isHover) {
        const pullX = x + (d < 0 ? 28 : -28);
        el.style.transform = `translate3d(${pullX.toFixed(1)}px, ${(y - 8).toFixed(1)}px, 74px) rotateY(0deg) rotateZ(0deg) scale(1.045)`;
        el.style.opacity = "1";
        el.style.zIndex = "22";
        el.style.pointerEvents = "auto";
        el.classList.add("is-hover");
      } else {
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = ad < 0.34 ? "2" : "5";
        el.style.pointerEvents = opacity > 0.62 && ad >= 0.32 ? "auto" : "none";
        el.classList.remove("is-hover");
      }
    });
  };

  const syncBase = () => {
    const st = phys.current;
    const nextBase = Math.floor(st.pos);
    if (nextBase !== st.base) {
      st.base = nextBase;
      setBaseIdx(nextBase);
    }
  };

  const startLoop = () => {
    const st = phys.current;
    if (st.raf) return;
    st.lastFrame = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - st.lastFrame) / 1000));
      st.lastFrame = now;

      if (!st.dragging) {
        const stiffness = 148;
        const damping = 18.5;
        const acc = (st.target - st.pos) * stiffness - st.vel * damping;
        st.vel += acc * dt;
        st.pos += st.vel * dt;
      }

      syncBase();
      applyPoses();
      applyCardGyro(dt);

      const settled =
        !st.dragging &&
        Math.abs(st.target - st.pos) < 0.0012 &&
        Math.abs(st.vel) < 0.004 &&
        Math.abs(st.gyroY) < 0.03 &&
        Math.abs(st.gyroZ) < 0.02 &&
        Math.abs(st.ptrX - st.smoothPtrX) < 0.004 &&
        Math.abs(st.ptrY - st.smoothPtrY) < 0.004;

      if (settled) {
        st.pos = st.target;
        st.vel = 0;
        st.gyroY = 0;
        st.gyroZ = 0;
        st.smoothPtrX = st.ptrX;
        st.smoothPtrY = st.ptrY;
        syncBase();
        applyPoses();
        applyCardGyro(0.016);
        st.raf = 0;
        return;
      }

      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  };

  useEffect(() => {
    applyPoses();
    applyCardGyro(0.016);
  }, [slots]);

  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) {
        phys.current.rx = Math.min(268, Math.max(198, w * 0.375));
        applyPoses();
        applyCardGyro(0.016);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 2) return;
      e.preventDefault();
      const st = phys.current;
      st.pos += e.deltaX / 260;
      st.vel = clamp(e.deltaX / 24, -10, 10);
      st.target = Math.round(st.pos);
      setInteracted(true);
      syncBase();
      applyPoses();
      startLoop();
      clearTimeout(st.wheelTimer);
      st.wheelTimer = setTimeout(() => {
        st.target = Math.round(st.pos);
        startLoop();
      }, 130);
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(phys.current.raf);
      clearTimeout(phys.current.wheelTimer);
    };
  }, []);

  const stepTo = (delta: number) => {
    const st = phys.current;
    st.target = Math.round(st.target) + delta;
    setInteracted(true);
    startLoop();
  };

  const triggerFlip = () => {
    setFlipped(v => !v);
    setInteracted(true);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest(".vx5-best-btn")) return;
    const st = phys.current;
    st.dragging = true;
    st.startX = e.clientX;
    st.startPos = st.pos;
    st.lastX = e.clientX;
    st.lastT = performance.now();
    st.vel = 0;
    st.moved = false;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = phys.current;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      st.ptrX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      st.ptrY = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
      startLoop();
    }
    if (!st.dragging) return;
    const dx = e.clientX - st.startX;
    const now = performance.now();
    const dt = Math.max(0.004, (now - st.lastT) / 1000);
    const instVel = -(e.clientX - st.lastX) / (dt * 230);
    st.vel = clamp(st.vel * 0.55 + instVel * 0.45, -14, 14);
    st.lastX = e.clientX;
    st.lastT = now;

    if (!st.moved && Math.abs(dx) > 7) {
      st.moved = true;
      st.lastTap = null;
      st.hoveredSlot = null;
      setHovered(null);
      onHoverTask(null);
      setInteracted(true);
      e.currentTarget.classList.add("dragging");
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    }
    if (st.moved) {
      st.pos = st.startPos - dx / 230;
      st.target = st.pos;
      syncBase();
      applyPoses();
      applyCardGyro(dt);
    }
  };

  const onPointerLeave = () => {
    const st = phys.current;
    st.ptrX = 0;
    st.ptrY = 0;
    startLoop();
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = phys.current;
    if (!st.dragging) return;
    if (e.type === "pointercancel") st.lastTap = null;
    st.dragging = false;
    e.currentTarget.classList.remove("dragging");
    if (st.moved) {
      st.suppressUntil = Date.now() + 260;
      st.target = Math.round(st.pos + st.vel * 0.24);
      startLoop();
    }
  };

  const activeDot = ((baseIdx % 5) + 5) % 5;

  return <div className="vx5-center">
    <div
      ref={sceneRef}
      className={"vx5-scene vx5-orbit" + (hovered ? " has-hover" : "")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {slots.map(({ slot, task, key }) => (
        <button
          key={key}
          ref={(el) => {
            if (el) cardRefs.current.set(slot, el);
            else cardRefs.current.delete(slot);
          }}
          type="button"
          className="vx5-glass vx5-orbit-card"
          onMouseEnter={() => {
            if (phys.current.dragging) return;
            phys.current.hoveredSlot = slot;
            setHovered(task);
            onHoverTask(task);
            applyPoses();
            startLoop();
          }}
          onMouseLeave={() => {
            if (phys.current.hoveredSlot === slot) {
              phys.current.hoveredSlot = null;
              setHovered(null);
              onHoverTask(null);
              applyPoses();
              startLoop();
            }
          }}
          onClick={(e) => {
            if (Date.now() < phys.current.suppressUntil) return;
            if(!services)rememberCard(task.id,e.currentTarget);
            onOpenTask(task.id);
          }}
        >
          <span className="vx5-g-cat">
            <i className="vx5-dot" style={{ background: tone(task.cat) }} />
            {task.cat}
          </span>
          <span className="vx5-g-title">{task.title}</span>
          <div className="vx5-g-foot">
            <strong className="vx5-g-price num">{task.price.toLocaleString("ru-RU")} ₽</strong>
            <span className="vx5-g-arrow" aria-hidden="true"><Icon n="arrow" s={16} sw={2}/></span>
          </div>
        </button>
      ))}

      {/* Layer 1: Gentle idle levitation */}
      <div className="hero-pass-float">
        {/* Layer 2: rAF-driven cursor tilt + live gyroscopic coupling to carousel spin */}
        <div
          ref={tiltRef}
          className={"hero-pass-tilt vx5-card-tilt" + (hovered ? " synced" : "")}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? "Перевернуть карту XORUS Centurion на лицевую сторону" : "Перевернуть карту XORUS Centurion на оборот"}
          onPointerUp={(e) => {
            if (!e.isPrimary || e.button !== 0 || phys.current.moved) return;
            if ((e.target as HTMLElement).closest(".vx5-best-btn")) return;
            const last = phys.current.lastTap;
            if (last && last.pointerType === e.pointerType && e.timeStamp - last.timeStamp < 340 &&
                Math.hypot(last.clientX - e.clientX, last.clientY - e.clientY) < 30) {
              phys.current.lastTap = null;
              triggerFlip();
            } else {
              phys.current.lastTap = e.nativeEvent;
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); triggerFlip(); }
            else if (e.key === "ArrowRight") { e.preventDefault(); stepTo(1); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); stepTo(-1); }
          }}
        >
          {/* Layer 3: Pure GPU-composited 180deg flip */}
          <div className={"hero-pass-flipper vx5-flipper" + (flipped ? " flipped" : "")}>
            <XorusCardVisual
              skin={skin}
              variant="hero"
              primaryValue={hovered ? hovered.price.toLocaleString("ru-RU") + " ₽" : "ДО " + maxPrice.toLocaleString("ru-RU") + " ₽"}
              secondaryLine={hovered ? hovered.cat.toUpperCase() : count + " " + (services?plural(count,"УСЛУГА","УСЛУГИ","УСЛУГ"):plural(count, "ЗАДАЧА", "ЗАДАЧИ", "ЗАДАЧ"))}
              ribbonTop="SAFE DEAL"
              ribbonBottom="72H"
              backStats={[
                { strong: "0%", label: "исполнителю" },
                { strong: "72ч", label: "на проверку" },
                { strong: "500 ₽", label: "мин. бюджет" },
              ]}
              backAction={{
                label: <>{services?"ОТКРЫТЬ УСЛУГУ":"ОТКРЫТЬ ЗАДАЧУ"} <Icon n="arrow" s={12} sw={2}/></>,
                onClick: () => {
                  if (!tasks[0]) return;
                  if (!services && tiltRef.current) rememberCard(tasks[0].id,tiltRef.current);
                  onOpenTask(tasks[0].id);
                },
              }}
              showFilament
              valKey={hovered ? hovered.id : "base"}
            />
          </div>
        </div>
      </div>
    </div>

    <div className="vx5-gesture-meta" aria-hidden="true">
      <div className="vx5-dots">
        {[0, 1, 2, 3, 4].map(i => <i key={i} className={activeDot === i ? "on" : ""} />)}
      </div>
    </div>
  </div>;
}
