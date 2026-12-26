import { skinThreshold, type CardProgress } from "../../shared/card-tiers";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { HOROLOGY_THEMES, CARD_SKINS, CARD_SKIN_ORDER, useCardSkin, type CardSkin } from "./cardSkins";
import { useSlidingBubble } from "./discovery";
import { Icon, rub, toast } from "./ui";

import "./wallet-cards.css";

// Precomputed deterministic horological guilloché & bezel geometry for Obsidian
const OBSIDIAN_GEO = (() => {
  const f = (n: number) => n.toFixed(2);

  // Engine-turned sinusoidal guilloché wave ring around (cx, cy)
  const makeWaveRing = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    lobes: number,
    amp: number,
    phase: number,
    steps = 180
  ) => {
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const mod = 1 + (amp / rx) * Math.sin(lobes * t + phase);
      const x = cx + Math.cos(t) * rx * mod;
      const y = cy + Math.sin(t) * ry * mod;
      pts.push((i === 0 ? "M" : "L") + f(x) + " " + f(y));
    }
    return pts.join("") + "Z";
  };

  // Front rosette centered on medallion (159, 100)
  const cx = 159;
  const cy = 100;
  const frontWaves = [
    makeWaveRing(cx, cy, 46, 42, 24, 2.3, 0),
    makeWaveRing(cx, cy, 46, 42, 24, 2.3, Math.PI),
    makeWaveRing(cx, cy, 58, 51, 30, 2.7, 0),
    makeWaveRing(cx, cy, 58, 51, 30, 2.7, Math.PI),
    makeWaveRing(cx, cy, 72, 62, 36, 3.1, 0),
    makeWaveRing(cx, cy, 72, 62, 36, 3.1, Math.PI),
    makeWaveRing(cx, cy, 88, 74, 42, 3.4, 0),
    makeWaveRing(cx, cy, 88, 74, 42, 3.4, Math.PI),
    makeWaveRing(cx, cy, 106, 87, 48, 3.2, 0),
    makeWaveRing(cx, cy, 124, 100, 54, 2.8, Math.PI / 2),
  ];

  // 72 fine radial sunburst engraving rays
  const frontRays: string[] = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const x1 = cx + Math.cos(t) * 39;
    const y1 = cy + Math.sin(t) * 37;
    const x2 = cx + Math.cos(t) * 144;
    const y2 = cy + Math.sin(t) * 116;
    frontRays.push("M" + f(x1) + " " + f(y1) + "L" + f(x2) + " " + f(y2));
  }

  // Back rosette centered on (159, 104)
  const backWaves = [
    makeWaveRing(159, 104, 34, 30, 20, 2.0, 0),
    makeWaveRing(159, 104, 34, 30, 20, 2.0, Math.PI),
    makeWaveRing(159, 104, 52, 44, 28, 2.6, 0),
    makeWaveRing(159, 104, 52, 44, 28, 2.6, Math.PI),
    makeWaveRing(159, 104, 72, 60, 36, 3.0, 0),
    makeWaveRing(159, 104, 94, 76, 44, 3.2, Math.PI),
  ];
  const backRays: string[] = [];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const x1 = 159 + Math.cos(t) * 16;
    const y1 = 104 + Math.sin(t) * 14;
    const x2 = 159 + Math.cos(t) * 134;
    const y2 = 104 + Math.sin(t) * 104;
    backRays.push("M" + f(x1) + " " + f(y1) + "L" + f(x2) + " " + f(y2));
  }

  // Medallion 60 precision bezel notches + 12 accentuated hour indices
  const bezelMinor: string[] = [];
  const bezelMajor: string[] = [];
  for (let i = 0; i < 60; i++) {
    const t = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isMajor = i % 5 === 0;
    const rxO = 37.9;
    const ryO = 46.9;
    const rxI = isMajor ? 34.4 : 35.8;
    const ryI = isMajor ? 43.4 : 44.8;
    const d = "M" + f(40 + Math.cos(t) * rxO) + " " + f(49 + Math.sin(t) * ryO) + "L" + f(40 + Math.cos(t) * rxI) + " " + f(49 + Math.sin(t) * ryI);
    if (isMajor) bezelMajor.push(d);
    else bezelMinor.push(d);
  }

  // Medallion internal 36-ray sunburst dial engraving
  const dialRays: string[] = [];
  for (let i = 0; i < 36; i++) {
    const t = (i / 36) * Math.PI * 2;
    const x1 = 40 + Math.cos(t) * 7.5;
    const y1 = 49 + Math.sin(t) * 9.5;
    const x2 = 40 + Math.cos(t) * 31.2;
    const y2 = 49 + Math.sin(t) * 40.2;
    dialRays.push("M" + f(x1) + " " + f(y1) + "L" + f(x2) + " " + f(y2));
  }

  // Frame vernier tick tracks
  const makeTicks = (xStart: number, xEnd: number, yBase: number, dir: 1 | -1) => {
    const minor: string[] = [];
    const major: string[] = [];
    let idx = 0;
    for (let x = xStart; x <= xEnd + 0.01; x += 3.6) {
      const isMaj = idx % 5 === 0;
      const len = isMaj ? 2.5 : 1.45;
      const d = "M" + f(x) + " " + f(yBase) + "V" + f(yBase + dir * len);
      if (isMaj) major.push(d);
      else minor.push(d);
      idx++;
    }
    return { minor: minor.join(""), major: major.join("") };
  };

  return {
    frontWaves,
    frontRaysPath: frontRays.join(""),
    backWaves,
    backRaysPath: backRays.join(""),
    bezelMinorPath: bezelMinor.join(""),
    bezelMajorPath: bezelMajor.join(""),
    dialRaysPath: dialRays.join(""),
    topL: makeTicks(26, 108.8, 6.2, 1),
    topR: makeTicks(209.2, 292, 6.2, 1),
    topFull: makeTicks(26, 292, 6.2, 1),
    botFull: makeTicks(26, 292, 181.8, -1),
  };
})();

