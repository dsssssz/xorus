import { skinThreshold, type CardProgress } from "../../shared/card-tiers";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { CARD_SKINS, CARD_SKIN_ORDER, useCardSkin, type CardSkin } from "./cardSkins";
import { useSlidingBubble } from "./discovery";
import { Icon, rub, toast } from "./ui";

// Preload Centurion botanical artwork once so skin switching never flickers
if (typeof window !== "undefined" && typeof Image !== "undefined") {
  const img = new Image();
  img.decoding = "async";
  img.src = "./img/xorus-botanical.webp";
}
import "./wallet-cards.css";

function ObsidianSurfaceSvg({ id, back }: { id: string; back?: boolean }) {
  return (
    <svg className="xcard-obsidian-surface" viewBox="0 0 318 188" fill="none" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id + "f1"} x1="0" y1="0" x2="318" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.038" />
          <stop offset="46%" stopColor="#CBD4E6" stopOpacity="0.015" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + "f2"} x1="318" y1="0" x2="90" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.042" />
          <stop offset="55%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.44" />
        </linearGradient>
        <linearGradient id={id + "r1"} x1="88" y1="0" x2="236" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="28%" stopColor="#E6ECF6" stopOpacity="0.24" />
          <stop offset="68%" stopColor="#B8C2D4" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + "r2"} x1="176" y1="0" x2="312" y2="148" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="40%" stopColor="#DCE3F0" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id + "vig"} cx="50%" cy="46%" r="68%">
          <stop offset="45%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.52" />
        </radialGradient>
        <pattern id={id + "grain"} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#DCE3F0" strokeWidth="0.45" strokeOpacity="0.024" />
        </pattern>
      </defs>
      {/* Brushed volcanic-stone micro-grain */}
      <rect width="318" height="188" fill={`url(#${id}grain)`} />
      {/* Carved obsidian geometric shear facets */}
      {!back ? (
        <>
          <polygon points="0,0 132,0 64,188 0,188" fill={`url(#${id}f1)`} />
          <polygon points="184,0 318,0 318,136 244,188 122,188" fill={`url(#${id}f2)`} />
          <polygon points="132,0 184,0 244,188 64,188" fill="#000000" fillOpacity="0.24" />
          <line x1="132" y1="0" x2="64" y2="188" stroke={`url(#${id}r1)`} strokeWidth="0.6" />
          <line x1="184" y1="0" x2="296" y2="152" stroke={`url(#${id}r2)`} strokeWidth="0.55" />
        </>
      ) : (
        <>
          <polygon points="0,0 140,0 218,188 0,188" fill="#000000" fillOpacity="0.20" />
          <polygon points="140,0 318,0 318,188 218,188" fill={`url(#${id}f1)`} />
          <line x1="140" y1="0" x2="218" y2="188" stroke={`url(#${id}r1)`} strokeWidth="0.55" />
        </>
      )}
      {/* Perimeter depth vignette */}
      <rect width="318" height="188" fill={`url(#${id}vig)`} />
    </svg>
  );
}

