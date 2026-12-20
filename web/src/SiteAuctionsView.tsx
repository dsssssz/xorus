import { CardGrid } from "./motion";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { ApiError, call } from "./api"
import { dateTime, Icon, plural, rub } from "./ui"
import { SitesDialog } from "./SitesDialog"
import { auctionHours, auctionMaximum, auctionMinimum, type AuctionList, type AuctionLot } from "../../shared/site-auctions"
import "./site-auctions.css"

const titles = { site: "Сайт", startup: "Стартап" }
const showError = (error: unknown) => error instanceof ApiError ? error.message : "Не удалось выполнить действие"

function LotStatus({ lot }: { lot: AuctionLot }) {
  if (lot.state === "cancelled") return <span>Снят с торгов</span>
  if (lot.state === "finished") return <span>{lot.bids ? (lot.leading ? "Твоя ставка победила" : "Торги завершены") : "Завершён без ставок"}</span>
  return <span>{lot.leading ? "Твоя ставка лидирует" : lot.myBid ? "Твою ставку перебили" : "Идут торги"}</span>
}

function LotPrice({ lot }: { lot: AuctionLot }) {
  return <div className="auction-price"><small>{lot.current === null ? "Стартовая цена" : lot.state === "finished" ? "Итоговая ставка" : "Текущая ставка"}</small>
    <strong>{rub(lot.current ?? lot.start)}</strong></div>
}

function NewLot({ close, created }: { close: () => void, created: (lot: AuctionLot) => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError("")
    try {
      const result = await call<{lot: AuctionLot}>("/site-auctions", {
        kind: form.get("kind"), title: form.get("title"), description: form.get("description"),
        included: form.get("included"), start: Number(form.get("start")), step: Number(form.get("step")), hours: Number(form.get("hours")),
      })
      created(result.lot)
    } catch (error) { setError(showError(error)) }
    finally { setPending(false) }
  }
  return <SitesDialog title="Создать лот" close={() => { if (!pending) close() }}>
    <div className="sh-details auction-form">
      <p>Укажи состав проекта. Доступы, контакты и личные данные сюда добавлять нельзя.</p>
      <form onSubmit={submit}>
        <label>Тип проекта<select name="kind"><option value="site">Готовый сайт</option><option value="startup">Стартап</option></select></label>
        <label>Название<input name="title" minLength={5} maxLength={80} required placeholder="Как называется проект"/></label>
        <label>Что уже работает<textarea name="description" rows={3} minLength={20} maxLength={800} required placeholder="Для кого проект и что он умеет"/></label>
        <label>Что получит победитель<textarea name="included" rows={2} minLength={5} maxLength={280} required placeholder="Например, домен и исходный код"/></label>
        <div className="auction-form-row">
          <label>Старт, ₽<input name="start" type="number" min={auctionMinimum} max={auctionMaximum} required/></label>
          <label>Шаг, ₽<input name="step" type="number" min={100} max={1_000_000} defaultValue={500} required/></label>
        </div>
        <label>Длительность<select name="hours" defaultValue="24">
          {auctionHours.map((h, i) => <option key={h} value={h}>{["1 час", "1 день", "3 дня", "7 дней"][i]}</option>)}
        </select></label>
        {error && <p role="alert" className="auction-error">{error}</p>}
        <button className="sh-primary" disabled={pending}>{pending ? "Публикуем…" : "Опубликовать лот"}</button>
      </form>
    </div>
  </SitesDialog>
}

function LotDetails({ lot, meId, canTrade, canModerate, close, refresh, changed, onSignIn }: {
  lot: AuctionLot, meId?: number, canTrade: boolean, canModerate: boolean, close: () => void,
  refresh: () => void, changed: (lot: AuctionLot) => void, onSignIn: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [confirm, setConfirm] = useState(false)
  const open = lot.state === "open" && lot.next !== null
  const canCancel = lot.state !== "cancelled" && (canModerate || canTrade && lot.own && lot.state === "open" && !lot.bids)
  async function act(action: "bid" | "cancel", body: object) {
    if (pending) return
    setPending(true)
    setError("")
    try {
      const result = await call<{lot: AuctionLot}>("/site-auctions/" + lot.id + "/" + action, body)
      changed(result.lot)
      setConfirm(false)
    } catch (error) {
      setError(showError(error))
      refresh()
    } finally { setPending(false) }
  }
  function bid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = new FormData(event.currentTarget).get("amount")
    void act("bid", { amount: Number(amount), expected: lot.current })
  }
  return <SitesDialog title={titles[lot.kind]} close={() => { if (!pending) close() }}>
    <div className="sh-details auction-form">
      <div className="auction-status"><LotStatus lot={lot}/></div>
      <h2>{lot.title}</h2><p className="auction-text">{lot.description}</p>
      <h3>Что входит</h3><p className="auction-text">{lot.included}</p>
      <dl className="auction-facts">
        <div><dt>Завершение</dt><dd>{dateTime(lot.endsAt)} МСК</dd></div>
        <div><dt>Минимальный шаг</dt><dd>{rub(lot.step)}</dd></div>
        <div><dt>Всего ставок</dt><dd>{lot.bids}</dd></div>
      </dl>
      <LotPrice lot={lot}/>
      {lot.myBid !== null && <small>Твоя ставка · {rub(lot.myBid)}</small>}
      {lot.state === "finished" && <p>Результат тестовый. Сайт и деньги не передаются.</p>}
      {open && canTrade && !lot.own && !lot.leading && <form key={lot.next} onSubmit={bid}>
        <label>Твоя ставка, ₽<input name="amount" type="number" min={lot.next!} max={auctionMaximum} defaultValue={lot.next!} required/></label>
        <small>Пробная ставка. Деньги не списываются.</small>
        <button className="sh-primary" disabled={pending}>{pending ? "Отправляем…" : "Сделать ставку"}</button>
      </form>}
      {open && !meId && <button className="sh-primary" onClick={() => {close(); onSignIn()}}>Войти, чтобы сделать ставку</button>}
      {canCancel && (confirm
        ? <div className="auction-cancel"><p>Снять лот с торгов?</p><button disabled={pending} onClick={() => void act("cancel", {})}>Да, снять лот</button>
          <button disabled={pending} onClick={() => setConfirm(false)}>Оставить</button></div>
        : <button className="auction-link" onClick={() => setConfirm(true)}>Снять с торгов</button>)}
      {error && <p role="alert" className="auction-error">{error}</p>}
    </div>
  </SitesDialog>
}

