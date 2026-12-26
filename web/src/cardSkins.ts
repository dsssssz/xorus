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
    subtitle: "Imperial Reserve",
    isLight: false,
    frontBg: "linear-gradient(126deg, #040507, #0D1016 49%, #050609)",
    backBg: "linear-gradient(145deg, #050609, #0D1016 56%, #040507)",
    border: "rgba(224, 218, 203, 0.36)",
    shadow:
      "inset 0 1px 0 rgba(250, 246, 236, 0.32), inset 0 -1px 0 rgba(0, 0, 0, 0.92), 0 28px 60px -18px rgba(4, 5, 8, 0.62), 0 8px 20px -6px rgba(4, 5, 8, 0.36)",
    frameStroke: "#D8D2C3",
    frameOpacity: 0.72,
    vignetteCorner: "#E8E2D4",
    brandGrad: ["#FFFFFF", "#EFEBE1", "#C4BCA9"],
    brandShadow: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.95))",
    chipGrad: ["#FFFBEF", "#E3D9C3", "#55545A"],
    chipStroke: "rgba(255, 255, 255, 0.48)",
    chipLine: "rgba(12, 13, 16, 0.58)",
    medBg: ["#101012", "#010102", "#010102"],
    medBezel: ["#FFFBEF", "#978969", "#E3D9C3"],
    medRing: "#DDD7C8",
    medHatch: "#DED8C8",
    medUndercut: "#020305",
    medXGrad: ["#FFFBEF", "#E3D9C3", "#978969"],
    medXStroke: "rgba(255, 255, 255, 0.46)",
    valColor: "#FAF7F0",
    subColor: "#C8C0AE",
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
    swatchBg: "linear-gradient(128deg, #040507, #25252A 31%, #0D1016 48%, #050609 78%, #040507)",
    swatchRing: "#111318",
  },

  platinum: {
    id: "platinum",
    name: "Platinum",
    subtitle: "Swiss Alloy",
    isLight: true,
    frontBg: "linear-gradient(126deg, #B4BFCE, #EEF3F9 49%, #98A5B8)",
    backBg: "linear-gradient(145deg, #98A5B8, #EEF3F9 56%, #B4BFCE)",
    border: "rgba(24, 28, 36, 0.24)",
    shadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.88), inset 0 -1px 0 rgba(24, 28, 36, 0.24), 0 24px 52px -18px rgba(15, 20, 32, 0.34), 0 8px 18px -6px rgba(15, 20, 32, 0.16)",
    frameStroke: "#262C38",
    frameOpacity: 0.62,
    vignetteCorner: "#1C212B",
    brandGrad: ["#11141B", "#2F3644", "#0E1117"],
    brandShadow: "drop-shadow(0 1px 0 rgba(255, 255, 255, 0.65))",
    chipGrad: ["#FFFFFF", "#D6E1F2", "#8596AE"],
    chipStroke: "rgba(255, 255, 255, 0.65)",
    chipLine: "rgba(28, 32, 42, 0.56)",
    medBg: ["#111722", "#080B12", "#080B12"],
    medBezel: ["#FFFFFF", "#8596AE", "#D6E1F2"],
    medRing: "#2B313D",
    medHatch: "#303746",
    medUndercut: "rgba(255, 255, 255, 0.62)",
    medXGrad: ["#FFFFFF", "#D6E1F2", "#8596AE"],
    medXStroke: "rgba(255, 255, 255, 0.32)",
    valColor: "#0F141D",
    subColor: "#38465C",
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
    swatchBg: "linear-gradient(128deg, #B4BFCE, #F8FCFF 31%, #EEF3F9 48%, #98A5B8 78%, #B4BFCE)",
    swatchRing: "#4B5563",
  },

  gold: {
    id: "gold",
    name: "Gold",
    subtitle: "Atelier 24K",
    isLight: true,
    frontBg: "linear-gradient(126deg, #C8A24E, #F2DFAA 49%, #B38A3B)",
    backBg: "linear-gradient(145deg, #B38A3B, #F2DFAA 56%, #C8A24E)",
    border: "rgba(61, 43, 16, 0.30)",
    shadow:
      "inset 0 1px 0 rgba(255, 248, 226, 0.78), inset 0 -1px 0 rgba(61, 43, 16, 0.32), 0 26px 54px -18px rgba(92, 62, 16, 0.40), 0 8px 18px -6px rgba(92, 62, 16, 0.22)",
    frameStroke: "#3D2B10",
    frameOpacity: 0.66,
    vignetteCorner: "#2F1F09",
    brandGrad: ["#2C1C06", "#513712", "#221504"],
    brandShadow: "drop-shadow(0 1px 0 rgba(255, 244, 212, 0.56))",
    chipGrad: ["#FFF9DC", "#FAD77B", "#B27B24"],
    chipStroke: "rgba(255, 249, 230, 0.62)",
    chipLine: "rgba(56, 38, 12, 0.60)",
    medBg: ["#241908", "#120C04", "#120C04"],
    medBezel: ["#FFF9DC", "#B27B24", "#FAD77B"],
    medRing: "#3D2B10",
    medHatch: "#463010",
    medUndercut: "rgba(255, 245, 214, 0.52)",
    medXGrad: ["#FFF9DC", "#FAD77B", "#B27B24"],
    medXStroke: "rgba(255, 243, 208, 0.30)",
    valColor: "#1C1306",
    subColor: "#4A3514",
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
    swatchBg: "linear-gradient(128deg, #C8A24E, #FFF1C5 31%, #F2DFAA 48%, #B38A3B 78%, #C8A24E)",
    swatchRing: "#9A7228",
  },

  emerald: {
    id: "emerald",
    name: "Emerald",
    subtitle: "Imperial Stone",
    isLight: false,
    frontBg: "linear-gradient(126deg, #031610, #082D20 49%, #041A12)",
    backBg: "linear-gradient(145deg, #041A12, #082D20 56%, #031610)",
    border: "rgba(229, 211, 168, 0.38)",
    shadow:
      "inset 0 1px 0 rgba(238, 223, 186, 0.34), inset 0 -1px 0 rgba(2, 12, 9, 0.85), 0 28px 58px -18px rgba(4, 24, 18, 0.60), 0 8px 20px -6px rgba(4, 24, 18, 0.32)",
    frameStroke: "#E5D3A8",
    frameOpacity: 0.72,
    vignetteCorner: "#F2E4C2",
    brandGrad: ["#FFF9EC", "#EEDBB0", "#C8B07B"],
    brandShadow: "drop-shadow(0 1px 2px rgba(2, 14, 10, 0.86))",
    chipGrad: ["#FFF9E6", "#DBCFAF", "#928A78"],
    chipStroke: "rgba(255, 248, 230, 0.50)",
    chipLine: "rgba(8, 28, 21, 0.60)",
    medBg: ["#07241A", "#03120D", "#03120D"],
    medBezel: ["#FFF9E6", "#917E60", "#DBCFAF"],
    medRing: "#E5D3A8",
    medHatch: "#E5D3A8",
    medUndercut: "#03130E",
    medXGrad: ["#FFF9E6", "#DBCFAF", "#917E60"],
    medXStroke: "rgba(255, 248, 230, 0.44)",
    valColor: "#F4FAF7",
    subColor: "#B4D6C8",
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
    btnBg: "linear-gradient(180deg, #342F27, #141210)",
    btnBorder: "rgba(229, 211, 168, 0.54)",
    btnText: "#FAF3E3",
    btnHoverBg: "#40392D",
    btnHoverBorder: "rgba(248, 237, 210, 0.88)",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(245, 233, 202, 0.14)",
    sheenGlow: "rgba(62, 180, 140, 0.08)",
    swatchBg: "linear-gradient(128deg, #031610, #17694B 31%, #082D20 48%, #041A12 78%, #031610)",
    swatchRing: "#786950",
  },

  obsidian: {
    id: "obsidian",
    name: "Obsidian",
    subtitle: "Volcanic Black",
    isLight: false,
    minimalFrame: true,
    frontBg:
      "radial-gradient(ellipse 68% 58% at 18% 8%, rgba(255, 255, 255, 0.026) 0%, transparent 48%), linear-gradient(142deg, #0A0C11 0%, #030406 38%, #010102 72%, #080A0F 100%)",
    backBg:
      "radial-gradient(ellipse 70% 60% at 82% 14%, rgba(255, 255, 255, 0.035) 0%, transparent 54%), linear-gradient(148deg, #0B0D12 0%, #040507 46%, #020204 78%, #080A0F 100%)",
    border: "rgba(218, 224, 236, 0.24)",
    shadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.34), inset 1px 0 0 rgba(255, 255, 255, 0.14), inset 0 -1.5px 0 rgba(0, 0, 0, 0.96), 0 34px 66px -18px rgba(3, 4, 8, 0.68), 0 14px 28px -8px rgba(3, 4, 8, 0.42), 0 2px 6px rgba(3, 4, 8, 0.22)",
    frameStroke: "#D4DCE8",
    frameOpacity: 0.36,
    vignetteCorner: "#E8EDF5",
    brandGrad: ["#FFFFFF", "#E6EAF2", "#8E97A8"],
    brandShadow: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.96))",
    chipGrad: ["#DFE5EE", "#9AA3B3", "#525A68"],
    chipStroke: "rgba(240, 244, 250, 0.48)",
    chipLine: "rgba(4, 5, 8, 0.82)",
    medBg: ["#12151C", "#06070A", "#020204"],
    medBezel: ["#FFFFFF", "#C6CEDB", "#4B5362"],
    medRing: "#C4CCD8",
    medHatch: "#9AA4B5",
    medUndercut: "#000000",
    medXGrad: ["#FFFFFF", "#E4E8F0", "#8C95A6"],
    medXStroke: "rgba(255, 255, 255, 0.58)",
    valColor: "#F8FAFC",
    subColor: "#A8B1C0",
    textShadow: "0 1px 6px rgba(0, 0, 0, 0.96)",
    ribbonFill: "rgba(5, 6, 9, 0.92)",
    ribbonStroke: "rgba(214, 221, 234, 0.36)",
    ribbonText: "#D8DFE9",
    sinceNumBg: "rgba(6, 7, 10, 0.88)",
    sinceNumColor: "#F5F7FA",
    magstripeBg:
      "linear-gradient(112deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.02) 26%, transparent 44%, rgba(255, 255, 255, 0.08) 60%, transparent 78%), #010102",
    magstripeBorder: "rgba(218, 224, 236, 0.22)",
    sigBg:
      "repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.05) 0 1.5px, transparent 1.5px 4.5px), rgba(255, 255, 255, 0.03)",
    sigBorder: "rgba(214, 221, 234, 0.20)",
    sigText: "#DCE2EC",
    guarBg: "rgba(255, 255, 255, 0.03)",
    guarBorder: "rgba(214, 221, 234, 0.18)",
    guarStrong: "#F8FAFC",
    guarSub: "#A4AEBE",
    serialColor: "#9BA5B6",
    btnBg: "linear-gradient(180deg, #191C24 0%, #090A0E 100%)",
    btnBorder: "rgba(218, 224, 236, 0.34)",
    btnText: "#F2F5F9",
    btnHoverBg: "rgba(255, 255, 255, 0.12)",
    btnHoverBorder: "rgba(255, 255, 255, 0.72)",
    btnHoverText: "#FFFFFF",
    sheenHighlight: "rgba(255, 255, 255, 0.14)",
    sheenGlow: "rgba(186, 200, 224, 0.04)",
    swatchBg:
      "linear-gradient(138deg, #181B23 0%, #050608 46%, #020204 72%, #11141B 100%)",
    swatchRing: "#101218",
  },
};


