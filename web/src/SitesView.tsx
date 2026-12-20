import { CardGrid } from "./motion"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Icon, plural, rub, toast } from "./ui"
import "./sites.css"

const niches = ["Все ниши", "Авто и детейлинг", "Бьюти и барбершопы", "Общепит", "Медицина", "E-commerce", "Образование", "Киберспорт и сервисы"]
const budgets = ["Любой бюджет", "До 50 000 ₽", "50–120 000 ₽", "От 120 000 ₽"]
const sorts = ["Сначала новые", "По выручке", "Сначала дешевле", "Сначала дороже"]

// These are decorative objects for the category, separate from a real site screenshot.
type Artwork = "detailing" | "accessories" | "barber" | "dental" | "gaming" | "coffee" | "auto" | "school" | "interior"
  | "medical" | "comb" | "pen" | "hanger"

function asset(art: Artwork, headline: string, title: string, niche: number, city: string, price: number, revenue: number, leads: string, base: string,
  bundle: string, description: string, sources: string, seller: string, preview?: { src: string, alt: string }) {
  return { art, headline, preview, kind: "asset" as const, title, niche, city, price, revenue, leads, base, bundle, description, sources, seller }
}
const assets = [
  asset("detailing", "Сайт студии детейлинга", "Готовый сайт детейлинг-студии + 340 заявок/мес", 1, "Краснодар", 145000, 210000, "340 заявок", "620 клиентов",
    "Домен + код + база + CRM", "Клиенты выбирают пакет ухода и отправляют фото авто для оценки.", "Яндекс Карты, поиск по районам, повторные визиты", "Денис · 4,9"),
  asset("accessories", "Магазин автоаксессуаров", "Интернет-магазин автоаксессуаров с базой 1 200 клиентов", 5, "Москва", 290000, 380000, "190 заказов", "1 200 клиентов",
    "Домен + код + поставщики + база", "Каталог с подбором по марке авто и синхронизацией остатков.", "Поиск по артикулам, Директ, рассылка", "Мария · 5,0"),
  asset("barber", "Барбершоп с CRM", "Лендинг + CRM для барбершопа в Краснодаре", 2, "Краснодар", 48000, 95000, "140 заявок", "410 клиентов",
    "Домен + код + виджет записи", "Запись к мастеру со свободными окнами и напоминанием о визите.", "2ГИС, VK, прямые переходы", "Илья · 4,8"),
  asset("dental", "Стоматология с SEO-трафиком", "Сайт стоматологической клиники с SEO-трафиком", 4, "Санкт-Петербург", 185000, 260000, "220 заявок", "4 800",
    "Домен + код + SEO-ядро", "Страницы врачей и услуг с формой записи на консультацию.", "Органический поиск, статьи о лечении", "Елена · 4,9"),
  asset("gaming", "Агрегатор ПК-клубов", "Агрегатор компьютерных клубов города", 7, "Казань", 110000, 130000, "310 броней", "9 200",
    "Домен + код + админка + 14 партнёров", "Сравнение клубов по тарифам, видеокартам и свободным местам.", "Поиск, игровые сообщества, партнёры", "Артём · 4,7"),
  asset("coffee", "Кофейня с ботом предзаказа", "Витрина авторской кофейни + бот предзаказа", 3, "Москва", 64000, 115000, "480 заказов", "950 клиентов",
    "Домен + сайт + TG-бот", "Сезонное меню с выбором добавок и выдачей к нужному времени.", "Telegram, QR-коды на стаканах, карты", "Лиза · 5,0"),
  asset("auto", "Автосервис с расчётом ТО", "Сайт автосервиса с калькулятором ТО", 1, "Екатеринбург", 79000, 165000, "175 заявок", "3 100",
    "Домен + код + калькулятор", "Расчёт цены работ по пробегу с подбором расходников.", "Поиск по моделям авто, карты", "Роман · 4,8"),
  asset("school", "Подготовка к ЕГЭ", "Онлайн-школа подготовки к ЕГЭ + база 850 лидов", 6, "Москва", 230000, 310000, "95 оплат", "850 лидов",
    "Домен + лендинг + база + автоворонка", "Пробный тест ведёт к подбору курса и оплате занятий.", "Вебинары, VK, рекомендации учеников", "Анна · 4,9"),
  asset("interior", "Студия интерьеров", "Лендинг студии дизайна интерьеров с квизом", 7, "Санкт-Петербург", 42000, 80000, "68 заявок", "1 900",
    "Домен + код + квиз + аналитика", "Портфолио квартир с расчётом бюджета по площади и стилю.", "Подборки интерьеров, Директ", "Михаил · 4,8")
]
function order(art: Artwork, headline: string, title: string, niche: number, city: string, price: number, days: number, stack: string, customer: string, description: string) {
  return { art, headline, kind: "order" as const, title, niche, city, price, days, stack, customer, description }
}
const orders = [
  order("detailing", "Лендинг студии полировки", "Лендинг студии полировки", 1, "Краснодар", 35000, 6, "Tilda", "Олег", "Покажи работы до и после, добавь прайс и форму оценки по фото."),
  order("comb", "Запись в салон", "Запись в салон на Петроградской", 2, "Санкт-Петербург", 42000, 7, "Webflow", "Алина", "Нужны профили мастеров, портфолио и интеграция с виджетом записи."),
  order("coffee", "Меню кофейни", "Меню для кофейни у парка", 3, "Казань", 15000, 3, "Tilda", "Тимур", "Собери мобильное меню для QR-кода. Фото и состав напитков есть."),
  order("medical", "Семейная клиника", "Сайт семейной клиники", 4, "Москва", 85000, 14, "React / Next", "Вера", "Перенеси каталог услуг и подключи запись через API клиники."),
  order("hanger", "Витрина бренда одежды", "Витрина локального бренда одежды", 5, "Екатеринбург", 72000, 12, "Под ключ", "Нина", "Добавь фильтры по размеру, корзину, оплату и доставку в пункты выдачи."),
  order("pen", "Курс иллюстрации", "Страница курса по иллюстрации", 6, "Москва", 28000, 5, "Webflow", "Полина", "Нужны программа, галерея работ и сбор заявок в Telegram."),
  order("gaming", "Бронирование ПК", "Бронирование ПК в игровом клубе", 7, "Казань", 68000, 10, "React / Next", "Руслан", "Сделай интерактивную схему зала с выбором места и тарифа."),
  order("detailing", "Калькулятор шиномонтажа", "Калькулятор для шиномонтажа", 1, "Краснодар", 50000, 8, "Под ключ", "Максим", "Рассчитай стоимость по диаметру колёс и добавь выбор времени визита.")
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

function SiteIcon({ name }: { name: "compare" | "filter" | "budget" | "sort" | "pin" | "down" | "open" | "layers" | "return" }) {
  const paths = {
    layers: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
    return: "m8 5-5 5 5 5M3 10h12a5 5 0 0 1 0 10h-3",
    compare: "M3 5a2 2 0 0 1 2-2h5v18H5a2 2 0 0 1-2-2zM14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5z",
    filter: "M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    budget: "M4 6h16v12H4zM4 10h16m-12 4h3",
    sort: "M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4",
    pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    down: "m6 9 6 6 6-6",
    open: "M5 19 19 5M6 5h13v13"
  }
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}

function ListingTitle({ item, expanded = false }: {item: Listing, expanded?: boolean}) {
  const [failed, setFailed] = useState(false)
  const [showParts, setShowParts] = useState(false)
  const [drawingFailed, setDrawingFailed] = useState(false)
  const id = useId()
  const asset = item.kind === "asset"
  const illustrated = !failed && !(asset && item.preview)
  const canInspect = asset && !expanded
  const parts = canInspect ? bundleParts(item) : []

  return <div className="sh-cover" data-art={illustrated ? item.art : undefined} data-inspect={showParts}>
    <div className="sh-face">
      <div className="sh-caption">
        <span className="sh-niche">{niches[item.niche]}</span>
        <span className="sh-location"><SiteIcon name="pin"/>{item.city}</span>
      </div>
      <h2 title={item.title}>{expanded ? item.title : item.headline}</h2>
      {illustrated && <img className="sh-object" alt="" draggable={false}
        src={"./img/sites-object-" + item.art + ".webp"} onError={() => setFailed(true)}/>}
    </div>
    {canInspect && <>
      <div className="sh-peek-panel" id={id} aria-hidden={!showParts}>
        <strong>{item.headline}</strong>
        <ul>{parts.map(part => <li key={part}><Icon n="check" s={14}/>{part}</li>)}</ul>
        {!drawingFailed && <img className="sh-drawing" alt="" loading="lazy"
          src={"./img/sites-plan-" + item.art + ".webp"} onError={() => setDrawingFailed(true)}/>}
      </div>
      <button type="button" className="sh-peek" aria-expanded={showParts} aria-controls={id}
        onClick={() => setShowParts(value => !value)}>
        <SiteIcon name={showParts ? "return" : "layers"}/>
        {showParts ? "К обложке" : "Что входит"}
      </button>
    </>}
  </div>
}

function Preview({ item }: {item: Asset}) {
  const [failed, setFailed] = useState(false)
  if (!item.preview || failed) return null
  return <div className="sh-preview">
    <img alt={item.preview.alt} src={item.preview.src} loading="lazy"
      onError={() => setFailed(true)}/>
  </div>
}

function bundleParts(item: Asset) {
  return item.bundle.split(" + ").map(part => part === "код" ? "Исходный код" : part === "база" ? "Клиентская база" : chipLabel(part))
}

function metrics(item: Asset) {
  const [amount, unit] = item.leads.split(" ")
  const isTraffic = !/[а-я]/.test(item.base)
  return [
    ["Выручка / мес", rub(item.revenue)],
    [chipLabel(unit) + " / мес", amount],
    [isTraffic ? "Трафик / мес" : "База", item.base]
  ]
}

function Metrics({ item }: {item: Asset}) {
  return <dl className="sh-metrics">{metrics(item).map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function Popup({ title, close, children, wide = false }: {
  title: string, close: () => void, children: ReactNode, wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} className={"sh-popup" + (wide ? " sh-wide" : "")} aria-label={title}
    onCancel={close} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="sh-inner">
      <header className="sh-top"><strong>{title}</strong>
        <button aria-label="Закрыть" onClick={close}><Icon n="x" s={20}/></button>
      </header>
      {children}
    </div>
  </dialog>
}

function Details({ item, close, complete, done }: {
  item: Listing, close: () => void, complete: () => void, done: boolean
}) {
  const asset = item.kind === "asset"
  return <Popup title={asset ? "Готовый сайт" : "Заказ на разработку"} close={close}>
    <div className="sh-details">
      {asset && <Preview item={item}/>}
      <ListingTitle item={item} expanded/>
      <p>{item.description}</p>
      {asset ? <>
        <Metrics item={item}/>
        <h3>В комплекте</h3>
        <ul className="sh-bundle">{bundleParts(item).map(part => <li key={part}>{part}</li>)}</ul>
        <h3>Откуда приходят клиенты</h3>
        <p>{item.sources}</p>
        <p>Продавец · {item.seller} из 5</p>
        <details>
          <summary><Icon n="shield" s={17}/>Как проходит передача через эскроу<SiteIcon name="down"/></summary>
          {escrowSteps.map(([num, label, sub]) => <div className="sh-step" key={num}>
            <span>{num}</span><div><b>{label}</b><p>{sub}</p></div>
          </div>)}
        </details>
        <footer className="sh-action">
          <small>Демо-режим · без списания денег</small>
          <div><strong>{rub(item.price)}</strong>
            <button className="sh-primary" disabled={done} onClick={complete}>{done ? "Забронировано" : "Бронь на 72 ч"}</button>
          </div>
        </footer>
      </> : <>
        <p>{item.customer} · {item.stack} · {rub(item.price)} · {duration(item.days)}</p>
        {done ? <strong>Отклик отправлен</strong> : <form onSubmit={e => { e.preventDefault(); complete() }}>
          <label>Твоя цена, ₽<input name="price" type="number" min="1" defaultValue={item.price} required/></label>
          <label>Срок в днях<input name="days" type="number" min="1" defaultValue={item.days} required/></label>
          <label>Короткое сообщение<textarea name="message" rows={4} maxLength={700} required placeholder="Как ты решишь задачу?"/></label>
          <small>Демо-режим. Отклик виден только тебе.</small>
          <button className="sh-primary">Отправить отклик</button>
        </form>}
      </>}
    </div>
  </Popup>
}

function duration(days: number) {
  return days + " " + plural(days, "день", "дня", "дней")
}

function Compare({ pair, open, close }: { pair: Asset[], open: (item: Asset) => void, close: () => void }) {
  function row(label: string, cell: (item: Asset) => ReactNode) {
    return <div className="sh-pair-row"><h3>{label}</h3>
      {pair.map(item => <div key={item.title}>{cell(item)}</div>)}
    </div>
  }
  return <Popup title="Сравнение сайтов" close={close} wide>
    <div className="sh-pair">
      <div className="sh-pair-row">
        {pair.map(item => <button key={item.title} onClick={() => open(item)}>
          <Preview item={item}/><b>{item.title} <SiteIcon name="open"/></b></button>)}
      </div>
      {row("Цена сайта", item => <strong>{rub(item.price)}</strong>)}
      {row("Выручка за месяц", item => rub(item.revenue))}
      {row("Цена / месячная выручка", item => (item.price / item.revenue).toLocaleString("ru-RU", {maximumFractionDigits:2}) + " ×")}
      {row("За месяц", item => item.leads)}
      {row("База или трафик", item => /[а-я]/.test(item.base) ? item.base : item.base + " посещений/мес")}
      {row("В комплекте", item => bundleParts(item).join(" · "))}
      {row("Источники клиентов", item => item.sources)}
      {row("Город", item => item.city)}
      {row("Продавец и оценка", item => item.seller)}
      <div className="sh-pair-row">{pair.map(item =>
        <button key={item.title} className="sh-primary" onClick={() => open(item)}>Открыть <SiteIcon name="open"/></button>)}</div>
    </div>
  </Popup>
}

const initial = { query: "", niche: 0, budget: 0, sort: 0 }
type Filters = typeof initial

function filterItems(ready: boolean, {query, niche, budget, sort}: Filters) {
  const q = query.trim().toLowerCase()
  const items: Listing[] = ready ? assets : orders
  const priority = (item: Listing) => item.kind === "asset" ? item.revenue : -item.days
  return items.filter(item => (!niche || item.niche === niche) &&
    [true, item.price <= 50000, item.price >= 50000 && item.price <= 120000, item.price >= 120000][budget] &&
    [item.title, item.headline, item.city, niches[item.niche], item.kind === "order" ? item.stack : ""].join(" ").toLowerCase().includes(q))
    .sort((a, b) => [0, priority(b) - priority(a), a.price - b.price, b.price - a.price][sort])
}

function Picker({ label, options, value, change, icon }: {
  label: string, options: string[], value: number, change: (value: number) => void,
  icon: "filter" | "budget" | "sort"
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const selected = useRef<HTMLButtonElement>(null)
  const sort = icon === "sort"

  useEffect(() => {
    if (!open) return
    selected.current?.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  return <div ref={root} className={"sh-picker" + (sort ? " sh-sort" : "")}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}
    onKeyDown={event => {
      if (!open) return
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        close()
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const choices = Array.from(root.current!.querySelectorAll<HTMLButtonElement>(".sh-options button"))
        const current = choices.indexOf(document.activeElement as HTMLButtonElement)
        const next = current === -1 ? value : (current + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length
        event.preventDefault()
        choices[next]?.focus()
      }
    }}>
    <button ref={trigger} type="button" className="sh-pick-trigger" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(value => !value)}>
      <SiteIcon name={icon}/>
      <span className="sh-pick-value"><small>{label}</small><strong>{options[value]}</strong></span>
      <SiteIcon name="down"/>
    </button>
    {open && <div className="sh-options" role="group" id={id} aria-label={label}>
      {options.map((name, i) => <button key={name} ref={i === value ? selected : undefined}
        type="button" aria-pressed={i === value} onClick={() => {change(i); close()}}>
        <span>{name}</span>{i === value && <Icon n="check" s={16}/>}
      </button>)}
    </div>}
  </div>
}

export function SitesView() {
  const [ready, setReady] = useState(true)
  const [assetFilters, setAssetFilters] = useState(initial)
  const [orderFilters, setOrderFilters] = useState(initial)
  const [current, setCurrent] = useState<Listing>()
  const [done, setDone] = useState<Listing[]>([])
  const [pair, setPair] = useState<Asset[]>([])
  const [comparing, setComparing] = useState(false)
  const filters = ready ? assetFilters : orderFilters
  const setFilters = ready ? setAssetFilters : setOrderFilters
  const { query, niche, budget, sort } = filters
  const filterCount = Number(!!niche) + Number(!!budget)
  const visible = filterItems(ready, filters)
  const count = visible.length
  const countLabel = ready ? plural(count,"сайт","сайта","сайтов") : plural(count,"заказ","заказа","заказов")
  const avg = Math.round(assets.reduce((sum, item) => sum + item.revenue, 0) / assets.length)

  function toggle(item: Asset) {
    if (pair.includes(item)) {
      setPair(pair.filter(entry => entry !== item))
    } else if (pair.length < 2) {
      setPair([...pair, item])
      if (pair.length === 1) setComparing(true)
    } else {
      setPair([pair[0],item])
      setComparing(true)
    }
  }

  return <section className="site-hub" aria-label="Сайты">
    <div className="sh-heading">
      <h1>Сайты</h1>
      <span className="sh-demo">Демо</span>
      <span className="sh-safe"><Icon n="shield" s={17}/>Эскроу 72 ч</span>
    </div>
    <div className="sh-modes" role="group" aria-label="Витрина">
      <button aria-pressed={ready} onClick={() => setReady(true)}>Готовые сайты <span>{assets.length}</span></button>
      <button aria-pressed={!ready} data-orders="" onClick={() => setReady(false)}>Заказы<span className="sh-extra"> на разработку</span> <span>{orders.length}</span></button>
    </div>
    <div className="sh-tools">
      <label className="sh-search"><Icon n="search" s={18}/>
        <input type="search" aria-label={ready ? "Поиск сайтов" : "Поиск заказов"} placeholder="Название, город" value={query}
          onChange={event => setFilters({...filters,query:event.target.value})}/>
      </label>
      <Picker label="Ниша" icon="filter" value={niche} options={niches} change={niche => setFilters({...filters,niche})}/>
      <Picker label="Бюджет" icon="budget" value={budget} options={budgets} change={budget => setFilters({...filters,budget})}/>
    </div>
    <div className="sh-results">
      <span aria-live="polite">{count} {countLabel}</span>
      {(filterCount > 0 || query) && <button onClick={() => setFilters(initial)}>Сбросить</button>}
      <Picker label="Сортировка" icon="sort" options={ready ? sorts : ["Сначала новые","Сначала короткие","Сначала дешевле","Сначала дороже"]}
        value={sort} change={sort => setFilters({...filters,sort})}/>
    </div>
    <CardGrid className="sh-grid">
      {visible.map(item => {
        const completed = done.includes(item)
        const asset = item.kind === "asset"
        const selected = asset && pair.includes(item)
        const action = completed ? (asset ? "Забронировано" : "Отклик отправлен") : (asset ? "Подробнее" : "Откликнуться")
        return <article key={item.title} data-scene={item.art} className={"sh-card" + (selected ? " sh-picked" : "")}>
          <ListingTitle item={item}/>
          <div className="sh-copy">
            {asset ? <>
              <Preview item={item}/>
              <Metrics item={item}/>
            </> : <>
              <p>{item.description}</p>
              <div className="sh-brief"><span><Icon n="clock" s={16}/>{duration(item.days)}</span>
                <span>{item.stack}</span><span>{item.customer}</span></div>
            </>}
            <footer>
              <div className="sh-card-price"><small>{asset ? "Цена сайта" : "Бюджет"}</small><strong>{rub(item.price)}</strong></div>
              {asset && <button className="sh-compare" type="button" aria-pressed={selected}
                aria-label={(selected ? "Убрать из сравнения " : "Сравнить ") + item.title}
                title={selected ? "Убрать из сравнения" : "Сравнить"} onClick={() => toggle(item)}>
                {selected ? <Icon n="check" s={16}/> : <SiteIcon name="compare"/>}
              </button>}
              <button className={"sh-primary" + (completed ? " sh-done" : "")} onClick={() => setCurrent(item)}
                aria-label={action + " · " + item.title}>
                {action}
                <SiteIcon name="open"/>
              </button>
            </footer>
          </div>
        </article>
      })}
    </CardGrid>
    {!count && <div className="sh-empty">
      <h2>{ready ? "Подходящих сайтов нет" : "Подходящих заказов нет"}</h2>
      <button className="sh-primary" onClick={() => setFilters(initial)}>Сбросить поиск и фильтры</button>
    </div>}
    {!!count && ready && <p className="sh-avg">Средняя выручка по всем готовым сайтам · {rub(avg)} в месяц</p>}
    {ready && pair.length > 0 && <div className="sh-tray" role="region" aria-label="Выбрано для сравнения">
      {pair.map(item => <button key={item.title} title={item.title} aria-label={"Убрать " + item.title} onClick={() => toggle(item)}>
        <span>{item.title}</span><Icon n="x" s={14}/></button>)}
      {pair.length === 1 ? <span role="status">Выбери второй сайт</span> :
        <button className="sh-primary" onClick={() => setComparing(true)}>Сравнить два сайта</button>}
    </div>}
    {comparing && <Compare pair={pair} close={() => setComparing(false)} open={item => {setComparing(false); setCurrent(item)}}/>}
    {current && <Details item={current} close={() => setCurrent(undefined)} done={done.includes(current)} complete={() => {
      setDone([...done, current])
      setCurrent(undefined)
      toast(current.kind === "asset" ? "Демо · сайт забронирован на 72 часа" : "Демо · отклик отправлен")
    }}/>}
  </section>
}