function HorologySurfaceSvg({ id, skin, back }: { id: string; skin: CardSkin; back?: boolean }) {
  const t = HOROLOGY_THEMES[skin.id];
  return (
    <svg className="xcard-obsidian-surface" viewBox="0 0 318 188" fill="none" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        {/* Directional studio key-light gradients for cleaved volcanic glass facets */}
        <linearGradient id={id + "fl1"} x1="0" y1="0" x2="138" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.glint ?? "#202634"} stopOpacity="0.62" />
          <stop offset="55%" stopColor={t?.satin ?? "#0D1018"} stopOpacity="0.48" />
          <stop offset="100%" stopColor={t?.shade ?? "#040508"} stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id={id + "fl2"} x1="64" y1="0" x2="210" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.glint ?? "#171C28"} stopOpacity="0.54" />
          <stop offset="100%" stopColor={t?.shade ?? "#05060A"} stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id={id + "fl3"} x1="318" y1="0" x2="180" y2="144" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.glint ?? "#1D2330"} stopOpacity="0.58" />
          <stop offset="48%" stopColor={t?.satin ?? "#0C0F16"} stopOpacity="0.34" />
          <stop offset="100%" stopColor={t?.shade ?? "#020305"} stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={id + "fl4"} x1="159" y1="100" x2="318" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.satin ?? "#141822"} stopOpacity="0.46" />
          <stop offset="100%" stopColor={t?.shade ?? "#030406"} stopOpacity="0.52" />
        </linearGradient>
        <linearGradient id={id + "fl5"} x1="0" y1="188" x2="159" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.shade ?? "#06070B"} stopOpacity="0.55" />
          <stop offset="100%" stopColor={t?.satin ?? "#151924"} stopOpacity="0.42" />
        </linearGradient>

        {/* Razor-sharp specular ridge gradients */}
        <linearGradient id={id + "rk1"} x1="0" y1="0" x2="318" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="28%" stopColor={t?.edge ?? "#E6EDF8"} stopOpacity="0.34" />
          <stop offset="65%" stopColor={t?.edge ?? "#B8C4D8"} stopOpacity="0.14" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id={id + "rk2"} x1="318" y1="0" x2="40" y2="188" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="35%" stopColor={t?.edge ?? "#DCE4F2"} stopOpacity="0.28" />
          <stop offset="72%" stopColor={t?.edge ?? "#9DA8BC"} stopOpacity="0.10" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
        </linearGradient>

        {/* Guilloché radial fade mask — crisp around medallion, dissolves cleanly toward corners */}
        <radialGradient id={id + "gmaskg"} cx="50%" cy="53%" r="54%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
          <stop offset="44%" stopColor="#FFFFFF" stopOpacity="0.62" />
          <stop offset="74%" stopColor="#FFFFFF" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.04" />
        </radialGradient>
        <mask id={id + "gmask"}>
          <rect width="318" height="188" fill={"url(#" + id + "gmaskg)"} />
        </mask>

        {/* Brushed volcanic stone dual micro-grain */}
        <pattern id={id + "grain"} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)">
          <line x1="0" y1="0" x2="0" y2="5" stroke={t?.edge ?? "#E2E8F4"} strokeWidth="0.4" strokeOpacity="0.036" />
          <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="#000000" strokeWidth="0.45" strokeOpacity="0.16" />
        </pattern>
        <pattern id={id + "grain2"} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(58)">
          <line x1="0" y1="0" x2="0" y2="8" stroke={t?.edge ?? "#CBD5E6"} strokeWidth="0.35" strokeOpacity="0.022" />
        </pattern>

        {skin.id === "gold" && (
          <pattern id={id + "clous"} width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M0 2L2 0L4 2Z" fill={t?.edge} opacity=".22" />
            <path d="M0 2L2 4L4 2Z" fill={t?.ink} opacity=".09" />
          </pattern>
        )}

        {/* Readability contrast pools for typography & perimeter depth */}
        <radialGradient id={id + "vig"} cx="50%" cy="48%" r="68%">
          <stop offset="48%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity={skin.isLight ? "0.12" : "0.54"} />
        </radialGradient>
        <radialGradient id={id + "balpool"} cx="22%" cy="84%" r="34%">
          <stop offset="0%" stopColor={t?.pool ?? "#020204"} stopOpacity="0.72" />
          <stop offset="65%" stopColor={t?.pool ?? "#020204"} stopOpacity="0.28" />
          <stop offset="100%" stopColor={t?.pool ?? "#020204"} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 1. Watertight 18-facet crystal matrix */}
      {!back ? (
        <g>
          <polygon points="0,0 74,0 62,56 0,58" fill={"url(#" + id + "fl1)"} />
          <polygon points="74,0 138,0 116,42 62,56" fill={t?.satin ?? "#121620"} fillOpacity="0.72" />
          <polygon points="138,0 202,0 198,38 116,42" fill={"url(#" + id + "fl2)"} />
          <polygon points="202,0 274,0 256,54 198,38" fill={t?.base ?? "#0A0C12"} fillOpacity="0.76" />
          <polygon points="274,0 318,0 318,62 256,54" fill={"url(#" + id + "fl3)"} />
          <polygon points="0,58 62,56 56,124 0,122" fill={t?.base ?? "#080A10"} fillOpacity="0.78" />
          <polygon points="62,56 116,42 159,100 56,124" fill={"url(#" + id + "fl2)"} />
          <polygon points="116,42 198,38 159,100" fill={t?.shade ?? "#050609"} fillOpacity="0.82" />
          <polygon points="198,38 256,54 244,118 159,100" fill={"url(#" + id + "fl3)"} />
          <polygon points="256,54 318,62 318,128 244,118" fill={t?.base ?? "#0B0E15"} fillOpacity="0.74" />
          <polygon points="0,122 56,124 34,188 0,188" fill={t?.shade ?? "#040508"} fillOpacity="0.85" />
          <polygon points="56,124 114,144 98,188 34,188" fill={"url(#" + id + "fl5)"} />
          <polygon points="56,124 159,100 114,144" fill={t?.satin ?? "#131722"} fillOpacity="0.58" />
          <polygon points="114,144 159,100 198,144" fill={t?.shade ?? "#06070B"} fillOpacity="0.82" />
          <polygon points="114,144 198,144 174,188 98,188" fill={t?.base ?? "#0B0D14"} fillOpacity="0.74" />
          <polygon points="159,100 244,118 198,144" fill={"url(#" + id + "fl4)"} />
          <polygon points="198,144 244,118 248,188 174,188" fill={t?.base ?? "#07090E"} fillOpacity="0.82" />
          <polygon points="244,118 318,128 318,188 248,188" fill={"url(#" + id + "fl4)"} />
          <path d="M74 0 L62 56 L116 42 L138 0 M62 56 L159 100 L116 42 M198 38 L159 100 L244 118 M202 0 L198 38 L256 54 L274 0 M256 54 L244 118 L318 128" stroke={"url(#" + id + "rk1)"} strokeWidth="0.52" />
          <path d="M0 58 L62 56 L56 124 L114 144 L159 100 M114 144 L98 188 M159 100 L198 144 L248 188 M198 144 L174 188 M256 54 L318 62" stroke={"url(#" + id + "rk2)"} strokeWidth="0.45" />
        </g>
      ) : (
        <g>
          <polygon points="0,0 92,0 74,66 0,58" fill={"url(#" + id + "fl1)"} />
          <polygon points="92,0 186,0 159,104 74,66" fill={t?.base ?? "#0B0E15"} fillOpacity="0.72" />
          <polygon points="186,0 264,0 248,68 159,104" fill={"url(#" + id + "fl3)"} />
          <polygon points="264,0 318,0 318,74 248,68" fill={t?.satin ?? "#121620"} fillOpacity="0.62" />
          <polygon points="0,58 74,66 64,138 0,132" fill={t?.shade ?? "#06070B"} fillOpacity="0.82" />
          <polygon points="74,66 159,104 112,150 64,138" fill={"url(#" + id + "fl2)"} />
          <polygon points="159,104 248,68 256,136 206,152" fill={t?.base ?? "#080A10"} fillOpacity="0.78" />
          <polygon points="248,68 318,74 318,142 256,136" fill={"url(#" + id + "fl4)"} />
          <polygon points="0,132 64,138 42,188 0,188" fill={t?.shade ?? "#040508"} fillOpacity="0.84" />
          <polygon points="64,138 112,150 104,188 42,188" fill={t?.satin ?? "#0D1018"} fillOpacity="0.66" />
          <polygon points="112,150 159,104 206,152 178,188 104,188" fill={t?.shade ?? "#05060A"} fillOpacity="0.82" />
          <polygon points="206,152 256,136 254,188 178,188" fill={"url(#" + id + "fl4)"} />
          <polygon points="256,136 318,142 318,188 254,188" fill={t?.base ?? "#07090F"} fillOpacity="0.80" />
          <path d="M92 0 L74 66 L159 104 L186 0 M264 0 L248 68 L159 104 M74 66 L64 138 L112 150 L159 104 L206 152 L256 136 L248 68" stroke={"url(#" + id + "rk1)"} strokeWidth="0.48" />
        </g>
      )}

      {skin.id === "emerald" && (
        <g stroke={t?.edge} strokeWidth=".55" opacity=".19">
          <path d="M0 58L62 56L116 42H198L256 54L318 62M56 124L114 144H198L244 118" />
          <path d="M62 56L90 32H228L256 54L244 118L218 155H100L56 124Z" opacity=".55" />
        </g>
      )}
      {skin.id === "gold" && (
        <rect width="318" height="188" fill={"url(#" + id + "clous)"} mask={"url(#" + id + "gmask)"} />
      )}

      {/* 2. Brushed dual micro-grain */}
      {skin.isLight && (
        <path d="M0 122L138 0H202L34 188H0ZM174 188L318 28V62L216 188Z" fill={t?.edge} opacity=".09" />
      )}
      <rect width="318" height="188" fill={"url(#" + id + "grain)"} />
      <rect width="318" height="188" fill={"url(#" + id + "grain2)"} />

      {/* 3. Engine-turned Horological Guilloché Rosette & Sunburst Micro-Engraving */}
      <g mask={"url(#" + id + "gmask)"}>
        {!back ? (
          <>
            <path d={OBSIDIAN_GEO.frontRaysPath} stroke={t?.edge ?? "#DCE4F2"} strokeOpacity="0.16" strokeWidth="0.34" />
            {OBSIDIAN_GEO.frontWaves.map((d, idx) => (
              <path key={idx} d={d} stroke={t?.ink ?? "#E4ECF8"} strokeOpacity={idx < 4 ? 0.24 : idx < 8 ? 0.16 : 0.11} strokeWidth={idx < 4 ? "0.46" : "0.38"} />
            ))}
            <ellipse cx="159" cy="100" rx="52" ry="46.5" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.16" strokeWidth="0.38" />
            <ellipse cx="159" cy="100" rx="65" ry="56.5" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.14" strokeWidth="0.35" strokeDasharray="1.8 2.2" />
            <ellipse cx="159" cy="100" rx="80" ry="68" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.12" strokeWidth="0.35" />
            <ellipse cx="159" cy="100" rx="97" ry="80.5" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.09" strokeWidth="0.32" strokeDasharray="3 2.5" />
            <path d="M98 72 A68 58 0 0 0 98 128" stroke={t?.edge ?? "#E8EFFA"} strokeOpacity="0.22" strokeWidth="0.55" />
            <path d="M220 72 A68 58 0 0 1 220 128" stroke={t?.edge ?? "#E8EFFA"} strokeOpacity="0.22" strokeWidth="0.55" />
          </>
        ) : (
          <>
            <path d={OBSIDIAN_GEO.backRaysPath} stroke={t?.edge ?? "#DCE4F2"} strokeOpacity="0.11" strokeWidth="0.32" />
            {OBSIDIAN_GEO.backWaves.map((d, idx) => (
              <path key={idx} d={d} stroke={t?.ink ?? "#E2EAF6"} strokeOpacity={idx < 2 ? 0.17 : 0.11} strokeWidth="0.38" />
            ))}
            <ellipse cx="159" cy="104" rx="43" ry="37" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.12" strokeWidth="0.35" strokeDasharray="2 2" />
            <ellipse cx="159" cy="104" rx="83" ry="68" stroke={t?.ink ?? "#D2DCEA"} strokeOpacity="0.09" strokeWidth="0.32" />
          </>
        )}
      </g>

      {/* 4. Subtle volcanic mineral specular flecks */}
      <g fill={t?.edge ?? "#E8EFFA"} fillOpacity="0.24">
        <circle cx="46" cy="34" r="0.55" />
        <circle cx="88" cy="24" r="0.45" />
        <circle cx="234" cy="36" r="0.55" />
        <circle cx="276" cy="48" r="0.45" />
        <circle cx="268" cy="96" r="0.5" />
        <circle cx="218" cy="132" r="0.45" />
        <circle cx="102" cy="128" r="0.45" />
      </g>

      {/* 5. Controlled contrast pool behind bottom-left balance + perimeter vignette */}
      {!back && <rect width="318" height="188" fill={"url(#" + id + "balpool)"} />}
      <rect width="318" height="188" fill={"url(#" + id + "vig)"} />
    </svg>
  );
}