// Undefined preserves the original Obsidian v2 SVG paint at each stop.
export const HOROLOGY_THEMES = {
  obsidian: undefined,
  emerald: {
    edition: "IMPERIAL STONE", serial: "EMERALD · 02",
    base: "#031610", satin: "#082D20", shade: "#041A12", glint: "#17694B", pool: "#031610",
    ink: "#E6DEC7", edge: "#9CE6C6", dial: "#07241A", depth: "#03120D",
    flash: "#FFF9E6", metal: "#DBCFAF", brushed: "#917E60", oxide: "#453B2C", chip: "#928A78",
  },
  gold: {
    edition: "ATELIER 24K", serial: "GOLD · 03",
    base: "#C8A24E", satin: "#F2DFAA", shade: "#B38A3B", glint: "#FFF1C5", pool: "#FFF1C5",
    ink: "#6B4D18", edge: "#FFF7DF", dial: "#241908", depth: "#120C04",
    flash: "#FFF9DC", metal: "#FAD77B", brushed: "#B27B24", oxide: "#58360C", chip: "#B27B24",
  },
  rose: {
    edition: "ROSE ALLOY", serial: "ROSE · 04",
    base: "#B97966", satin: "#F0D2C2", shade: "#9E6050", glint: "#FFE4D7", pool: "#FFE4D7",
    ink: "#6E3B30", edge: "#FFF0E6", dial: "#2D1613", depth: "#170A08",
    flash: "#FFF4E9", metal: "#F3BDA7", brushed: "#B46E59", oxide: "#64342B", chip: "#A57267",
  },
  platinum: {
    edition: "SWISS ALLOY", serial: "PLATINUM · 05",
    base: "#B4BFCE", satin: "#EEF3F9", shade: "#98A5B8", glint: "#F8FCFF", pool: "#F8FCFF",
    ink: "#4D5B70", edge: "#FFFFFF", dial: "#111722", depth: "#080B12",
    flash: "#FFFFFF", metal: "#D6E1F2", brushed: "#8596AE", oxide: "#354257", chip: "#8596AE",
  },
  centurion: {
    edition: "IMPERIAL RESERVE", serial: "CENTURION · 06",
    base: "#040507", satin: "#0D1016", shade: "#050609", glint: "#25252A", pool: "#040507",
    ink: "#DDD6C5", edge: "#B69B71", dial: "#101012", depth: "#010102",
    flash: "#FFFBEF", metal: "#E3D9C3", brushed: "#978969", oxide: "#40372B", chip: "#55545A",
  },
} as const satisfies Record<CardSkinId, object | undefined>;

