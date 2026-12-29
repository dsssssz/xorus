import { OperationPill, type OperationPhase } from "./OperationPill";
import {PreviewStudio} from "./PreviewStudio";
import { useCompactLayout } from "./useCompactLayout";
import { LoadError } from "./LoadError";
import { SilverBubble } from "./SilverBubble";
import { CardGrid } from "./motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { call, previewUrl, ApiError } from "./api";
import { Icon, toast } from "./ui";
import "./radar-sites.css";
import "./stage5.css";

const DEFAULT_CITIES = ["Москва", "Краснодар", "Санкт-Петербург", "Казань", "Екатеринбург"];
const NICHES = [
  "Салоны красоты",
  "Автосервисы",
  "Кофейни и кафе",
  "Фитнес-клубы",
  "Компьютерные клубы",
  "Учебные центры",
  "Стоматологии",
  "Детейлинг",
  "Другое",
];
const SITE_STATUSES = ["Нет сайта", "Шаблон • Tilda", "Устаревший сайт", "Свой сайт"];
const STAGES = {
  saved: "В базе",
  working: "В работе",
  demo_sent: "Превью отправлено",
  meeting: "Ждут встречи",
  closed: "Закрыто",
} as const;
type Stage = keyof typeof STAGES;

interface RadarPreview {
  id: number;
  token: string;
  theme: string;
  accent: string;
  format: string;
  headline: string;
  expiresAt: number;
  revokedAt: number | null;
  active: boolean;
  views: number;
  lastViewedAt: number | null;
  createdAt: number;
}

interface RadarCompany {
  id: number;
  name: string;
  city: string;
  address: string;
  niche: string;
  siteStatus: string;
  websiteUrl: string;
  phone: string;
  contactName: string;
  stage: Stage;
  issues: string[];
  notes: string;
  hours: string;
  services: { service: string; price: number }[];
  previews: RadarPreview[];
  createdAt: number;
  updatedAt: number;
}

