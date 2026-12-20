import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
    wheelTime: -Infinity,
    wheelDistance: 0,
    pointer: null as number | null,
    lifts: new Map<number, number>(),
    reduced: false,
    lastTap: 0,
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
    for (let s = baseIdx - 2; s <= baseIdx + 3; s++) {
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

    const k = 1 - Math.exp(-14 * dt);
    st.smoothPtrX += (st.ptrX - st.smoothPtrX) * k;
    st.smoothPtrY += (st.ptrY - st.smoothPtrY) * k;

    const wantGyroY = clamp(-st.vel * 3.8, -14, 14);
    const wantGyroZ = clamp(-st.vel * 0.7, -2.5, 2.5);
    st.gyroY += (wantGyroY - st.gyroY) * k;
    st.gyroZ += (wantGyroZ - st.gyroZ) * k;

    const lift = Math.max(0, ...st.lifts.values());
    const rotY = -4 + (-2.5 + st.smoothPtrX * 8.5 + st.gyroY) * (1 - lift);
    const rotX = 2 + (2.5 - st.smoothPtrY * 6.5) * (1 - lift);
    const rotZ = st.gyroZ * (1 - lift);
    const tz = 26 - 18 * lift;
    const sc = 1 - .032 * lift;

    tilt.style.transform = `translateZ(${tz}px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${sc})`;

    const orbitSweep = ((st.pos * 38) % 100 + 100) % 100;
    const gx = clamp(-10 + st.smoothPtrX * 18 + clamp(-st.vel * 3.8, -20, 20) + Math.sin((orbitSweep / 100) * Math.PI * 2) * 10, -28, 28);
    const gy = clamp(-8 + st.smoothPtrY * 14, -22, 22);
    const sheens = tilt.querySelectorAll<HTMLElement>(".xcard-sheen");
    for (let i = 0; i < sheens.length; i++) {
      sheens[i].style.transform = `translate3d(${gx.toFixed(2)}%, ${gy.toFixed(2)}%, 0)`;
    }
  };

  // Position and hover share one clock so leaving or reversing never restarts a CSS transition.
  const applyPoses = (dt = 0) => {
    let moving = false;
    const st = phys.current;
    const rx = st.rx;
    for (const slot of st.lifts.keys()) {
      if (!cardRefs.current.has(slot)) st.lifts.delete(slot);
    }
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

      const goal = isHover && !st.reduced ? 1 : 0;
      const prev = st.lifts.get(slot) ?? 0;
      let lift = goal + (prev - goal) * Math.exp(-19 * dt);
      if (st.reduced || Math.abs(lift - goal) < .002) lift = goal;
      else moving = true;
      if (lift) st.lifts.set(slot, lift);
      else st.lifts.delete(slot);

      const tx = x - Math.sign(d) * 9 * lift;
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${(y - 3 * lift).toFixed(2)}px, ${(z + 52 * lift).toFixed(2)}px) rotateY(${(rotY * (1 - lift)).toFixed(2)}deg) rotateZ(${(rotZ * (1 - lift)).toFixed(2)}deg) scale(${(scale + .04 * lift).toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
      el.style.zIndex = lift > .12 ? "22" : ad < .34 ? "2" : "5";
      const interactive = opacity > .62 && ad >= .32;
      el.style.pointerEvents = interactive ? "auto" : "none";
      el.tabIndex = interactive ? 0 : -1;
      el.classList.toggle("is-hover", isHover);
    });
    return moving;
  };

  const syncBase = () => {
    const st = phys.current;
    const nextBase = Math.round(st.pos);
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
      const dt = Math.min(0.100, Math.max(0.001, (now - st.lastFrame) / 1000));
      st.lastFrame = now;

      if (st.reduced) {
        st.pos = st.target;
        st.vel = st.ptrX = st.ptrY = st.smoothPtrX = st.smoothPtrY = st.gyroY = st.gyroZ = 0;
      } else if (!st.dragging) {
        // Closed-form critically damped spring, in cards/second.
        const omega = 18;
        const offset = st.pos - st.target;
        const v = st.vel + omega * offset;
        const decay = Math.exp(-omega * dt);
        st.pos = st.target + (offset + v * dt) * decay;
        st.vel = (st.vel - omega * v * dt) * decay;
      }

      syncBase();
      const lifting = applyPoses(dt);
      applyCardGyro(dt);

      if (st.dragging) {
        st.raf = 0;
        return;
      }
      const settled =
        !lifting &&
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

  useLayoutEffect(() => {
    applyPoses();
    applyCardGyro(0.016);
  }, [slots]);

  const clearHover = () => {
    if (phys.current.hoveredSlot === null) return;
    phys.current.hoveredSlot = null;
    setHovered(null);
    onHoverTask(null);
  };

  const endDrag = (cancelled: boolean) => {
    const st = phys.current;
    if (st.pointer === null) return;
    st.pointer = null;
    st.dragging = false;
    sceneRef.current?.classList.remove("dragging");
    if (st.moved) {
      st.suppressUntil = Date.now() + 180;
      if (cancelled || performance.now() - st.lastT > 85) st.vel = 0;
      const dragged = st.startPos - (st.lastX - st.startX) / 230;
      st.target = Math.round(cancelled ? st.startPos : dragged + clamp(st.vel * .11, -.85, .85));
    }
    startLoop();
  };

  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    const st = phys.current;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      st.reduced = media.matches;
      startLoop();
    };
    updateMotion();
    media.addEventListener("change", updateMotion);
    const blur = () => {
      clearHover();
      st.ptrX = st.ptrY = 0;
      endDrag(true);
      startLoop();
    };
    window.addEventListener("blur", blur);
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
      if (st.pointer !== null) return;
      const delta = e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 260 : 1);
      if (e.timeStamp - st.wheelTime > 150 || delta * st.wheelDistance < 0) st.wheelDistance = 0;
      st.wheelTime = e.timeStamp;
      st.wheelDistance += delta;
      if (Math.abs(st.wheelDistance) < 70) return;
      st.wheelDistance = 0;
      stepTo(Math.sign(delta));
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(phys.current.raf);
      st.raf = 0;
      media.removeEventListener("change", updateMotion);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const stepTo = (delta: number) => {
    const st = phys.current;
    if (st.dragging) return;
    clearHover();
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
    if (!e.isPrimary || st.pointer !== null) return;
    st.pointer = e.pointerId;
    st.suppressUntil = 0;
    st.startX = e.clientX;
    st.startPos = st.pos;
    st.lastX = e.clientX;
    st.lastT = performance.now();
    st.vel = 0;
    st.moved = false;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = phys.current;
    if (!e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!st.reduced && rect.width > 0 && rect.height > 0) {
      st.ptrX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      st.ptrY = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
      startLoop();
    }
    if (st.pointer !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) <= 7) return;
    const now = performance.now();
    const dt = Math.max(0.004, (now - st.lastT) / 1000);
    const instVel = -(e.clientX - st.lastX) / (dt * 230);
    st.vel = clamp(st.vel * 0.55 + instVel * 0.45, -14, 14);
    st.lastX = e.clientX;
    st.lastT = now;

    if (!st.moved) {
      st.dragging = st.moved = true;
      clearHover();
      setInteracted(true);
      e.currentTarget.classList.add("dragging");
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    }
    if (!st.reduced) {
      st.pos = st.startPos - dx / 230;
      startLoop();
    }
  };

  const onPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = phys.current;
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) endDrag(true);
    st.ptrX = st.ptrY = 0;
    clearHover();
    startLoop();
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phys.current.pointer === e.pointerId) endDrag(e.type !== "pointerup");
  };

  const dots = Math.min(n, 5);
  const activeDot = ((baseIdx % n + n) % n) % dots;

  return <div className="vx5-center">
    <div
      ref={sceneRef}
      className={"vx5-scene vx5-orbit" + (hovered ? " has-hover" : "")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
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
            if (phys.current.dragging || Math.abs(phys.current.vel) > .35) return;
            phys.current.hoveredSlot = slot;
            setHovered(task);
            onHoverTask(task);
            startLoop();
          }}
          onMouseLeave={() => {
            if (phys.current.hoveredSlot === slot) {
              clearHover();
              startLoop();
            }
          }}
          onClick={() => {
            if (Date.now() < phys.current.suppressUntil) return;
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

      <div className="hero-pass-float">
        {/* Layer 2: rAF-driven cursor tilt + live gyroscopic coupling to carousel spin */}
        <div
          ref={tiltRef}
          className={"hero-pass-tilt vx5-card-tilt" + (hovered ? " synced" : "")}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? "Перевернуть карту XORUS Centurion на лицевую сторону" : "Перевернуть карту XORUS Centurion на оборот"}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest(".vx5-best-btn")) return;
            triggerFlip();
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== "touch" || phys.current.moved) return;
            if ((e.target as HTMLElement).closest(".vx5-best-btn")) return;
            const now = Date.now();
            if (now - phys.current.lastTap < 320) {
              phys.current.lastTap = 0;
              triggerFlip();
            } else {
              phys.current.lastTap = now;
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
              secondaryLine={hovered ? hovered.cat.toUpperCase() : count + " " + plural(count, "ЗАДАЧА", "ЗАДАЧИ", "ЗАДАЧ") + " · СБП 0%"}
              ribbonTop="SAFE DEAL"
              ribbonBottom="72H"
              backStats={[
                { strong: "0%", label: "исполнителю" },
                { strong: "72ч", label: "эскроу" },
                { strong: "500 ₽", label: "вывод СБП" },
              ]}
              serial={"XR · 2026 · " + String(count).padStart(4, "0")}
              backAction={{
                label: <>ЛУЧШАЯ ЗАДАЧА <Icon n="arrow" s={12} sw={2}/></>,
                onClick: () => {
                  if (tasks[0]) onOpenTask(tasks[0].id);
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
        {Array.from({ length: dots }, (_, i) => <i key={i} className={activeDot === i ? "on" : ""} />)}
      </div>
      <span className={"vx5-hint-text" + (interacted ? " gone" : "")}>потяни в сторону · 2× клик — оборот</span>
    </div>
  </div>;
}
