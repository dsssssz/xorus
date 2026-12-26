import { createContext, useContext } from "react";
import type { CardSkinId } from "../../shared/card-tiers";
export type { CardSkinId } from "../../shared/card-tiers";

export type CardSkin = {
  id: CardSkinId;
  name: string;
  subtitle: string;
  isLight: boolean;
  hasBotanical?: boolean;
  minimalFrame?: boolean;
  frontBg: string;
  backBg: string;
  border: string;
  shadow: string;
  frameStroke: string;
  frameOpacity: number;
  vignetteCorner: string;
  brandGrad: [string, string, string];
  brandShadow: string;
  chipGrad: [string, string, string];
  chipStroke: string;
  chipLine: string;
  medBg: [string, string, string];
  medBezel: [string, string, string];
  medRing: string;
  medHatch: string;
  medUndercut: string;
  medXGrad: [string, string, string];
  medXStroke: string;
  valColor: string;
  subColor: string;
  textShadow: string;
  ribbonFill: string;
  ribbonStroke: string;
  ribbonText: string;
  sinceNumBg: string;
  sinceNumColor: string;
  magstripeBg: string;
  magstripeBorder: string;
  sigBg: string;
  sigBorder: string;
  sigText: string;



  guarBg: string;
  guarBorder: string;
  guarStrong: string;
  guarSub: string;
  serialColor: string;
  btnBg: string;
  btnBorder: string;
  btnText: string;
  btnHoverBg: string;
  btnHoverBorder: string;
  btnHoverText: string;
  sheenHighlight: string;
  sheenGlow: string;
  swatchBg: string;
  swatchRing: string;
};

export const CARD_SKIN_ORDER: CardSkinId[] = [
  "obsidian", "emerald", "gold", "rose", "platinum", "centurion",
];

type Tones = [string, string, string];

function metalSkin(
  id: Exclude<CardSkinId, "centurion">, subtitle: string,
  body: Tones, frameStroke: string, valColor: string, subColor: string,
  polish: Tones, medBg: Tones, chipGrad: Tones = polish,
): CardSkin {
  const isLight = id !== "obsidian" && id !== "emerald";
  const finish = `linear-gradient(112deg, ${body[0]}, ${body[1]} 58%, ${body[2]})`;
  const edge = frameStroke + "88";
  const relief = isLight ? "#ffffff65" : "#000b";
  return {
    id, name: id[0].toUpperCase() + id.slice(1), subtitle, isLight,
    frontBg: finish, backBg: finish, border: edge,
    shadow: "inset 0 1px #fff6, inset 0 -2px 2px #0006, 0 22px 42px -16px #04050880",
    frameStroke, frameOpacity: .78, vignetteCorner: id === "emerald" ? "#8ebfa9" : frameStroke,
    brandGrad: [subColor, valColor, subColor], brandShadow: `drop-shadow(0 1px ${relief})`,
    chipGrad, chipStroke: polish[0], chipLine: "#120f0cce",
    medBg, medBezel: polish, medRing: polish[2], medHatch: polish[0],
    medUndercut: "#030304", medXGrad: polish, medXStroke: polish[0],
    valColor, subColor, textShadow: `0 1px ${relief}`,
    ribbonFill: body[0], ribbonStroke: edge, ribbonText: subColor,
    sinceNumBg: "transparent", sinceNumColor: valColor,
    magstripeBg: "linear-gradient(105deg,#090a0d,#28282b 36%,#101114 69%,#060609)",
    magstripeBorder: edge, sigBg: isLight ? "#ffffff29" : "#0003", sigBorder: edge, sigText: valColor,
    guarBg: "#ffffff0a", guarBorder: edge, guarStrong: valColor, guarSub: subColor, serialColor: subColor,
    btnBg: "linear-gradient(#29292d,#101014)", btnBorder: polish[2], btnText: polish[0],
    btnHoverBg: "#303035", btnHoverBorder: polish[0], btnHoverText: "#fff",
    sheenHighlight: "#ffffff0a", sheenGlow: "transparent",
    swatchBg: finish, swatchRing: frameStroke,
  };
}