function fmtDate(ts: number) {
  try {
    return new Date(ts).toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function RadarView({ me }: { me?: any }) {
  const [companies, setCompanies] = useState<RadarCompany[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | Stage>("all");
  const [cityFilter, setCityFilter] = useState("Все города");
  const [nicheFilter, setNicheFilter] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const compact = useCompactLayout();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = [siteFilter, nicheFilter, cityFilter !== "Все города"].filter(Boolean).length;
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [currentId, setCurrentId] = useState<number | null>(null);

  const [next,setNext]=useState<string|null>(null);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [cities,setCities]=useState<string[]>([]);
  const [studio,setStudio]=useState(false);
  const [project,setProject]=useState<RadarCompany|null>(null);
  const request=useRef(0);
  const owner=me?.user?.id;
  const load=useCallback(async(cursor?:string)=>{
    if(!owner)return;
    const seq=++request.current;
    setLoading(true);setErr("");
    try{
      const params=new URLSearchParams({stage:stageFilter==="all"?"":stageFilter,city:cityFilter==="Все города"?"":cityFilter,
        q:query,niche:nicheFilter,siteStatus:siteFilter,cursor:cursor||""});
      const result=await call("/radar/companies?"+params);
      if(seq!==request.current)return;
      setCompanies(old=>cursor?[...old,...result.companies]:result.companies);
      setCounts(result.counts||{});setCities(result.cities||[]);setNext(result.next);
      setStudio(!!result.studio);
    }catch(e){if(seq===request.current)setErr(e instanceof ApiError?e.message:"Не удалось загрузить базу компаний")}
    finally{if(seq===request.current)setLoading(false)}
  },[owner,cityFilter,nicheFilter,query,siteFilter,stageFilter]);
  useEffect(()=>{
    setLoading(!!owner);
    const timer=setTimeout(()=>void load(),150);
    return ()=>{clearTimeout(timer);request.current++}
  },[load]);
  const total=Object.values(counts).reduce((a,b)=>a+b,0);

  if (!me) {
    return (
      <section className="xr-root" aria-label="Радар">
        <div className="s5-head">
          <div>
            <h1>Радар</h1>
            <p className="s5-sub">
              Твоя база компаний и ссылки на превью для клиентов.
            </p>
          </div>
        </div>
        <div className="xr-steps"><ol><li>Добавь компанию</li><li>Собери превью</li><li>Создай ссылку для клиента</li></ol>
          <button className="s5-btn-pos" onClick={()=>window.dispatchEvent(new CustomEvent("xorus-auth",
            {detail:{kind:"generic",route:"/radar"}}))}>Войти в Радар</button>
        </div>
      </section>
    );
  }

  const allCities=["Все города",...new Set([...DEFAULT_CITIES,...cities])];
  const visible=companies;
  const stageCounts: { id: "all" | Stage; label: string; count: number }[] = [
    { id: "all", label: "Все", count: total },
    { id: "saved", label: "В базе", count: counts.saved??0 },
    { id: "working", label: "В работе", count: counts.working??0 },
    { id: "demo_sent", label: "Превью отправлено", count: counts.demo_sent??0 },
    { id: "meeting", label: "Ждут встречи", count: counts.meeting??0 },
    { id: "closed", label: "Закрыто", count: counts.closed??0 },
  ];

  if(studio&&project)return <PreviewStudio owner={owner} company={project} close={()=>{setProject(null);void load()}}/>;
  const previewButton=(c:RadarCompany)=>studio?<button className="s5-btn-pos" type="button" aria-label={"Превью "+c.name} onClick={e=>{e.stopPropagation();setProject(c)}}>Превью</button>:null;
  const current = currentId ? companies.find((c) => c.id === currentId) || null : null;

  const stages = (
    <div className="xr-base-scroll">
      <div className="xr-row xr-base-stages" role="group" aria-label="Статус компании">
        {!compact && <SilverBubble />}
        {stageCounts.map(({ id, label, count }) => (
          <button
            key={id}
            type="button"
            aria-pressed={stageFilter === id}
            onClick={() => setStageFilter(id)}
          >
            {compact ? (id === "demo_sent" ? "Превью" : id === "meeting" ? "Встреча" : label) : <>{label} <span>{count}</span></>}
          </button>
        ))}
      </div>
    </div>
  );
  const siteControls = (
    <div className="xr-row" role="group" aria-label="Статус сайта">
      <SilverBubble />
      {["", "Нет сайта", "Шаблон • Tilda", "Устаревший сайт"].map((st) => (
        <button
          key={st || "any"}
          type="button"
          aria-pressed={siteFilter === st}
          onClick={() => setSiteFilter(st)}
        >
          {st || "Любой сайт"}
        </button>
      ))}
    </div>
  );
  const locationControls = (<>
    <div className="xr-filter-scroll">
      <div className="xr-row xr-city-controls" role="group" aria-label="Город">
        <SilverBubble />
        {allCities.map((city) => (
          <button
            key={city}
            type="button"
            aria-pressed={cityFilter === city}
            onClick={() => setCityFilter(city)}
          >
            {city}
          </button>
        ))}
      </div>
    </div>

    <div className="xr-filter-scroll">
      <div className="xr-row xr-niche-controls" role="group" aria-label="Ниша">
        {NICHES.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={nicheFilter === n}
            onClick={() => setNicheFilter(nicheFilter === n ? "" : n)}
          >
            {nicheFilter === n && "✓ "}
            {n}
          </button>
        ))}
        {nicheFilter && (
          <button type="button" onClick={() => setNicheFilter("")}>
            Сбросить
          </button>
        )}
      </div>
    </div>
  </>);

  return (
    <section className="xr-root" aria-label="Радар">
      <div className="s5-head">
        <div>
          <h1>Радар</h1>
          <p className="s5-sub">
            Твоя база компаний и ссылки на превью для клиентов.
          </p>
        </div>
        {!!total && <button type="button" className="s5-btn-pos" onClick={() => setAdding(true)}>
          {compact ? "+ Добавить" : "+ Добавить компанию"}
        </button>}
      </div>

      {!compact && stages}

      <div className="xr-row xr-search">
        <input
          type="search"
          aria-label="Поиск компаний"
          placeholder={compact ? "Поиск компаний" : "Поиск по названию, адресу, контакту или телефону..."}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {compact ? (
          <button type="button" className="xr-toggle" aria-expanded={filtersOpen}
            aria-label={filterCount ? "Фильтры, выбрано " + filterCount : "Фильтры"}
            onClick={() => setFiltersOpen(open => !open)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 7h4m5 0h9M3 17h9m5 0h4" /><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>
            </svg>
            {filterCount > 0 && <span>{filterCount}</span>}
          </button>
        ) : siteControls}
      </div>

      {compact ? filtersOpen && (
        <div className="xr-panel">
          {siteControls}
          {locationControls}
        </div>
      ) : locationControls}

      {compact && stages}
      {!!filterCount && <div className="xr-clear">
        {siteFilter&&<button onClick={()=>setSiteFilter("")}>{siteFilter} ×</button>}
        {nicheFilter&&<button onClick={()=>setNicheFilter("")}>{nicheFilter} ×</button>}
        {cityFilter!=="Все города"&&<button onClick={()=>setCityFilter("Все города")}>{cityFilter} ×</button>}
      </div>}

      {err ? <LoadError message={err} retry={()=>void load()} /> : loading && !companies.length ? (
        <div className="s5-empty">
          <p>Загрузка компаний…</p>
        </div>
      ) : !total ? (
        <div className="s5-empty">
          <h3>В базе нет компаний</h3>
          <p>

          </p>
          <button type="button" className="s5-btn-pos" onClick={() => setAdding(true)}>
            + Добавить компанию
          </button>
        </div>
      ) : !visible.length ? (
        <div className="s5-empty">
          <h3>По этим фильтрам компаний нет</h3>
          <p>В общей базе доступны все компании.</p>
          <button
            type="button"
            className="s5-btn-silver"
            onClick={() => {
              setStageFilter("all");
              setCityFilter("Все города");
              setNicheFilter("");
              setSiteFilter("");
              setQuery("");
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      ) : (
        <CardGrid className="xr-grid">
          {visible.map((c) => {
            const activePv = c.previews.find((p) => p.active);
            if (compact) return (
              <article className="xr-card xr-compact" key={c.id} onClick={() => setCurrentId(c.id)}>
                <div>
                  <h3>{c.name}</h3>
                  <span>{STAGES[c.stage] || c.stage}</span>
                </div>
                <p>{c.city}{c.address && ", " + c.address} · {c.niche}</p>
                <div>
                  <span>{c.siteStatus}</span>
                  {activePv ? <span>Превью · {activePv.views}</span> : c.issues[0] && <span>{c.issues[0]}</span>}
                  {previewButton(c)}
                  <button type="button" aria-label={"Открыть карточку " + c.name}>Открыть →</button>
                </div>
              </article>
            );
            return (
              <article className="xr-card" key={c.id} onClick={() => setCurrentId(c.id)}>
                <div className="xr-row xr-badges">
                  <strong className="xr-tag">{c.siteStatus}</strong>
                  {activePv && (
                    <span className="s5-pill-pv">
                      Превью активно · {activePv.views} просм.
                    </span>
                  )}
                </div>
                <div>
                  <h3>{c.name}</h3>
                  <p>{c.city}{c.address ? ", " + c.address : ""}</p>
                </div>
                <div className="xr-row xr-meta-line">
                  <span>{c.niche}</span>
                  <span className="xr-push">{STAGES[c.stage] || c.stage}</span>
                </div>
                {c.issues.length > 0 && (
                  <div className="xr-issues" aria-label="Отмеченные проблемы сайта">
                    {c.issues.map((issue) => (
                      <span key={issue} className="xr-issue-chip">{issue}</span>
                    ))}
                  </div>
                )}
                <footer>
                  {previewButton(c)}
                  <button
                    type="button"
                    className="s5-btn-silver"
                    style={{ flex: 1 }}
                    aria-label={"Открыть карточку " + c.name}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentId(c.id);
                    }}
                  >
                    Открыть карточку →
                  </button>
                </footer>
              </article>
            );
          })}
        </CardGrid>
      )}

      {next && <button className="s5-btn-silver" disabled={loading} onClick={()=>load(next)}>Ещё компании</button>}
      {adding && (
        <AddCompanyDialog
          close={() => setAdding(false)}
          onCreated={async (id) => {
            setAdding(false);
            setQuery("");setCityFilter("Все города");setSiteFilter("");setNicheFilter("");setStageFilter("all");
            await load();
            setCurrentId(id);
          }}
        />
      )}

      {current && (
        <CompanyDialog
          company={current}
          openStudio={studio?()=>{setCurrentId(null);setProject(current)}:undefined}
          close={() => setCurrentId(null)}
          onChanged={load}
          onDeleted={async () => {
            setCurrentId(null);
            await load();
          }}
        />
      )}
    </section>
  );
}

function AddCompanyDialog({ close, onCreated }: { close: () => void; onCreated: (id: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("Краснодар");
  const [address, setAddress] = useState("");
  const [niche, setNiche] = useState(NICHES[0]);
  const [siteStatus, setSiteStatus] = useState(SITE_STATUSES[0]);
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [hours, setHours] = useState("10:00–21:00");
  const [issues, setIssues] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFailure("");
    setBusy(true);
    try {
      const res = await call<{ ok: boolean; id: number }>("/radar/companies", {
        name,
        city,
        address,
        niche,
        siteStatus,
        contactName,
        phone,
        hours,
        issues,
        notes,
      });
      toast("Компания добавлена");
      onCreated(res.id);
    } catch (err) {
      setFailure(err instanceof ApiError ? err.message : "Не удалось сохранить компанию");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="xr-dialog"
      aria-label="Добавить компанию в Радар"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="xr-sheet">
        <header>
          <strong>Новая компания в базе</strong>
          <button type="button" aria-label="Закрыть" onClick={close}>
            <Icon n="x" s={20} />
          </button>
        </header>
        <form className="s5-form" onSubmit={submit}>
          <label className="s5-field">
            Название компании *
            <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} placeholder="Detailing Lab 23" />
          </label>
          <div className="s5-form-grid">
            <label className="s5-field">
              Город *
              <input value={city} onChange={(e) => setCity(e.target.value)} required minLength={2} maxLength={60} />
            </label>
            <label className="s5-field">
              Ниша *
              <select value={niche} onChange={(e) => setNiche(e.target.value)}>
                {NICHES.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="s5-form-grid">
            <label className="s5-field">
              Адрес
              <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={160} placeholder="Улица, дом" />
            </label>
            <label className="s5-field">
              Состояние сайта
              <select value={siteStatus} onChange={(e) => setSiteStatus(e.target.value)}>
                {SITE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="s5-form-grid">
            <label className="s5-field">
              Контактное лицо
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={80} placeholder="Имя (только в твоей базе)" />
            </label>
            <label className="s5-field">
              Телефон / контакт
              <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="+7 ..." />
            </label>
          </div>
          <div className="s5-form-grid">
            <label className="s5-field">
              Часы работы
              <input value={hours} onChange={(e) => setHours(e.target.value)} maxLength={60} placeholder="09:00–21:00" />
            </label>
            <label className="s5-field">
              Найденные проблемы сайта
              <input value={issues} onChange={(e) => setIssues(e.target.value)} placeholder="Нет записи, нет прайса" />
            </label>
          </div>
          <label className="s5-field">
            Внутренняя заметка
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Договорённости и бюджет" />
            <small>Заметки и контакты видны только тебе.</small>
          </label>
          {failure && <div className="err" role="alert" ref={el => { el?.nextElementSibling?.scrollIntoView({block:"nearest"}); }}>{failure}</div>}
          <div className="s5-pv-actions">
            <button type="submit" className="s5-btn-pos" disabled={busy}>
              {busy ? "Сохраняем..." : "Сохранить в базу"}
            </button>
            <button type="button" className="s5-btn-silver" onClick={close}>
              Отмена
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function CompanyDialog({
  openStudio,
  company,
  close,
  onChanged,
  onDeleted,
}: {
  company: RadarCompany;
  openStudio?:()=>void;
  close: () => void;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"card" | "preview">("card");
  const [stage, setStage] = useState<Stage>(company.stage);
  const [siteStatus, setSiteStatus] = useState(company.siteStatus);
  const [contactName, setContactName] = useState(company.contactName);
  const [phone, setPhone] = useState(company.phone);
  const [address, setAddress] = useState(company.address);
  const [hours, setHours] = useState(company.hours);
  const [issues, setIssues] = useState(company.issues.join(", "));
  const [notes, setNotes] = useState(company.notes);
  const [saving, setSaving] = useState(false);

  const [savePhase, setSavePhase] = useState<OperationPhase>("idle");
  const [previewPhase, setPreviewPhase] = useState<OperationPhase>("idle");
  const savingRequest = useRef(false);
  const previewRequest = useRef(false);

  // Preview creator state
  const [theme, setTheme] = useState("white");
  const [accent, setAccent] = useState("monochrome");
  const [format, setFormat] = useState("demo");
  const [headline, setHeadline] = useState("Обновлённый сайт для «" + company.name + "»");
  const [ttlHours, setTtlHours] = useState(72);
  const [creatingPv, setCreatingPv] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function saveCard(e?: React.FormEvent) {
    e?.preventDefault();
    if (saving || savingRequest.current) return;
    savingRequest.current = true;
    setSaving(true);
    setSavePhase("processing");
    try {
      const result = await call("/radar/companies/" + company.id, {
        stage,
        siteStatus,
        contactName,
        phone,
        address,
        hours,
        issues,
        notes,
      }, "PATCH");
      if (!result.ok || result.company?.id !== company.id) throw new Error("Сохранение не подтверждено");
      setSavePhase("success");
      await onChanged();
    } catch (err) {
      setSavePhase("error");
      toast(err instanceof ApiError ? err.message : "Не удалось сохранить изменения");
    } finally {
      savingRequest.current = false;
      setSaving(false);
    }
  }

  async function removeCompany() {
    if(!confirm("Удалить компанию вместе с проектом и фото? Все ссылки перестанут работать."))return;
    setSaving(true);
    try {
      await call("/radar/companies/" + company.id, undefined, "DELETE");
      toast("Компания удалена из базы");
      await onDeleted();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось удалить компанию");
      setSaving(false);
    }
  }

  async function createPreview() {
    if (previewRequest.current) return;
    previewRequest.current = true;
    setCreatingPv(true);
    setPreviewPhase("processing");
    try {
      const result = await call("/radar/companies/" + company.id + "/previews", {
        theme,
        accent,
        format,
        headline,
        ttlHours,
        revokePrevious: true,
      });
      if (!result.ok || !result.preview?.token) throw new Error("Создание ссылки не подтверждено");
      setPreviewPhase("success");
      await onChanged();
    } catch (err) {
      setPreviewPhase("error");
      toast(err instanceof ApiError ? err.message : "Не удалось создать ссылку");
    } finally {
      previewRequest.current = false;
      setCreatingPv(false);
    }
  }

  async function revokePreview(pvId: number) {
    try {
      await call("/radar/previews/" + pvId + "/revoke", {});
      toast("Ссылка отозвана");
      await onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Не удалось отозвать ссылку");
    }
  }

  async function copyLink(pvId: number, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(pvId);
      toast("Защищённая ссылка скопирована");
      setTimeout(() => setCopiedId((cur) => (cur === pvId ? null : cur)), 2000);
    } catch {
      toast("Не удалось скопировать — выдели ссылку вручную");
    }
  }

  const activePreviews = company.previews.filter((p) => p.active);

  return (
    <dialog
      ref={ref}
      className="xr-dialog"
      aria-label={company.name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="xr-sheet">
        <header>
          <strong>{company.name}</strong>
          <button type="button" aria-label="Закрыть" onClick={close}>
            <Icon n="x" s={20} />
          </button>
        </header>

        <div className="xr-segment" style={{ marginBottom: 14 }}>
          <SilverBubble />
          <button type="button" aria-pressed={tab === "card"} onClick={() => setTab("card")}>
            Карточка и заметки
          </button>
          {(!openStudio || activePreviews.length>0) && <button type="button" aria-pressed={tab === "preview"} onClick={()=>setTab("preview")}>
            {openStudio?"Старые ссылки":"Превью"} ({activePreviews.length})
          </button>}
          {openStudio && <button type="button" onClick={openStudio}>Студия превью</button>}
        </div>

        {tab === "card" ? (
          <form className="s5-form" onSubmit={saveCard}>
            <div className="s5-form-grid">
              <label className="s5-field">
                Статус работы
                <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                  {(Object.keys(STAGES) as Stage[]).map((st) => (
                    <option key={st} value={st}>{STAGES[st]}</option>
                  ))}
                </select>
              </label>
              <label className="s5-field">
                Состояние сайта
                <select value={siteStatus} onChange={(e) => setSiteStatus(e.target.value)}>
                  {SITE_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="s5-form-grid">
              <label className="s5-field">
                Контактное лицо
                <input value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={80} />
              </label>
              <label className="s5-field">
                Телефон / контакт
                <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
              </label>
            </div>
            <div className="s5-form-grid">
              <label className="s5-field">
                Адрес
                <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={160} />
              </label>
              <label className="s5-field">
                Часы работы
                <input value={hours} onChange={(e) => setHours(e.target.value)} maxLength={60} />
              </label>
            </div>
            <label className="s5-field">
              Проблемы сайта (через запятую)
              <input value={issues} onChange={(e) => setIssues(e.target.value)} />
            </label>
            <label className="s5-field">
              Личная заметка (скрыта в клиентском превью)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
            </label>
            {savePhase !== "idle" && <OperationPill phase={savePhase}
              label={savePhase === "processing" ? "Сохраняем изменения…" : savePhase === "success" ? "Изменения сохранены" : "Изменения не сохранены"}
              onRetry={!saving ? () => void saveCard() : undefined} />}
            <div className="s5-pv-actions">
              <button type="submit" className="s5-btn-pos" disabled={saving}>
                {saving ? "Сохраняем..." : "Сохранить изменения"}
              </button>
              <button type="button" className="s5-btn-neg" disabled={saving} onClick={removeCompany}>
                Удалить из базы
              </button>
            </div>
          </form>
        ) : (
          <div className="s5-form">
            <p className="s5-sub" style={{ margin: 0 }}>
              Клиенту доступно только превью без заметок, контактов и доступа к аккаунту. Рассылок нет.
            </p>
            {!openStudio && <>
            <div className="s5-form-grid">
              <label className="s5-field">
                Фон превью
                <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                  <option value="white">Белый (#ffffff)</option>
                  <option value="porcelain">Фарфор (#fafafa)</option>
                  <option value="silver">Серебро (#f4f4f5)</option>
                </select>
              </label>
              <label className="s5-field">
                Акцент
                <select value={accent} onChange={(e) => setAccent(e.target.value)}>
                  <option value="monochrome">Монохром</option>
                  <option value="titanium">Титан</option>
                  <option value="steel">Сталь</option>
                  <option value="emerald">Изумруд</option>
                </select>
              </label>
            </div>
            <div className="s5-form-grid">
              <label className="s5-field">
                Формат
                <select value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="demo">Макет сайта</option>
                  <option value="proposal">Коммерческое предложение</option>
                  <option value="presentation">Презентация</option>
                </select>
              </label>
              <label className="s5-field">
                Срок жизни ссылки
                <select value={ttlHours} onChange={(e) => setTtlHours(Number(e.target.value))}>
                  <option value={24}>24 часа</option>
                  <option value={72}>72 часа (3 дня)</option>
                  <option value={168}>7 дней</option>
                  <option value={336}>14 дней</option>
                </select>
              </label>
            </div>
            <label className="s5-field">
              Заголовок на странице превью
              <input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={140} />
            </label>
            <button type="button" className="s5-btn-pos" disabled={creatingPv} onClick={createPreview}>
              {creatingPv
                ? "Создаём..."
                : activePreviews.length
                  ? "Перевыпустить защищённую ссылку"
                  : "Создать защищённую ссылку"}
            </button>

            {previewPhase !== "idle" && <OperationPill phase={previewPhase}
              label={previewPhase === "processing" ? "Создаём ссылку…" : previewPhase === "success" ? "Ссылка готова" : "Ссылка не создана"}
              onRetry={() => void createPreview()} />}

            </>}
            {activePreviews.map((pv) => {
              const url = previewUrl(pv.token);
              return (
                <div className="s5-pv-box" key={pv.id}>
                  <div className="s5-pv-meta">
                    <span className="s5-pill-pv">Активна · просмотров: {pv.views}</span>
                    <span>Действует до {fmtDate(pv.expiresAt)}</span>
                  </div>
                  <div className="s5-pv-url">
                    <input aria-label="Защищённая ссылка на превью" readOnly value={url} />
                  </div>
                  <div className="s5-pv-actions">
                    <button type="button" className="s5-btn-silver" onClick={() => copyLink(pv.id, url)}>
                      {copiedId === pv.id ? "Скопировано ✓" : "Скопировать"}
                    </button>
                    <a className="s5-btn-pos" href={url} target="_blank" rel="noopener noreferrer">
                      Открыть превью ↗
                    </a>
                    <button type="button" className="s5-btn-neg" onClick={() => revokePreview(pv.id)}>
                      Отозвать
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
}
