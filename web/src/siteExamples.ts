export interface DemoExample {
  id: string;
  kind: "asset" | "order";
  cover?: string;
  title: string;
  niche: string;
  city: string;
  price: number;
  days: number;
  revenue?: number;
  leads?: string;
  bundle?: string;
  stack?: string;
  description: string;
}

export const DEMO_EXAMPLES: DemoExample[] = [
  {
    id: "ex-detailing",
    kind: "asset",
    cover: "detailing",
    title: "Готовый сайт детейлинг-студии",
    niche: "Авто и детейлинг",
    city: "Краснодар",
    price: 145000,
    days: 3,
    revenue: 210000,

    bundle: "Домен + код + база + CRM",
    description: "Каталог услуг, калькулятор стоимости и сбор заявок в CRM.",
  },
  {
    id: "ex-barber",
    kind: "asset",
    cover: "barber",
    title: "Лендинг + CRM для барбершопа",
    niche: "Бьюти и барбершопы",
    city: "Краснодар",
    price: 48000,
    days: 3,
    revenue: 95000,

    bundle: "Домен + код + виджет записи",
    description: "Выбор мастера, расписание и онлайн-запись.",
  },
  {
    id: "ex-order-clinic",
    kind: "order",
    title: "Сайт семейной клиники под ключ",
    niche: "Медицина",
    city: "Москва",
    price: 85000,
    days: 14,
    stack: "React / Next",
    description: "Каталог врачей, расписание и запись на приём.",
  },
];