function CardFrameSvg({ id, skin }: { id: string; skin: CardSkin }) {
  if (skin.id === "obsidian") {
    return (
      <svg className="xcard-frame" viewBox="0 0 318 188" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={id + "obf"} x1="6" y1="6" x2="312" y2="182" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
            <stop offset="32%" stopColor="#CBD4E2" stopOpacity="0.18" />
            <stop offset="72%" stopColor="#7C8698" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#D6DEE9" stopOpacity="0.24" />
          </linearGradient>
        </defs>
        <rect
          x="6.5"
          y="6.5"
          width="305"
          height="175"
          rx="14.5"
          stroke={`url(#${id}obf)`}
          strokeWidth="0.8"
        />
        {/* Clean watchmaker top corner micro-indices — bottom left/right kept clear for typography */}
        <path d="M16 13.5 H25 M16 13.5 V22.5" stroke="#E8EDF5" strokeOpacity="0.46" strokeWidth="0.8" />
        <path d="M302 13.5 H293 M302 13.5 V22.5" stroke="#E8EDF5" strokeOpacity="0.46" strokeWidth="0.8" />
        <line x1="159" y1="6.5" x2="159" y2="9.5" stroke="#E8EDF5" strokeOpacity="0.34" strokeWidth="0.7" />
        <line x1="159" y1="178.5" x2="159" y2="181.5" stroke="#E8EDF5" strokeOpacity="0.24" strokeWidth="0.7" />
      </svg>
    );
  }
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
  backStats?: [CardStat, CardStat, CardStat];
  progress?: CardProgress;
  serial?: string;
  backAction?: { label: React.ReactNode; onClick: () => void };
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
  progress,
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
                loading="eager"
                decoding="async"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <div className="xcard-vignette" aria-hidden="true" />
            </>
          )}
          {skin.id === "obsidian" && <ObsidianSurfaceSvg id={uid + "obsf"} />}
          {showFilament && <div className="vx5-filament" aria-hidden="true" />}
          <CardFrameSvg id={uid + "gf"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-sweep" aria-hidden="true" />

          {/* Top center monumental XORUS wordmark */}
          <div className="xcard-top">
            <span className="xcard-brand">XORUS</span>
          </div>
          {skin.id === "obsidian" && (
            <span className="xcard-obsidian-tag" aria-hidden="true">OBSIDIAN</span>
          )}

          {/* Left EMV chip */}
          {skin.id === "obsidian" ? (
            <svg className="xcard-emv" width="38" height="30" viewBox="0 0 38 30" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id={uid + "chip"} x1="0" y1="0" x2="38" y2="30" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#E6ECF5" />
                  <stop offset="24%" stopColor="#9DA7B8" />
                  <stop offset="50%" stopColor="#4F5765" />
                  <stop offset="76%" stopColor="#B8C2D2" />
                  <stop offset="100%" stopColor="#3A414E" />
                </linearGradient>
                <linearGradient id={uid + "chiprim"} x1="0" y1="0" x2="38" y2="30" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
                  <stop offset="48%" stopColor="#A6B0C0" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#14171E" stopOpacity="0.78" />
                </linearGradient>
              </defs>
              <rect x="0.6" y="0.6" width="36.8" height="28.8" rx="6" fill={`url(#${uid}chip)`} stroke={`url(#${uid}chiprim)`} strokeWidth="0.95" />
              <rect x="1.6" y="1.6" width="34.8" height="26.8" rx="5.1" fill="none" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="0.5" />
              {/* CNC micro-bevel highlight beside contact grooves */}
              <path d="M13.6 1.2v27.6M25.6 1.2v27.6M1.2 11.1h11.8M25.6 11.1h11.2M1.2 20.1h11.8M25.6 20.1h11.2M13.6 15.6h11.4" stroke="#FFFFFF" strokeOpacity="0.26" strokeWidth="0.55" />
              {/* Deep milled contact grooves */}
              <path d="M13 0.9v28.2M25 0.9v28.2M0.9 10.5h12.1M25 10.5h12.1M0.9 19.5h12.1M25 19.5h12.1M13 15h12" stroke="#050608" strokeOpacity="0.88" strokeWidth="1.05" />
              <rect x="13" y="10.5" width="12" height="9" rx="1.8" fill="none" stroke="#050608" strokeOpacity="0.88" strokeWidth="0.95" />
            </svg>
          ) : (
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
          )}

          {/* Center engraved oval medallion with untouched XORUS "Styk" X */}
          <div className="xcard-medallion" aria-hidden="true">
            {skin.id === "obsidian" ? (
              <svg className="xcard-medallion-svg" viewBox="0 0 80 98" fill="none">
                <defs>
                  <linearGradient id={uid + "bezel"} x1="8" y1="4" x2="72" y2="94" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="22%" stopColor="#CDD5E2" />
                    <stop offset="52%" stopColor="#464E5C" />
                    <stop offset="76%" stopColor="#1A1E26" />
                    <stop offset="100%" stopColor="#9FA9B9" />
                  </linearGradient>
                  <linearGradient id={uid + "innerBevel"} x1="70" y1="92" x2="10" y2="6" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
                    <stop offset="45%" stopColor="#8E98A8" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#000000" stopOpacity="0.88" />
                  </linearGradient>
                  <radialGradient id={uid + "medbg"} cx="38%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#161922" />
                    <stop offset="48%" stopColor="#07080B" />
                    <stop offset="100%" stopColor="#020204" />
                  </radialGradient>
                  <linearGradient id={uid + "xgrad"} x1="12" y1="14" x2="68" y2="84" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="24%" stopColor="#EEF2F8" />
                    <stop offset="50%" stopColor="#B2BCCB" />
                    <stop offset="74%" stopColor="#E6ECF5" />
                    <stop offset="100%" stopColor="#7C8596" />
                  </linearGradient>
                  <linearGradient id={uid + "xedge"} x1="12" y1="14" x2="68" y2="84" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                    <stop offset="42%" stopColor="#CFD7E5" stopOpacity="0.44" />
                    <stop offset="100%" stopColor="#262B35" stopOpacity="0.65" />
                  </linearGradient>
                </defs>
                {/* Outer recessed black-ceramic & machined platinum bezel */}
                <ellipse cx="40" cy="49" rx="37.5" ry="46.5" fill={`url(#${uid}medbg)`} stroke={`url(#${uid}bezel)`} strokeWidth="1.75" />
                <ellipse cx="40" cy="49" rx="34.6" ry="43.6" fill="none" stroke="#000000" strokeOpacity="0.88" strokeWidth="1.1" />
                <ellipse cx="40" cy="49" rx="33.3" ry="42.3" fill="none" stroke={`url(#${uid}innerBevel)`} strokeWidth="0.7" />
                {/* Subtle precision watch-dial concentric rings */}
                <ellipse cx="40" cy="49" rx="28.5" ry="36.8" fill="none" stroke="#DCE3F0" strokeOpacity="0.08" strokeWidth="0.55" />
                <ellipse cx="40" cy="49" rx="23.2" ry="30.2" fill="none" stroke="#DCE3F0" strokeOpacity="0.06" strokeWidth="0.5" />

                {/* Deep cast shadow under untouched "Styk" X */}
                <g transform="translate(9.3 20.8) scale(0.063)">
                  <polygon points="57,804 265,804 890,179 682,179" fill="#000000" opacity="0.96" />
                  <polygon points="57,179 265,179 427,340 322,444" fill="#000000" opacity="0.96" />
                  <polygon points="531,624 635,521 919,804 711,804" fill="#000000" opacity="0.96" />
                </g>

                {/* Original untouched XORUS "Styk" X — milled dark-chrome / polished platinum */}
                <g transform="translate(9.3 18.0) scale(0.063)">
                  <polygon points="57,804 265,804 890,179 682,179" fill={`url(#${uid}xgrad)`} stroke={`url(#${uid}xedge)`} strokeWidth="11" strokeLinejoin="miter" />
                  <polygon points="57,179 265,179 427,340 322,444" fill={`url(#${uid}xgrad)`} stroke={`url(#${uid}xedge)`} strokeWidth="11" strokeLinejoin="miter" />
                  <polygon points="531,624 635,521 919,804 711,804" fill={`url(#${uid}xgrad)`} stroke={`url(#${uid}xedge)`} strokeWidth="11" strokeLinejoin="miter" />
                </g>
              </svg>
            ) : (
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
            )}
          </div>

          {/* Bottom left: Balance / Budget + Holder */}
          <div key={valKey ?? "base"} className={"xcard-holder" + (valKey !== undefined ? " hero-pass-val-fade" : "")}>
            <strong className="xcard-val num" data-long={isLongValue ? "true" : "false"} aria-live="polite">
              {primaryValue}
            </strong>
            <span className="xcard-sub num">{secondaryLine}</span>
          </div>

          {/* Bottom right: Curved ribbon banner (or precision obsidian plaque) */}
          {skin.id === "obsidian" ? (
            <div className="xcard-since xcard-since-obsidian" aria-hidden="true">
              <span className="xcard-obsidian-label">{ribbonTop}</span>
              <span className="xcard-since-num">{ribbonBottom}</span>
            </div>
          ) : (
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
          )}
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
          {skin.id === "obsidian" && <ObsidianSurfaceSvg id={uid + "obsb"} back />}
          <CardFrameSvg id={uid + "gb"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-sweep" aria-hidden="true" />
          <div className="xcard-magstripe" aria-hidden="true" />
          <div className="xcard-back-body">
            <div className="xcard-sig-row">
              <div className="xcard-sig-strip"><span>{progress ? "Уровень " + progress.level : "XORUS SAFE DEAL"}</span></div>
            </div>
            {progress ? <div className="xcard-level-next">
              {progress.next ? <>До {progress.next.level} осталось <b>{rub(progress.next.remaining)}</b></> : "Максимальный уровень достигнут"}
            </div> : backStats && <div className="xcard-guarantees">
              {backStats.map((st, idx) => (
                <div key={idx}>
                  <strong>{st.strong}</strong>
                  <span>{st.label}</span>
                </div>
              ))}
            </div>}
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
  progress: CardProgress;
  children: React.ReactNode;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function XorusWalletCard({
  balance,
  held,
  holderName,
  progress,
  children,
}: WalletCardProps) {
  const [skinId, setSkinId] = useCardSkin();
  const [flipped, setFlipped] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingSkin, setSavingSkin] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const flipperRef = useRef<HTMLDivElement>(null);
  const sweepTimerRef = useRef<number>(0);
  const lastTapRef = useRef(0);
  const swatchBubble = useSlidingBubble<HTMLDivElement>('[aria-pressed="true"]', [skinId, pickerOpen]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (stageRef.current && !stageRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [pickerOpen]);

  const phys = useRef({
    rx: 0,
    ry: 0,
    vx: 0,
    vy: 0,
    targetRx: 0,
    targetRy: 0,
    flip: 0,
    vFlip: 0,
    targetFlip: 0,
    glareX: -12,
    glareY: -10,
    targetGlareX: -12,
    targetGlareY: -10,
    scale: 1,
    vScale: 0,
    targetScale: 1,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragMoved: false,
    dragDx: 0,
    raf: 0,
    lastT: 0,
  });

  const skin = CARD_SKINS[skinId];
  const hasHeld = (held ?? 0) > 0;
  const displayName = (holderName || "XORUS").trim().toUpperCase().slice(0, 18);
  const balanceText = balance == null ? "—" : rub(balance);
  const heldText = held == null ? "—" : rub(held);

  const applyTransform = useCallback(() => {
    const el = flipperRef.current;
    if (!el) return;
    const s = phys.current;
    const totalY = s.flip + s.rx;
    el.style.transform = `translate3d(0, 0, 0) rotateX(${s.ry.toFixed(3)}deg) rotateY(${totalY.toFixed(3)}deg) scale(${s.scale.toFixed(4)})`;

    const sheens = el.querySelectorAll<HTMLElement>(".xcard-sheen");
    const gx = s.glareX.toFixed(2);
    const gy = s.glareY.toFixed(2);
    for (let i = 0; i < sheens.length; i++) {
      sheens[i].style.transform = `translate3d(${gx}%, ${gy}%, 0)`;
    }
  }, []);

  const startLoop = useCallback(() => {
    const s = phys.current;
    if (s.raf) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      s.rx = 0;
      s.ry = 0;
      s.vx = 0;
      s.vy = 0;
      s.flip = s.targetFlip;
      s.vFlip = 0;
      s.scale = 1;
      s.vScale = 0;
      s.glareX = s.targetGlareX;
      s.glareY = s.targetGlareY;
      applyTransform();
      return;
    }

    s.lastT = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - s.lastT) / 1000));
      s.lastT = now;

      // Smooth critically-damped tilt spring
      const kTilt = 185;
      const dTilt = 22.5;
      s.vx += ((s.targetRx - s.rx) * kTilt - s.vx * dTilt) * dt;
      s.vy += ((s.targetRy - s.ry) * kTilt - s.vy * dTilt) * dt;
      s.rx += s.vx * dt;
      s.ry += s.vy * dt;

      // Luxurious metallic 180deg flip spring (interruptible mid-flight)
      const kFlip = 128;
      const dFlip = 19.2;
      s.vFlip += ((s.targetFlip - s.flip) * kFlip - s.vFlip * dFlip) * dt;
      s.flip += s.vFlip * dt;

      // Tactile press/impulse scale spring
      const kScale = 320;
      const dScale = 24;
      s.vScale += ((s.targetScale - s.scale) * kScale - s.vScale * dScale) * dt;
      s.scale += s.vScale * dt;

      // Silky exponential glare follow (pure GPU translate3d)
      const gk = Math.min(1, dt * 11);
      s.glareX += (s.targetGlareX - s.glareX) * gk;
      s.glareY += (s.targetGlareY - s.glareY) * gk;

      applyTransform();

      const settled =
        !s.dragging &&
        Math.abs(s.targetRx - s.rx) < 0.02 &&
        Math.abs(s.targetRy - s.ry) < 0.02 &&
        Math.abs(s.vx) < 0.05 &&
        Math.abs(s.vy) < 0.05 &&
        Math.abs(s.targetFlip - s.flip) < 0.04 &&
        Math.abs(s.vFlip) < 0.08 &&
        Math.abs(s.targetScale - s.scale) < 0.0005 &&
        Math.abs(s.vScale) < 0.002 &&
        Math.abs(s.targetGlareX - s.glareX) < 0.08 &&
        Math.abs(s.targetGlareY - s.glareY) < 0.08;

      if (settled) {
        s.rx = s.targetRx;
        s.ry = s.targetRy;
        s.vx = 0;
        s.vy = 0;
        s.flip = s.targetFlip;
        s.vFlip = 0;
        s.scale = s.targetScale;
        s.vScale = 0;
        s.glareX = s.targetGlareX;
        s.glareY = s.targetGlareY;
        applyTransform();
        s.raf = 0;
        return;
      }
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [applyTransform]);

  useEffect(() => {
    applyTransform();
    return () => {
      if (phys.current.raf) {
        cancelAnimationFrame(phys.current.raf);
        phys.current.raf = 0;
      }
      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
    };
  }, [applyTransform]);

  const toggleFlip = useCallback(() => {
    setFlipped((prev) => {
      const next = !prev;
      const s = phys.current;
      s.targetFlip = next ? 180 : 0;
      s.targetRx = 0;
      s.targetRy = 0;
      s.targetGlareX = next ? 10 : -12;
      s.targetGlareY = -10;
      startLoop();
      return next;
    });
  }, [startLoop]);

  const handleSkinPick = useCallback(
    async (nextId: (typeof CARD_SKIN_ORDER)[number]) => {
      if (savingSkin || nextId === skinId || skinThreshold(nextId) > progress.earned) return;
      const prevIdx = CARD_SKIN_ORDER.indexOf(skinId);
      const nextIdx = CARD_SKIN_ORDER.indexOf(nextId);
      const dir = nextIdx > prevIdx ? 1 : -1;

      setSavingSkin(true);
      try { await setSkinId(nextId); }
      catch (error) {
        toast(error instanceof Error ? error.message : "Не удалось сохранить оформление");
        return;
      } finally { setSavingSkin(false); }

      // Tactile metallic micro-impulse + light-wave sweep
      const s = phys.current;
      s.vx += dir * 115;
      s.vy += -28;
      s.vScale += 0.22;
      s.glareX = -dir * 22;
      s.targetGlareX = dir * 8;
      startLoop();

      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
      setSweeping(false);
      requestAnimationFrame(() => {
        setSweeping(true);
        sweepTimerRef.current = window.setTimeout(() => setSweeping(false), 620);
      });
    },
    [skinId, setSkinId, startLoop, savingSkin, progress.earned]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".xcard-plaque-btn")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const s = phys.current;
    s.dragging = true;
    s.dragStartX = e.clientX;
    s.dragStartY = e.clientY;
    s.dragMoved = false;
    s.dragDx = 0;
    s.targetScale = 0.985;
    startLoop();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = phys.current;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (s.dragging) {
      const dx = e.clientX - s.dragStartX;
      const dy = e.clientY - s.dragStartY;
      s.dragDx = dx;
      if (!s.dragMoved && (Math.abs(dx) > 8 || Math.abs(dy) > 10)) {
        if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
          s.dragMoved = true;
          try {
            el.setPointerCapture(e.pointerId);
          } catch {}
        } else if (e.pointerType === "touch") {
          // Let vertical page scroll win on mobile
          s.dragging = false;
          s.targetScale = 1;
          s.targetRx = 0;
          s.targetRy = 0;
          startLoop();
          return;
        }
      }
      if (s.dragMoved) {
        s.targetRx = clamp(dx * 0.24, -28, 28);
        s.targetRy = clamp(-dy * 0.12, -10, 10);
        s.targetGlareX = clamp(dx * 0.18, -28, 28);
        s.targetGlareY = clamp(dy * 0.12, -18, 18);
        startLoop();
      }
      return;
    }

    if (e.pointerType !== "mouse") return;
    const px = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const py = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    s.targetRx = px * 9.5;
    s.targetRy = -py * 7;
    s.targetGlareX = px * 22;
    s.targetGlareY = py * 16;
    startLoop();
  };

  const onPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = phys.current;
    const wasMoved = s.dragMoved;
    const dx = s.dragDx;
    s.dragging = false;
    s.dragMoved = false;
    s.targetScale = 1;
    s.targetRx = 0;
    s.targetRy = 0;
    s.targetGlareX = flipped ? 10 : -12;
    s.targetGlareY = -10;

    if (wasMoved && Math.abs(dx) > 62) {
      toggleFlip();
      return;
    }
    startLoop();

    if (e.type === "pointerup" && e.pointerType === "touch" && !wasMoved) {
      if ((e.target as HTMLElement).closest(".xcard-plaque-btn")) return;
      const now = Date.now();
      if (now - lastTapRef.current < 320) {
        lastTapRef.current = 0;
        toggleFlip();
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const onPointerLeave = () => {
    const s = phys.current;
    if (s.dragging) return;
    s.targetRx = 0;
    s.targetRy = 0;
    s.targetScale = 1;
    s.targetGlareX = flipped ? 10 : -12;
    s.targetGlareY = -10;
    startLoop();
  };

  return (
    <section ref={stageRef} className="wallet-stage xwallet-stage" data-skin={skinId} aria-label="Кошелёк XORUS">
      <div className={"xwallet-deck" + (flipped ? " is-flipped" : "") + (sweeping ? " is-sweeping" : "")}>
        <div className="xwallet-aura" aria-hidden="true" />
        <div className="xwallet-floor-shadow" aria-hidden="true" />
        <div className="xwallet-float">
          <div
            className="xwallet-tilt"
            role="button"
            tabIndex={0}
            aria-pressed={flipped}
            aria-label={`Карта XORUS ${skin.name}. Свайп или двойной клик — перевернуть`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUpOrCancel}
            onPointerCancel={onPointerUpOrCancel}
            onPointerLeave={onPointerLeave}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).closest(".xcard-plaque-btn")) return;
              toggleFlip();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleFlip();
              }
            }}
          >
            <div ref={flipperRef} className={"xwallet-flipper" + (flipped ? " flipped" : "")}>
              <XorusCardVisual
                skin={skin}
                variant="wallet"
                primaryValue={balanceText}
                isLongValue={(balance ?? 0) >= 1000000}
                secondaryLine={`${displayName} · СБП 0%`}
                ribbonTop={hasHeld ? "В ЭСКРОУ" : "SAFE DEAL"}
                ribbonBottom={hasHeld ? heldText : "72H"}
                progress={progress}
                backAction={{
                  label: <>ЛИЦЕВАЯ <Icon n="rotate" s={12} sw={2}/></>,
                  onClick: toggleFlip,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Floating Glass Skin Picker (hidden by default, opens via "Изменить") */}
      <div className={"xwallet-dock-collapse" + (pickerOpen ? " is-open" : "")} aria-hidden={!pickerOpen}>
        <div className="xwallet-dock-inner">
          <div className="xwallet-dock" role="group" aria-label="Выбор дизайна карты">
            <div className="xwallet-swatches has-bubble" ref={swatchBubble.ref}>
              <span className="sliding-bubble xwallet-swatch-bubble" aria-hidden="true" />
              {CARD_SKIN_ORDER.map((id) => {
                const s = CARD_SKINS[id];
                const active = id === skinId;
                const threshold = skinThreshold(id);
                const locked = threshold > progress.earned;
                return (
                  <button
                    key={id}
                    type="button"
                    className="xwallet-swatch"
                    tabIndex={pickerOpen ? 0 : -1}
                    aria-pressed={active}
                    disabled={locked || savingSkin}
                    data-locked={locked || undefined}
                    aria-label={locked ? s.name + ", открывается при " + rub(threshold) + " заработка" : s.name}
                    data-skin-pick={id}
                    style={{
                      "--swatch-ring": s.swatchRing,
                      "--swatch-bg": s.swatchBg,
                      "--swatch-border": s.border,
                      "--swatch-frame": s.frameStroke,
                      "--swatch-oval-bg": s.medBg[1],
                    } as React.CSSProperties}
                    onClick={() => handleSkinPick(id)}
                  >
                    <span className="xwallet-swatch-card" aria-hidden="true">
                      <span className="xwallet-swatch-shine" />
                      <span className="xwallet-swatch-oval">
                        <svg width="9" height="9" viewBox="0 0 1000 1000" fill="none">
                          <polygon points="57,804 265,804 890,179 682,179" fill={s.medXGrad[0]} />
                          <polygon points="57,179 265,179 427,340 322,444" fill={s.medXGrad[0]} />
                          <polygon points="531,624 635,521 919,804 711,804" fill={s.medXGrad[0]} />
                        </svg>
                      </span>
                    </span>
                    <span className="xwallet-swatch-label">{s.name}</span>
                    {locked && <small className="xwallet-swatch-threshold">{rub(threshold)}</small>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Clean frameless balance meta & wallet controls */}
      <div className="xwallet-bar">
        <div className="xwallet-meta">
          <span className="xwallet-skin-caption">
            <strong>{skin.name}</strong>
            <span>· {skin.subtitle}</span>
          </span>
          <span className="xwallet-escrow-line">
            На удержании <b>{heldText}</b> · СБП 0%
          </span>
        </div>
        <div className="xwallet-action-slot">
          <button
            type="button"
            className="xwallet-flip-btn"
            onClick={toggleFlip}
            aria-pressed={flipped}
          >
            <span className="xwallet-flip-icon" aria-hidden="true"><Icon n="rotate" s={14} sw={2}/></span> {flipped ? "Лицевая" : "Оборот"}
          </button>
          <button
            type="button"
            className="xwallet-customize-btn"
            data-wallet-customize="true"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((v) => !v)}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="6" width="14" height="10" rx="2.2" />
              <path d="M7 10h2" />
              <path d="M7 16v1.8A2.2 2.2 0 0 0 9.2 20h9.6a2.2 2.2 0 0 0 2.2-2.2v-5.6A2.2 2.2 0 0 0 18.8 10H17" />
            </svg>
            {pickerOpen ? "Готово" : "Изменить"}
          </button>
          {children}
        </div>
      </div>
    </section>
  );
}