export function SiteAuctionsView({ meId, onSignIn }: { meId?: number, onSignIn: () => void }) {
  const [data, setData] = useState<AuctionList>()
  const [mine, setMine] = useState(false)
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState("")
  const [error, setError] = useState("")
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<AuctionLot>()
  const request = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++request.current
    try {
      const next = await call<AuctionList>(meId ? "/site-auctions" + (mine ? "?mine=1" : "") : "/public/site-auctions")
      if (current !== request.current) return
      setData(next)
      setSelected(previous => previous
        ? next.lots.find(lot => lot.id === previous.id) ?? (previous.state === "cancelled" ? previous : undefined)
        : undefined)
      setError("")
    } catch (error) { if (current === request.current) setError(showError(error)) }
  }, [meId, mine])
  useEffect(() => {
    setData(undefined)
    void refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh()
    }, 12000)
    return () => { window.clearInterval(timer); request.current++ }
  }, [refresh])

  function changed(lot: AuctionLot) {
    setSelected(lot)
    void refresh()
  }
  const normalized = query.trim().toLowerCase()
  const lots = data?.lots.filter(lot => (!kind || lot.kind === kind) && lot.title.toLowerCase().includes(normalized))
  return <div className="auction-view">
    <div className="auction-head">
      <div><h2>Сайты и стартапы с торгов</h2><p>Побеждает самая высокая ставка к закрытию. Пробные торги без оплаты.</p></div>
      {data?.canTrade && <button className="sh-primary" onClick={() => setCreating(true)}><Icon n="plus" s={17}/>Создать лот</button>}
      {!meId && <button className="auction-link" onClick={onSignIn}>Войти для участия</button>}
    </div>
    <div className="auction-tools">
      <label className="sh-search"><Icon n="search" s={17}/><input aria-label="Поиск лотов" value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти проект" type="search"/></label>
      <select aria-label="Тип проекта" value={kind} onChange={event => setKind(event.target.value)}>
        <option value="">Все проекты</option><option value="site">Сайты</option><option value="startup">Стартапы</option>
      </select>
      {!!meId && <button className="auction-mine" aria-pressed={mine} onClick={() => setMine(!mine)}>Мои торги</button>}
    </div>
    {error && <p className="auction-error" role="alert">{error} <button className="auction-link" onClick={() => void refresh()}>Повторить</button></p>}
    {!data && !error && <p role="status">Загружаем лоты…</p>}
    {data && !lots?.length && <div className="auction-empty">
      <Icon n="search" s={24}/><h3>{query || kind ? "Подходящих лотов нет" : mine ? "У тебя пока нет лотов и ставок" : "Аукционов пока нет"}</h3>
      {(query || kind) && <button className="auction-link" onClick={() => {setQuery(""); setKind("")}}>Сбросить фильтры</button>}
      {!query && !kind && !mine && data.canTrade && <button className="sh-primary" onClick={() => setCreating(true)}>Создать первый лот</button>}
    </div>}
    <CardGrid className="sh-grid">
      {lots?.map(lot => <article key={lot.id} className="sh-card auction-card">
        <div className="auction-card-top"><span>{titles[lot.kind]}</span><LotStatus lot={lot}/></div>
        <div className="sh-copy">
          <h3>{lot.title}</h3>
          <p>{lot.description}</p>
          <dl className="auction-facts">
            <div><dt>Завершение</dt><dd>{dateTime(lot.endsAt)} МСК</dd></div>
            <div><dt>Торги</dt><dd>{lot.bids} {plural(lot.bids, "ставка", "ставки", "ставок")}</dd></div>
          </dl>
          <footer><LotPrice lot={lot}/><button className="sh-primary" onClick={() => setSelected(lot)}>Открыть лот</button></footer>
        </div>
      </article>)}
    </CardGrid>
    {creating && <NewLot close={() => setCreating(false)} created={lot => {setCreating(false); changed(lot)}}/>}
    {selected && <LotDetails key={selected.id} lot={selected} meId={meId} canTrade={!!data?.canTrade} canModerate={!!data?.canModerate}
      close={() => setSelected(undefined)} refresh={refresh} changed={changed} onSignIn={onSignIn}/>}
  </div>
}
