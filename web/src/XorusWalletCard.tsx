import React, { useId, useRef, useState } from "react";
import { CARD_SKINS, CARD_SKIN_ORDER, useCardSkin, type CardSkin } from "./cardSkins";
import { rub } from "./ui";
import "./wallet-cards.css";

function CardFrameSvg({ id, skin }: { id: string; skin: CardSkin }) {
  if (skin.minimalFrame) {
    return (
      <svg className="xcard-frame" viewBox="0 0 318 188" fill="none" aria-hidden="true">
        <rect
          x="7"
          y="7"
          width="304"
          height="174"
          rx="13"
          stroke={skin.frameStroke}
          strokeOpacity="0.30"
          strokeWidth="0.75"
        />
        <path d="M16 14 H26 M16 14 V24" stroke={skin.vignetteCorner} strokeOpacity="0.55" strokeWidth="0.85" />
        <path d="M302 14 H292 M302 14 V24" stroke={skin.vignetteCorner} strokeOpacity="0.55" strokeWidth="0.85" />
        <path d="M16 174 H26 M16 174 V164" stroke={skin.vignetteCorner} strokeOpacity="0.55" strokeWidth="0.85" />
        <path d="M302 174 H292 M302 174 V164" stroke={skin.vignetteCorner} strokeOpacity="0.55" strokeWidth="0.85" />
      </svg>
    );
  }

  return (
    <svg className="xcard-frame" viewBox="0 0 318 188" fill="none" aria-hidden="true">
      <defs>
        <pattern id={id} width="10" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3 Q2.5 0.4 5 3 T10 3" stroke={skin.frameStroke} strokeWidth="0.72" fill="none" opacity="0.76" />
          <path d="M0 3 Q2.5 5.6 5 3 T10 3" stroke={skin.frameStroke} strokeWidth="0.62" fill="none" opacity="0.54" />
        </pattern>
      </defs>
      <rect x="6" y="6" width="306" height="176" rx="14" stroke={skin.frameStroke} strokeOpacity={skin.frameOpacity} strokeWidth="0.9" />
      <rect x="12.5" y="12.5" width="293" height="163" rx="9.5" stroke={skin.frameStroke} strokeOpacity={skin.frameOpacity * 0.72} strokeWidth="0.72" />
      <rect x="26" y="6.8" width="266" height="5.2" fill={`url(#${id})`} opacity="0.86" />
      <rect x="26" y="176" width="266" height="5.2" fill={`url(#${id})`} opacity="0.86" />
      <g transform="rotate(90 9.4 94)"><rect x="-66" y="91.4" width="144" height="5.2" fill={`url(#${id})`} opacity="0.82" /></g>
      <g transform="rotate(90 308.6 94)"><rect x="233" y="91.4" width="144" height="5.2" fill={`url(#${id})`} opacity="0.82" /></g>
      <path d="M12.5 26 C12.5 16.5 16.5 12.5 26 12.5 M15.5 23 L23 15.5 M15 18.5 L18.5 15" stroke={skin.vignetteCorner} strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M305.5 26 C305.5 16.5 301.5 12.5 292 12.5 M302.5 23 L295 15.5 M303 18.5 L299.5 15" stroke={skin.vignetteCorner} strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M12.5 162 C12.5 171.5 16.5 175.5 26 175.5 M15.5 165 L23 172.5 M15 169.5 L18.5 173" stroke={skin.vignetteCorner} strokeOpacity="0.76" strokeWidth="0.9" />
      <path d="M305.5 162 C305.5 171.5 301.5 175.5 292 175.5 M302.5 165 L295 172.5 M303 169.5 L299.5 173" stroke={skin.vignetteCorner} strokeOpacity="0.76" strokeWidth="0.9" />
    </svg>
  );
}

