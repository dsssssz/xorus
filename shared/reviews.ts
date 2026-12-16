// Fixed feedback keeps contact details out of reviews.
export const feedback = [
  "Всё по договорённости",
  "Быстро отвечает",
  "Понятно объясняет",
  "Сроки сдвигались",
  "Не хватало обратной связи",
  "Условия менялись",
] as const;
export type Reputation = {
  completed: number;
  rating: number | null;
  count: number;
  recent: {score: number; note: string}[];
  since?: number;
  verified?: boolean;
  portfolio?: { title: string; cat: string }[];
};
