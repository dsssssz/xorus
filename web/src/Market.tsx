import type {GoalFields} from "./goal";
import {useParentConsent} from "./parentConsent";
import {PriceInput} from "./Money";
import { useCompactLayout } from "./useCompactLayout";
import { withChunkCss } from "./lazyCss";
import {useReconnect} from "./useReconnect";
import { SilverBubble } from "./SilverBubble";
import { CardGrid } from "./motion";
import {searchItems} from "./taskSearch";
import React,{lazy, Suspense, useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {call,fileUrl} from "./api";
import {XWatermark,XLoader,Icon,Sheet,toast,ago,Avatar,rub,plural,useWide} from "./ui";
import {History} from "./reputation";
import {listingWarning} from "../../shared/listing";

export const daysText=(d:number)=>d+" "+plural(d,"день","дня","дней");
export function Terms({price,days,change}:{price:string;days:string;change:(p:string,d:string)=>void}){
  return <div className="terms-row">
    <label className="field"><span>Цена, ₽</span><PriceInput className="input" inputMode="numeric" value={price} onChange={e=>change(e.target.value.replace(/\D/g,"").slice(0,5),days)}/></label>
    <label className="field"><span>Срок, дней</span><input className="input" inputMode="numeric" value={days} onChange={e=>change(price,e.target.value.replace(/\D/g,"").slice(0,2))}/></label>
  </div>;
}

export function FavoritePerson({chatId,serviceId,favoriteId,saved,refresh}:{favoriteId?:number;chatId?:number;serviceId?:number;saved:boolean;refresh:()=>void}){
  const [busy,wait]=useState(false);
  const compact = useCompactLayout();
  const bookmark = compact && !!serviceId;
  return <button className={bookmark ? "bookmark" : "person-star"} aria-label={saved?"Убрать исполнителя из избранного":"Сохранить исполнителя"} aria-pressed={saved} disabled={busy} onClick={async()=>{
    wait(true);
    try{await call("/favorites",{chatId,serviceId,favoriteId,save:!saved});refresh();toast(saved?"Удалено из избранного":"Исполнитель сохранён");}
    catch(e){toast((e as Error).message);}finally{wait(false);}
  }}>{bookmark ? <svg viewBox="0 0 24 24" width="18" height="18" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/></svg> : saved?"★":"☆"}</button>;
}

const orderState:Record<string,string>={pending:"Ожидает ответа",accepted:"Запрос принят",declined:"Отклонён",cancelled:"Отменён"};
import { TASK_MIN, deliveryHelp, unsupportedResult } from "../../shared/delivery";

const RepeatOrderSheet = lazy(() => withChunkCss("Stage3", import("./Stage3")).then(m => ({ default: m.RepeatOrderSheet })));

export const SEED_SERVICES = [
  {
    id: 9001,
    demo: true,
    cat: "ТГ-боты",
    title: "Сделаю Telegram-бота под ключ",
    desc: "Меню, приём заявок, проверка подписки на канал и пересылка админу. Чистый код и инструкция по запуску.",
    price: 3800,
    days: 3,
    name: "Артём К.",
    reputation: { completed: 12, rating: 4.9, count: 10, portfolio: [] },
  },
  {
    id: 9002,
    demo: true,
    cat: "Превью и дизайн",
    title: "Нарисую 2 кликабельных превью YouTube",
    desc: "2 контрастных варианта 1280×720 с проработкой света, крупного текста и композиции под высокий CTR.",
    price: 1600,
    days: 1,
    name: "Даша М.",
    reputation: { completed: 19, rating: 5.0, count: 16, portfolio: [] },
  },
  {
    id: 9003,
    demo: true,
    cat: "Монтаж",
    title: "Смонтирую 5 Reels / Shorts с сабами",
    desc: "Динамичная нарезка 9:16, акценты, саунд-дизайн и чистые читаемые субтитры под удержание.",
    price: 2900,
    days: 2,
    name: "Кирилл В.",
    reputation: { completed: 9, rating: 4.9, count: 8, portfolio: [] },
  },
  {
    id: 9004,
    demo: true,
    cat: "Игры и Discord",
    title: "Настрою Discord-сервер под ключ",
    desc: "Структура веток, роли и права, автовыдача ролей по реакциям, приветствия и базовые боты модерации.",
    price: 1400,
    days: 1,
    name: "Максим Л.",
    reputation: { completed: 7, rating: 4.8, count: 6, portfolio: [] },
  },
  {
    id: 9005,
    demo: true,
    cat: "Оформление",
    title: "Оформлю ТГ-канал: аватар, обложка, стикеры",
    desc: "Единый строгий визуальный стиль: аватар 512×512, баннер для закрепа и 5 брендированных стикеров.",
    price: 2200,
    days: 2,
    name: "София Р.",
    reputation: { completed: 14, rating: 5.0, count: 11, portfolio: [] },
  },
  {
    id: 9006,
    demo: true,
    cat: "Тексты",
    title: "Напишу 5 сценариев для Shorts / Reels",
    desc: "Сильный хук в первые 2 секунды, чёткий ритм, визуальные пометки для монтажа и концовка под подписку.",
    price: 1200,
    days: 2,
    name: "Егор Н.",
    reputation: { completed: 8, rating: 4.9, count: 7, portfolio: [] },
  },
];

function ServiceTools({id,title,price,days,canReport}:{
  id:number; title:string; price:number; days:number; canReport:boolean;
}) {
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  async function share() {
    const text = [title, rub(price), daysText(days), location.origin + location.pathname + "#/services"].join(" · ");
    try {
      if (navigator.share) await navigator.share({title,text});
      else {
        await navigator.clipboard.writeText(text);
        toast("Описание услуги скопировано");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast("Не удалось поделиться услугой");
    }
  }
  async function submit() {
    if (sending || !note.trim()) return;
    setSending(true);
    try {
      await call("/support", {topic:"Безопасность", text: "Жалоба на услугу №" + id + " «" + title + "». " + note.trim()});
      setNote("");
      setReport(false);
      toast("Жалоба отправлена в поддержку");
    } catch (error) { toast((error as Error).message); }
    finally { setSending(false); }
  }
  return <>
    <button className="iconbtn" aria-label="Поделиться услугой" onClick={share}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2"/>
      </svg>
    </button>
    {canReport && <button className="iconbtn" aria-label="Пожаловаться" aria-expanded={report}
      onClick={()=>setReport(!report)}><Icon n="flag" s={16}/></button>}
    {report && <div className="service-report">
      <textarea className="input" rows={2} maxLength={700} aria-label="Причина жалобы" placeholder="Причина жалобы"
        value={note} onChange={e=>setNote(e.target.value)}/>
      <button className="btn line sm" disabled={sending || !note.trim()} onClick={submit}>Отправить жалобу в поддержку</button>
    </div>}
  </>;
}

function ServiceCover({service:s}:{service:any}) {
  const sources = [s.coverUrl,s.cover,s.attachment,...[s.portfolio,s.reputation?.portfolio,s.attachments].flatMap(list=>Array.isArray(list)?list:[])];
  const url = sources.map(item=>{
    if(typeof item==="string")return item;
    if(item?.mime && !item.mime.startsWith("image/"))return;
    return item?.imageUrl || item?.image || item?.coverUrl || item?.url;
  }).find(src=>typeof src==="string" && /^(https:\/\/|\/[^/]|\.\/|blob:)/.test(src));
  const fileId = s.coverFileId ?? sources.find(item=>item?.fileId && item.mime?.startsWith("image/"))?.fileId;
  const [file,setFile] = useState<{id:number;url:string}>();
  useEffect(()=>{
    if(url || !fileId)return;
    let active=true;
    fileUrl(fileId).then(src=>{if(active)setFile({id:fileId,url:src})}).catch(()=>{});
    return ()=>{active=false};
  },[url,fileId]);
  const src = url || (file?.id===fileId ? file?.url : undefined);
  return src ? <img key={src} className="service-cover" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>e.currentTarget.removeAttribute("src")}/> : null;
}

export function Services({publish,resetFilters,createService,serviceOpened,role,consent,cats,q,cat,budget,days,sort,login,onCatalog,onCount,onMode,pickId,pickedListing,onPickHandled}:{publish:()=>void;resetFilters:()=>void;createService?:boolean|GoalFields;serviceOpened?:()=>void;pickId?:number|null;pickedListing?:any;onPickHandled?:()=>void;onMode:(mode:string)=>void;onCount:(n:number)=>void;onCatalog:(list:any[])=>void;role?:string;consent?:boolean;cats:string[];q:string;cat:string;budget:string;days:number;sort:string;login:()=>void}){
  const requestConsent=useParentConsent();
  const [data,set]=useState<any>(),[error,fail]=useState(""),[busy,wait]=useState(false);
  const [mode,tab]=useState("Каталог"),[open,edit]=useState(false);
  const [order,confirm]=useState<any>();
  useEffect(()=>{if(!pickedListing)return;if(pickedListing.mine)tab("Мои услуги");else confirm(pickedListing);onPickHandled?.();},[pickedListing]);
  const [examples,showExamples]=useState(false);
  const [editingService,setEditingService]=useState<any>(null);
  const [repeatOrder,setRepeatOrder]=useState<any>(null);
  const fresh={title:"",desc:"",cat:cat||cats[0],price:"1500",days:"3"};
  const [form,change]=useState(fresh);
  const customer=role==="customer",teen=role==="teen";
  useEffect(()=>{
    if (!createService) return;
    if (teen && consent) {
      if(typeof createService==="object"){
        const {cat,price,days}=createService;
        change({...fresh,cat,price,days});
      }
      edit(true);
    }
    serviceOpened?.();
  },[createService,serviceOpened,teen,consent]);
  const query=new URLSearchParams({cat,q,budget,days:String(days),sort,mine:mode==="Мои услуги"?"1":"0"}).toString();
  const [position,jump]=useState({query,page:1});
  const page=position.query===query?position.page:1;
  const path=(role?"/services?":"/public/services?summary=1&")+query+"&page="+page;
  const revision=React.useRef(0);
  const reload=async()=>{
    const request=++revision.current;
    try {
      const x=await call(path);
      if(request!==revision.current)return;
      if (!Array.isArray(x.services)) throw new Error("Список услуг недоступен");
      if(page>1&&!x.services.length){jump({query,page:page-1});return}
      set(x);
      onCatalog(x.services);
      fail("");
    } catch {
      if(request===revision.current)fail("Не удалось загрузить услуги");
    }
  };
  useReconnect(reload,!!error);
  useEffect(()=>{
    const start=setTimeout(reload,150);
    const id=setInterval(()=>{if(!document.hidden&&!open&&!order)reload();},20000);
    return ()=>{revision.current++;clearTimeout(start);clearInterval(id)};
  },[path,open,!!order]);
  async function act(url:string,body:any={},ok=""){
    if(requestConsent && (url==="/service-orders" || url.endsWith("/accept")))return requestConsent();
    if(busy)return;
    wait(true);
    try{
      const res=await call(url,body);
      if(res.chatId){location.hash="#/chats/"+res.chatId;return;}
      if(ok)toast(ok);
      if(url==="/services"||/^\/services\/\d+\/edit$/.test(url)){change(fresh);edit(false);tab("Мои услуги");}
      if(url==="/service-orders"){confirm(null);tab("Запросы");}
      await reload();
    }catch(e){toast((e as Error).message);}finally{wait(false);}
  }
  const compact = useCompactLayout();
  const wide = useWide().wide;
  // The section tabs live in the feed's sort row (same line as "Новые"), not in a separate row.
  const [tabsHost,setTabsHost]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    const sync=()=>{const el=document.getElementById("svc-tabs-slot");setTabsHost(prev=>prev===el?prev:el);};
    sync();
    const mo=new MutationObserver(sync);
    mo.observe(document.body,{childList:true,subtree:true});
    return ()=>mo.disconnect();
  },[]);
  const services:any[]=examples ? SEED_SERVICES : (data?.services ?? []);
  useEffect(()=>{
    if(!pickId)return;
    const hit=services.find(s=>s.id===pickId);
    if(hit){confirm(hit);onPickHandled?.();}
  },[pickId,services,onPickHandled]);
  const scope=mode==="Мои услуги"?services.filter(s=>s.mine):services;
  const paginated = !examples && Number.isSafeInteger(data?.total);
  const items=paginated ? [...scope] : searchItems(scope.filter(s=>
    (!cat||cat===s.cat)&&(!days||s.days<=days)&&(!budget||(budget==="lt1"?s.price<1000:budget==="gt3"?s.price>=3000:s.price>=1000&&s.price<3000))),q);
  if(sort==="price")items.sort((a,b)=>b.price-a.price);
  if(sort==="cheap")items.sort((a,b)=>a.price-b.price);
  if(sort==="fast")items.sort((a,b)=>a.days-b.days);
  useEffect(()=>onMode(mode),[onMode,mode]);
  useEffect(()=>onCount(paginated?data.total:examples||data?items.length:-1),[items.length,examples,data,onCount]);
  const pending=data?.orders?.filter((o:any)=>o.state==="pending").length;
  const missing = form.title.trim().length < 5 ? "Добавь название от 5 символов."
    : !form.cat ? "Выбери категорию."
    : form.desc.trim().length < 10 ? "Опиши результат работы — минимум 10 символов."
    : !(+form.price >= TASK_MIN && +form.price <= 50000) ? `Укажи цену от ${TASK_MIN} до 50 000 ₽.`
    : !(+form.days >= 1 && +form.days <= 30) ? "Укажи срок от 1 до 30 дней." : "";
  const warning=listingWarning(form.title+" "+form.desc) || (unsupportedResult(form.desc)?deliveryHelp:"");
  return <section className="market">
    {!role && <div className="market-row market-demo">
      {!!items.length && <button className="btn black sm" onClick={publish}>Разместить услугу</button>}
      {examples && <span>Примеры услуг и цен</span>}
      <button className="btn line sm" aria-pressed={examples} onClick={()=>showExamples(!examples)}>
        {examples ? "К каталогу" : "Посмотреть примеры"}
      </button>
    </div>}
    {error && !examples && <div className="note" role="status">{error}. <button className="btn line sm" onClick={reload}>Повторить</button></div>}

    {role && tabsHost && createPortal(<div className="market-tabs-row">
      <div className="market-tabs has-bubble">
        {!compact && <SilverBubble />}
        {["Каталог",...(teen?["Мои услуги"]:[]),...(customer?["Исполнители"]:[]),...(role?["Запросы"]:[])].map(v=>
          <button key={v} aria-pressed={v===mode} onClick={()=>tab(v)}>{v}{v==="Запросы"&&pending>0?" · "+pending:""}</button>)}
      </div>
      {teen && !!items.length && <button className="btn black sm market-add-btn" onClick={requestConsent ?? (()=>consent?edit(true):toast("Для публикации заверши проверки в профиле"))}>Разместить услугу</button>}
    </div>, tabsHost)}

    {!data&&!error && <p className="empty"><XLoader />Загружаем услуги…</p>}
    {data && (mode==="Запросы" ? <>
      {!data.orders.length && <div className="empty"><h3>Нет запросов</h3><button className="btn black sm" onClick={()=>tab("Каталог")}>К каталогу</button></div>}
      {data.orders.map((o:any)=><article className="card market-row" key={o.id}>
        <div><b>{o.title}</b><p>{o.other} · {rub(o.price)} · {daysText(o.days)}</p><span className="mut">{orderState[o.state]}</span></div>
        <div>{o.state==="pending" && (teen ? <>
          <button className="btn black sm market-request-primary" disabled={busy} onClick={()=>act("/service-orders/"+o.id+"/accept")}>Открыть чат</button>
          <button className="btn deal-negative sm" disabled={busy} onClick={()=>act("/service-orders/"+o.id+"/decline")}>Отклонить</button>
        </> : <button className="btn deal-negative sm" disabled={busy} onClick={()=>act("/service-orders/"+o.id+"/cancel")}>Отменить</button>)}
        {o.chatId && <a className="btn black sm market-request-primary" href={"#/chats/"+o.chatId}>В чат</a>}</div>
      </article>)}
    </> : mode==="Исполнители" ? <>
      {!data.favorites.length && <div className="empty"><h3>Нет избранных исполнителей</h3><button className="btn black sm" onClick={()=>tab("Каталог")}>К каталогу</button></div>}
      {data.favorites.map((f:any,i:number)=><article className="card market-row" key={i}>
        <div><b>{f.name}</b><History info={f.reputation}/></div>
        <div>{f.repeat&&<button className="xbtn xbtn-ok sm" onClick={()=>setRepeatOrder({dealId:f.repeat.dealId,chatId:f.chatId,title:f.repeat.title,desc:f.repeat.descr,price:f.repeat.amount,days:f.repeat.days})}>Повторить заказ</button>}
        {f.chatId && <a className="btn ghost sm" href={"#/chats/"+f.chatId}>Чат</a>}
        {f.services.map((id:number)=>{const s=services.find(x=>x.id===id);return s&&<button key={id} className="service-link" onClick={()=>confirm(s)}>{s.title} · {rub(s.price)}</button>;})}
        <FavoritePerson favoriteId={f.favoriteId} saved refresh={reload}/></div>
      </article>)}
    </> : <CardGrid className={"grid tgrid"+(mode==="Мои услуги"?" market-mine":"")}>
      {!items.length && !error && <div className="empty">
        <h3>{(scope.length||cat||q||days||budget) ? "Услуги не найдены" : "Нет услуг"}</h3>
        
        {(scope.length||cat||q||days||budget) ? <button className="btn black sm" onClick={resetFilters}>Сбросить фильтры</button> :
          customer ? <a className="btn black sm" href="#/">К задачам</a> :
          <button className="btn black sm" onClick={!role ? publish : requestConsent ?? (()=>consent?edit(true):toast("Для публикации заверши проверки в профиле"))}>Разместить услугу</button>}
      </div>}
      {paginated && (page>1||data.total>24) && <nav style={{gridColumn:"1/-1"}} aria-label="Страницы услуг">
        <button className="btn line" disabled={page<=1} onClick={()=>jump({query,page:page-1})}>Назад</button> {page} / {Math.ceil(data.total/24)} <button className="btn line" disabled={page*24>=data.total} onClick={()=>jump({query,page:page+1})}>Дальше</button>
      </nav>}
      {items.map(s=><article key={s.id} className="card tcard service" onClick={(e) => {
          if ((e.target as Element).closest("button,a,input,select,textarea")) return;
          if (!s.mine) confirm(s);
        }}>
        <ServiceCover service={s}/>
        <div className="tcard-band">

          <div style={{ minWidth: 0 }}>
            <strong>{s.cat}</strong>
            <small>{daysText(s.days)}</small>
          </div>
          <div className="tprice num">{rub(s.price)}</div>
        </div>
        <div className="tcard-body">
          <h3 className="ttitle">{s.title}</h3>
          <p>{s.desc}</p>
          <div className="tfoot">
            <div className="who">
              <div style={{ minWidth: 0 }}>
                <b>{s.name || "Исполнитель XORUS"}</b>
                <span>{s.reputation?.rating ? "★ " + s.reputation.rating + " · " : ""}{s.reputation?.completed ? s.reputation.completed + " " + plural(s.reputation.completed, "сделка", "сделки", "сделок") : s.reputation ? "Нет сделок" : "Репутация недоступна"}</span>
              </div>
            </div>
            {customer && !s.demo && <FavoritePerson serviceId={s.id} saved={s.saved} refresh={reload}/>}
            {s.mine ? (
              <div className="service-owner-actions">
                {s.paused && <span className="xchip warn">На паузе</span>}
                <button className="xbtn xbtn-silver sm" disabled={busy} onClick={()=>{ setEditingService(s); change({title:s.title,desc:s.desc,cat:s.cat,price:s.price,days:s.days}); edit(true); }}>Править</button>
                {s.paused
                  ? <button className="xbtn xbtn-ok sm" disabled={busy} onClick={()=>act("/services/"+s.id+"/resume", {}, "Услуга возобновлена")}>Возобновить</button>
                  : <button className="xbtn xbtn-silver sm" disabled={busy} onClick={()=>act("/services/"+s.id+"/pause", {}, "Услуга поставлена на паузу")}>Пауза</button>}
                <button className="xbtn xbtn-danger sm" disabled={busy} onClick={()=>window.confirm("Снять услугу и отменить ожидающие запросы?")&&act("/services/"+s.id+"/close", {}, "Услуга снята")}>Снять</button>
              </div>
            ) : !teen && wide && <button className="xbtn xbtn-silver sm respond-quick" onClick={()=>confirm(s)}>{s.demo ? "Посмотреть пример" : "Заказать"}</button>}
          </div>
        </div>
      </article>)}
    </CardGrid>)}
    <Sheet open={open} onClose={()=>{edit(false);setEditingService(null);}} label={editingService?"Редактировать услугу":"Новая услуга"}>
      <h2 className="h2">{editingService?"Редактировать услугу":"Новая услуга"}</h2>
      <label className="field"><span>Название</span><input className="input" placeholder="Сверстаю афишу" value={form.title} maxLength={90} onChange={e=>change({...form,title:e.target.value})}/></label>
      <label className="field"><span>Категория</span><select className="input" value={form.cat} onChange={e=>change({...form,cat:e.target.value})}>{cats.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="field"><span>Что получит заказчик</span><textarea rows={3} className="input" maxLength={1200} value={form.desc} onChange={e=>change({...form,desc:e.target.value})}/></label>
      <Terms price={form.price} days={form.days} change={(price,days)=>change({...form,price,days})}/>
      {missing && <p className="mut" role="status">{missing}</p>}
      {!warning && !missing && <p className="mut">{deliveryHelp}</p>}
      <p className={warning?"err":"mut"}>{warning||"Только удалённая работа. Не указывай контакты и личные данные."}</p>
      <div className="market-row"><button className="xbtn xbtn-silver sm" onClick={()=>{edit(false);setEditingService(null);}}>Отмена</button><button className="xbtn xbtn-ok sm" disabled={!!missing||!!warning||busy} onClick={()=>{ const target = editingService ? "/services/"+editingService.id+"/edit" : "/services"; const msg = editingService ? "Услуга обновлена" : "Услуга опубликована"; setEditingService(null); act(target, form, msg); }}>{editingService?"Сохранить":"Опубликовать"}</button></div>
    </Sheet>
    <Sheet open={!!order} onClose={()=>confirm(null)} label="Запрос на услугу">
      {compact && order && <div className="task-tools">
        <button className="iconbtn" aria-label="Закрыть" onClick={()=>confirm(null)}><Icon n="x"/></button>
        <div className="brief-meta"><span>{order.cat}</span>{order.createdAt && ago(order.createdAt)}</div>
        {customer && !order.demo && order.id && <FavoritePerson serviceId={order.id} saved={services.find(s=>s.id===order.id)?.saved ?? order.saved} refresh={reload}/>}
        {!order.demo && order.id && <ServiceTools key={order.id} id={order.id} title={order.title} price={order.price} days={order.days} canReport={!!role && !order.mine}/>}
      </div>}
      <h2 className="h2">{order?.title}</h2>
      {!wide && order?.price ? <>
        <div className="task-summary">
          <div><small>Бюджет</small><strong>{rub(order.price)}</strong></div>
          <div><small>Срок</small><strong>{daysText(order.days)}</strong></div>
        </div>
        {order.desc && <section className="brief-spec"><h2>Что входит в услугу</h2><p>{order.desc}</p></section>}
        {order.name && (compact ? <div className="service-author">
          <Avatar name={order.name} size={36}/>
          <b>{order.name}</b>
          {order.reputation && <small>Сделок: {order.reputation.completed}</small>}
        </div> : <p>Исполнитель · {order.name}</p>)}
      </> : order?.price && <p>{rub(order.price)} · {daysText(order.days)}</p>}
      {order?.demo ? <p>Пример запроса без создания заказа и чата.</p> : <p>После согласия исполнителя откроется чат. Условия и оплата подтверждаются отдельно.</p>}
      <div className="market-row"><button className="btn ghost sm" onClick={()=>confirm(null)}>Отмена</button><button className="btn black sm" disabled={busy} onClick={()=>{if(order?.demo){confirm(null);}else if(!role){confirm(null);login();}else if(teen){confirm(null);toast("Для заказа переключись в режим заказчика в профиле");}else{act("/service-orders",order?.chatId?{chatId:order.chatId}:{serviceId:order?.id},"Запрос отправлен");}}}>{order?.demo ? "Понятно" : !role?"Войти для заказа":teen?"Понятно":"Отправить запрос"}</button></div>
    </Sheet>
    {repeatOrder && <Suspense fallback={null}><RepeatOrderSheet open={!!repeatOrder} initial={repeatOrder} onClose={()=>setRepeatOrder(null)} onSent={reload} /></Suspense>}
  </section>;
}