function skinCssVars(skin: CardSkin): React.CSSProperties {
  return {
    "--xc-bg": skin.frontBg,
    "--xc-back-bg": skin.backBg,
    "--xc-border": skin.border,
    "--xc-shadow": skin.shadow,
    "--xc-brand-0": skin.brandGrad[0],
    "--xc-brand-1": skin.brandGrad[1],
    "--xc-brand-2": skin.brandGrad[2],
    "--xc-brand-shadow": skin.brandShadow,
    "--xc-val": skin.valColor,
    "--xc-sub": skin.subColor,
    "--xc-text-shadow": skin.textShadow,
    "--xc-since-bg": skin.sinceNumBg,
    "--xc-since-color": skin.sinceNumColor,
    "--xc-mag-bg": skin.magstripeBg,
    "--xc-mag-border": skin.magstripeBorder,
    "--xc-sig-bg": skin.sigBg,
    "--xc-sig-border": skin.sigBorder,
    "--xc-sig-text": skin.sigText,
    "--xc-cvv-bg": skin.cvvBg,
    "--xc-cvv-border": skin.cvvBorder,
    "--xc-cvv-text": skin.cvvText,
    "--xc-guar-bg": skin.guarBg,
    "--xc-guar-border": skin.guarBorder,
    "--xc-guar-strong": skin.guarStrong,
    "--xc-guar-sub": skin.guarSub,
    "--xc-serial": skin.serialColor,
    "--xc-btn-bg": skin.btnBg,
    "--xc-btn-border": skin.btnBorder,
    "--xc-btn-text": skin.btnText,
    "--xc-btn-hover-bg": skin.btnHoverBg,
    "--xc-btn-hover-border": skin.btnHoverBorder,
    "--xc-btn-hover-text": skin.btnHoverText,
    "--xc-sheen-hi": skin.sheenHighlight,
    "--xc-sheen-glow": skin.sheenGlow,
  } as React.CSSProperties;
}

export type CardStat = { strong: string; label: string };

export type XorusCardVisualProps = {
  skin: CardSkin;
  variant: "hero" | "wallet";
  primaryValue: string;
  isLongValue?: boolean;
  secondaryLine: string;
  ribbonTop: string;
  ribbonBottom: string;
  backStats: [CardStat, CardStat, CardStat];
  serial: string;
  backAction?: { label: string; onClick: () => void };
  showFilament?: boolean;
  valKey?: string | number;
};