export const CARD_SKINS: Record<CardSkinId, CardSkin> = {
  ...coreSkins,
  rose: {
    ...coreSkins.gold,
    id: "rose",
    name: "Rose",
    subtitle: "Rose Alloy",
    isLight: true,
    frontBg: "linear-gradient(126deg, #B97966, #F0D2C2 49%, #9E6050)",
    backBg: "linear-gradient(145deg, #9E6050, #F0D2C2 56%, #B97966)",
    border: "#a66b5a",
    shadow: "0 22px 40px -20px #773c3a65",
    frameStroke: "#754338",
    vignetteCorner: "#834d3f",
    brandGrad: ["#6e3d33", "#2f1e1b", "#633d34"],
    brandShadow: "0 1px 0 #ffe6d3",
    chipGrad: ["#FFF4E9", "#F3BDA7", "#A57267"],
    chipStroke: "#895443",
    chipLine: "#6d433b",
    medBg: ["#2D1613", "#170A08", "#170A08"],
    medBezel: ["#FFF4E9", "#B46E59", "#F3BDA7"],
    medRing: "#f6d5bd",
    medHatch: "#ffc9b0",
    medUndercut: "#502d2b",
    medXGrad: ["#FFF4E9", "#F3BDA7", "#B46E59"],
    medXStroke: "#793f33",
    valColor: "#21100E",
    subColor: "#4F2B24",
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
    swatchBg: "linear-gradient(128deg, #B97966, #FFE4D7 31%, #F0D2C2 48%, #9E6050 78%, #B97966)",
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