export function Candidates({id}:{id:number}){
  const [rows,set]=useState<any[]>([]),[open,show]=useState(false),[sort,choose]=useState("rating");
  const load=()=>call("/tasks/"+id+"/candidates").then(r=>{set(r.candidates);show(true);}).catch(e=>toast(e.message));
  const sorted=[...rows].sort((a,b)=>sort==="rating"?(b.reputation?.rating||0)-(a.reputation?.rating||0):a[sort]-b[sort]);
  return <><button className="btn line wide" onClick={load}>Сравнить отклики</button>
    <Sheet open={open} onClose={()=>show(false)} label="Сравнить отклики">
      <div className="sect"><h2 className="h2">Отклики · {rows.length}</h2><button className="btn ghost sm" onClick={()=>show(false)}>Закрыть</button></div>
      <div className="seg"><SilverBubble />{[["rating","Рейтинг"],["price","Цена"],["days","Срок"]].map(([key,title])=><button key={key} className={sort===key?"on":""} onClick={()=>choose(key)}>{title}</button>)}</div>
      {!rows.length&&<p className="empty"><XWatermark />Нет доступных откликов.</p>}
      {sorted.map(x=><div className="candidate" key={x.chatId}>
        <div className="trow"><b>{x.name} · ★ {x.reputation?.rating??"—"}</b><FavoritePerson chatId={x.chatId} saved={x.saved} refresh={load}/></div>
        <div>{rub(x.price)} · {daysText(x.days)} · {x.bid?"Цена исполнителя":"По задаче"}</div>
        <p className="mut">Завершено сделок: {x.completedDeals ?? x.reputation?.completed ?? 0} · Отзывов: {x.reviewCount ?? x.reputation?.count ?? 0} · Работ в портфолио: {x.portfolioCount ?? 0}</p>
        {x.portfolioItems?.length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:8}}>{x.portfolioItems.slice(0,3).map((w:any)=><span key={w.id} className={"xchip"+(w.verifiedDeal?" ok":"")}>{w.title}</span>)}</div>}
        {!x.portfolioItems?.length && x.reputation?.portfolio?.length>0&&<div style={{marginBottom:8}}>{x.reputation.portfolio.slice(0,3).map((w:any)=>w.title).join(" · ")}</div>}
        <a className="xbtn xbtn-silver sm" href={"#/chats/"+x.chatId}>Перейти в чат</a>
      </div>)}
    </Sheet></>;
}

