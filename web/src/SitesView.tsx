import { useCompactLayout } from "./useCompactLayout";
import { LoadError } from "./LoadError";
import { SilverBubble } from "./SilverBubble";
import { CardGrid } from "./motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { call, ApiError } from "./api";
import { Icon, plural, rub, toast } from "./ui";
import "./sites.css";
import "./stage5.css";

const NICHES = [
  "Все ниши",
  "Авто и детейлинг",
  "Бьюти и барбершопы",
  "Общепит",
  "Медицина",
  "E-commerce",
  "Образование",
  "Киберспорт и сервисы",
  "Другое",
];
const COVERS = [
  { id: "detailing", label: "Детейлинг" },
  { id: "accessories", label: "Интернет-магазин" },
  { id: "barber", label: "Барбершоп / Бьюти" },
  { id: "dental", label: "Медицина / Клиника" },
  { id: "gaming", label: "Киберспорт / IT" },
  { id: "coffee", label: "Кофейня / Кафе" },
  { id: "auto", label: "Автосервис" },
  { id: "school", label: "Онлайн-школа" },
  { id: "interior", label: "Студия дизайна" },
];
const BUDGETS = [
  { id: "", label: "Любой бюджет" },
  { id: "low", label: "До 50 000 ₽" },
  { id: "mid", label: "50–120 000 ₽" },
  { id: "high", label: "От 120 000 ₽" },
];
const SORTS = [
  { id: "new", label: "Сначала новые" },
  { id: "revenue", label: "По выручке" },
  { id: "cheap", label: "Сначала дешевле" },
  { id: "expensive", label: "Сначала дороже" },
];

const ESCROW_STEPS = [
  ["01", "Подтверждение брони", "владелец подтверждает заявку — создаётся сделка в системе XORUS"],
  ["02", "Сейф XORUS", "покупатель вносит сумму на удержание в едином эскроу"],
  ["03", "Проверка и передача", "передача домена, кода, доступов и файлов через защищённый обмен"],
  ["04", "Выплата продавцу", "после подтверждения приёмки (или решения арбитража XORUS)"],
];

