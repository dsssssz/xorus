import type { SiteDoc } from "../shared/studio";

export const roles = {
  manager: "Менеджер",
  admin: "Администратор",
  maker: "Исполнитель",
  client: "Клиент",
};
export type Role = keyof typeof roles;
export const stages = {
  lead: "Радар",
  qualified: "Квалификация",
  brief: "Бриф",
  estimate: "Смета",
  proposal: "Согласование КП",
  approved: "КП принято",
  order: "Внутренний заказ",
  assigned: "Назначение",
  work: "Разработка",
  review: "Ревью XORUS",
  fix: "Доработка",
  acceptance: "Приёмка",
  accepted: "Передача",
  delivered: "Подтверждение передачи",
  warranty: "Гарантия",
  closed: "Закрыто",
  lost: "Без заказа",
};
export type Stage = keyof typeof stages;
export const sourceActions = {
  offerSource: "Предложить передачу исходников",
  revokeSource: "Отозвать приглашение",
  claimSource: "Принять владение",
};
export type SourceAction = keyof typeof sourceActions;
export type Repository = {
  version: number;
  digest: string;
  expires: number;
  accepted: number;
};
export const actions = {
  ...sourceActions,
  qualify: "Подтвердить потребность",
  skip: "Завершить без заказа",
  brief: "Утвердить бриф",
  edit: "Вернуть в бриф",
  estimate: "Сохранить смету",
  propose: "Передать КП клиенту",
  revise: "Вернуть КП на пересмотр",
  agree: "Согласовать цену и срок",
  order: "Создать закрытый заказ",
  assign: "Предложить заказ",
  take: "Принять условия",
  decline: "Отказаться",
  submit: "Сдать версию",
  pass: "Одобрить версию",
  defect: "Вернуть дефект",
  change: "Запросить правку",
  extra: "Вынести в отдельную смету",
  accept: "Принять результат",
  deliver: "Передать комплект",
  receipt: "Подтвердить получение",
  close: "Закрыть гарантию",
  payment: "Отметить этап",
  undo: "Снять отметку",
};
export type Action = keyof typeof actions;
export const industries = [
  "Предметный дизайн",
  "Образование",
  "Промышленное оборудование",
];
export const questions = {
  need: [
    "Задача",
    "Получать запросы на расчёт",
    "Собирать заявки на занятия",
    "Показывать ассортимент",
  ],
  result: [
    "Результат",
    "Каталог с заявкой",
    "Страница с формой",
    "Витрина с подбором",
  ],
  content: [
    "Материалы",
    "Тексты и фото заказчика",
    "Тексты заказчика без фото",
    "Обезличенный каталог",
  ],
  domain: ["Домен", "У клиента", "Клиент зарегистрирует"],
  mobile: ["Адаптив", "320–1440 px", "320–1920 px"],
  form: ["Форма", "Заявка на расчёт", "Запись на занятие", "Запрос наличия"],
  integration: [
    "Интеграции",
    "Без внешних сервисов",
    "CRM клиента",
    "Онлайн-запись",
  ],
  constraint: [
    "Ограничения",
    "Без трекеров",
    "Без сторонних шрифтов",
    "Без сторонних виджетов",
  ],
  criteria: [
    "Проверка",
    "Заявка появляется в тестовом журнале ровно один раз",
    "Обязательные поля блокируют пустую отправку",
    "Фильтр возвращает только выбранную категорию",
  ],
};
export type Brief = Record<keyof typeof questions, string> & {
  sector: string;
  pages: number;
  blocks: number;
  items: number;
  days: number;
  rounds: number;
  warranty: number;
};
export const labels = {
  sector: "Сфера",
  pages: "Страницы",
  blocks: "Блоки",
  items: "Позиции",
  days: "Срок от согласования КП, дней",
  rounds: "Раунды правок",
  warranty: "Гарантия после передачи, дней",
};
export const bounds = {
  pages: [1, 200],
  blocks: [1, 500],
  items: [0, 10000],
  days: [1, 730],
  rounds: [0, 10],
  warranty: [0, 365],
};
export const checks = [
  "Домен, хостинг и аккаунты у клиента",
  "Исходники, права и лицензии переданы",
  "HTTPS работает",
  "Форма прошла контрольную отправку",
  "Мобильная версия проверена",
  "Инструкция передана",
  "Открытых дефектов нет, список сверили",
];
export const notes = {
  defect: [
    "Форма пропускает пустую заявку",
    "Горизонтальная прокрутка на 320 px",
    "Не хватает позиции из брифа",
  ],
  change: [
    "Уточнить заголовок",
    "Изменить акцентный цвет",
    "Поменять порядок разделов",
  ],
  extra: [
    "Добавить личный кабинет",
    "Подключить новую CRM",
    "Расширить каталог",
  ],
  submit: ["Первый макет", "Исправлен дефект", "Учтена правка"],
  revise: ["Пересмотреть стоимость", "Уточнить сроки", "Изменить объём"],
};
export const plans = {
  start: {
    name: "Старт",
    base: 1490000,
    scope:
      "1 страница до 6 блоков, простая контактная форма, адаптив, публикация",
  },
  business: {
    name: "Бизнес",
    base: 2490000,
    scope: "До 5 страниц и 30 позиций, заявки, уведомления, аналитика",
  },
  integrations: {
    name: "Интеграции",
    base: 3990000,
    scope: "От базовой цены после проверки сервиса и лицензий",
  },
  custom: {
    name: "Индивидуальный",
    base: 0,
    scope: "Объём и стоимость по смете",
  },
};
export type Plan = keyof typeof plans;
export const extras = {
  pages: "Страницы",
  content: "Контент",
  forms: "Формы",
  design: "Дизайн",
  integration: "Интеграции",
  support: "Поддержка",
};
export const milestones = ["Старт", "Демо", "Передача"];
export type Quote = {
  plan: Plan;
  base: number;
  add: Record<keyof typeof extras, number>;
  fee: number;
  qa: number;
  reserve: number;
  split: number[];
  checked: boolean;
};
export type Offer = Pick<
  Quote,
  "plan" | "base" | "add" | "split" | "checked"