export function ChatTools({c,refresh}:{c:any;refresh:()=>void}){
  const requestConsent=useParentConsent();
  const [values,set]=useState<{amount:string;days:string}|null>(null);
  const [busy,wait]=useState(false);
  const teen=c.role==="teen";
  if(!c.market||c.view!=="open"||c.restricted||teen&&!c.negotiable)return null;
  return <div className="chat-terms">
    {c.bid && c.negotiable && <span>Предложено · {rub(c.bid.amount)} · {daysText(c.bid.days)}</span>}
    {teen?<button className="btn ghost sm" onClick={()=>set({amount:String(c.bid?.amount??c.task.price),days:String(c.bid?.days??c.task.days)})}>{c.bid?"Изменить":"Предложить цену и срок"}</button>:
      <FavoritePerson chatId={c.id} saved={c.saved} refresh={refresh}/>}
    <Sheet open={!!values} onClose={()=>set(null)} label="Условия">
      <h2 className="h2">Предложить условия</h2>
      {values && <Terms price={values.amount} days={values.days} change={(amount,days)=>set({amount,days})}/>}
      <p>Предложение не меняет отправленный оффер. Перед принятием сверь сумму и срок.</p>
      <button className="btn black wide" disabled={busy} onClick={async()=>{
        wait(true);
        try{if(requestConsent)return requestConsent();await call("/chats/"+c.id+"/bid",values);set(null);refresh();}catch(e){toast((e as Error).message);}finally{wait(false);}
      }}>Предложить</button>
    </Sheet>
  </div>;
}

