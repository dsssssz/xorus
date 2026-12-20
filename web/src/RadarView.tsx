import { SilverBubble } from "./SilverBubble";
import { CardGrid } from "./motion";
import { useEffect, useRef, useState } from "react"
import { rub, toast } from "./ui"
import "./radar-sites.css"

const cities = ["Москва", "Краснодар", "Санкт-Петербург", "Казань", "Екатеринбург"]
const places = ["Москве", "Краснодаре", "Санкт-Петербурге", "Казани", "Екатеринбурге"]
const niches = ["Салоны красоты", "Автосервисы", "Кофейни и кафе", "Фитнес-клубы", "Компьютерные клубы", "Учебные центры", "Стоматологии", "Детейлинг"]
const offers = [
  ["уход за волосами", "Стрижка|2200", "Окрашивание|5400", "Укладка|1800", "Уход|2500"],
  ["ремонт и обслуживание авто", "Диагностика|1200", "Замена масла|900", "Сход-развал|2100", "Замена колодок|1600"],
  ["свежая обжарка и завтраки", "Эспрессо|160", "Флэт уайт|260", "Фильтр|190", "Сырники|390"],
  ["тренировки в твоём ритме", "Разовое занятие|700", "Персональная тренировка|2100", "Йога|900", "Абонемент|3900"],
  ["игры на мощных ПК", "Стандарт · час|150", "VIP · час|290", "Ночь|850", "Командная комната|1300"],
  ["практические занятия", "Пробный урок|500", "Интенсив|4900", "Занятие в группе|1200", "Личный урок|2500"],
  ["забота о твоей улыбке", "Осмотр|900", "Гигиена|4100", "Лечение кариеса|5600", "Снимок|650"],
  ["профессиональный уход за авто", "Мойка|1700", "Полировка|12000", "Химчистка|8500", "Керамика|19000"]
]
const statuses = ["Нет сайта", "Шаблон • Tilda", "Устаревший сайт", "Свой сайт"]
function business(slug: string, name: string, city: number, street: string, niche: number, site: number, score: number, value: number, audit: string) {
  const issues = audit.split(", ")
  const [headline, ...items] = offers[niche]
  return {
    slug, name, city: cities[city], place: places[city], address: cities[city] + ", " + street,
    niche: niches[niche], status: statuses[site], site, score, value: value * 1000, issues, audit,
    headline, services: items.map(item => {
      const [service, price] = item.split("|")
      return { service, price: Number(price) }
    }),
    hours: ["10:00–21:00", "09:00–20:00", "08:00–22:00", "06:00–23:00", "Круглосуточно", "10:00–20:00", "08:00–21:00", "09:00–22:00"][niche],
    initials: name.split(" ").slice(0, 2).map(word => word[0]).join("").toUpperCase()
  }
}
const companies = [
  business("lagunov", "Студия Павла Лагунова", 1, "Красная ул., 176", 0, 0, 98, 40, "Нет онлайн-записи, цены только в соцсетях"),
  business("lab23", "Detailing Lab 23", 1, "Уральская ул., 114", 7, 1, 96, 46, "Нет калькулятора, фото грузятся 6,4 с, нет записи"),
  business("zerno", "Кофейня Зерно", 0, "Пятницкая ул., 31", 2, 2, 93, 28, "Меню только в PDF, нет предзаказа"),
  business("cyberarena", "CyberArena Pro", 3, "ул. Баумана, 58", 4, 0, 91, 52, "Бронь по телефону, нет схемы зала"),
  business("garage24", "СТО Гараж 24", 4, "ул. Щорса, 7", 1, 0, 89, 39, "Нет прайса, запись только по телефону"),
  business("belaya", "ДентСтудио Белая", 2, "Литейный пр., 42", 6, 1, 88, 65, "Нет расписания, не указаны цены, нет фото врачей"),
  business("forma", "Форма Фитнес", 0, "ул. Вавилова, 64", 3, 2, 85, 58, "Нет расписания групп, нет пробного визита"),
  business("akademiya", "Учебный центр Код+", 2, "Каменноостровский пр., 27", 5, 1, 84, 48, "Нет программы курса, нет формы заявки"),
  business("kofe", "Обжарка и Тост", 1, "Северная ул., 324", 2, 0, 82, 26, "Нет меню на сайте, не указаны часы работы"),
  business("avtolux", "АвтоЛюкс Сервис", 0, "Варшавское ш., 95", 1, 1, 79, 45, "Старый шаблон, не работает форма звонка"),
  business("barber", "Барбершоп Цех", 3, "ул. Пушкина, 19", 0, 1, 77, 35, "Нет выбора мастера, неудобно на телефоне"),
  business("arena5", "Арена 5 Киберклуб", 4, "пр. Ленина, 52", 4, 2, 75, 49, "Тарифы устарели, нет брони на ночь"),
  business("shine", "Shine Studio", 2, "ул. Рубинштейна, 14", 7, 2, 74, 54, "Нет примеров до и после, медленная галерея"),
  business("ulybka", "Клиника Улыбка+", 1, "ул. 40-летия Победы, 60", 6, 3, 71, 62, "Сложная навигация, нет записи в один клик"),
  business("speak", "Школа SpeakLab", 0, "Мясницкая ул., 22", 5, 3, 68, 42, "Нет теста уровня, слабая мобильная версия"),
  business("iron", "Iron Club", 4, "ул. Малышева, 71", 3, 3, 66, 51, "Абонементы не на первом экране"),
  business("mayak", "Ателье волос Маяк", 3, "ул. Чистопольская, 36", 0, 2, 62, 33, "Нет фото работ, устаревшие цены"),
  business("turbomotors", "ТурбоМоторс", 1, "Ростовское ш., 12", 1, 3, 60, 44, "Не виден телефон, нет расчёта ТО")
].map((c, i) => ({ ...c, phone: "+7 (900) 000-23-" + (10 + i) }))

