import { useId, useEffect, useRef, useState } from "react"
import { plural, rub, toast } from "./ui"
import "./radar-sites.css"

const niches = ["Все ниши", "Авто и детейлинг", "Бьюти и барбершопы", "Общепит", "Медицина", "E-commerce", "Образование", "Киберспорт и сервисы"]
const budgets = ["Любой бюджет", "До 50 000 ₽", "50–120 000 ₽", "От 120 000 ₽"]
const sorts = ["Новые", "По доходу", "Дешевле", "Дороже"]

function asset(title: string, niche: number, city: string, price: number, revenue: number, leads: string, base: string,
  bundle: string, description: string, sources: string, seller: string) {
  // Illustrative history, anchored to the listed monthly revenue.
  const seed = price / 1000 + niche
  const start = revenue / (1 + (18 + seed % 25) / 100)
  const history = [0, .08 + seed % 12 / 100, .32, .39 + seed % 20 / 100, .78, 1]
    .map(progress => Math.round(start + progress * (revenue - start)))
  return { history, kind: "asset" as const, title, niche, city, price, revenue, leads, base, bundle, description, sources, seller }
}
const assets = [
  asset("Готовый сайт детейлинг-студии + 340 заявок/мес", 1, "Краснодар", 145000, 210000, "340 заявок", "620 клиентов",
    "Домен + код + база + CRM", "Клиенты выбирают пакет ухода и отправляют фото авто для оценки.", "Яндекс Карты, поиск по районам, повторные визиты", "Денис · 4,9"),
  asset("Интернет-магазин автоаксессуаров с базой 1 200 клиентов", 5, "Москва", 290000, 380000, "190 заказов", "1 200 клиентов",
    "Домен + код + поставщики + база", "Каталог с подбором по марке авто и синхронизацией остатков.", "Поиск по артикулам, Директ, рассылка", "Мария · 5,0"),
  asset("Лендинг + CRM для барбершопа в Краснодаре", 2, "Краснодар", 48000, 95000, "140 заявок", "410 клиентов",
    "Домен + код + виджет записи", "Запись к мастеру со свободными окнами и напоминанием о визите.", "2ГИС, VK, прямые переходы", "Илья · 4,8"),
  asset("Сайт стоматологической клиники с SEO-трафиком", 4, "Санкт-Петербург", 185000, 260000, "220 заявок", "4 800",
    "Домен + код + SEO-ядро", "Страницы врачей и услуг с формой записи на консультацию.", "Органический поиск, статьи о лечении", "Елена · 4,9"),
  asset("Агрегатор компьютерных клубов города", 7, "Казань", 110000, 130000, "310 броней", "9 200",
    "Домен + код + админка + 14 партнёров", "Сравнение клубов по тарифам, видеокартам и свободным местам.", "Поиск, игровые сообщества, партнёры", "Артём · 4,7"),
  asset("Витрина авторской кофейни + бот предзаказа", 3, "Москва", 64000, 115000, "480 заказов", "950 клиентов",
    "Домен + сайт + TG-бот", "Сезонное меню с выбором добавок и выдачей к нужному времени.", "Telegram, QR-коды на стаканах, карты", "Лиза · 5,0"),
  asset("Сайт автосервиса с калькулятором ТО", 1, "Екатеринбург", 79000, 165000, "175 заявок", "3 100",
    "Домен + код + калькулятор", "Расчёт цены работ по пробегу с подбором расходников.", "Поиск по моделям авто, карты", "Роман · 4,8"),
  asset("Онлайн-школа подготовки к ЕГЭ + база 850 лидов", 6, "Москва", 230000, 310000, "95 оплат", "850 лидов",
    "Домен + лендинг + база + автоворонка", "Пробный тест ведёт к подбору курса и оплате занятий.", "Вебинары, VK, рекомендации учеников", "Анна · 4,9"),
  asset("Лендинг студии дизайна интерьеров с квизом", 7, "Санкт-Петербург", 42000, 80000, "68 заявок", "1 900",
    "Домен + код + квиз + аналитика", "Портфолио квартир с расчётом бюджета по площади и стилю.", "Подборки интерьеров, Директ", "Михаил · 4,8")
]
function order(title: string, niche: number, city: string, price: number, days: number, stack: string, customer: string, description: string) {
  return { kind: "order" as const, title, niche, city, price, days, stack, customer, description }
}
const orders = [
  order("Лендинг студии полировки", 1, "Краснодар", 35000, 6, "Tilda", "Олег", "Покажи работы до и после, добавь прайс и форму оценки по фото."),
  order("Запись в салон на Петроградской", 2, "Санкт-Петербург", 42000, 7, "Webflow", "Алина", "Нужны профили мастеров, портфолио и интеграция с виджетом записи."),
  order("Меню для кофейни у парка", 3, "Казань", 15000, 3, "Tilda", "Тимур", "Собери мобильное меню для QR-кода. Фото и состав напитков есть."),
  order("Сайт семейной клиники", 4, "Москва", 85000, 14, "React / Next", "Вера", "Перенеси каталог услуг и подключи запись через API клиники."),
  order("Витрина локального бренда одежды", 5, "Екатеринбург", 72000, 12, "Под ключ", "Нина", "Добавь фильтры по размеру, корзину, оплату и доставку в пункты выдачи."),
  order("Страница курса по иллюстрации", 6, "Москва", 28000, 5, "Webflow", "Полина", "Нужны программа, галерея работ и сбор заявок в Telegram."),
  order("Бронирование ПК в игровом клубе", 7, "Казань", 68000, 10, "React / Next", "Руслан", "Сделай интерактивную схему зала с выбором места и тарифа."),
  order("Калькулятор для шиномонтажа", 1, "Краснодар", 50000, 8, "Под ключ", "Максим", "Рассчитай стоимость по диаметру колёс и добавь выбор времени визита.")
]
type Asset = typeof assets[number]
type Listing = Asset | typeof orders[number]

