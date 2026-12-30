import React, { useState, useEffect, useRef } from "react";
import { call } from "./api";
import { DEMO_EXAMPLES } from "./siteExamples";
import "./studio-feed.css";

// Tabler (MIT), adapted from the supplied vector set. See fonts/Studio-notices.txt.
const shapes = {
  search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0m18 11l-6-6",
  filter:
    "M12 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 6h8m4 0h4M6 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0m-2 0h2m4 0h10m-5 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 18h11m4 0h1",
  heart: "M19.5 12.572L12 20l-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572",
  message:
    "m3 20l1.3-3.9C1.976 12.663 2.874 8.228 6.4 5.726c3.526-2.501 8.59-2.296 11.845.48c3.255 2.777 3.695 7.266 1.029 10.501S11.659 20.922 7.7 19z",
  grid: "M4 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm10 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM4 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm10 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z",
  plus: "M12 5v14m-7-7h14",
  user: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2",
  back: "M5 12h14M5 12l6 6m-6-6l6-6",
  arrow: "M5 12h14m-6 6l6-6m-6-6l6 6",
  sort: "m3 9l4-4l4 4M7 5v14m14-4l-4 4l-4-4m4 4V5",
  shield:
    "M11.46 20.846A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3a12 12 0 0 0 8.5 3a12 12 0 0 1-.09 7.06M15 19l2 2l4-4",
  layers: "M12 4L4 8l8 4l8-4zm-8 8l8 4l8-4M4 16l8 4l8-4",
  bag: "M5 7h14l2 14H3L5 7M9 9V6a3 3 0 0 1 6 0v3",
  close: "M5 5l14 14M5 19L19 5",
};
type SymbolName = keyof typeof shapes;
function Glyph({ name }: { name: SymbolName }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={shapes[name]} />
    </svg>
  );
}
type Site = {
  id: string | number;
  title: string;
  niche: string;
  description: string;
  cover?: string;
  price?: number;
  bundle?: string;
  stack?: string;
};
type Listing = Site & {
  kind: string;
  status: string;
  id: number;
  price: number;
};
const examples: Site[] = [
  ...DEMO_EXAMPLES.filter((x) => x.kind === "asset"),
  {
    id: "coffee",
    title: "Кофейня",
    cover: "coffee",
    niche: "Общепит",
    description: "Пример меню и каталога кофейни.",
  },
  {
    id: "school",
    title: "Онлайн-школа",
    cover: "school",
    niche: "Образование",
    description: "Пример страницы учебных программ.",
  },
];
const artwork: Record<string, [string, string, string]> = {
  detailing: ["FORMA", "СТУДИЯ ДЕТЕЙЛИНГА", "01 / Уход за кузовом"],
  barber: ["CUT CLUB", "БАРБЕРШОП", "Стрижки и уход"],
  coffee: ["drip.", "КОФЕЙНЯ", "Свежая обжарка"],
  school: ["open.study", "ОБРАЗОВАНИЕ", "Дизайн и код"],
};
const demo = (s: Site) => typeof s.id === "string";
const shortName = (s: Site) =>
  s.id === "ex-detailing"
    ? "Детейлинг"
    : s.id === "ex-barber"
      ? "Барбершоп"
      : s.title;
const cost = (s: Site) =>
  s.price == null ? "Без цены" : s.price.toLocaleString("ru-RU") + " ₽";
