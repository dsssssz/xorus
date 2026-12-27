export const CARD_TIERS = [
  { id: "obsidian", name: "Obsidian", threshold: 0 },
  { id: "emerald", name: "Emerald", threshold: 5_000 },
  { id: "gold", name: "Gold", threshold: 50_000 },
  { id: "platinum", name: "Platinum", threshold: 100_000 },
  { id: "centurion", name: "Centurion", threshold: 500_000 },
] as const;

export type CardTierId = typeof CARD_TIERS[number]["id"];
export type CardSkinId = CardTierId | "rose";

const skinTiers: Record<CardSkinId, CardTierId> = {
  obsidian: "obsidian", emerald: "emerald", gold: "gold", rose: "gold",
  platinum: "platinum", centurion: "centurion",
};

export function isCardSkinId(value: unknown): value is CardSkinId {
  return typeof value === "string" && Object.hasOwn(skinTiers, value);
}

export function skinThreshold(id: CardSkinId): number {
  // The default finish remains selectable independently of the earned level.
  if (id === "centurion") return 0;
  return CARD_TIERS.find(tier => tier.id === skinTiers[id])!.threshold;
}

export function cardProgress(earned: number, stored: unknown) {
  const nextIndex = CARD_TIERS.findIndex(tier => tier.threshold > earned);
  const next = nextIndex === -1 ? null : CARD_TIERS[nextIndex];
  const level = nextIndex === -1 ? CARD_TIERS[CARD_TIERS.length - 1] : CARD_TIERS[nextIndex - 1];
  const selected: CardSkinId = isCardSkinId(stored) && skinThreshold(stored) <= earned ? stored : "centurion";
  return { earned, selected, level: level.name, next: next && { level: next.name, remaining: next.threshold - earned } };
}

export type CardProgress = ReturnType<typeof cardProgress>;