export function MessageStamp({c,m,stamp}:{c:any;m:any;stamp:string}) {
  const read = c.otherReadAt != null && c.otherReadAt >= m.at && (c.otherReadId == null || c.otherReadId >= m.id);
  return <span className="tm">{stamp}{m.mine && !m.pending &&
    <span role="img" aria-label={read?"Прочитано":"Отправлено"}>{read?" ✓✓":" ✓"}</span>}</span>;
}

function ChatFile({m}:{m:any}) {
  async function download() {
    try {
      const link = document.createElement("a");
      link.href = await fileUrl(m.fileId);
      link.download = m.fileName;
      link.click();
    } catch { toast("Не удалось скачать файл"); }
  }
  return <button className="chat-file" onClick={download} aria-label={"Скачать "+m.fileName}>
    <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true"><path d="M14 2H4v20h16V8l-6-6v6h6M12 10v8m-4-4 4 4 4-4"/></svg>
    <span>{m.fileName}<small>Скачать{m.fileSize ? " · "+Math.ceil(m.fileSize/1024)+" КБ" : ""}</small></span>
  </button>;
}

export function Bubble({c,m,reply,refresh,stamp,report}:{c:any;m:any;report:()=>void;reply:()=>void;refresh:()=>void;stamp:string}){
  const [open,show]=useState(false);
  const original=m.replyId && c.messages.find((x:any)=>x.id===m.replyId&&x.kind==="text"&&x.interactive);
  const mine=m.reactions?.find((x:any)=>x.mine)?.emoji;
  const enabled=c.market && m.interactive && c.view==="open" && !c.restricted && m.kind==="text";
  const canReport=!m.mine && m.kind==="text" && m.interactive!==false && c.view==="open" && !c.restricted;
  return <div className={"bub "+(m.mine?"me":"them")}>
    {m.replyId && <blockquote>{original?.text || "Сообщение недоступно"}</blockquote>}
    {m.kind==="file" && m.fileId ? <ChatFile m={m}/> : m.text}
    <div className="message-meta">
      {m.reactions?.map((x:any,i:number)=><span key={i} title={x.mine?"Твоя реакция":"Реакция собеседника"}>{x.emoji}</span>)}
      <MessageStamp c={c} m={m} stamp={stamp}/>
      {enabled && <button aria-label="Действия с сообщением" onClick={()=>show(true)}>•••</button>}
      {!enabled && canReport && <button aria-label="Пожаловаться на сообщение" onClick={report}><Icon n="flag" s={15}/></button>}
    </div>
    {enabled && <Sheet open={open} onClose={()=>show(false)} label="Действия с сообщением">
      <div className="emoji-row">{["👍","❤️","👏","✅"].map(emoji=><button key={emoji} aria-pressed={emoji===mine}
        onClick={async()=>{show(false);try{await call("/chats/"+c.id+"/reaction",{messageId:m.id,emoji:emoji===mine?"":emoji});refresh();}catch(e){toast((e as Error).message);}}}>{emoji}</button>)}</div>
      <button className="btn black wide" onClick={()=>{show(false);reply();}}>Ответить</button>
      {canReport && <button className="btn line wide" style={{marginTop:10}} onClick={()=>{show(false);report();}}>Пожаловаться на сообщение</button>}
      <button className="btn text wide" onClick={()=>show(false)}>Закрыть</button>
    </Sheet>}
  </div>;
}
