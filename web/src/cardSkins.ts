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

const coreSkins: Record<Exclude<CardSkinId, "rose">, CardSkin> = {
  centurion: {
    id: "centurion",
    name: "Centurion",
    subtitle: "Botanical Black",
    isLight: false,
    hasBotanical: true,
    frontBg: "#040507",
    backBg: "linear-gradient(145deg, #090A0E 0%, #040507 52%, #0A0B10 100%)",
    border: "rgba(224, 218, 203, 0.36)",
    shadow:
      "inset 0 1px 0 rgba(250, 246, 236, 0.32), inset 0 -1px 0 rgba(0, 0, 0, 0.92), 0 28px 60px -18px rgba(4, 5, 8, 0.62), 0 8px 20px -6px rgba(4, 5, 8, 0.36)",
    frameStroke: "#D8D2C3",
    frameOpacity: 0.72,
    vignetteCorner: "#E8E2D4",
    brandGrad: ["#FFFFFF", "#EFEBE1", "#C4BCA9"],
    brandShadow: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.95))",
    chipGrad: ["#E6E1D4", "#CFC9B9", "#B8B2A2"],
    chipStroke: "rgba(255, 255, 255, 0.48)",
    chipLine: "rgba(12, 13, 16, 0.58)",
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
    swatchBg: "radial-gradient(circle at 75% 75%, #233327 0%, #0A0B0F 58%, #040507 100%)",
    swatchRing: "#111318",
  },

  platinum: {
    id: "platinum",
    name: "Platinum",
    subtitle: "Brushed Metal",
    isLight: true,
    frontBg:
      "repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.18) 0 1px, transparent 1px 3px), linear-gradient(135deg, #ECEFF4 0%, #C6CCD6 46%, #DFE3EA 74%, #B8BFC9 100%)",
    backBg:
      "repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.14) 0 1px, transparent 1px 3px), linear-gradient(140deg, #E3E7EE 0%, #C2C8D2 54%, #D7DCE4 100%)",
    border: "rgba(24, 28, 36, 0.24)",
    shadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.88), inset 0 -1px 0 rgba(24, 28, 36, 0.24), 0 24px 52px -18px rgba(15, 20, 32, 0.34), 0 8px 18px -6px rgba(15, 20, 32, 0.16)",
    frameStroke: "#262C38",
    frameOpacity: 0.62,
    vignetteCorner: "#1C212B",
    brandGrad: ["#11141B", "#2F3644", "#0E1117"],
    brandShadow: "drop-shadow(0 1px 0 rgba(255, 255, 255, 0.65))",
    chipGrad: ["#EAE2CC", "#D2C6A6", "#B7A884"],
    chipStroke: "rgba(255, 255, 255, 0.65)",
    chipLine: "rgba(28, 32, 42, 0.56)",
    medBg: ["#E8ECF2", "#C9CFD9", "#B2B9C5"],
    medBezel: ["#252B36", "#586070", "#1A1E27"],
    medRing: "#2B313D",
    medHatch: "#303746",
    medUndercut: "rgba(255, 255, 255, 0.62)",
    medXGrad: ["#141821", "#2B3240", "#10131A"],
    medXStroke: "rgba(255, 255, 255, 0.32)",
    valColor: "#11151D",
    subColor: "rgba(20, 24, 34, 0.78)",
    textShadow: "0 1px 0 rgba(255, 255, 255, 0.68)",
    ribbonFill: "rgba(20, 24, 33, 0.90)",
    ribbonStroke: "rgba(255, 255, 255, 0.42)",
    ribbonText: "#F2F4F8",
    sinceNumBg: "rgba(255, 255, 255, 0.66)",
    sinceNumColor: "#141821",
    magstripeBg:
      "linear-gradient(108deg, rgba(255, 255, 255, 0.14) 0%, transparent 38%, rgba(255, 255, 255, 0.08) 58%, transparent 76%), #171A21",
    magstripeBorder: "rgba(24, 28, 36, 0.34)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(24, 28, 36, 0.09) 0 2px, transparent 2px 5px), rgba(255, 255, 255, 0.56)",
    sigBorder: "rgba(24, 28, 36, 0.22)",
    sigText: "#1E2430",



    guarBg: "rgba(255, 255, 255, 0.46)",
    guarBorder: "rgba(24, 28, 36, 0.18)",
    guarStrong: "#11151D",
    guarSub: "#363E4D",
    serialColor: "rgba(20, 24, 34, 0.72)",
    btnBg: "linear-gradient(180deg, #252B36 0%, #141821 100%)",
    btnBorder: "rgba(20, 24, 34, 0.42)",
    btnText: "#F2F4F8",
    btnHoverBg: "#0E1117",
    btnHoverBorder: "#0E1117",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(255, 255, 255, 0.42)",
    sheenGlow: "rgba(255, 255, 255, 0.16)",
    swatchBg: "linear-gradient(135deg, #F0F2F6 0%, #C4CAD4 54%, #DFE3EA 100%)",
    swatchRing: "#4B5563",
  },

  gold: {
    id: "gold",
    name: "Gold",
    subtitle: "Bullion Edition",
    isLight: true,
    frontBg:
      "repeating-linear-gradient(90deg, rgba(255, 248, 224, 0.15) 0 1px, transparent 1px 3px), linear-gradient(135deg, #F0D89E 0%, #C89D4C 48%, #E4C57D 76%, #B88B3A 100%)",
    backBg:
      "repeating-linear-gradient(90deg, rgba(255, 248, 224, 0.12) 0 1px, transparent 1px 3px), linear-gradient(140deg, #E9CE91 0%, #C29645 54%, #DFBE75 100%)",
    border: "rgba(61, 43, 16, 0.30)",
    shadow:
      "inset 0 1px 0 rgba(255, 248, 226, 0.78), inset 0 -1px 0 rgba(61, 43, 16, 0.32), 0 26px 54px -18px rgba(92, 62, 16, 0.40), 0 8px 18px -6px rgba(92, 62, 16, 0.22)",
    frameStroke: "#3D2B10",
    frameOpacity: 0.66,
    vignetteCorner: "#2F1F09",
    brandGrad: ["#2C1C06", "#513712", "#221504"],
    brandShadow: "drop-shadow(0 1px 0 rgba(255, 244, 212, 0.56))",
    chipGrad: ["#F7E5B5", "#DDB968", "#BA913D"],
    chipStroke: "rgba(255, 249, 230, 0.62)",
    chipLine: "rgba(56, 38, 12, 0.60)",
    medBg: ["#ECCE8B", "#C89D4C", "#A87D31"],
    medBezel: ["#3A270C", "#6E4D1B", "#281906"],
    medRing: "#3D2B10",
    medHatch: "#463010",
    medUndercut: "rgba(255, 245, 214, 0.52)",
    medXGrad: ["#2B1B06", "#4B3210", "#1E1203"],
    medXStroke: "rgba(255, 243, 208, 0.30)",
    valColor: "#241705",
    subColor: "rgba(42, 27, 7, 0.80)",
    textShadow: "0 1px 0 rgba(255, 244, 214, 0.55)",
    ribbonFill: "rgba(42, 27, 7, 0.90)",
    ribbonStroke: "rgba(246, 224, 168, 0.52)",
    ribbonText: "#FAF0D4",
    sinceNumBg: "rgba(255, 246, 220, 0.55)",
    sinceNumColor: "#261806",
    magstripeBg:
      "linear-gradient(108deg, rgba(245, 220, 158, 0.16) 0%, transparent 38%, rgba(255, 242, 204, 0.08) 58%, transparent 76%), #1D1407",
    magstripeBorder: "rgba(61, 43, 16, 0.34)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(61, 43, 16, 0.10) 0 2px, transparent 2px 5px), rgba(255, 246, 220, 0.44)",
    sigBorder: "rgba(61, 43, 16, 0.24)",
    sigText: "#2F1F09",



    guarBg: "rgba(255, 247, 224, 0.34)",
    guarBorder: "rgba(61, 43, 16, 0.22)",
    guarStrong: "#241705",
    guarSub: "#4B3312",
    serialColor: "rgba(42, 27, 7, 0.76)",
    btnBg: "linear-gradient(180deg, #3D2A0E 0%, #241705 100%)",
    btnBorder: "rgba(61, 43, 16, 0.50)",
    btnText: "#FAF0D4",
    btnHoverBg: "#1A1003",
    btnHoverBorder: "#1A1003",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(255, 249, 228, 0.38)",
    sheenGlow: "rgba(255, 236, 180, 0.16)",
    swatchBg: "linear-gradient(135deg, #F0D89E 0%, #C59B4E 54%, #E3C37A 100%)",
    swatchRing: "#9A7228",
  },

  emerald: {
    id: "emerald",
    name: "Emerald",
    subtitle: "Classic Green",
    isLight: false,
    frontBg:
      "radial-gradient(ellipse at 24% 18%, rgba(36, 128, 98, 0.34) 0%, transparent 56%), repeating-linear-gradient(135deg, rgba(229, 211, 168, 0.03) 0 1px, transparent 1px 6px), linear-gradient(135deg, #0E4636 0%, #07261D 52%, #11503E 100%)",
    backBg: "linear-gradient(145deg, #0B3A2C 0%, #062119 56%, #0E4636 100%)",
    border: "rgba(229, 211, 168, 0.38)",
    shadow:
      "inset 0 1px 0 rgba(238, 223, 186, 0.34), inset 0 -1px 0 rgba(2, 12, 9, 0.85), 0 28px 58px -18px rgba(4, 24, 18, 0.60), 0 8px 20px -6px rgba(4, 24, 18, 0.32)",
    frameStroke: "#E5D3A8",
    frameOpacity: 0.72,
    vignetteCorner: "#F2E4C2",
    brandGrad: ["#FFF9EC", "#EEDBB0", "#C8B07B"],
    brandShadow: "drop-shadow(0 1px 2px rgba(2, 14, 10, 0.86))",
    chipGrad: ["#F3E5BE", "#D8C28B", "#B79E61"],
    chipStroke: "rgba(255, 248, 230, 0.50)",
    chipLine: "rgba(8, 28, 21, 0.60)",
    medBg: ["#145441", "#082A20", "#041913"],
    medBezel: ["#FFF7E4", "#E5D3A8", "#B49B63"],
    medRing: "#E5D3A8",
    medHatch: "#E5D3A8",
    medUndercut: "#03130E",
    medXGrad: ["#FFF9EC", "#EFE0B9", "#C8B07B"],
    medXStroke: "rgba(255, 248, 230, 0.44)",
    valColor: "#FAF3E3",
    subColor: "rgba(235, 220, 184, 0.86)",
    textShadow: "0 1px 4px rgba(2, 14, 10, 0.90)",
    ribbonFill: "rgba(5, 28, 21, 0.88)",
    ribbonStroke: "rgba(229, 211, 168, 0.68)",
    ribbonText: "#F5E7C6",
    sinceNumBg: "rgba(4, 24, 18, 0.74)",
    sinceNumColor: "#FAF3E3",
    magstripeBg:
      "linear-gradient(108deg, rgba(229, 211, 168, 0.14) 0%, transparent 38%, rgba(255, 248, 230, 0.07) 58%, transparent 76%), #03110D",
    magstripeBorder: "rgba(229, 211, 168, 0.22)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(229, 211, 168, 0.11) 0 2px, transparent 2px 5px), rgba(229, 211, 168, 0.08)",
    sigBorder: "rgba(229, 211, 168, 0.26)",
    sigText: "#EBDAB2",



    guarBg: "rgba(229, 211, 168, 0.06)",
    guarBorder: "rgba(229, 211, 168, 0.24)",
    guarStrong: "#FAF3E3",
    guarSub: "#D5C398",
    serialColor: "rgba(229, 211, 168, 0.74)",
    btnBg: "linear-gradient(180deg, rgba(16, 68, 52, 0.96) 0%, rgba(7, 36, 27, 0.98) 100%)",
    btnBorder: "rgba(229, 211, 168, 0.54)",
    btnText: "#FAF3E3",
    btnHoverBg: "rgba(229, 211, 168, 0.18)",
    btnHoverBorder: "rgba(248, 237, 210, 0.88)",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(245, 233, 202, 0.14)",
    sheenGlow: "rgba(62, 180, 140, 0.08)",
    swatchBg: "linear-gradient(135deg, #0F4B3A 0%, #07261D 56%, #135945 100%)",
    swatchRing: "#0D4B39",
  },

  obsidian: {
    id: "obsidian",
    name: "Obsidian",
    subtitle: "Pure Titanium",
    isLight: false,
    minimalFrame: true,
    frontBg:
      "radial-gradient(ellipse at 25% 12%, rgba(255, 255, 255, 0.08) 0%, transparent 56%), repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.018) 0 1px, transparent 1px 3px), linear-gradient(135deg, #171A22 0%, #0A0B0F 54%, #12151C 100%)",
    backBg: "linear-gradient(145deg, #12141B 0%, #08090C 56%, #101218 100%)",
    border: "rgba(255, 255, 255, 0.22)",
    shadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.92), 0 28px 58px -18px rgba(8, 10, 16, 0.60), 0 8px 20px -6px rgba(8, 10, 16, 0.34)",
    frameStroke: "#C8CFD9",
    frameOpacity: 0.42,
    vignetteCorner: "#E2E6EE",
    brandGrad: ["#FFFFFF", "#DCE1EA", "#9DA5B4"],
    brandShadow: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.90))",
    chipGrad: ["#CFD5DF", "#AEB6C3", "#8D95A4"],
    chipStroke: "rgba(255, 255, 255, 0.42)",
    chipLine: "rgba(10, 12, 16, 0.60)",
    medBg: ["#1D2029", "#0D0F14", "#07080B"],
    medBezel: ["#FFFFFF", "#CFD5DF", "#7E8696"],
    medRing: "#BFC7D4",
    medHatch: "#BFC7D4",
    medUndercut: "#030406",
    medXGrad: ["#FFFFFF", "#E2E6EE", "#A5AEBD"],
    medXStroke: "rgba(255, 255, 255, 0.42)",
    valColor: "#F4F6FA",
    subColor: "rgba(206, 213, 224, 0.80)",
    textShadow: "0 1px 4px rgba(0, 0, 0, 0.92)",
    ribbonFill: "rgba(10, 12, 16, 0.86)",
    ribbonStroke: "rgba(204, 211, 222, 0.46)",
    ribbonText: "#E6EAF1",
    sinceNumBg: "rgba(10, 12, 16, 0.72)",
    sinceNumColor: "#F4F6FA",
    magstripeBg:
      "linear-gradient(108deg, rgba(255, 255, 255, 0.12) 0%, transparent 38%, rgba(255, 255, 255, 0.06) 58%, transparent 76%), #030406",
    magstripeBorder: "rgba(255, 255, 255, 0.14)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.08) 0 2px, transparent 2px 5px), rgba(255, 255, 255, 0.05)",
    sigBorder: "rgba(255, 255, 255, 0.18)",
    sigText: "#D4DAE4",



    guarBg: "rgba(255, 255, 255, 0.04)",
    guarBorder: "rgba(255, 255, 255, 0.16)",
    guarStrong: "#F4F6FA",
    guarSub: "#AEB6C3",
    serialColor: "rgba(206, 213, 224, 0.66)",
    btnBg: "linear-gradient(180deg, rgba(28, 31, 39, 0.96) 0%, rgba(13, 15, 20, 0.98) 100%)",
    btnBorder: "rgba(210, 216, 226, 0.36)",
    btnText: "#EBEEF4",
    btnHoverBg: "rgba(255, 255, 255, 0.14)",
    btnHoverBorder: "rgba(255, 255, 255, 0.72)",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(255, 255, 255, 0.14)",
    sheenGlow: "rgba(180, 198, 228, 0.06)",
    swatchBg: "linear-gradient(135deg, #1E222B 0%, #090A0E 58%, #161921 100%)",
    swatchRing: "#1F242F",
  },
};