> & { total: number; parts: number[] };
export function calculate(q: Quote) {
  const total = q.base + Object.values(q.add).reduce((a, b) => a + b, 0);
  const direct = q.fee + q.qa + q.reserve,
    limit = Math.floor((total * 70) / 100);
  const [first, second] = q.split.map((p) => Math.floor((total * p) / 100));
  return {
    total,
    direct,
    limit,
    gross: total - direct,
    parts: [first, second, total - first - second],
  };
}
export const money = (v: number) =>
  (v / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽";
export const entries = <T extends object>(o: T) =>
  Object.entries(o) as [keyof T, T[keyof T]][];
export type Event = {
  action: Action;
  at: number;
  role: Role;
  note?: string;
  version?: number;
};
export type Version = { doc: SiteDoc; n: number; approved: boolean };
export type Talent = {
  id: number;
  name: string;
  about: string;
  portfolio: string;
};
export const fileLimit = 2 * 1024 * 1024;
export type Attachment = {
  id: number;
  version: number;
  mime: string;
  bytes: number;
  expires: number;
  revoked: number;
};
export type Job = {
  repository?: Repository;
  files?: Attachment[];
  id: number;
  stage: Stage;
  rev: number;
  title: string;
  sector: string;
  events: Event[];
  company?: {
    recipient: string;
    city: string;
    contact: string;
    problem: string;
  };
  talent?: Talent[];
  brief?: Brief;
  budget?: number;
  quote?: Quote;
  defaults?: Quote;
  offer?: Offer;
  fee?: number;
  maker?: number;
  due?: number;
  end?: number;
  rounds: number;
  versions: Version[];
  paid?: boolean[];
  handoff?: boolean;
};
export type View = { role: Role; jobs: Job[] };
export function summary(b: Brief) {
  return [
    ...entries(questions).map(([k, [label]]) => [label, b[k]]),
    ...entries(labels).map(([k, label]) => [label, String(b[k])]),
    [
      "Обязательная проверка",
      "Без горизонтальной прокрутки на согласованной ширине. Число страниц и позиций совпадает с брифом.",
    ],
  ];
}
export function documentText(job: Job, withPrice: boolean) {
  const b = job.brief!,
    o = job.offer;
  const lines = [
    "XORUS Studio · учебный документ",
    withPrice ? "Коммерческое предложение" : "Бриф",
    job.title.startsWith("Проект №")
      ? job.title
      : "Проект №" + job.id + " · " + job.title,
    ...summary(b).map((row) => row.join(" — ")),
  ];
  if (withPrice && o) {
    lines.push(
      plans[o.plan].name + " · " + plans[o.plan].scope + " · " + money(o.base),
    );
    for (const [k, label] of entries(extras))
      if (o.add[k]) lines.push(label + " — " + money(o.add[k]));
    if (o.checked) lines.push("Сервис и лицензии проверены");
    lines.push(
      "Итого " + money(o.total),
      ...o.parts.map(
        (v, i) => milestones[i] + " · " + o.split[i] + "% · " + money(v),
      ),
      "Сторонние лицензии — по отдельному согласованию. Дефекты исправляются отдельно от правок. Новые задачи требуют отдельной сметы.",
      "Тестовый график. Денежных операций нет.",
      ...(job.due
        ? [
            "Согласовано клиентом " +
              new Date(
                job.events.find((e) => e.action === "agree")!.at,
              ).toISOString(),
            "Срок сдачи " + new Date(job.due).toISOString(),
          ]
        : ["Ожидает письменного согласования"]),
    );
  }
  return lines.join("\n");
}

export const flow: Record<Stage, Partial<Record<Role, Action[]>>> = {
  lead: { manager: ["qualify", "skip"] },
  qualified: { manager: ["brief", "skip"] },
  brief: { manager: ["estimate", "edit", "skip"] },
  estimate: { manager: ["propose", "edit", "skip"] },
  proposal: { client: ["agree", "revise"] },
  approved: { manager: ["order"] },
  order: { manager: ["assign"] },
  assigned: { maker: ["take", "decline"] },
  work: { maker: ["submit"] },
  fix: { maker: ["submit"] },
  review: { manager: ["pass", "defect", "change", "extra"] },
  acceptance: { client: ["accept", "defect", "change", "extra"] },
  accepted: { manager: ["deliver"] },
  delivered: { client: ["receipt"] },
  warranty: { manager: ["close", "defect"] },
  closed: {},
  lost: {},
};
export const previewTitles = [
  "Форма и функция",
  "Подборка сезона",
  "Запись открыта",
  "Подобрать решение",
  "Коллекция в деталях",
];
export const palettes = ["#245c4b", "#783949", "#2759b7", "#252a32"];
export const confirmations: Partial<Record<Action, string>> = {
  order:
    "Вручную сверены условия внешнего договора с клиентом (учебный образец)",
  agree: "Подтверждаю бриф, цену, график и срок в КП",
  take: "Согласен с брифом, вознаграждением и сроком",
  accept: "Результат соответствует критериям брифа",
  pass: "Проверены критерии брифа и состав версии",
  receipt: "Комплект получен, открытых дефектов нет",
  propose: "Смета и срок проверены, бриф обезличен",
};