function Cover({ site }: { site: Site }) {
  const key = demo(site) ? site.cover : undefined;
  const art = key ? artwork[key] : undefined;
  return (
    <span className="xsf-cover" data-art={key} aria-hidden="true">
      {art ? (
        <>
          <img src={"img/sites-" + key + ".webp"} alt="" />
          <span>
            <small>{art[1]}</small>
            <strong>{art[0]}</strong>
            <small>{art[2]}</small>
          </span>
        </>
      ) : (
        <span>
          <small>ОБЛОЖКА XORUS</small>
          <strong>{site.niche}</strong>
        </span>
      )}
      <em>{demo(site) ? "Демо" : "Сайт"}</em>
    </span>
  );
}
// Adapted Cojeev glass dock (MIT, Sanjay Kumar). Fixed lanes, native tab order.
type Destination = "profile" | "chats" | "deals";
const lanes = [
  ["grid", "Каталог"],
  ["heart", "Избранное"],
  ["plus", "Другие разделы"],
  ["message", "Чаты"],
  ["bag", "Сделки"],
] as const;
function Dock({
  saved,
  select,
}: {
  saved: boolean;
  select: (i: number) => void;
}) {
  return (
    <nav
      className="xsf-dock"
      data-slot="dock"
      data-variant="glass"
      aria-label="Разделы"
    >
      {lanes.map(([icon, label], i) => (
        <span data-part="lane" key={icon}>
          <button
            data-part="item"
            aria-label={label}
            aria-pressed={i < 2 ? (saved ? 1 : 0) === i : undefined}
            onClick={() => select(i)}
          >
            <span data-part="visual">
              <Glyph name={icon} />
            </span>
          </button>
        </span>
      ))}
    </nav>
  );
}
function Layer({
  title,
  exit,
  children,
  full = false,
}: {
  title: string;
  exit: () => void;
  children: React.ReactNode;
  full?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={full ? "xsf-page" : "xsf-sheet"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientY < ref.current.getBoundingClientRect().top
        )
          exit();
      }}
    >
      {!full && (
        <div className="xsf-row">
          <h2>{title}</h2>
          <button aria-label="Закрыть" onClick={exit}>
            <Glyph name="close" />
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
const sorts = ["Сначала новые", "Сначала дешевле", "Сначала дороже"];
export function StudioFeed({ visit }: { visit: (kind: Destination) => void }) {
  const [items, setItems] = useState<Site[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [retry, reload] = useState(0);
  const [query, search] = useState(""),
    [category, choose] = useState(""),
    [sort, order] = useState(0),
    [limit, setLimit] = useState("");
  const [stars, setStars] = useState<Site["id"][]>([]),
    [saved, onlySaved] = useState(false);
  const [item, view] = useState<Site>(),
    [sheet, show] = useState<
      "Разделы" | "Фильтры" | "X-Ray" | "Сортировка" | "Обложка" | null
    >(null);
  useEffect(() => {
    let current = true;
    setError(false);
    setLoading(true);
    call<{ listings: Listing[] }>("/sites?kind=asset&sort=new")
      .then((res) => {
        if (current)
          setItems(
            res.listings.filter(
              (x) =>
                x.kind === "asset" &&
                x.status === "open" &&
                typeof x.title === "string" &&
                Number.isFinite(x.price) &&
                x.price > 0,
            ),
          );
      })
      .catch(() => {
        if (current) setError(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [retry]);
  const all = loading ? [] : items.length ? items : examples;
  const categories = [...new Set(all.map((s) => s.niche))];
  const list = all.filter(
    (s) =>
      (!saved || stars.includes(s.id)) &&
      (!category || category === s.niche) &&
      (!limit || (s.price != null && s.price <= Number(limit))) &&
      [s.title, s.description, s.niche]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (sort)
    list.sort((a, b) =>
      a.price == null
        ? 1
        : b.price == null
          ? -1
          : (a.price - b.price) * (sort === 1 ? 1 : -1),
    );
  const reset = () => {
    search("");
    choose("");
    order(0);
    setLimit("");
  };
  const star = (site: Site) => (
    <button
      className="xsf-star"
      aria-pressed={stars.includes(site.id)}
      aria-label={"Избранное: " + site.title}
      onClick={() =>
        setStars((prev) =>
          prev.includes(site.id)
            ? prev.filter((id) => id !== site.id)
            : [...prev, site.id],
        )
      }
    >
      <Glyph name="heart" />
    </button>
  );
  const tile = (site: Site, featured = false) => (
    <article key={site.id} className={featured ? "xsf-lead" : "xsf-tile"}>
      <button className="xsf-open" onClick={() => view(site)}>
        <Cover site={site} />
        <span className="xsf-caption">
          <b>{shortName(site)}</b>
          <strong>{cost(site)}</strong>
        </span>
        <span className="xsf-row">
          <small>{site.niche}</small>
          <span>
            {featured ? "Открыть" : ""}
            <Glyph name="arrow" />
          </span>
        </span>
      </button>
      {star(site)}
    </article>
  );
  const focused = list[0];
  const ray = (
    <button className="xsf-ray" onClick={() => show("X-Ray")}>
      <Glyph name="shield" />
      X-Ray
    </button>
  );
  const sorting = (
    <button onClick={() => show("Сортировка")}>
      <Glyph name="sort" />
      {sorts[sort]}
    </button>
  );
  return (
    <main className="xsf-studio">
      <div className="xsf-wrap">
        <header>
          <h1 aria-label="XORUS">
            <svg
              aria-hidden="true"
              viewBox="57 179 862 625"
              fill="currentColor"
            >
              <polygon points="57,804 265,804 890,179 682,179" />
              <polygon points="57,179 265,179 427,340 322,444" />
              <polygon points="531,624 635,521 919,804 711,804" />
            </svg>
            ORUS
          </h1>
          {!loading && !items.length && <small>ДЕМО</small>}
          <button aria-label="Профиль" onClick={() => visit("profile")}>
            <Glyph name="user" />
          </button>
        </header>
        <div className="xsf-row xsf-search">
          <label>
            <Glyph name="search" />
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Найти сайт"
              aria-label="Найти сайт"
            />
          </label>
          <button aria-label="Фильтры" onClick={() => show("Фильтры")}>
            <Glyph name="filter" />
            {limit && "1"}
          </button>
        </div>
        <div className="xsf-row">
          <div className="xsf-cats">
            {["", ...categories].map((c) => (
              <button
                key={c}
                aria-pressed={c === category}
                onClick={() => choose(c)}
              >
                {c || "Все"}
              </button>
            ))}
          </div>
          {ray}
        </div>
        {error && (
          <div className="xsf-row">
            <small>Каталог недоступен. Показаны примеры.</small>
            <button onClick={() => reload(retry + 1)}>Повторить</button>
          </div>
        )}
        <div className="xsf-row">
          <h2>
            {saved
              ? "Избранное"
              : query || category || limit
                ? "Результаты"
                : "В центре внимания"}
          </h2>
          {list.length > 1 && <small>{list.length} всего</small>}
        </div>
        {loading ? (
          <p role="status">Загружаем сайты…</p>
        ) : focused ? (
          <>
            {tile(focused, true)}
            {list.length > 1 && (
              <>
                <div className="xsf-row xsf-more">
                  <h2>{sort || saved ? "Другие сайты" : "Новые сайты"}</h2>
                  {sorting}
                </div>
                <div className="xsf-grid">
                  {list.slice(1).map((s) => tile(s))}
                </div>
              </>
            )}
          </>
        ) : (
          <p>
            {saved
              ? "Нет сохранённых сайтов по этому запросу."
              : "Ничего не найдено."}{" "}
            <button
              onClick={() => {
                reset();
                onlySaved(false);
              }}
            >
              Показать все
            </button>
          </p>
        )}
        <Dock
          saved={saved}
          select={(i) => {
            if (i < 2) {
              onlySaved(i === 1);
              reset();
              window.scrollTo(0, 0);
            } else if (i === 2) show("Разделы");
            else visit(i === 3 ? "chats" : "deals");
          }}
        />
      </div>
      {item && (
        <Layer full title="Сайт" exit={() => view(undefined)}>
          <div className="xsf-wrap">
            <div className="xsf-row">
              <button aria-label="Назад" onClick={() => view(undefined)}>
                <Glyph name="back" />
              </button>
              <b>Сайт</b>
              {star(item)}
            </div>
            <button
              className="xsf-enlarge"
              aria-label="Открыть обложку"
              onClick={() => show("Обложка")}
            >
              <Cover site={item} />
              <span>Открыть ↗</span>
            </button>
            <small>{item.niche}</small>
            <div className="xsf-caption">
              <h2>{item.title}</h2>
              <strong>{cost(item)}</strong>
            </div>
            <p>{item.description}</p>
            <button className="xsf-audit" onClick={() => show("X-Ray")}>
              <Glyph name="shield" />
              <span>
                X-Ray<small>Нет отчёта</small>
              </span>
              <Glyph name="arrow" />
            </button>
            <h2>Состав проекта</h2>
            <dl>
              {[
                ["Комплект", item.bundle],
                ["Технологии", item.stack],
                ["Лицензия", "Не указана"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || "Не указано"}</dd>
                </div>
              ))}
            </dl>
            <p>
              {demo(item)
                ? "Демонстрационный пример. Покупка недоступна."
                : "Сведения указаны продавцом. Оформление покупки на витрине недоступно."}
            </p>
          </div>
        </Layer>
      )}
      {sheet && (
        <Layer title={sheet} exit={() => show(null)}>
          {sheet === "Разделы" &&
            [
              ["sites", "Сайты и заказы"],
              ["tasks", "Задачи"],
              ["services", "Услуги"],
              ["radar", "Радар"],
            ].map(([path, label]) => (
              <a href={"#/" + path} key={path}>
                {label}
                <Glyph name="arrow" />
              </a>
            ))}
          {sheet === "X-Ray" && (
            <p>
              Нет данных о технической проверке. Отчёт недоступен. Права на
              исходные файлы и лицензии не подтверждены.
            </p>
          )}
          {sheet === "Обложка" && item && <Cover site={item} />}
          {sheet === "Сортировка" &&
            sorts.map((s, i) => (
              <button
                key={s}
                aria-pressed={i === sort}
                onClick={() => {
                  order(i);
                  show(null);
                }}
              >
                {s}
                {sort === i ? " ✓" : ""}
              </button>
            ))}
          {sheet === "Фильтры" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLimit(
                  String(new FormData(e.currentTarget).get("price") || ""),
                );
                show(null);
              }}
            >
              <label>
                Цена до, ₽
                <input
                  type="number"
                  name="price"
                  defaultValue={limit}
                  min="1"
                  max="1000000000"
                />
              </label>
              <div className="xsf-row">
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    show(null);
                  }}
                >
                  Сбросить
                </button>
                <button className="xsf-primary">Применить</button>
              </div>
            </form>
          )}
        </Layer>
      )}
    </main>
  );
}