const roseMetal = "linear-gradient(116deg,#9b6254 0%,#d99b86 20%,#fce5d6 43%,#e0ad98 58%,#ab6e5c 86%,#dba28c 100%)";

export const CARD_SKINS: Record<CardSkinId, CardSkin> = {
  ...coreSkins,
  rose: {
    ...coreSkins.gold,
    id: "rose",
    name: "Rose",
    subtitle: "Розовый металл · уровень Gold",
    isLight: true,
    minimalFrame: true,
    frontBg: roseMetal,
    backBg: "linear-gradient(135deg,#d49b87,#f2d4c2 48%,#ac745f)",
    border: "#a66b5a",
    shadow: "0 22px 40px -20px #773c3a65",
    frameStroke: "#754338",
    vignetteCorner: "#834d3f",
    brandGrad: ["#6e3d33", "#2f1e1b", "#633d34"],
    brandShadow: "0 1px 0 #ffe6d3",
    chipGrad: ["#f5d6c3", "#a36252", "#e8b59f"],
    chipStroke: "#895443",
    chipLine: "#6d433b",
    medBg: ["#e6a894", "#854f45", "#59342e"],
    medBezel: ["#ffdac7", "#ad7766", "#f7d8c6"],
    medRing: "#f6d5bd",
    medHatch: "#ffc9b0",
    medUndercut: "#502d2b",
    medXGrad: ["#ffeadb", "#d9a797", "#fdd6b9"],
    medXStroke: "#793f33",
    valColor: "#2a1917",
    subColor: "#472822",
    textShadow: "0 1px 0 #ffe6d380",
    ribbonFill: "#f3cebb",
    ribbonStroke: "#a26555",
    ribbonText: "#563129",
    sinceNumBg: "#f7d9c6",
    sinceNumColor: "#522d28",
    magstripeBg: "linear-gradient(90deg,#764338,#bd8470,#77463a)",
    magstripeBorder: "#935647",
    sigBg: "#f1cbb8",
    sigBorder: "#b5806e",
    sigText: "#472822",



    guarBg: "#fff0e55e",
    guarBorder: "#8b503a44",
    guarStrong: "#2d1915",
    guarSub: "#422821",
    serialColor: "#4b2923",
    btnBg: "#f2ccb9",
    btnBorder: "#a46a5a",
    btnText: "#482720",
    btnHoverBg: "#ffe0cd",
    btnHoverBorder: "#884e3f",
    btnHoverText: "#3d201a",
    sheenHighlight: "#fff0e1ad",
    sheenGlow: "#ffdcc596",
    swatchBg: roseMetal,
    swatchRing: "#a76157",
  },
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