type Company = typeof companies[number]
const stages = { saved: "В базе", working: "В работе", demo_sent: "Демо отправлено", meeting: "Ждёт встречу" }
type Stage = keyof typeof stages
type CRM = Partial<Record<string, Stage>>
const key = "xorus-radar-crm-v1"
function loadCRM(): CRM {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null")
    if (data && typeof data === "object") return Object.fromEntries(companies
      .filter(c => Object.hasOwn(stages, data[c.slug])).map(c => [c.slug, data[c.slug]]))
  } catch { /* Storage may be unavailable. */ }
  return { lagunov: "working", lab23: "demo_sent", zerno: "meeting" }
}

function Choices({ items, value, change, label }: {
  items: string[], value: number, change: (index: number) => void, label: string
}) {
  return <div className="xr-row" role="group" aria-label={label}><SilverBubble />{items.map((item, i) =>
    <button key={item} aria-pressed={i === value} onClick={() => change(i)}>{item}</button>)}</div>
}

function Badges({ c }: { c: Company }) {
  const filled = Math.max(1, Math.min(5, Math.ceil((c.score - 50) / 10)))
  return <div className="xr-row xr-badges">
    <span className="xr-tag">{c.status}</span>
    <span className="xr-tag xr-push" title={c.audit}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>
      </svg>
      {c.issues.length}
    </span>
    <span className="xr-score-wrap" title={"Индекс перспективности: " + c.score + " из 100"}>
      <span className="xr-meter" aria-hidden="true">
        {[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= filled ? "on" : undefined}/>)}
      </span>
      <strong className="xr-tag xr-score">↗ +{c.score}</strong>
    </span>
  </div>
}