export const CARD_SKINS: Record<CardSkinId, CardSkin> = {
  centurion: {
    id: "centurion",
    name: "Centurion",
    subtitle: "Botanical Black",
    isLight: false,
    hasBotanical: true,
    frontBg: "linear-gradient(118deg, #14161c 0%, #08090c 38%, #101218 62%, #050608 100%)",
    backBg: "linear-gradient(118deg, #14161c 0%, #08090c 40%, #101218 64%, #050608 100%)",
    border: "rgba(224, 218, 203, 0.36)",
    shadow:
      "inset 0 1px 0 rgba(250, 246, 236, 0.32), inset 0 -1px 0 rgba(0, 0, 0, 0.92), 0 28px 60px -18px rgba(4, 5, 8, 0.62), 0 8px 20px -6px rgba(4, 5, 8, 0.36)",
    frameStroke: "#c9b17b",
    frameOpacity: 0.86,
    vignetteCorner: "#e4d3a4",
    brandGrad: ["#FFFFFF", "#EFEBE1", "#C4BCA9"],
    brandShadow: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.95))",
    chipGrad: ["#f3e6c4", "#b9a36c", "#e6d3a0"],
    chipStroke: "rgba(232, 214, 168, 0.72)",
    chipLine: "rgba(42, 32, 14, 0.72)",
    medBg: ["#1B1D24", "#0A0B0F", "#040507"],
    medBezel: ["#FFFFFF", "#DFD9CA", "#ADA593"],
    medRing: "#DDD7C8",
    medHatch: "#DED8C8",
    medUndercut: "#020305",
    medXGrad: ["#FFFFFF", "#F0EBE0", "#C4BCA9"],
    medXStroke: "rgba(255, 255, 255, 0.46)",
    valColor: "#F6F2E9",
    subColor: "rgba(232, 226, 212, 0.86)",
    textShadow: "0 1px 5px rgba(0, 0, 0, 0.98)",
    ribbonFill: "rgba(5, 6, 8, 0.84)",
    ribbonStroke: "rgba(200, 195, 182, 0.68)",
    ribbonText: "#E8E4DA",
    sinceNumBg: "rgba(4, 5, 7, 0.76)",
    sinceNumColor: "#F6F2E9",
    magstripeBg:
      "linear-gradient(108deg, rgba(222, 216, 200, 0.14) 0%, transparent 36%, rgba(255, 255, 255, 0.07) 56%, transparent 74%), #020203",
    magstripeBorder: "rgba(222, 216, 200, 0.18)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(222, 216, 200, 0.10) 0 2px, transparent 2px 5px), rgba(222, 216, 200, 0.07)",
    sigBorder: "rgba(222, 216, 200, 0.24)",
    sigText: "#DED8C8",



    guarBg: "rgba(222, 216, 200, 0.05)",
    guarBorder: "rgba(222, 216, 200, 0.22)",
    guarStrong: "#F3EFE6",
    guarSub: "#C9C2B2",
    serialColor: "rgba(222, 216, 200, 0.72)",
    btnBg: "linear-gradient(180deg, rgba(24, 25, 31, 0.96) 0%, rgba(11, 12, 16, 0.98) 100%)",
    btnBorder: "rgba(216, 210, 195, 0.50)",
    btnText: "#ECE7DA",
    btnHoverBg: "rgba(216, 210, 195, 0.18)",
    btnHoverBorder: "rgba(242, 237, 224, 0.86)",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(246, 242, 232, 0.13)",
    sheenGlow: "rgba(214, 209, 196, 0.04)",
    swatchBg: "linear-gradient(118deg, #1a1c22 0%, #08090c 46%, #12141a 100%)",
    swatchRing: "#111318",
  },

  obsidian: metalSkin("obsidian", "Black Titanium",
    ["#12151c", "#080a0e", "#181c26"], "#c8d1e0", "#f5f7fa", "#a8b3c4",
    ["#ffffff", "#8290a4", "#dce6f6"], ["#181b21", "#090a0d", "#020305"],
    ["#bac3cf", "#444c59", "#828e9e"]),
  emerald: metalSkin("emerald", "Anodized Emerald",
    ["#0e2a20", "#173d2f", "#091d16"], "#d4ccb8", "#f4f8f5", "#b8cfc4",
    ["#fff9e7", "#988e76", "#e7dfca"], ["#12342a", "#061711", "#020a07"]),
  gold: metalSkin("gold", "Satin Gold",
    ["#d4b46a", "#b89347", "#e3c987"], "#5f4619", "#1e1406", "#4d3714",
    ["#fff0bb", "#a47b32", "#edce83"], ["#463019", "#241609", "#100a03"]),
  rose: metalSkin("rose", "Rose Gold",
    ["#cfa093", "#b58173", "#e0b8ac"], "#63372c", "#24120f", "#542d25",
    ["#ffe9db", "#a26555", "#edbdad"], ["#482821", "#23110e", "#100705"]),
  platinum: metalSkin("platinum", "Brushed Steel",
    ["#d4d8df", "#bcc2cc", "#e6e9ef"], "#475060", "#141820", "#3a4354",
    ["#ffffff", "#79828e", "#dfe6ef"], ["#343b46", "#171c24", "#080b10"]),
};

type CardSelection = { skin: CardSkinId; select: (id: CardSkinId) => Promise<void> };
export const CardSelectionContext = createContext<CardSelection>({
  skin: "centurion", // Public showcase uses the existing display artwork.
  select: async () => {},
});

export function useCardSkin() {
  const { skin, select } = useContext(CardSelectionContext);
  return [skin, select] as const;
}