function CardFrameSvg({ id, skin, back }: { id: string; skin: CardSkin; back?: boolean }) {
  const t = HOROLOGY_THEMES[skin.id];
  const screws: [number, number, number][] = [
    [13.5, 13.5, 45],
    [304.5, 13.5, -45],
    [13.5, 174.5, -45],
    [304.5, 174.5, 45],
  ];
  return (
    <svg className="xcard-frame" viewBox="0 0 318 188" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id + "obf"} x1="5" y1="5" x2="313" y2="183" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.edge ?? "#FFFFFF"} stopOpacity="0.56" />
          <stop offset="28%" stopColor={t?.ink ?? "#CFD8E6"} stopOpacity="0.26" />
          <stop offset="68%" stopColor={t?.ink ?? "#7C879A"} stopOpacity="0.14" />
          <stop offset="100%" stopColor={t?.ink ?? "#DCE4F0"} stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id={id + "obfi"} x1="310" y1="10" x2="8" y2="178" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t?.edge ?? "#FFFFFF"} stopOpacity="0.32" />
          <stop offset="50%" stopColor={t?.ink ?? "#A8B3C6"} stopOpacity="0.16" />
          <stop offset="100%" stopColor={t?.ink ?? "#DCE4F2"} stopOpacity="0.28" />
        </linearGradient>
        <pattern id={id + "sidew"} width="3.4" height="8" patternUnits="userSpaceOnUse">
          <path d="M1.7 0 Q3.1 2 1.7 4 T1.7 8" stroke={t?.ink ?? "#D8E2F0"} strokeWidth="0.45" strokeOpacity="0.46" fill="none" />
          <path d="M1.7 0 Q0.3 2 1.7 4 T1.7 8" stroke={t?.edge ?? "#9AA6B8"} strokeWidth="0.4" strokeOpacity="0.34" fill="none" />
        </pattern>
      </defs>
      <rect x="5.5" y="5.5" width="307" height="177" rx="15" stroke={"url(#" + id + "obf)"} strokeWidth="0.9" />
      <rect x="9.8" y="9.8" width="298.4" height="168.4" rx="11.2" stroke={"url(#" + id + "obfi)"} strokeWidth="0.52" />
      <rect x="6" y="25" width="3.4" height="138" fill={"url(#" + id + "sidew)"} />
      <rect x="308.6" y="25" width="3.4" height="138" fill={"url(#" + id + "sidew)"} />
      {!back ? (
        <>
          <path d={OBSIDIAN_GEO.topL.minor} stroke={t?.ink ?? "#C8D2E2"} strokeOpacity="0.24" strokeWidth="0.45" />
          <path d={OBSIDIAN_GEO.topL.major} stroke={t?.ink ?? "#EDF2FA"} strokeOpacity="0.48" strokeWidth="0.55" />
          <path d={OBSIDIAN_GEO.topR.minor} stroke={t?.ink ?? "#C8D2E2"} strokeOpacity="0.24" strokeWidth="0.45" />
          <path d={OBSIDIAN_GEO.topR.major} stroke={t?.ink ?? "#EDF2FA"} strokeOpacity="0.48" strokeWidth="0.55" />
          <path d="M111 7.6 H118 M200 7.6 H207" stroke={t?.flash ?? "#E8EFFA"} strokeOpacity="0.46" strokeWidth="0.65" />
        </>
      ) : (
        <>
          <path d={OBSIDIAN_GEO.topFull.minor} stroke={t?.ink ?? "#C8D2E2"} strokeOpacity="0.22" strokeWidth="0.45" />
          <path d={OBSIDIAN_GEO.topFull.major} stroke={t?.ink ?? "#EDF2FA"} strokeOpacity="0.42" strokeWidth="0.55" />
        </>
      )}
      <path d={OBSIDIAN_GEO.botFull.minor} stroke={t?.ink ?? "#C8D2E2"} strokeOpacity="0.22" strokeWidth="0.45" />
      <path d={OBSIDIAN_GEO.botFull.major} stroke={t?.ink ?? "#EDF2FA"} strokeOpacity="0.42" strokeWidth="0.55" />
      <polygon points="159,179.4 161.2,181.2 159,183 156.8,181.2" fill={t?.flash ?? "#E8EFFA"} fillOpacity="0.54" />
      {screws.map(([sx, sy, rot], i) => (
        <g key={i} transform={"translate(" + sx + " " + sy + ")"}>
            {skin.id === "centurion" && (
              <g transform={`scale(${sx < 159 ? 1 : -1} ${sy < 94 ? 1 : -1})`}>
                <path d="M0 19V9L9 0H19M3 16V10L10 3H16" stroke={t?.ink ?? "#987448"} strokeWidth=".55" opacity=".65" />
                <path d="M0 6Q6 6 6 0M3 9L9 3" stroke={t?.ink ?? "#DDD6C5"} strokeWidth=".45" opacity=".62" />
              </g>
            )}
          <circle cx="0" cy="0" r="2.6" fill={t?.oxide ?? "#040508"} stroke={t?.metal ?? "#CBD5E6"} strokeOpacity="0.34" strokeWidth="0.45" />
          <circle cx="0" cy="0" r="1.75" fill={t?.brushed ?? "#181D27"} stroke={t?.flash ?? "#E8EFFA"} strokeOpacity="0.55" strokeWidth="0.42" />
          <line x1="-1.15" y1="0" x2="1.15" y2="0" stroke={t?.depth ?? "#030406"} strokeWidth="0.65" transform={"rotate(" + rot + ")"} />
          <line x1="-1.05" y1="-0.3" x2="1.05" y2="-0.3" stroke={t?.edge ?? "#FFFFFF"} strokeOpacity="0.32" strokeWidth="0.28" transform={"rotate(" + rot + ")"} />
        </g>
      ))}
      {!back && (
        <>
          <text x="24" y="21.5" fill={t?.ink ?? "#B8C3D6"} fillOpacity="0.62" fontSize="4.5" fontWeight="700" letterSpacing="1.35" fontFamily="inherit">{t?.edition ?? "VOLCANIC EDITION"}</text>
          <text x="294" y="21.5" textAnchor="end" fill={t?.ink ?? "#D8E2F0"} fillOpacity="0.78" fontSize="4.5" fontWeight="700" letterSpacing="1.35" fontFamily="inherit">{t?.serial ?? "OBSIDIAN · 01"}</text>
        </>
      )}
    </svg>
  );
}