const digits = (s: string) => s.replace(/\D/g, "")
export function RadarView() {
  const [crm, setCRM] = useState(loadCRM)
  const [mine, setMine] = useState(false)
  const [locations, setLocations] = useState(["Все города", ...cities])
  const [city, setCity] = useState(0)
  const [extra, setExtra] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState(0)
  const [current, setCurrent] = useState<Company>()
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(crm)) }
    catch { toast("База доступна только до перезагрузки") }
  }, [crm])
  function update(c: Company, stage?: Stage) {
    const next = { ...crm }
    if (stage) next[c.slug] = stage
    else delete next[c.slug]
    setCRM(next)
  }
  const saved = companies.filter(c => crm[c.slug])
  const total = saved.reduce((sum, c) => sum + c.value, 0)
  const count = (stage: Stage) => saved.filter(c => crm[c.slug] === stage).length
  const funnelTotal = Math.max(saved.length, 1)
  const funnelParts = [
    { label: "В базе", value: count("saved"), tone: "s1" },
    { label: "В работе", value: count("working"), tone: "s2" },
    { label: "Демо отправлено", value: count("demo_sent"), tone: "s3" },
    { label: "Ждут встречу", value: count("meeting"), tone: "s4" }
  ]
  const q = query.trim().toLowerCase()
  const visible = (mine ? saved : companies).filter(c =>
    (!city || c.city === locations[city]) && (!selected.length || selected.includes(c.niche)) &&
    (!sort || c.site === sort - 1) && ((c.name + " " + c.address).toLowerCase().includes(q) ||
    (/^[+()\d\s-]+$/.test(q) && digits(q) && digits(c.phone).includes(digits(q)))))
    .sort((a, b) => b.score - a.score)
  return <section className="xr-root">
    <div className="xr-head">
      <h2>Сводка</h2>
      <span className="xr-live" aria-label="Радар активен">
        <span className="xr-live-dot" aria-hidden="true"/>
        РАДАР АКТИВЕН
      </span>
    </div>
    <div className="xr-summary-box">
      <div className="xr-summary">
        {[saved.length, count("working"), count("demo_sent"), count("meeting"), rub(total)].map((v, i) =>
          <div key={i}><span>{["В базе", "В работе", "Демо отправлено", "Ждут встречу", "Потенциал"][i]}</span>
            <strong>{v}</strong>{i === 4 && <small>Ср. чек {rub(total / (saved.length || 1))} · Заработано 0 ₽</small>}</div>)}
      </div>
      <div className="xr-funnel" aria-label="Прогресс воронки">
        <div className="xr-funnel-meta">
          {funnelParts.map(p => <span key={p.label}><i className={"xr-fseg " + p.tone}/>{p.label} <b>{p.value}</b></span>)}
        </div>
        <div className="xr-funnel-bar">
          {saved.length > 0 ? funnelParts.filter(p => p.value > 0).map(p =>
            <span key={p.label} className={"xr-fseg " + p.tone} style={{ width: (p.value / funnelTotal * 100) + "%" }} title={p.label + ": " + p.value}/>
          ) : <span className="xr-fseg s0" style={{ width: "100%" }}/>}
        </div>
      </div>
    </div>
    <div className="xr-segment"><SilverBubble />
      <button aria-pressed={!mine} onClick={() => setMine(false)}>Все компании ({companies.length})</button>
      <button aria-pressed={mine} onClick={() => setMine(true)}>Моя база ({saved.length})</button>
    </div>
    <div className="xr-row">
      <Choices items={locations} label="Город" value={city} change={setCity}/>
      <form className="xr-add" onSubmit={e => {
        e.preventDefault()
        const name = extra.trim()
        if (!name) return
        const index = locations.findIndex(l => l.toLowerCase() === name.toLowerCase())
        if (index < 0) setLocations([...locations, name])
        setCity(index < 0 ? locations.length : index)
        setExtra("")
      }}>
        <input placeholder="Добавить город..." aria-label="Новый город" value={extra} onChange={e => setExtra(e.target.value)}/>
        <button aria-label="Добавить город">+</button>
      </form>
    </div>
    <div className="xr-row">{niches.map(n => {
      const active = selected.includes(n)
      return <button key={n} aria-pressed={active} onClick={() => setSelected(active ? selected.filter(x => x !== n) : [...selected, n])}>{active && "✓ "}{n}</button>
    })}{!!selected.length && <button onClick={() => setSelected([])}>Сбросить</button>}</div>
    <div className="xr-row">
      <input type="search" aria-label="Поиск компаний" placeholder="Поиск по названию, адресу или телефону..." value={query} onChange={e => setQuery(e.target.value)}/>
      <Choices label="Приоритет" items={["Сначала перспективные", "Без сайта", "На шаблоне Tilda"]} value={sort} change={setSort}/>
    </div>
    <CardGrid className="xr-grid">{visible.map(c =>
      <article className="xr-card" key={c.slug} onClick={() => setCurrent(c)}>
        <Badges c={c}/>
        <div><h3>{c.name}</h3><p>{c.address}</p></div>
        <div className="xr-row xr-meta-line"><span>{c.niche}</span><strong className="xr-push">≈ {rub(c.value)}</strong></div>
        <div className="xr-issues" aria-label="Найденные проблемы сайта">
          {c.issues.map(issue => <span key={issue} className="xr-issue-chip">{issue}</span>)}
        </div>
        <footer><button className="xr-main" aria-label={"Открыть профиль " + c.name}>Открыть профиль →</button>
          <button className="xr-save-btn" aria-pressed={!!crm[c.slug]} onClick={e => { e.stopPropagation(); update(c, crm[c.slug] ? undefined : "saved") }}>
            {crm[c.slug] ? "✓ В базе" : "Сохранить"}
          </button></footer>
      </article>)}</CardGrid>
    {!visible.length && <p>Нет компаний по этим условиям. Попробуй другой город или измени фильтры.</p>}
    {current && <Profile c={current} stage={crm[current.slug]} save={s => update(current, s)} close={() => setCurrent(undefined)}/>}
  </section>
}