const escrowSteps = [
  ["01", "Бронь средств", "сумма фиксируется на эскроу"],
  ["02", "Проверка активов", "аудит домена, кода и метрик"],
  ["03", "Передача доступов", "перенос домена, кода и базы"],
  ["04", "Выплата продавцу", "после вашего подтверждения (72ч)"]
]

function chipLabel(part: string) {
  const s = part.trim()
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

function Metrics({ item }: { item: Asset }) {
  const [amount, unit] = item.leads.split(" ")
  const traffic = !/[а-я]/.test(item.base)
  return <div className="xs-metrics">
    <div><small>Выручка / мес</small><strong>{rub(item.revenue)}</strong></div>
    <div><small>{unit[0].toUpperCase() + unit.slice(1)} / мес</small><strong>{amount}</strong></div>
    <div><small>{traffic ? "Трафик / мес" : "База"}</small><strong>{item.base}</strong></div>
  </div>
}

function Trend({ item }: { item: Asset }) {
  const id = useId()
  const { history, revenue, price } = item
  const growth = Math.round((revenue / history[0] - 1) * 100)
  const months = (price / revenue).toLocaleString("ru-RU", { maximumFractionDigits: 1 })
  const line = history.map((value, i) =>
    (i ? "L" : "M") + (3 + i * 22) + " " + (31 - 26 * (value - history[0]) / (revenue - history[0]))
  ).join(" ")
  return <div className="xs-trend">
    <svg viewBox="0 0 118 36" aria-hidden="true">
      <defs><linearGradient id={id} x2="0" y2="100%">
        <stop stopColor="#0a0a0c" stopOpacity=".1"/>
        <stop offset="1" stopColor="#0a0a0c" stopOpacity="0"/>
      </linearGradient></defs>
      <path d={line + " V36 H3 Z"} fill={"url(#" + id + ")"}/>
      <path d={line} fill="none" stroke="#0a0a0c" strokeWidth="1.75" strokeLinejoin="round"/>
      <circle cx="113" cy="5" r="3" fill="#0a0a0c"/>
    </svg>
    <div>6 мес · +{growth}%<small>Пример динамики</small></div>
    <div className="xs-payback">Окупаемость ≈ {months} мес<small>Без учёта расходов</small></div>
  </div>
}

function Details({ item, close, complete }: { item: Listing, close: () => void, complete: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog className="xs-dialog" ref={ref} aria-label={item.title} onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="xs-stack">
      <header><span>{item.city} · Эскроу 72ч</span><button aria-label="Закрыть" onClick={close}>×</button></header>
      <h2>{item.title}</h2><p>{item.description}</p>
      <div className="xs-row">
        <strong className="xs-price">{rub(item.price)}</strong>
        {item.kind === "asset" && <span className="xs-payback">Окупаемость ~{(item.price / item.revenue).toFixed(1)} мес</span>}
      </div>
      {item.kind === "asset" ? <>
        <Metrics item={item}/>
        <div className="xs-steps xs-escrow-steps" aria-label="Схема безопасной передачи активов">
          <strong className="xs-steps-title">Безопасная передача через эскроу</strong>
          <div className="xs-steps-grid">
            {escrowSteps.map(([num, title, sub]) => <div key={num} className="xs-step">
              <span className="xs-step-num">{num}</span>
              <div><strong>{title}</strong><small>{sub}</small></div>
            </div>)}
          </div>
        </div>
        <strong>Откуда приходят клиенты</strong><p>{item.sources}</p>
        <strong>Что ты получишь</strong>
        <div className="xs-chips">{item.bundle.split(" + ").map(part =>
          <span key={part} className="xs-chip">{part === "код" ? "Исходный код" : part === "база" ? "Клиентская база" : chipLabel(part)}</span>)}
          <span className="xs-chip">Эскроу 72ч</span>
        </div>
        <p>Продавец · {item.seller} из 5</p>
        <small>Демо-режим. Деньги не списываются.</small>
        <button className="xs-main" onClick={complete}>Забронировать через эскроу 72ч</button>
      </> : <form className="xs-stack" onSubmit={e => { e.preventDefault(); complete() }}>
        <label>Твоя цена, ₽<input name="price" type="number" min="1" defaultValue={item.price} required/></label>
        <label>Срок в днях<input name="days" type="number" min="1" defaultValue={item.days} required/></label>
        <label>Короткое сообщение<textarea name="message" rows={4} maxLength={700} required placeholder="Как ты решишь задачу?"/></label>
        <small>Демо-режим. Отклик виден только тебе.</small>
        <button className="xs-main">Отправить отклик</button>
      </form>}
    </div>
  </dialog>
}

export function SitesView() {
  const [ready, setReady] = useState(true)
  const [query, setQuery] = useState("")
  const [niche, setNiche] = useState(0)
  const [budget, setBudget] = useState(0)
  const [sort, setSort] = useState(0)
  const [current, setCurrent] = useState<Listing>()
  const [done, setDone] = useState<Listing[]>([])
  const q = query.trim().toLowerCase()
  const items: Listing[] = ready ? assets : orders
  const avgRevenue = Math.round(assets.reduce((sum, a) => sum + a.revenue, 0) / assets.length)
  const income = (item: Listing) => item.kind === "asset" ? item.revenue : item.price
  const visible = items.filter(item => (!niche || item.niche === niche) &&
    [true, item.price <= 50000, item.price >= 50000 && item.price <= 120000, item.price >= 120000][budget] &&
    [item.title, item.city, niches[item.niche]].join(" ").toLowerCase().includes(q))
    .sort((a, b) => [0, income(b) - income(a), a.price - b.price, b.price - a.price][sort])

  function filters(label: string, options: string[], active: number, select: (i: number) => void) {
    return <div className="xs-row" role="group" aria-label={label}>{options.map((option, i) =>
      <button key={option} aria-pressed={i === active} onClick={() => select(i)}>{option}</button>)}</div>
  }
  return <section className="xs-root">
    <div><h2>Сайты</h2><p>Заказы на разработку и витрина готовых проектов с трафиком и клиентами</p></div>
    <div className="xs-kpi" aria-label="Ключевые показатели витрины">
      <div><span>Активных проектов</span><strong>{assets.length + orders.length}</strong><small>{assets.length} готовых · {orders.length} заказов</small></div>
      <div><span>Средний доход / мес</span><strong>{rub(avgRevenue)}</strong><small>по готовым проектам</small></div>
      <div><span>Защита сделки</span><strong>Эскроу 72ч</strong><small>проверка до выплаты</small></div>
    </div>
    <div className="xs-segment">
      <button aria-pressed={!ready} onClick={() => setReady(false)}>Нужен сайт ({orders.length})</button>
      <button aria-pressed={ready} onClick={() => setReady(true)}>Готовые сайты ({assets.length})</button>
    </div>
    <input type="search" aria-label="Поиск сайтов" placeholder="Поиск по нише, городу или названию..." value={query} onChange={e => setQuery(e.target.value)}/>
    {filters("Ниша", niches, niche, setNiche)}
    <div className="xs-toolbar">{filters("Бюджет", budgets, budget, setBudget)}{filters("Сортировка", sorts, sort, setSort)}</div>
    <div className="xs-grid">{visible.map(item => {
      const completed = done.includes(item)
      return <article className="xs-card" key={item.title} onClick={() => { if (!completed) setCurrent(item) }}>
        <div className="xs-row xs-cardtop">
          <span>{niches[item.niche]}</span><span>{item.city}</span>
          {item.kind === "order" && <span>{item.stack}</span>}
          <span className="xs-verified">{item.kind === "asset" ? "Проверен • Эскроу" : "Эскроу 72ч"}</span>
        </div>
        <h3>{item.title}</h3><p>{item.description}</p>
        {item.kind === "asset" ? <>
          <Trend item={item}/>
          <Metrics item={item}/>
          <div className="xs-chips" aria-label="Передаваемые активы">
            {item.bundle.split(" + ").map(part => <span key={part} className="xs-chip">{chipLabel(part)}</span>)}
          </div>
        </> : <div className="xs-toolbar"><strong>{item.customer}</strong>{item.days} {plural(item.days, "день", "дня", "дней")}</div>}
        <footer><strong className="xs-price">{rub(item.price)}</strong>
          <button className="xs-main" disabled={completed}>{item.kind === "asset"
            ? completed ? "Забронировано" : "Подробнее / Купить через эскроу"
            : completed ? "Отклик отправлен" : "Откликнуться"}</button></footer>
      </article>
    })}</div>
    {!visible.length && <p>Ничего не найдено. Попробуй изменить запрос или бюджет.</p>}
    {current && <Details item={current} close={() => setCurrent(undefined)} complete={() => {
      setDone([...done, current])
      setCurrent(undefined)
      toast(current.kind === "asset" ? "Сайт забронирован через эскроу на 72 часа" : "Отклик отправлен заказчику")
    }}/>}
  </section>
}