function skinCssVars(skin: CardSkin): React.CSSProperties {
  const t = HOROLOGY_THEMES[skin.id];
  return {
    ...(t && {
      "--xc-ink": t.ink, "--xc-metal": t.metal, "--xc-flash": t.flash,
      "--xc-dial": t.dial, "--xc-depth": t.depth, "--xc-oxide": t.oxide,
      "--xc-plate": t.pool, "--xc-satin": t.satin,
    }),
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
  const t = HOROLOGY_THEMES[skin.id];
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
          <HorologySurfaceSvg skin={skin} id={uid + "obsf"} />
          {showFilament && <div className="vx5-filament" aria-hidden="true" />}
          <CardFrameSvg id={uid + "gf"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-sweep" aria-hidden="true" />

          {/* Top center monumental XORUS wordmark */}
          <div className="xcard-top">
            <span className="xcard-brand">XORUS</span>
          </div>


          {/* Left EMV chip */}
          <svg className="xcard-emv xcard-emv-obsidian" width="40" height="31" viewBox="0 0 42 32" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id={uid + "chipwell"} x1="0" y1="0" x2="42" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={t?.depth ?? "#020305"} />
                <stop offset="60%" stopColor={t?.dial ?? "#0B0E14"} />
                <stop offset="100%" stopColor={t?.oxide ?? "#262C38"} />
              </linearGradient>
              <linearGradient id={uid + "chip"} x1="2" y1="2" x2="40" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={t?.flash ?? "#EDF2FA"} />
                <stop offset="20%" stopColor={t?.metal ?? "#B8C3D4"} />
                <stop offset="44%" stopColor={t?.chip ?? "#5C6575"} />
                <stop offset="66%" stopColor={t?.metal ?? "#CED7E6"} />
                <stop offset="86%" stopColor={t?.chip ?? "#667082"} />
                <stop offset="100%" stopColor={t?.oxide ?? "#353B47"} />
              </linearGradient>
              <linearGradient id={uid + "chiprim"} x1="0" y1="0" x2="42" y2="32" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.68" />
                <stop offset="48%" stopColor={t?.brushed ?? "#A6B0C2"} stopOpacity="0.22" />
                <stop offset="100%" stopColor={t?.flash ?? "#E4ECF8"} stopOpacity="0.42" />
              </linearGradient>
              <pattern id={uid + "chipbrush"} width="42" height="2" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0.5" x2="42" y2="0.5" stroke="#FFFFFF" strokeOpacity="0.11" strokeWidth="0.45" />
                <line x1="0" y1="1.5" x2="42" y2="1.5" stroke="#000000" strokeOpacity="0.14" strokeWidth="0.45" />
              </pattern>
            </defs>
            <rect x="0.6" y="0.6" width="40.8" height="30.8" rx="6.8" fill={"url(#" + uid + "chipwell)"} stroke={"url(#" + uid + "chiprim)"} strokeWidth="0.75" />
            <rect x="2.4" y="2.4" width="37.2" height="27.2" rx="4.9" fill={"url(#" + uid + "chip)"} stroke="#FFFFFF" strokeOpacity="0.34" strokeWidth="0.55" />
            <rect x="2.4" y="2.4" width="37.2" height="27.2" rx="4.9" fill={"url(#" + uid + "chipbrush)"} />
            <rect x="3.2" y="3.2" width="10.8" height="7.4" rx="2.2" fill="#FFFFFF" fillOpacity="0.14" />
            <rect x="28" y="12.2" width="10.8" height="7.6" rx="1.2" fill="#FFFFFF" fillOpacity="0.10" />
            <rect x="15.2" y="12.2" width="11.6" height="7.6" rx="1.6" fill={t?.dial ?? "#0A0D13"} fillOpacity="0.16" />
            <path d="M15.1 2.9v26.2M27.9 2.9v26.2M2.9 11.7h11.6M27.9 11.7h11.2M2.9 21.1h11.6M27.9 21.1h11.2M15.1 16.5h12.2" stroke="#FFFFFF" strokeOpacity="0.34" strokeWidth="0.5" />
            <path d="M14.5 2.6v26.8M27.3 2.6v26.8M2.6 11.1h11.9M27.3 11.1h12.1M2.6 20.5h11.9M27.3 20.5h12.1M14.5 15.9h12.8" stroke={t?.depth ?? "#050608"} strokeOpacity="0.90" strokeWidth="0.95" />
            <rect x="14.5" y="11.1" width="12.8" height="9.4" rx="2" fill="none" stroke={t?.depth ?? "#050608"} strokeOpacity="0.92" strokeWidth="0.95" />
            <rect x="15.6" y="12.2" width="10.6" height="7.2" rx="1.2" fill="none" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="0.4" />
          </svg>
          {/* Center engraved oval medallion with untouched XORUS "Styk" X */}
          <div className="xcard-medallion" aria-hidden="true">
            <svg className="xcard-medallion-svg" viewBox="0 0 80 98" fill="none">
              <defs>
                <linearGradient id={uid + "bezel"} x1="6" y1="3" x2="74" y2="95" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="20%" stopColor={t?.metal ?? "#D6DFEC"} />
                  <stop offset="46%" stopColor={t?.brushed ?? "#566072"} />
                  <stop offset="72%" stopColor={t?.oxide ?? "#1B202A"} />
                  <stop offset="90%" stopColor={t?.brushed ?? "#9DA8BA"} />
                  <stop offset="100%" stopColor={t?.flash ?? "#E4ECF8"} />
                </linearGradient>
                <linearGradient id={uid + "bezelring"} x1="72" y1="6" x2="8" y2="92" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={t?.oxide ?? "#262C38"} />
                  <stop offset="35%" stopColor={t?.dial ?? "#0D1016"} />
                  <stop offset="68%" stopColor={t?.oxide ?? "#1F2532"} />
                  <stop offset="100%" stopColor={t?.depth ?? "#090B10"} />
                </linearGradient>
                <linearGradient id={uid + "innerBevel"} x1="70" y1="92" x2="10" y2="6" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
                  <stop offset="42%" stopColor={t?.metal ?? "#9AA6B8"} stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.92" />
                </linearGradient>
                <radialGradient id={uid + "medbg"} cx="36%" cy="26%" r="74%">
                  <stop offset="0%" stopColor={t?.dial ?? "#1B202C"} />
                  <stop offset="45%" stopColor={t?.depth ?? "#090B10"} />
                  <stop offset="100%" stopColor={t?.depth ?? "#020204"} />
                </radialGradient>
                <linearGradient id={uid + "xgrad"} x1="12" y1="12" x2="68" y2="86" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="22%" stopColor={t?.flash ?? "#F6F9FF"} />
                  <stop offset="45%" stopColor={t?.metal ?? "#CBD5E6"} />
                  <stop offset="58%" stopColor={t?.brushed ?? "#94A0B4"} />
                  <stop offset="78%" stopColor={t?.flash ?? "#EFF4FC"} />
                  <stop offset="100%" stopColor={t?.brushed ?? "#A2AEC2"} />
                </linearGradient>
                <linearGradient id={uid + "xedge"} x1="10" y1="12" x2="70" y2="86" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
                  <stop offset="38%" stopColor={t?.metal ?? "#D6DFEC"} stopOpacity="0.54" />
                  <stop offset="100%" stopColor={t?.oxide ?? "#1F242E"} stopOpacity="0.82" />
                </linearGradient>
                <clipPath id={uid + "obsdial"}>
                  <ellipse cx="40" cy="49" rx="31.3" ry="40.3" />
                </clipPath>
              </defs>
              <ellipse cx="40" cy="49" rx="38.2" ry="47.2" fill={"url(#" + uid + "bezelring)"} stroke={"url(#" + uid + "bezel)"} strokeWidth="1.65" />
              <path d={OBSIDIAN_GEO.bezelMinorPath} stroke={t?.metal ?? "#C8D2E2"} strokeOpacity="0.34" strokeWidth="0.48" />
              <path d={OBSIDIAN_GEO.bezelMajorPath} stroke={t?.flash ?? "#F4F8FF"} strokeOpacity="0.84" strokeWidth="0.82" />
              <ellipse cx="40" cy="49" rx="33.8" ry="42.8" fill="none" stroke="#000000" strokeOpacity="0.94" strokeWidth="1.25" />
              <ellipse cx="40" cy="49" rx="32.4" ry="41.4" fill={"url(#" + uid + "medbg)"} stroke={"url(#" + uid + "innerBevel)"} strokeWidth="0.72" />
              <g clipPath={"url(#" + uid + "obsdial)"}>
                <path d={OBSIDIAN_GEO.dialRaysPath} stroke={t?.flash ?? "#DCE5F4"} strokeOpacity="0.13" strokeWidth="0.38" />
                <ellipse cx="40" cy="49" rx="28.8" ry="37.2" fill="none" stroke={t?.flash ?? "#E2EBF8"} strokeOpacity="0.18" strokeWidth="0.45" />
                <ellipse cx="40" cy="49" rx="24.4" ry="31.6" fill="none" stroke={t?.flash ?? "#D2DCEA"} strokeOpacity="0.14" strokeWidth="0.4" strokeDasharray="1.4 1.6" />
                <ellipse cx="40" cy="49" rx="19.6" ry="25.6" fill="none" stroke={t?.flash ?? "#D2DCEA"} strokeOpacity="0.12" strokeWidth="0.38" />
                <ellipse cx="40" cy="49" rx="14.2" ry="18.6" fill="none" stroke={t?.flash ?? "#D2DCEA"} strokeOpacity="0.09" strokeWidth="0.35" />
                <polygon points="40,10.2 41.3,12.2 40,14.2 38.7,12.2" fill={t?.flash ?? "#E8EFFA"} fillOpacity="0.62" />
                <polygon points="40,83.8 41.3,85.8 40,87.8 38.7,85.8" fill={t?.flash ?? "#E8EFFA"} fillOpacity="0.46" />
                <polygon points="10.4,49 12.2,47.8 14,49 12.2,50.2" fill={t?.flash ?? "#E8EFFA"} fillOpacity="0.46" />
                <polygon points="69.6,49 67.8,47.8 66,49 67.8,50.2" fill={t?.flash ?? "#E8EFFA"} fillOpacity="0.46" />
              </g>
              <g transform="translate(9.7 21.1) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill="#000000" opacity="0.96" />
                <polygon points="57,179 265,179 427,340 322,444" fill="#000000" opacity="0.96" />
                <polygon points="531,624 635,521 919,804 711,804" fill="#000000" opacity="0.96" />
              </g>
              <g transform="translate(8.9 17.5) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill="#FFFFFF" opacity="0.46" />
                <polygon points="57,179 265,179 427,340 322,444" fill="#FFFFFF" opacity="0.46" />
                <polygon points="531,624 635,521 919,804 711,804" fill="#FFFFFF" opacity="0.46" />
              </g>
              <g transform="translate(9.3 18.0) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill={"url(#" + uid + "xgrad)"} stroke={"url(#" + uid + "xedge)"} strokeWidth="12" strokeLinejoin="miter" />
                <polygon points="57,179 265,179 427,340 322,444" fill={"url(#" + uid + "xgrad)"} stroke={"url(#" + uid + "xedge)"} strokeWidth="12" strokeLinejoin="miter" />
                <polygon points="531,624 635,521 919,804 711,804" fill={"url(#" + uid + "xgrad)"} stroke={"url(#" + uid + "xedge)"} strokeWidth="12" strokeLinejoin="miter" />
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

          {/* Engraved escrow plaque */}
          <div className="xcard-since xcard-since-obsidian" aria-hidden="true">
            <span className="xcard-obsidian-label">{ribbonTop}</span>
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
          <HorologySurfaceSvg skin={skin} id={uid + "obsb"} back />
          <CardFrameSvg id={uid + "gb"} skin={skin} back />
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
