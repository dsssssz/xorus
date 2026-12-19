import React, { useEffect, useMemo, useRef, useState } from "react";
import { XEmblem, plural } from "./ui";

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
  tone: (cat: string) => string;
  onOpenTask: (id: number) => void;
  onHoverTask: (task: PassTask | null) => void;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function HeroPassCarousel({ tasks, count, maxPrice, tone, onOpenTask, onHoverTask }: Props) {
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

    const k = Math.min(1, dt * 11);
    st.smoothPtrX += (st.ptrX - st.smoothPtrX) * k;
    st.smoothPtrY += (st.ptrY - st.smoothPtrY) * k;

    const wantGyroY = clamp(-st.vel * 3.8, -14, 14);
    const wantGyroZ = clamp(-st.vel * 0.7, -2.5, 2.5);
    st.gyroY += (wantGyroY - st.gyroY) * Math.min(1, dt * 14);
    st.gyroZ += (wantGyroZ - st.gyroZ) * Math.min(1, dt * 14);

    const hasHover = !st.dragging && st.hoveredSlot !== null;
    const rotY = hasHover ? -4 : (-6.5 + st.smoothPtrX * 8.5 + st.gyroY);
    const rotX = hasHover ? 2 : (4.5 - st.smoothPtrY * 6.5);
    const rotZ = hasHover ? 0 : st.gyroZ;
    const tz = hasHover ? 8 : 26;
    const sc = hasHover ? 0.968 : 1;

    tilt.style.transform = `translateZ(${tz}px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${sc})`;

    // Sweep metallic specular & pearlescent foil across the titanium surface with pos & vel
    const orbitSweep = ((st.pos * 38) % 100 + 100) % 100;
    const gx = clamp(28 + st.smoothPtrX * 22 + clamp(-st.vel * 4.5, -24, 24) + Math.sin((orbitSweep / 100) * Math.PI * 2) * 14, 6, 94);
    const gy = clamp(18 + st.smoothPtrY * 18, 8, 86);
    tilt.style.setProperty("--card-gx", gx.toFixed(1) + "%");
    tilt.style.setProperty("--card-gy", gy.toFixed(1) + "%");
    tilt.style.setProperty("--foil-x", ((gx - 50) * 0.45).toFixed(1) + "px");
    tilt.style.setProperty("--foil-y", ((gy - 50) * 0.28).toFixed(1) + "px");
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
            <span className="vx5-g-arrow" aria-hidden="true">→</span>
          </div>
        </button>
      ))}

      {/* Layer 1: Soft idle levitation */}
      <div className="hero-pass-float">
        {/* Layer 2: rAF-driven cursor tilt + live gyroscopic coupling to carousel spin */}
        <div
          ref={tiltRef}
          className={"hero-pass-tilt vx5-card-tilt" + (hovered ? " synced" : "")}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? "Перевернуть карту XORUS PASS на лицевую сторону" : "Перевернуть карту XORUS PASS на оборот"}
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
          {/* Layer 3: Pure GPU-composited 180deg flip, zero conflicting keyframes */}
          <div className={"hero-pass-flipper vx5-flipper" + (flipped ? " flipped" : "")}>
            <div className="vx5-metal hero-pass-face hero-pass-face-front">
              <div className="vx5-filament" aria-hidden="true" />
              <div className="vx5-foil" aria-hidden="true" />
              <div className="vx5-sheen" aria-hidden="true" />
              <div className="vx5-laser-x" aria-hidden="true"><XEmblem h={150} /></div>
              <div className="vx5-m-top">
                <span className="vx5-m-brand"><XEmblem h={13} /><span>XORUS</span><em className="vx5-m-pass">PASS</em></span>
                <span className="vx5-m-sbp">СБП · 0%</span>
              </div>
              <div className="vx5-m-mid">
                <svg className="vx5-emv" width="34" height="26" viewBox="0 0 34 26" fill="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="vx5Emv" x1="0" y1="0" x2="34" y2="26" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#F1F5F9" stopOpacity="0.95"/>
                      <stop offset="50%" stopColor="#94A3B8" stopOpacity="0.78"/>
                      <stop offset="100%" stopColor="#E2E8F0" stopOpacity="0.92"/>
                    </linearGradient>
                  </defs>
                  <rect x="0.75" y="0.75" width="32.5" height="24.5" rx="4.5" fill="url(#vx5Emv)" stroke="rgba(255,255,255,0.52)" strokeWidth="1"/>
                  <path d="M11 1v24M23 1v24M1 9h10M23 9h10M1 17h10M23 17h10M11 13h12" stroke="rgba(15,18,24,0.44)" strokeWidth="1.05"/>
                </svg>
                <div key={hovered ? hovered.id : "base"} className="vx5-m-nums hero-pass-val-fade">
                  <strong className="vx5-m-val num">{hovered ? hovered.price.toLocaleString("ru-RU") + " ₽" : "до " + maxPrice.toLocaleString("ru-RU") + " ₽"}</strong>
                  <span className="vx5-m-sub num">{hovered ? hovered.cat + " · Эскроу 72ч" : count + " " + plural(count, "задача", "задачи", "задач") + " · Эскроу 72ч"}</span>
                </div>
              </div>
              <div className="vx5-m-foot">
                <span className="vx5-m-id">XORUS · SAFE DEAL · 72H</span>
                <span className="vx5-m-holo">14+ · РФ</span>
              </div>
            </div>

            <div className="vx5-metal hero-pass-face hero-pass-face-back">
              <div className="vx5-foil" aria-hidden="true" />
              <div className="vx5-sheen" aria-hidden="true" />
              <div className="vx5-magstripe" aria-hidden="true" />
              <div className="vx5-back-body">
                <div className="vx5-sig-row">
                  <div className="vx5-sig-strip"><span>XORUS SAFE DEAL</span></div>
                  <span className="vx5-cvv">CVV · 72H</span>
                </div>
                <div className="vx5-guarantees">
                  <div><strong>0%</strong><span>исполнителю</span></div>
                  <div><strong>72ч</strong><span>эскроу</span></div>
                  <div><strong>500 ₽</strong><span>вывод СБП</span></div>
                </div>
                <div className="vx5-back-foot">
                  <span className="vx5-m-id">XR · 2026 · {String(count).padStart(4, "0")}</span>
                  <button
                    type="button"
                    className="vx5-best-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (tasks[0]) onOpenTask(tasks[0].id);
                    }}
                  >
                    Лучшая задача →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div className="vx5-gesture-meta" aria-hidden="true">
      <div className="vx5-dots">
        {[0, 1, 2, 3, 4].map(i => <i key={i} className={activeDot === i ? "on" : ""} />)}
      </div>
      <span className={"vx5-hint-text" + (interacted ? " gone" : "")}>потяни ←→ · 2× клик — оборот</span>
    </div>
  </div>;
}