const backgrounds = ["#ffffff", "#fafafa", "#f4f4f5"]
const themes = ["Белый", "Фарфор", "Серебро"].map((n, i) => n + " (" + backgrounds[i] + ")")
const accents = ["Монохром", "Титан", "Сталь", "Пепел"]
const formats = ["Сайт-демо", "КП", "Презентация"]
const steps = ["Данные", "Демо", "Проверка", "Готово"]

function Profile({ c, stage, save, close }: { c: Company, stage?: Stage, save: (stage: Stage) => void, close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [notice, setNotice] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [demo, setDemo] = useState(false)
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop")
  const [tone, setTone] = useState(0)
  const [address, setAddress] = useState(0)
  const [draft, setDraft] = useState<string>()
  const [step, setStep] = useState(0)
  const [approved, setApproved] = useState(true)
  const [bg, setBg] = useState(0)
  const [accent, setAccent] = useState(0)
  const [format, setFormat] = useState(0)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => { dialog.current?.scrollTo(0, 0) }, [demo, step])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(""), 2200)
    return () => clearTimeout(id)
  }, [notice])
  const copyTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copyTimer.current), [])
  function notify(message: string) { setNotice(message); toast(message) }
  async function copy(id: string, value: string, message: string) {
    window.clearTimeout(copyTimer.current)
    try { await navigator.clipboard.writeText(value) }
    catch {
      setCopiedId(null)
      notify("Нет доступа к буферу обмена")
      return
    }
    copyTimer.current = window.setTimeout(() => setCopiedId(null), 1800)
    setCopiedId(id)
    notify(message)
  }
  function mark(s: Stage) { save(s); notify(c.name + " · " + stages[s]) }
  const greeting = ["Здравствуйте!", "Добрый день!", "Привет!"][address]
  const pitch = [
    "Предлагаю показать, как упростить путь от первого визита до заявки.",
    "Есть идея, как помочь гостям быстрее выбрать услугу. Показать пример?",
    "Показать решение?"
  ][tone]
  const message = greeting + "\n\nПишу по поводу «" + c.name + "» (" + c.city + "). " + c.audit + ".\n" + pitch +
    "\nМогу бесплатно подготовить персональное демо в Safe-View без обязательств."
  const handle = c.slug + "_demo"
  const email = "info@" + c.slug + ".example"
  const contacts = [
    ["Позвонить", c.phone, "tel:+" + digits(c.phone)],
    ["Telegram", "@" + handle, "https://t.me/" + handle],
    ["VK", "vk.com/" + handle, "https://vk.com/" + handle],
    ["Instagram", "Не найден"],
    ["WhatsApp", "Доступен", "https://wa.me/" + digits(c.phone)],
    ["Email", email, "mailto:" + email],
    ["Текущий сайт", c.site ? c.slug + ".example" : "Отсутствует"]
  ]
  const prompt = ["Создай персональное демо на русском языке.", formats[format], c.name, c.address, c.niche,
    "Устрани проблемы — " + c.audit, "Фон — " + themes[bg], "Акцент — " + accents[accent],
    ...c.services.map(s => s.service + " · " + rub(s.price)), "Скрой контакты, формы и оплату. Для отзывов, команды и карты оставь заглушки."].join("\n")
  const url = "https://xorus.app/demo/" + c.slug
  const services = <div className="xr-pairs">{c.services.map(s => <div key={s.service}>{s.service}<strong>{rub(s.price)}</strong></div>)}</div>
  return <dialog ref={dialog} className="xr-dialog" aria-label={c.name} onCancel={close} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="xr-stack">
      <header className="xr-row"><h2>{c.name}</h2><button className="xr-push" aria-label="Закрыть" onClick={close}>×</button></header>
      <p>{c.address}</p><Badges c={c}/>
      <div className="xr-row"><SilverBubble />{(Object.keys(stages) as Stage[]).map(s =>
        <button key={s} aria-pressed={stage === s} onClick={() => mark(s)}>{stages[s]}</button>)}</div>
      <div className="xr-segment"><SilverBubble />
        <button aria-pressed={!demo} onClick={() => setDemo(false)}>Профиль и сообщение</button>
        <button aria-pressed={demo} onClick={() => setDemo(true)}>Собрать демо (4 шага)</button>
      </div>
      {!demo ? <>
        <small>Демонстрационные контакты</small>
        <div className="xr-pairs">{contacts.map(([label, text, href]) =>
          <div key={label}><small>{label}</small>{href ? <a href={href} target="_blank" rel="noreferrer">{text}</a> : text}</div>)}
          <button className={"xr-main" + (copiedId === "phone" ? " xr-copied" : "")} onClick={() => copy("phone", c.phone, "Номер скопирован")}>
            {copiedId === "phone" ? "Скопировано ✓" : "Скопировать номер"}
          </button>
        </div>
        <h3>Сообщение</h3>
        <Choices label="Тон" items={["Деловой", "Дружелюбный", "Коротко"]} value={tone} change={i => { setTone(i); setDraft(undefined) }}/>
        <Choices label="Обращение" items={["Официально", "Нейтрально", "Просто"]} value={address} change={i => { setAddress(i); setDraft(undefined) }}/>
        <textarea aria-label="Сообщение" rows={8} value={draft ?? message} onChange={e => setDraft(e.target.value)}/>
        <footer>
          <button className={copiedId === "msg" ? "xr-copied" : undefined} onClick={() => copy("msg", draft ?? message, "Текст скопирован")}>
            {copiedId === "msg" ? "Скопировано ✓" : "Скопировать текст"}
          </button>
          <button className="xr-main" onClick={() => setDemo(true)}>Перейти к сборке демо →</button>
        </footer>
      </> : <>
        <div className="xr-row"><SilverBubble />{steps.map((s, i) => <button key={s} disabled={!approved && i !== 0} aria-pressed={step === i} onClick={() => setStep(i)}>({i + 1}) {s}</button>)}</div>
        {step === 0 ? <>
          <section className="xr-card">
            <h3><span className="xr-logo">{c.initials}</span> {c.name}</h3>
            <p>{c.address} · {c.phone} · {c.hours}</p>
            {services}
            <strong>Что исправить</strong>
            <ul>{c.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
          </section>
          <label className="xr-check"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)}/>Подтверждаю, что материалы компании используются только для персонального демо-превью</label>
          <button className="xr-main" disabled={!approved} onClick={() => setStep(1)}>Далее: настройка демо →</button>
        </> : step === 1 ? <>
          <strong>Фон</strong><Choices label="Фон" items={themes} value={bg} change={setBg}/>
          <strong>Акцент</strong><Choices label="Акцент" items={accents} value={accent} change={setAccent}/>
          <strong>Формат</strong><Choices label="Формат" items={formats} value={format} change={setFormat}/>
          <details><summary>Или через свою нейросеть — готовый промпт</summary>
            <textarea readOnly aria-label="Промпт" rows={10} value={prompt}/>
            <button className={copiedId === "prompt" ? "xr-copied" : undefined} onClick={() => copy("prompt", prompt, "Промпт скопирован")}>
              {copiedId === "prompt" ? "Скопировано ✓" : "Скопировать промпт"}
            </button>
          </details>
          <button className="xr-main" onClick={() => setStep(2)}>Сгенерировать Safe-View превью →</button>
        </> : <>
          <section className="xr-frame">
            <div className="xr-row xr-frame-bar">
              <span className="xr-frame-url">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></svg>
                <span>safe-view.xorus.demo/{c.slug}</span>
              </span>
              <div className="xr-device-switch xr-push" role="group" aria-label="Формат превью"><SilverBubble />
                <button type="button" aria-pressed={previewMode === "desktop"} onClick={() => setPreviewMode("desktop")}>Desktop</button>
                <button type="button" aria-pressed={previewMode === "mobile"} onClick={() => setPreviewMode("mobile")}>Mobile</button>
              </div>
              <strong className="xr-tag">SAFE-VIEW</strong>
            </div>
            <div className={"xr-preview-stage" + (previewMode === "mobile" ? " is-mobile" : "")}>
              <div className="xr-preview xr-preview-device" style={{ background: backgrounds[bg] }}>
                {previewMode === "mobile" && <div className="xr-phone-island" aria-hidden="true"/>}
                <div className="xr-row"><b className="xr-logo">{c.initials}</b><strong>{c.name}</strong><i/><i/><button disabled>Запись</button></div>
                <div className="xr-hero">
                  <small>{formats[format]} · {c.niche}</small>
                  <h3>{c.name} — {c.headline} в {c.place}</h3>
                  <p>Выбери услугу и удобное время для визита.</p>
                  <button style={{ background: ["#0a0a0c","#29292b","#444448","#52525b"][accent], color: backgrounds[bg] }}
                    onClick={() => notify("Запись отключена в Safe-View")}>Записаться онлайн</button>
                  <div className="xr-row"><span className="xr-tag">{c.address}</span><span className="xr-tag">{c.hours}</span></div>
                </div>
                <h4>{["Услуги", "Стоимость услуг", "Наши направления"][format]}</h4>{services}
                {["Отзывы клиентов", "Команда и фото работ", "Карта проезда"].map(title =>
                  <div key={title} className="xr-placeholder"><strong>{title}</strong><i/><i/></div>)}
              </div>
            </div>
            <div className="xr-strip">Safe-View демо • контакты, формы и оплата скрыты</div>
          </section>
          {step === 2 ? <button className="xr-main" onClick={() => setStep(3)}>Подтвердить и подготовить ссылку →</button> : <>
            <input aria-label="Ссылка на демо" readOnly value={url}/>
            <small>Пример ссылки. Демо доступно только в этом окне.</small>
            <button className={copiedId === "url" ? "xr-copied" : undefined} onClick={() => copy("url", url, "Ссылка скопирована")}>
              {copiedId === "url" ? "Скопировано ✓" : "Скопировать ссылку на демо"}
            </button>
            <button className="xr-main" onClick={() => mark("demo_sent")}>Отметить «Демо отправлено»</button>
          </>}
        </>}
      </>}
      {notice && <output>{notice}</output>}
    </div>
  </dialog>
}
