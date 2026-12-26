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
  repeatDeals?: number;
  layout?: "list"|"tiles";
  badge?: string;
  cover?: string;
  completed: number;
  rating: number | null;
  count: number;
  recent: {score: number; note: string}[];
  since?: number;
  verified?: boolean;
  portfolio?: { title: string; cat: string }[];
};

export function badges(info:Pick<Reputation,"completed"|"count"|"rating">) {
  return [
    {label:"1",name:"Первая сделка",desc:"Завершить одну сделку с выплатой",unlocked:info.completed>=1},
    {label:"10",name:"Десятка",desc:"Завершить 10 сделок с выплатой",unlocked:info.completed>=10},
    {label:"★",name:"Высокая оценка",desc:"Получить минимум 5 отзывов со средней оценкой от 4,8",unlocked:info.count>=5 && (info.rating??0)>=4.8}
  ];
}
