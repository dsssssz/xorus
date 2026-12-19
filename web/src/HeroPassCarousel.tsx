import React, { useEffect, useMemo, useRef, useState } from "react";
import { plural } from "./ui";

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

function CenturionFrame({ id }: { id: string }) {
  return (
    <svg className="cnt-frame" viewBox="0 0 318 188" fill="none" aria-hidden="true">
      <defs>
        <pattern id={id} width="10" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3 Q2.5 0.4 5 3 T10 3" stroke="#D8D2C3" strokeWidth="0.72" fill="none" opacity="0.76" />
          <path d="M0 3 Q2.5 5.6 5 3 T10 3" stroke="#D8D2C3" strokeWidth="0.62" fill="none" opacity="0.54" />
        </pattern>
      </defs>
      {/* Crisp double platinum engraved border */}
      <rect x="6" y="6" width="306" height="176" rx="14" stroke="#D8D2C3" strokeOpacity="0.68" strokeWidth="0.9" />
      <rect x="12.5" y="12.5" width="293" height="163" rx="9.5" stroke="#D8D2C3" strokeOpacity="0.5" strokeWidth="0.72" />
      {/* Guilloche micro-wave bands along all 4 sides */}
      <rect x="26" y="6.8" width="266" height="5.2" fill={`url(#${id})`} opacity="0.86" />
      <rect x="26" y="176" width="266" height="5.2" fill={`url(#${id})`} opacity="0.86" />
      <g transform="rotate(90 9.4 94)"><rect x="-66" y="91.4" width="144" height="5.2" fill={`url(#${id})`} opacity="0.82" /></g>
      <g transform="rotate(90 308.6 94)"><rect x="233" y="91.4" width="144" height="5.2" fill={`url(#${id})`} opacity="0.82" /></g>
      {/* Pronounced engraved corner vignettes */}
      <path d="M12.5 26 C12.5 16.5 16.5 12.5 26 12.5 M15.5 23 L23 15.5 M15 18.5 L18.5 15" stroke="#E8E2D4" strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M305.5 26 C305.5 16.5 301.5 12.5 292 12.5 M302.5 23 L295 15.5 M303 18.5 L299.5 15" stroke="#E8E2D4" strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M12.5 162 C12.5 171.5 16.5 175.5 26 175.5 M15.5 165 L23 172.5 M15 169.5 L18.5 173" stroke="#E8E2D4" strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M305.5 162 C305.5 171.5 301.5 175.5 292 175.5 M302.5 165 L295 172.5 M303 169.5 L299.5 173" stroke="#E8E2D4" strokeOpacity="0.76" strokeWidth="0.9" />
    </svg>
  );
}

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

    const orbitSweep = ((st.pos * 38) % 100 + 100) % 100;
    const gx = clamp(28 + st.smoothPtrX * 22 + clamp(-st.vel * 4.5, -24, 24) + Math.sin((orbitSweep / 100) * Math.PI * 2) * 14, 6, 94);
    const gy = clamp(18 + st.smoothPtrY * 18, 8, 86);
    tilt.style.setProperty("--card-gx", gx.toFixed(1) + "%");
    tilt.style.setProperty("--card-gy", gy.toFixed(1) + "%");
    tilt.style.setProperty("--foil-x", ((gx - 50) * 0.5).toFixed(1) + "px");
    tilt.style.setProperty("--foil-y", ((gy - 50) * 0.25).toFixed(1) + "px");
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
            {/* FRONT FACE: XORUS Centurion Black — Botanical Art Edition */}
            <div className="vx5-metal hero-pass-face hero-pass-face-front cnt-card">
              <img
                className="cnt-botanical"
                src="./img/xorus-botanical.webp"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <div className="cnt-vignette" aria-hidden="true" />
              <div className="vx5-filament" aria-hidden="true" />
              <CenturionFrame id="cntGuillocheFront" />
              <div className="cnt-sheen" aria-hidden="true" />

              {/* Top center monumental XORUS wordmark */}
              <div className="cnt-top">
                <span className="cnt-brand">XORUS</span>
              </div>

              {/* Left warm platinum-champagne EMV chip */}
              <svg className="cnt-emv" width="38" height="30" viewBox="0 0 38 30" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="cntChipGrad" x1="0" y1="0" x2="38" y2="30" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#E6E1D4" />
                    <stop offset="48%" stopColor="#CFC9B9" />
                    <stop offset="100%" stopColor="#B8B2A2" />
                  </linearGradient>
                </defs>
                <rect x="0.6" y="0.6" width="36.8" height="28.8" rx="6" fill="url(#cntChipGrad)" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" />
                <path d="M13 0.8v28.4M25 0.8v28.4M0.8 10.5h12.2M25 10.5h12.2M0.8 19.5h12.2M25 19.5h12.2M13 15h12" stroke="rgba(12,13,16,0.58)" strokeWidth="1.05" />
                <rect x="13" y="10.5" width="12" height="9" rx="1.6" fill="none" stroke="rgba(12,13,16,0.52)" strokeWidth="0.9" />
              </svg>

              {/* Center engraved platinum oval medallion with relief-minted XORUS "Styk" X */}
              <div className="cnt-medallion" aria-hidden="true">
                <svg className="cnt-medallion-svg" viewBox="0 0 80 98" fill="none">
                  <defs>
                    <linearGradient id="cntPlatBezel" x1="10" y1="6" x2="70" y2="92" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="45%" stopColor="#DFD9CA" />
                      <stop offset="100%" stopColor="#ADA593" />
                    </linearGradient>
                    <linearGradient id="cntPlatX" x1="12" y1="18" x2="68" y2="80" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="48%" stopColor="#F0EBE0" />
                      <stop offset="100%" stopColor="#C4BCA9" />
                    </linearGradient>
                    <radialGradient id="cntMedBg" cx="50%" cy="38%" r="65%">
                      <stop offset="0%" stopColor="#1B1D24" />
                      <stop offset="68%" stopColor="#0A0B0F" />
                      <stop offset="100%" stopColor="#040507" />
                    </radialGradient>
                    <radialGradient id="cntHatchMaskGrad" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                      <stop offset="72%" stopColor="#FFFFFF" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                    </radialGradient>
                    <pattern id="cntEngraveHatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
                      <line x1="0" y1="0" x2="0" y2="4" stroke="#DED8C8" strokeWidth="0.6" strokeOpacity="0.34" />
                    </pattern>
                    <clipPath id="cntOvalClip">
                      <ellipse cx="40" cy="49" rx="31.5" ry="40.5" />
                    </clipPath>
                    <mask id="cntHatchMask">
                      <rect width="80" height="98" fill="url(#cntHatchMaskGrad)" />
                    </mask>
                  </defs>
                  {/* Obsidian oval base + triple engraved platinum bezel */}
                  <ellipse cx="40" cy="49" rx="37.5" ry="46.5" fill="url(#cntMedBg)" stroke="url(#cntPlatBezel)" strokeWidth="1.45" />
                  <ellipse cx="40" cy="49" rx="34.2" ry="43.2" fill="none" stroke="#DDD7C8" strokeOpacity="0.62" strokeWidth="0.85" strokeDasharray="1.8 1.6" />
                  <ellipse cx="40" cy="49" rx="31.5" ry="40.5" fill="none" stroke="#F0ECE1" strokeOpacity="0.48" strokeWidth="0.65" />

                  {/* Intaglio radial + fine diagonal engraving hatching inside the oval */}
                  <g clipPath="url(#cntOvalClip)" mask="url(#cntHatchMask)">
                    <rect x="6" y="6" width="68" height="86" fill="url(#cntEngraveHatch)" opacity="0.65" />
                    <ellipse cx="40" cy="49" rx="26" ry="34" stroke="#DED8C8" strokeOpacity="0.2" strokeWidth="0.55" />
                    <ellipse cx="40" cy="49" rx="20" ry="27" stroke="#DED8C8" strokeOpacity="0.16" strokeWidth="0.5" />
                    <line x1="40" y1="8" x2="40" y2="90" stroke="#DED8C8" strokeOpacity="0.15" strokeWidth="0.5" />
                    <line x1="9" y1="49" x2="71" y2="49" stroke="#DED8C8" strokeOpacity="0.15" strokeWidth="0.5" />
                  </g>

                  {/* Deep dark relief undercut under "Styk" X */}
                  <g transform="translate(9.3 20.1) scale(0.063)">
                    <polygon points="57,804 265,804 890,179 682,179" fill="#020305" opacity="0.92" />
                    <polygon points="57,179 265,179 427,340 322,444" fill="#020305" opacity="0.92" />
                    <polygon points="531,624 635,521 919,804 711,804" fill="#020305" opacity="0.92" />
                  </g>

                  {/* Bold, optically fitted original untouched XORUS "Styk" X with minted platinum relief */}
                  <g transform="translate(9.3 18.0) scale(0.063)">
                    <polygon points="57,804 265,804 890,179 682,179" fill="url(#cntPlatX)" stroke="#FFFFFF" strokeOpacity="0.46" strokeWidth="9" strokeLinejoin="miter" />
                    <polygon points="57,179 265,179 427,340 322,444" fill="url(#cntPlatX)" stroke="#FFFFFF" strokeOpacity="0.46" strokeWidth="9" strokeLinejoin="miter" />
                    <polygon points="531,624 635,521 919,804 711,804" fill="url(#cntPlatX)" stroke="#FFFFFF" strokeOpacity="0.46" strokeWidth="9" strokeLinejoin="miter" />
                  </g>
                </svg>
              </div>

              {/* Bottom left: Live dynamic budget/task readout (in C F FROST position) */}
              <div key={hovered ? hovered.id : "base"} className="cnt-holder hero-pass-val-fade">
                <strong className="cnt-val num">
                  {hovered ? hovered.price.toLocaleString("ru-RU") + " ₽" : "ДО " + maxPrice.toLocaleString("ru-RU") + " ₽"}
                </strong>
                <span className="cnt-sub num">
                  {hovered ? hovered.cat.toUpperCase() : count + " " + plural(count, "ЗАДАЧА", "ЗАДАЧИ", "ЗАДАЧ") + " · СБП 0%"}
                </span>
              </div>

              {/* Bottom right: Curved platinum ribbon banner "SAFE DEAL" + "72H" (in MEMBER SINCE 95 position) */}
              <div className="cnt-since" aria-hidden="true">
                <svg className="cnt-ribbon" width="66" height="19" viewBox="0 0 66 19" fill="none">
                  <path d="M5 14.5 Q33 5.5 61 14.5 L57 18 Q33 10.5 9 18 Z" fill="rgba(5,6,8,0.82)" stroke="#C8C3B6" strokeOpacity="0.65" strokeWidth="0.7" />
                  <path id="cntRibbonArc" d="M9 14.5 Q33 7.5 57 14.5" fill="none" />
                  <text fill="#E8E4DA" fontSize="5.4" fontWeight="700" letterSpacing="1.15" textAnchor="middle">
                    <textPath href="#cntRibbonArc" startOffset="50%">SAFE DEAL</textPath>
                  </text>
                </svg>
                <span className="cnt-since-num">72H</span>
              </div>
            </div>

            {/* BACK FACE: Matching XORUS Centurion Black */}
            <div className="vx5-metal hero-pass-face hero-pass-face-back cnt-card cnt-card-back">
              <CenturionFrame id="cntGuillocheBack" />
              <div className="cnt-sheen" aria-hidden="true" />
              <div className="vx5-magstripe cnt-magstripe" aria-hidden="true" />
              <div className="vx5-back-body cnt-back-body">
                <div className="vx5-sig-row">
                  <div className="vx5-sig-strip cnt-sig-strip"><span>XORUS SAFE DEAL</span></div>
                  <span className="vx5-cvv cnt-cvv">CVV · 72H</span>
                </div>
                <div className="vx5-guarantees cnt-guarantees">
                  <div><strong>0%</strong><span>исполнителю</span></div>
                  <div><strong>72ч</strong><span>эскроу</span></div>
                  <div><strong>500 ₽</strong><span>вывод СБП</span></div>
                </div>
                <div className="vx5-back-foot">
                  <span className="vx5-m-id cnt-serial">XR · 2026 · {String(count).padStart(4, "0")}</span>
                  <button
                    type="button"
                    className="vx5-best-btn cnt-best-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (tasks[0]) onOpenTask(tasks[0].id);
                    }}
                  >
                    ЛУЧШАЯ ЗАДАЧА →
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