export function XorusCardVisual({
  skin,
  variant,
  primaryValue,
  isLongValue,
  secondaryLine,
  ribbonTop,
  ribbonBottom,
  backStats,
  serial,
  backAction,
  showFilament,
  valKey,
}: XorusCardVisualProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const vars = skinCssVars(skin);

  return (
    <>
      {/* FRONT FACE */}
      <div
        className="xcard-face xcard-face-front"
        data-skin={skin.id}
        data-light={skin.isLight ? "true" : "false"}
        data-variant={variant}
        style={vars}
      >
        <div className="xcard-inner">
          {skin.hasBotanical && (
            <>
              <img
                className="xcard-botanical"
                src="./img/xorus-botanical.webp"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <div className="xcard-vignette" aria-hidden="true" />
            </>
          )}
          {showFilament && <div className="vx5-filament" aria-hidden="true" />}
          <CardFrameSvg id={uid + "gf"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />

          {/* Top center monumental XORUS wordmark */}
          <div className="xcard-top">
            <span className="xcard-brand">XORUS</span>
          </div>

          {/* Left EMV chip */}
          <svg className="xcard-emv" width="38" height="30" viewBox="0 0 38 30" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id={uid + "chip"} x1="0" y1="0" x2="38" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={skin.chipGrad[0]} />
                <stop offset="48%" stopColor={skin.chipGrad[1]} />
                <stop offset="100%" stopColor={skin.chipGrad[2]} />
              </linearGradient>
            </defs>
            <rect x="0.6" y="0.6" width="36.8" height="28.8" rx="6" fill={`url(#${uid}chip)`} stroke={skin.chipStroke} strokeWidth="0.9" />
            <path d="M13 0.8v28.4M25 0.8v28.4M0.8 10.5h12.2M25 10.5h12.2M0.8 19.5h12.2M25 19.5h12.2M13 15h12" stroke={skin.chipLine} strokeWidth="1.05" />
            <rect x="13" y="10.5" width="12" height="9" rx="1.6" fill="none" stroke={skin.chipLine} strokeWidth="0.9" />
          </svg>

          {/* Center engraved oval medallion with untouched XORUS "Styk" X */}
          <div className="xcard-medallion" aria-hidden="true">
            <svg className="xcard-medallion-svg" viewBox="0 0 80 98" fill="none">
              <defs>
                <linearGradient id={uid + "bezel"} x1="10" y1="6" x2="70" y2="92" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={skin.medBezel[0]} />
                  <stop offset="45%" stopColor={skin.medBezel[1]} />
                  <stop offset="100%" stopColor={skin.medBezel[2]} />
                </linearGradient>
                <linearGradient id={uid + "xgrad"} x1="12" y1="18" x2="68" y2="80" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={skin.medXGrad[0]} />
                  <stop offset="48%" stopColor={skin.medXGrad[1]} />
                  <stop offset="100%" stopColor={skin.medXGrad[2]} />
                </linearGradient>
                <radialGradient id={uid + "medbg"} cx="50%" cy="38%" r="65%">
                  <stop offset="0%" stopColor={skin.medBg[0]} />
                  <stop offset="68%" stopColor={skin.medBg[1]} />
                  <stop offset="100%" stopColor={skin.medBg[2]} />
                </radialGradient>
                <radialGradient id={uid + "hmaskg"} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                  <stop offset="72%" stopColor="#FFFFFF" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </radialGradient>
                <pattern id={uid + "hatch"} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
                  <line x1="0" y1="0" x2="0" y2="4" stroke={skin.medHatch} strokeWidth="0.6" strokeOpacity={skin.isLight ? "0.26" : "0.34"} />
                </pattern>
                <clipPath id={uid + "oclip"}>
                  <ellipse cx="40" cy="49" rx="31.5" ry="40.5" />
                </clipPath>
                <mask id={uid + "hmask"}>
                  <rect width="80" height="98" fill={`url(#${uid}hmaskg)`} />
                </mask>
              </defs>
              <ellipse cx="40" cy="49" rx="37.5" ry="46.5" fill={`url(#${uid}medbg)`} stroke={`url(#${uid}bezel)`} strokeWidth="1.45" />
              <ellipse cx="40" cy="49" rx="34.2" ry="43.2" fill="none" stroke={skin.medRing} strokeOpacity="0.58" strokeWidth="0.85" strokeDasharray={skin.minimalFrame ? "none" : "1.8 1.6"} />
              <ellipse cx="40" cy="49" rx="31.5" ry="40.5" fill="none" stroke={skin.medRing} strokeOpacity="0.44" strokeWidth="0.65" />

              {!skin.minimalFrame && (
                <g clipPath={`url(#${uid}oclip)`} mask={`url(#${uid}hmask)`}>
                  <rect x="6" y="6" width="68" height="86" fill={`url(#${uid}hatch)`} opacity="0.65" />
                  <ellipse cx="40" cy="49" rx="26" ry="34" stroke={skin.medHatch} strokeOpacity="0.2" strokeWidth="0.55" />
                  <ellipse cx="40" cy="49" rx="20" ry="27" stroke={skin.medHatch} strokeOpacity="0.16" strokeWidth="0.5" />
                  <line x1="40" y1="8" x2="40" y2="90" stroke={skin.medHatch} strokeOpacity="0.15" strokeWidth="0.5" />
                  <line x1="9" y1="49" x2="71" y2="49" stroke={skin.medHatch} strokeOpacity="0.15" strokeWidth="0.5" />
                </g>
              )}

              {/* Relief undercut under untouched "Styk" X */}
              <g transform="translate(9.3 20.1) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill={skin.medUndercut} opacity="0.92" />
                <polygon points="57,179 265,179 427,340 322,444" fill={skin.medUndercut} opacity="0.92" />
                <polygon points="531,624 635,521 919,804 711,804" fill={skin.medUndercut} opacity="0.92" />
              </g>

              {/* Original untouched XORUS "Styk" X with minted metal relief */}
              <g transform="translate(9.3 18.0) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
                <polygon points="57,179 265,179 427,340 322,444" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
                <polygon points="531,624 635,521 919,804 711,804" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
              </g>
            </svg>
          </div>

          {/* Bottom left: Balance / Budget + Holder */}
          <div key={valKey ?? "base"} className={"xcard-holder" + (valKey !== undefined ? " hero-pass-val-fade" : "")}>
            <strong className="xcard-val num" data-long={isLongValue ? "true" : "false"} aria-live="polite">
              {primaryValue}
            </strong>
            <span className="xcard-sub num">{secondaryLine}</span>
          </div>

          {/* Bottom right: Curved ribbon banner */}
          <div className="xcard-since" aria-hidden="true">
            <svg className="xcard-ribbon" width="68" height="21" viewBox="0 0 68 21" fill="none">
              <path d="M3 13.5 Q34 2.5 65 13.5 L60.5 19.5 Q34 10 7.5 19.5 Z" fill={skin.ribbonFill} stroke={skin.ribbonStroke} strokeWidth="0.75" />
              <path id={uid + "rarc"} d="M8 15.8 Q34 6.8 60 15.8" fill="none" />
              <text fill={skin.ribbonText} fontSize="5.2" fontWeight="700" letterSpacing="1.05" textAnchor="middle">
                <textPath href={`#${uid}rarc`} startOffset="50%">{ribbonTop}</textPath>
              </text>
            </svg>
            <span className="xcard-since-num">{ribbonBottom}</span>
          </div>
        </div>
      </div>

      {/* BACK FACE */}
      <div
        className="xcard-face xcard-face-back"
        data-skin={skin.id}
        data-light={skin.isLight ? "true" : "false"}
        data-variant={variant}
        style={vars}
      >
        <div className="xcard-inner">
          <CardFrameSvg id={uid + "gb"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-magstripe" aria-hidden="true" />
          <div className="xcard-back-body">
            <div className="xcard-sig-row">
              <div className="xcard-sig-strip"><span>XORUS SAFE DEAL</span></div>
              <span className="xcard-cvv">CVV · 72H</span>
            </div>
            <div className="xcard-guarantees">
              {backStats.map((st, idx) => (
                <div key={idx}>
                  <strong>{st.strong}</strong>
                  <span>{st.label}</span>
                </div>
              ))}
            </div>
            <div className="xcard-back-foot">
              <span className="xcard-serial">{serial}</span>
              {backAction && (
                <button
                  type="button"
                  className="xcard-plaque-btn vx5-best-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    backAction.onClick();
                  }}
                >
                  {backAction.label}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

type WalletCardProps = {
  balance?: number;
  held?: number;
  holderName: string;
  userId: number;
  withdrawMin?: number;
  children: React.ReactNode;
};

export function XorusWalletCard({
  balance,
  held,
  holderName,
  userId,
  withdrawMin = 500,
  children,
}: WalletCardProps) {
  const [skinId, setSkinId] = useCardSkin();
  const [flipped, setFlipped] = useState(false);
  const tiltRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const lastTapRef = useRef(0);

  const skin = CARD_SKINS[skinId];
  const hasHeld = (held ?? 0) > 0;
  const displayName = (holderName || "XORUS").trim().toUpperCase().slice(0, 18);
  const balanceText = balance == null ? "—" : rub(balance);
  const heldText = held == null ? "—" : rub(held);
  const serial = `XR · 2026 · ${String(userId || 1).padStart(4, "0")}`;

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = tiltRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const py = ((e.clientY - rect.top) / rect.height) * 2 - 1;

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      el.classList.add("is-tracking");
      el.style.setProperty("--rx", (px * 9).toFixed(2) + "deg");
      el.style.setProperty("--ry", (-py * 7).toFixed(2) + "deg");
      el.style.setProperty("--card-gx", (50 + px * 32).toFixed(1) + "%");
      el.style.setProperty("--card-gy", (50 + py * 32).toFixed(1) + "%");
    });
  };

  const onPointerLeave = () => {
    cancelAnimationFrame(rafRef.current);
    const el = tiltRef.current;
    if (!el) return;
    el.classList.remove("is-tracking");
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--card-gx", "26%");
    el.style.setProperty("--card-gy", "18%");
  };

  const toggleFlip = () => setFlipped((f) => !f);

  return (
    <section className="wallet-stage xwallet-stage" aria-label="Кошелёк XORUS">
      <div className={"xwallet-deck" + (flipped ? " is-flipped" : "")}>
        <div className="xwallet-float">
          <div
            ref={tiltRef}
            className="xwallet-tilt"
            role="button"
            tabIndex={0}
            aria-pressed={flipped}
            aria-label={`Карта XORUS ${skin.name}. Двойной клик — перевернуть`}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).closest(".xcard-plaque-btn")) return;
              toggleFlip();
            }}
            onPointerUp={(e) => {
              if (e.pointerType !== "touch") return;
              if ((e.target as HTMLElement).closest(".xcard-plaque-btn")) return;
              const now = Date.now();
              if (now - lastTapRef.current < 320) {
                lastTapRef.current = 0;
                toggleFlip();
              } else {
                lastTapRef.current = now;
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleFlip();
              }
            }}
          >
            <div className={"xwallet-flipper" + (flipped ? " flipped" : "")}>
              <XorusCardVisual
                skin={skin}
                variant="wallet"
                primaryValue={balanceText}
                isLongValue={(balance ?? 0) >= 1000000}
                secondaryLine={`${displayName} · СБП 0%`}
                ribbonTop={hasHeld ? "В ЭСКРОУ" : "SAFE DEAL"}
                ribbonBottom={hasHeld ? heldText : "72H"}
                backStats={[
                  { strong: balanceText, label: "доступно" },
                  { strong: heldText, label: "в эскроу" },
                  { strong: `от ${withdrawMin} ₽`, label: "вывод СБП" },
                ]}
                serial={serial}
                backAction={{
                  label: "ЛИЦЕВАЯ ↻",
                  onClick: toggleFlip,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Apple Wallet / Revolut visual skin collection selector */}
      <div className="xwallet-picker" role="group" aria-label="Выбор дизайна карты">
        <div className="xwallet-picker-head">
          <span className="xwallet-picker-title">
            {skin.name}
            <span className="xwallet-picker-sub">· {skin.subtitle}</span>
          </span>
          <button
            type="button"
            className="xwallet-flip-btn"
            onClick={toggleFlip}
            aria-pressed={flipped}
          >
            <span aria-hidden="true">↻</span> {flipped ? "Лицевая" : "Оборот"}
          </button>
        </div>

        <div className="xwallet-swatches">
          {CARD_SKIN_ORDER.map((id) => {
            const s = CARD_SKINS[id];
            const active = id === skinId;
            return (
              <button
                key={id}
                type="button"
                className="xwallet-swatch"
                aria-pressed={active}
                data-skin-pick={id}
                style={{
                  "--swatch-ring": s.swatchRing,
                  "--swatch-bg": s.swatchBg,
                  "--swatch-border": s.border,
                  "--swatch-frame": s.frameStroke,
                  "--swatch-oval-bg": s.medBg[1],
                } as React.CSSProperties}
                onClick={() => setSkinId(id)}
              >
                <span className="xwallet-swatch-card" aria-hidden="true">
                  <span className="xwallet-swatch-oval">
                    <svg width="9" height="9" viewBox="0 0 1000 1000" fill="none">
                      <polygon points="57,804 265,804 890,179 682,179" fill={s.medXGrad[0]} />
                      <polygon points="57,179 265,179 427,340 322,444" fill={s.medXGrad[0]} />
                      <polygon points="531,624 635,521 919,804 711,804" fill={s.medXGrad[0]} />
                    </svg>
                  </span>
                </span>
                <span className="xwallet-swatch-label">{s.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Balance summary & wallet actions (topup / withdraw) */}
      <div className="xwallet-actions">
        <div className="xwallet-meta">
          <span>На удержании: <b>{heldText}</b></span>
          <span>Тестовый счёт · СБП 0%</span>
        </div>
        <div className="xwallet-action-slot">{children}</div>
      </div>
    </section>
  );
}