// Строго отделённые примеры оформления — НЕ реальные заказы и НЕ доступны для отклика/бронирования
interface DemoExample {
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

const DEMO_EXAMPLES: DemoExample[] = [
  {
    id: "ex-detailing",
    kind: "asset",
    cover: "detailing",
    title: "Пример: Готовый сайт детейлинг-студии + 340 заявок/мес",
    niche: "Авто и детейлинг",
    city: "Краснодар",
    price: 145000,
    days: 3,
    revenue: 210000,
    leads: "340 заявок/мес",
    bundle: "Домен + код + база + CRM",
    description: "Образец оформления карточки готового сайта с метриками, комплектацией и источниками заявок.",
  },
  {
    id: "ex-barber",
    kind: "asset",
    cover: "barber",
    title: "Пример: Лендинг + CRM для барбершопа",
    niche: "Бьюти и барбершопы",
    city: "Краснодар",
    price: 48000,
    days: 3,
    revenue: 95000,
    leads: "140 заявок/мес",
    bundle: "Домен + код + виджет записи",
    description: "Образец карточки компактного готового сайта с онлайн-записью.",
  },
  {
    id: "ex-order-clinic",
    kind: "order",
    title: "Пример: Сайт семейной клиники под ключ",
    niche: "Медицина",
    city: "Москва",
    price: 85000,
    days: 14,
    stack: "React / Next",
    description: "Образец оформления заказа на разработку сайта: чёткий бюджет, срок, стек и объём работ.",
  },
];

interface SiteBooking {
  id: number;
  listingId: number;
  applicantId: number;
  applicantName: string;
  price: number;
  days: number;
  message: string;
  status: "pending" | "confirmed" | "declined" | "cancelled";
  dealId: number | null;
  chatId: number | null;
  createdAt: number;
}

interface SiteListing {
  id: number;
  kind: "asset" | "order";
  title: string;
  niche: string;
  city: string;
  price: number;
  days: number;
  revenue: number;
  leads: string;
  base: string;
  bundle: string;
  stack: string;
  sources: string;
  description: string;
  cover: string;
  status: "open" | "booked" | "closed";
  ownerId: number;
  ownerName: string;
  isOwner: boolean;
  pendingCount: number;
  bookedDealId: number | null;
  myBooking: {
    id: number;
    status: string;
    price: number;
    days: number;
    message: string;
    dealId: number | null;
    createdAt: number;
  } | null;
  createdAt: number;
}

function duration(days: number) {
  return days + " " + plural(days, "день", "дня", "дней");
}

function SiteIcon({ name }: { name: "pin" | "down" | "sort" }) {
  const paths = {
    pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    down: "m6 9 6 6 6-6",
    sort: "M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4",
  };
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function Popup({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sh-popup"
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="sh-inner">
        <header className="sh-top">
          <strong>{title}</strong>
          <button type="button" aria-label="Закрыть" onClick={close}>
            <Icon n="x" s={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function SitesView({ me }: { me?: any }) {
  const compact = useCompactLayout();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kind, setKind] = useState<"asset" | "order">("asset");
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState("");
  const [niche, setNiche] = useState("Все ниши");
  const [budget, setBudget] = useState("");
  const [sort, setSort] = useState("new");
  const [listings, setListings] = useState<SiteListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [demoPreview, setDemoPreview] = useState<DemoExample | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams();
      qs.set("kind", kind);
      if (mine && me) qs.set("mine", "1");
      if (niche && niche !== "Все ниши") qs.set("niche", niche);
      if (budget) qs.set("budget", budget);
      if (sort) qs.set("sort", sort);
      if (query.trim()) qs.set("q", query.trim());
      const res = await call<{ listings: SiteListing[] }>("/sites?" + qs.toString());
      setListings(res.listings || []);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Не удалось загрузить каталог «Сайты»");
    } finally {
      setLoading(false);
    }
  }, [kind, mine, me, niche, budget, sort, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const demoList = DEMO_EXAMPLES.filter((ex) => ex.kind === kind);

  return (
    <section className="site-hub s5-sites" aria-label="Сайты">
      <div className="s5-head">
        <div>
          <h1>Сайты</h1>
          <p className="s5-sub">
            Реальный каталог готовых сайтов и заказов на разработку. Все бронирования и отклики оформляются через единую сделку и сейф XORUS.
          </p>
        </div>
        {me ? (
          <button type="button" className="s5-btn-pos" onClick={() => setPublishing(true)}>
            + Разместить лот
          </button>
        ) : (
          <a className="s5-btn-pos" href="#/login">
            {compact ? "Войти" : "Войти, чтобы разместить или забронировать"}
          </a>
        )}
      </div>

      <div>
        <div className="s5-sites-tabs" role="group" aria-label="Раздел каталога">
          <SilverBubble />
          <button type="button" aria-pressed={kind === "asset" && !mine} onClick={() => { setKind("asset"); setMine(false); }}>
            Готовые сайты
          </button>
          <button type="button" aria-pressed={kind === "order" && !mine} onClick={() => { setKind("order"); setMine(false); }}>
            Заказы на сайты
          </button>
          {me && (
            <button type="button" aria-pressed={mine} onClick={() => setMine((m) => !m)}>
              <span className="s5-tab-full">Мои лоты и заявки</span><span className="s5-tab-short">Мои лоты</span>
            </button>
          )}
        </div>
      </div>

      <div className="s5-sites-tools">
        <input
          type="search"
          aria-label="Поиск по сайтам"
          placeholder="Поиск по названию, городу или нише…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {compact && <button className="site-filter" aria-label="Фильтры" aria-expanded={filtersOpen}
          data-active={niche !== "Все ниши" || !!budget || sort !== "new"} onClick={() => setFiltersOpen(v => !v)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 7h4m5 0h9M3 17h9m5 0h4" /><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>
            </svg>
        </button>}
        {(!compact || filtersOpen) && <>
        <select aria-label="Ниша" value={niche} onChange={(e) => setNiche(e.target.value)} className="s5-btn-silver">
          {NICHES.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <select aria-label="Бюджет" value={budget} onChange={(e) => setBudget(e.target.value)} className="s5-btn-silver">
          {BUDGETS.map((b) => (
            <option key={b.id || "all"} value={b.id}>{b.label}</option>
          ))}
        </select>
        <select aria-label="Сортировка" value={sort} onChange={(e) => setSort(e.target.value)} className="s5-btn-silver">
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        </>}
      </div>

      {err ? <LoadError message={err} retry={load} /> : loading && !listings.length ? (
        <div className="s5-empty">
          <p>Загружаем реальный каталог...</p>
        </div>
      ) : !listings.length ? (
        <div className="s5-empty">
          <h3>Реальных лотов по этим фильтрам пока нет</h3>
          <p>
            Размести свой готовый сайт или заказ на разработку — отклики и бронирования сразу переводятся в единую сделку XORUS с сейфом.
          </p>
          {me ? (
            <button type="button" className="s5-btn-pos" onClick={() => setPublishing(true)}>
              + Разместить первый лот
            </button>
          ) : (
            <a className="s5-btn-pos" href="#/login">Войти в аккаунт</a>
          )}
        </div>
      ) : (
        <CardGrid className="s5-sites-grid">
          {listings.map((item) => (
            <article className="s5-site-card sh-card" key={item.id} onClick={() => setSelectedId(item.id)}>
              {item.kind === "asset" && (
                <img
                  alt=""
                  width="1000"
                  height="480"
                  loading="lazy"
                  src={"./img/sites-" + item.cover + ".webp"}
                />
              )}
              <div className="s5-site-body">
                <div className="sh-row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className={item.status === "open" ? "s5-pill-open" : "s5-pill-booked"}>
                    {item.status === "open" ? "Доступен" : item.status === "booked" ? "Забронирован" : "Закрыт"}
                  </span>
                  {item.isOwner && item.pendingCount > 0 && (
                    <span className="s5-pill-open">Заявок: {item.pendingCount}</span>
                  )}
                  {!item.isOwner && item.myBooking && (
                    <span className="s5-pill-booked">
                      {item.myBooking.status === "confirmed"
                        ? "Сделка создана"
                        : item.myBooking.status === "pending"
                          ? "Заявка отправлена"
                          : "Заявка отклонена"}
                    </span>
                  )}
                </div>
                <p className="s5-site-meta">
                  {item.niche} · <SiteIcon name="pin" /> {item.city}
                </p>
                <h3>{item.title}</h3>
                <p className="s5-site-desc">{item.description}</p>
                <div className="s5-site-foot">
                  <div className="s5-site-price">
                    <strong>{rub(item.price)}</strong>
                    <span>
                      {item.kind === "asset"
                        ? (item.revenue ? "Выручка " + rub(item.revenue) + "/мес" : item.ownerName)
                        : (duration(item.days) + (item.stack ? " · " + item.stack : ""))}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={item.status === "open" && !item.isOwner ? "s5-btn-pos" : "s5-btn-silver"}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(item.id);
                    }}
                  >
                    {item.bookedDealId
                      ? "К сделке →"
                      : item.isOwner
                        ? "Управлять"
                        : item.status === "open"
                          ? (item.kind === "asset" ? "Бронь →" : "Отклик →")
                          : "Подробнее"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </CardGrid>
      )}

      {/* СТРОГО ОТДЕЛЁННЫЙ БЛОК ДЕМОПРИМЕРОВ */}
      <section className="sh-examples-block" aria-label="Примеры оформления">
        <div className="sh-examples-head">
          <div>
            <span className="s5-pill-demo">Пример оформления — не заказ</span>
            <h2>Примеры карточек (демо-витрина)</h2>
            <p>
              Эти карточки показывают, как оформлять лоты в каталоге. Они не являются реальными заказами — откликнуться или забронировать их нельзя.
            </p>
          </div>
        </div>
        <div className="s5-sites-grid">
          {demoList.map((ex) => (
            <article className="s5-site-card sh-demo-card" key={ex.id} onClick={() => setDemoPreview(ex)}>
              {ex.cover && (
                <img
                  alt=""
                  width="1000"
                  height="480"
                  loading="lazy"
                  src={"./img/sites-" + ex.cover + ".webp"}
                />
              )}
              <div className="s5-site-body">
                <span className="s5-pill-demo">Пример оформления — не заказ</span>
                <p className="s5-site-meta">{ex.niche} · {ex.city}</p>
                <h3>{ex.title}</h3>
                <p className="s5-site-desc">{ex.description}</p>
                <div className="s5-site-foot">
                  <div className="s5-site-price">
                    <strong>{rub(ex.price)}</strong>
                    <span>{ex.kind === "asset" ? (ex.leads || "Демо-образец") : (duration(ex.days) + (ex.stack ? " · " + ex.stack : ""))}</span>
                  </div>
                  <button
                    type="button"
                    className="s5-btn-silver"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDemoPreview(ex);
                    }}
                  >
                    Смотреть пример
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {publishing && (
        <PublishListingDialog
          defaultKind={kind}
          close={() => setPublishing(false)}
          onCreated={async (createdKind, id) => {
            setPublishing(false);
            setKind(createdKind);
            await load();
            setSelectedId(id);
          }}
        />
      )}

      {selectedId !== null && (
        <ListingDetailsDialog
          id={selectedId}
          me={me}
          close={() => setSelectedId(null)}
          onChanged={load}
        />
      )}

      {demoPreview && (
        <Popup title="Пример оформления — не заказ" close={() => setDemoPreview(null)}>
          <div className="sh-details">
            <span className="s5-pill-demo">Пример оформления — не заказ</span>
            {demoPreview.cover && (
              <img alt="" width="1000" height="480" src={"./img/sites-" + demoPreview.cover + ".webp"} />
            )}
            <p className="s5-site-meta">{demoPreview.niche} · {demoPreview.city}</p>
            <h2>{demoPreview.title}</h2>
            <p>{demoPreview.description}</p>
            <p>
              <strong>Ориентир:</strong> {rub(demoPreview.price)}
              {demoPreview.bundle ? " · " + demoPreview.bundle : ""}
              {demoPreview.stack ? " · " + demoPreview.stack : ""}
            </p>
            <div className="s5-pv-box">
              <strong>Отклик и бронирование недоступны</strong>
              <span>Это демонстрационный образец заполнения карточки. Чтобы создать реальную сделку через сейф XORUS, выбери действующий лот в основном каталоге выше или опубликуй свой.</span>
            </div>
          </div>
        </Popup>
      )}
    </section>
  );
}

function PublishListingDialog({
  defaultKind,
  close,
  onCreated,
}: {
  defaultKind: "asset" | "order";
  close: () => void;
  onCreated: (kind: "asset" | "order", id: number) => void;
}) {
  const [kind, setKind] = useState<"asset" | "order">(defaultKind);
  const [title, setTitle] = useState("");
  const [niche, setNiche] = useState(NICHES[1]);
  const [city, setCity] = useState("Краснодар");
  const [price, setPrice] = useState(45000);
  const [days, setDays] = useState(kind === "asset" ? 3 : 7);
  const [revenue, setRevenue] = useState(0);
  const [leads, setLeads] = useState("");
  const [bundle, setBundle] = useState("Домен + исходный код");
  const [stack, setStack] = useState("React / Next");
  const [sources, setSources] = useState("");
  const [cover, setCover] = useState("detailing");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await call<{ ok: boolean; id: number }>("/sites", {
        kind,
        title,
        niche,
        city,
        price: Number(price),
        days: Number(days),
        revenue: kind === "asset" ? Number(revenue) || 0 : 0,
        leads: kind === "asset" ? leads : "",
        bundle: kind === "asset" ? bundle : "",
        stack: kind === "order" ? stack : "",
        sources: kind === "asset" ? sources : "",
        cover,
        description,
      });
      toast("Лот опубликован в каталоге «Сайты»");
      onCreated(kind, res.id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось опубликовать лот");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popup title="Разместить лот в «Сайтах»" close={close}>
      <form className="s5-form" onSubmit={submit}>
        <div className="s5-sites-tabs" role="group" aria-label="Тип лота">
          <SilverBubble />
          <button type="button" aria-pressed={kind === "asset"} onClick={() => setKind("asset")}>
            Готовый сайт
          </button>
          <button type="button" aria-pressed={kind === "order"} onClick={() => setKind("order")}>
            Заказ на разработку
          </button>
        </div>

        <label className="s5-field">
          Заголовок *
          <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={5} maxLength={120} placeholder={kind === "asset" ? "Например, Сайт автосервиса с калькулятором ТО" : "Например, Лендинг студии полировки в Краснодаре"} />
        </label>

        <div className="s5-form-grid">
          <label className="s5-field">
            Ниша *
            <select value={niche} onChange={(e) => setNiche(e.target.value)}>
              {NICHES.slice(1).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="s5-field">
            Город *
            <input value={city} onChange={(e) => setCity(e.target.value)} required minLength={2} maxLength={60} />
          </label>
        </div>

        <div className="s5-form-grid">
          <label className="s5-field">
            {kind === "asset" ? "Цена сайта, ₽ *" : "Бюджет, ₽ *"}
            <input type="number" min={500} max={50000000} value={price} onChange={(e) => setPrice(Number(e.target.value))} required />
          </label>
          <label className="s5-field">
            {kind === "asset" ? "Срок передачи (дней) *" : "Срок разработки (дней) *"}
            <input type="number" min={1} max={180} value={days} onChange={(e) => setDays(Number(e.target.value))} required />
          </label>
        </div>

        {kind === "asset" ? (
          <>
            <div className="s5-form-grid">
              <label className="s5-field">
                Выручка в месяц, ₽
                <input type="number" min={0} value={revenue} onChange={(e) => setRevenue(Number(e.target.value))} />
              </label>
              <label className="s5-field">
                Обложка
                <select value={cover} onChange={(e) => setCover(e.target.value)}>
                  {COVERS.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="s5-form-grid">
              <label className="s5-field">
                Заявки / трафик
                <input value={leads} onChange={(e) => setLeads(e.target.value)} placeholder="Например, 180 заявок/мес" />
              </label>
              <label className="s5-field">
                В комплекте
                <input value={bundle} onChange={(e) => setBundle(e.target.value)} placeholder="Домен + код + CRM" />
              </label>
            </div>
            <label className="s5-field">
              Источники трафика
              <input value={sources} onChange={(e) => setSources(e.target.value)} placeholder="Яндекс Карты, SEO, 2ГИС..." />
            </label>
          </>
        ) : (
          <label className="s5-field">
            Желаемый стек / платформа
            <input value={stack} onChange={(e) => setStack(e.target.value)} placeholder="React / Next, Tilda, Webflow, Под ключ" />
          </label>
        )}

        <label className="s5-field">
          Подробное описание *
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} required minLength={15} maxLength={1500} placeholder="Опиши состав проекта, требования и результат..." />
        </label>

        <div className="s5-pv-actions">
          <button type="submit" className="s5-btn-pos" disabled={busy}>
            {busy ? "Публикуем..." : "Опубликовать лот"}
          </button>
          <button type="button" className="s5-btn-silver" onClick={close}>
            Отмена
          </button>
        </div>
      </form>
    </Popup>
  );
}

function ListingDetailsDialog({
  id,
  me,
  close,
  onChanged,
}: {
  id: number;
  me?: any;
  close: () => void;
  onChanged: () => Promise<void>;
}) {
  const [listing, setListing] = useState<SiteListing | null>(null);
  const [bookings, setBookings] = useState<SiteBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [price, setPrice] = useState(0);
  const [days, setDays] = useState(3);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [detailError, setDetailError] = useState("");
  const loadOne = useCallback(async () => {
    setDetailError("");
    setLoading(true);
    try {
      const res = await call<{ listing: SiteListing; bookings: SiteBooking[] }>("/sites/" + id);
      setListing(res.listing);
      setBookings(res.bookings || []);
      setPrice(res.listing.price);
      setDays(res.listing.days);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : "Не удалось загрузить лот");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOne();
  }, [loadOne]);

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await call("/sites/" + id + "/book", {
        price: Number(price),
        days: Number(days),
        message,
      });
      toast("Заявка отправлена владельцу лота");
      setMessage("");
      await loadOne();
      await onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось отправить заявку");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBooking(bookingId: number) {
    setBusy(true);
    try {
      const res = await call<{ ok: boolean; dealId: number }>("/sites/bookings/" + bookingId + "/confirm", {});
      toast("Бронирование подтверждено! Создана сделка №" + res.dealId);
      await loadOne();
      await onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось подтвердить бронирование");
    } finally {
      setBusy(false);
    }
  }

  async function declineBooking(bookingId: number) {
    setBusy(true);
    try {
      await call("/sites/bookings/" + bookingId + "/decline", {});
      toast("Заявка отклонена");
      await loadOne();
      await onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось отклонить заявку");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(next: "open" | "closed") {
    setBusy(true);
    try {
      await call("/sites/" + id, { status: next }, "PATCH");
      toast(next === "closed" ? "Лот снят с публикации" : "Лот снова открыт");
      await loadOne();
      await onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось обновить статус");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popup title={listing ? (listing.kind === "asset" ? "Готовый сайт" : "Заказ на разработку") : "Загрузка..."} close={close}>
      {detailError ? <LoadError message={detailError} retry={loadOne} /> : loading || !listing ? (
        <p style={{ padding: "18px 0" }}>Загружаем карточку лота...</p>
      ) : (
        <div className="sh-details">
          {listing.kind === "asset" && (
            <img alt="" width="1000" height="480" src={"./img/sites-" + listing.cover + ".webp"} />
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <span className={listing.status === "open" ? "s5-pill-open" : "s5-pill-booked"}>
              {listing.status === "open" ? "Доступен для бронирования" : listing.status === "booked" ? "Забронирован (в сделке XORUS)" : "Снят с публикации"}
            </span>
            <span className="sh-meta" style={{ margin: 0 }}>{listing.niche} · {listing.city}</span>
          </div>
          <h2>{listing.title}</h2>
          <p>{listing.description}</p>

          <p>
            <strong>{rub(listing.price)}</strong> · {duration(listing.days)} · Автор: {listing.ownerName}
            {listing.stack ? " · Стек: " + listing.stack : ""}
          </p>

          {listing.kind === "asset" && (listing.revenue > 0 || listing.leads || listing.bundle || listing.sources) && (
            <div className="s5-pv-box">
              {listing.revenue > 0 && <div><strong>Выручка / мес:</strong> {rub(listing.revenue)}</div>}
              {listing.leads && <div><strong>Заявки / трафик:</strong> {listing.leads}</div>}
              {listing.bundle && <div><strong>В комплекте:</strong> {listing.bundle}</div>}
              {listing.sources && <div><strong>Источники клиентов:</strong> {listing.sources}</div>}
            </div>
          )}

          <details style={{ marginTop: 12 }}>
            <summary><Icon n="shield" s={17} /> Как проходит сделка через единый сейф XORUS <SiteIcon name="down" /></summary>
            {ESCROW_STEPS.map(([num, label, sub]) => (
              <div className="sh-step" key={num}>
                <span>{num}</span>
                <div><b>{label}</b><p>{sub}</p></div>
              </div>
            ))}
          </details>

          {listing.bookedDealId && (
            <div className="s5-pv-box" style={{ marginTop: 14 }}>
              <strong>Создана реальная сделка XORUS №{listing.bookedDealId}</strong>
              <span>Оплата на удержание, передача файлов, чат и арбитраж работают в единой карточке сделки.</span>
              <a className="s5-btn-pos" href={"#/deal/" + listing.bookedDealId} onClick={close}>
                Открыть сделку №{listing.bookedDealId} →
              </a>
            </div>
          )}

          {listing.isOwner ? (
            <div className="s5-bookings">
              <div className="s5-booking-top">
                <strong>Входящие заявки и бронирования ({bookings.length})</strong>
                {listing.status !== "booked" && (
                  <button
                    type="button"
                    className={listing.status === "open" ? "s5-btn-neg" : "s5-btn-pos"}
                    disabled={busy}
                    onClick={() => toggleStatus(listing.status === "open" ? "closed" : "open")}
                  >
                    {listing.status === "open" ? "Снять лот" : "Вернуть в каталог"}
                  </button>
                )}
              </div>
              {!bookings.length ? (
                <p className="s5-sub" style={{ margin: 0 }}>Пока никто не оставил заявку на этот лот.</p>
              ) : (
                bookings.map((bk) => (
                  <div className="s5-booking-card" key={bk.id}>
                    <div className="s5-booking-top">
                      <strong>{bk.applicantName}</strong>
                      <span><strong>{rub(bk.price)}</strong> · {duration(bk.days)}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 14 }}>{bk.message}</p>
                    {bk.status === "pending" && listing.status === "open" ? (
                      <div className="s5-booking-actions">
                        <button type="button" className="s5-btn-pos" disabled={busy} onClick={() => confirmBooking(bk.id)}>
                          Подтвердить и создать сделку
                        </button>
                        <button type="button" className="s5-btn-neg" disabled={busy} onClick={() => declineBooking(bk.id)}>
                          Отклонить
                        </button>
                      </div>
                    ) : bk.status === "confirmed" && bk.dealId ? (
                      <a className="s5-btn-pos" href={"#/deal/" + bk.dealId} onClick={close}>
                        Открыть сделку №{bk.dealId} →
                      </a>
                    ) : (
                      <span className="s5-pill-booked">
                        {bk.status === "declined" ? "Отклонена" : bk.status === "cancelled" ? "Отозвана" : bk.status}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : !me ? (
            <div className="s5-pv-box" style={{ marginTop: 14 }}>
              <strong>Войди, чтобы забронировать или откликнуться</strong>
              <a className="s5-btn-pos" href="#/login" onClick={close}>Войти в аккаунт</a>
            </div>
          ) : listing.status === "open" ? (
            <div className="s5-bookings">
              {bookings.some((bk) => bk.status === "pending") ? (
                bookings
                  .filter((bk) => bk.status === "pending")
                  .map((bk) => (
                    <div className="s5-booking-card" key={bk.id}>
                      <div className="s5-booking-top">
                        <strong>Твоя заявка отправлена</strong>
                        <span>{rub(bk.price)} · {duration(bk.days)}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: 14 }}>{bk.message}</p>
                      <button type="button" className="s5-btn-neg" disabled={busy} onClick={() => declineBooking(bk.id)}>
                        Отозвать заявку
                      </button>
                    </div>
                  ))
              ) : (
                <form className="s5-form" onSubmit={submitBooking}>
                  <strong>{listing.kind === "asset" ? "Запросить бронирование через сделку XORUS" : "Откликнуться на заказ"}</strong>
                  <div className="s5-form-grid">
                    <label className="s5-field">
                      Предлагаемая сумма, ₽
                      <input type="number" min={500} max={50000000} value={price} onChange={(e) => setPrice(Number(e.target.value))} required />
                    </label>
                    <label className="s5-field">
                      Срок (дней)
                      <input type="number" min={1} max={180} value={days} onChange={(e) => setDays(Number(e.target.value))} required />
                    </label>
                  </div>
                  <label className="s5-field">
                    Комментарий
                    <textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={5} maxLength={700} placeholder={listing.kind === "asset" ? "Уточни вопросы по передаче домена, кода и метрик..." : "Опиши опыт и как выполнишь задачу..."} />
                  </label>
                  <button type="submit" className="s5-btn-pos" disabled={busy}>
                    {busy ? "Отправляем..." : listing.kind === "asset" ? "Забронировать через сделку XORUS" : "Отправить отклик"}
                  </button>
                </form>
              )}
            </div>
          ) : null}
        </div>
      )}
    </Popup>
  );
}
