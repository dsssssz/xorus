import {composerSlot} from "./goal";
import {PriceInput} from "./Money";
import { withChunkCss } from "./lazyCss";
import {taskTemplates} from "./taskTemplates";
import { SilverBubble } from "./SilverBubble";
import React, {lazy, Suspense, useRef, useState} from "react";
import {ApiError, call} from "./api";
import {useDraft, type Platform} from "./Platform";
import {beginnerPrefix} from "./discovery";
import {CategoryIcon, Icon, plural, rub, toast} from "./ui";
import {ContractSwipeAction} from "./TaskContract";
import {TASK_MIN, deliveryHelp, unsupportedResult, isTaskDeliveryFormat, taskDeliveryFormats, taskDeliveryLabel} from "../../shared/delivery";
import {listingWarning} from "../../shared/listing";
import "./live-contract.css";

const AiTaskDraftHelper = lazy(() => withChunkCss("Stage4AI", import("./Stage4AI")).then(m => ({ default: m.AiTaskDraftHelper })));

type Draft = {title:string; desc:string; beginner:boolean; cat:string; price:string; days:string; deliveryFormat?:string};
type Props = {fromGoal?:boolean; rates?:Platform; market?:boolean; uid:number; cats:string[]; onPublished:(id:number)=>void};

function Preview({f,rates}:{f:Draft;rates?:Platform}) {
  const price=+f.price || 0, days=+f.days;
  const fee=rates?.fee ?? 5;
  return <aside className="live-preview">
    <header><strong>КОНТРАКТ · ЧЕРНОВИК</strong><b>Черновик контракта</b><span>Сейф-сделка · 72ч</span></header>
    <div className="live-meta">
      <CategoryIcon name={f.cat}/>{f.cat}
      {f.beginner && <span>Без опыта</span>}
      <time>{days ? days+" "+plural(days,"день","дня","дней") : "Без срока"}</time>
    </div>
    <section>
      <h2>{f.title.trim() || <span>Название задачи</span>}</h2>
      <p>{f.desc.trim() || "Описание задачи"}</p>
    </section>
    <dl>
      <dt>Бюджет задачи</dt><dd>{rub(price)}</dd>
      <dt>Исполнителю на руки <small>Комиссия площадки 0%</small></dt><dd>{rub(price)}</dd>
      <dt>Сбор с заказчика</dt><dd>{rub(Math.round(price*fee/100))}</dd>
      <dt>К оплате заказчику (+{fee}%)</dt><dd>{rub(price+Math.round(price*fee/100))}</dd>
    </dl>
    <small>Автоприёмка через 72 ч после сдачи без спора. Выплаты через СБП скоро будут доступны.</small>
  </aside>;
}

export function LiveContractComposer({fromGoal,market,uid,cats,rates,onPublished}:Props) {
  const [draft,setF,clear]=useDraft<Draft>(fromGoal?0:uid,fromGoal?composerSlot(uid):"task",{title:"",desc:"",beginner:false,cat:cats[0]||"ТГ-боты",price:"1500",days:"2"});
  const [published,setPublished]=useState<Draft>();
  const f=published ?? draft;
  const [e,setE]=useState("");
  const [busy,setBusy]=useState(false);
  const [checked,verify]=useState<Draft>();
  const [invalid,mark]=useState("");
  const action=useRef<HTMLDivElement>(null);
  const requestKey="xorus-draft:"+(fromGoal?"0:"+composerSlot(uid):uid)+":publish-request";
  function forgetRequest() {try {sessionStorage.removeItem(requestKey);}catch{}}
  function publishRequest() {
    try {
      const current=sessionStorage.getItem(requestKey);
      if(current)return current;
      const next=crypto.randomUUID();
      sessionStorage.setItem(requestKey,next);
      return next;
    } catch {return crypto.randomUUID();}
  }
  const checkFirst=market && checked!==f;
  React.useLayoutEffect(()=>{
    if(e || checked===f) action.current?.scrollIntoView({block:"nearest"});
  },[e,checked,f]);
  const limit=1200-(f.beginner ? beginnerPrefix.length : 0);
  const warning=listingWarning(f.title+" "+f.desc) || (unsupportedResult(f.desc) ? "Укажи поддерживаемый формат результата" : "");
  function set<K extends keyof Draft>(k:K,v:Draft[K]) {
    forgetRequest(); setE(""); mark(""); setF(x=>({...x,[k]:v}));
  }
  const [selected,select]=useState<{label:string;original:Draft}>();
  const form=useRef<HTMLFieldSetElement>(null);
  function applyTemplate(item?:typeof taskTemplates[number]){
    const original=selected?.original ?? draft;
    select(item ? {label:item.label,original} : undefined);
    forgetRequest(); verify(undefined); mark(""); setE("");
    setF(item ? {...draft,...item.fields} : original);
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    form.current?.querySelectorAll(".field").forEach(field=>field.animate(
      reduced ? [{opacity:.65},{opacity:1}] : [{opacity:.6,transform:"translateY(4px)"},{opacity:1,transform:"none"}],
      {duration:200,easing:"cubic-bezier(.23,1,.32,1)"}));
  }
  function reject(message:string,field="") {
    mark(field); setE(message);
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
      action.current?.querySelector(".brief-thumb")?.animate(
        {translate:["0","4px","-4px","2px","0"]},{duration:280,delay:180});
    return false;
  }
  async function submit() {
    if(!f.title.trim())return reject("Добавь название задачи","title");
    if(f.desc.trim().length<10 || f.desc.length>limit)return reject("Описание должно содержать от 10 до "+limit+" символов","desc");
    if(!(Number(f.price)>=TASK_MIN))return reject("Минимальный бюджет — "+rub(TASK_MIN),"price");
    if(!(Number(f.days)>=1))return reject("Укажи срок от 1 дня","days");
    if(warning)return reject(warning);
    if(!isTaskDeliveryFormat(f.deliveryFormat))return reject("Выбери формат результата","deliveryFormat");
    const requestId=checkFirst ? undefined : publishRequest();
    setBusy(true); setE("");
    try {
      const r=await call(checkFirst?"/tasks/check":"/tasks",{
        ...f,requestId,desc:(f.beginner ? beginnerPrefix : "")+f.desc,price:+f.price,days:+f.days,online:true
      });
      if(r.blocked)return reject("Автопроверка: "+r.reason);
      if(checkFirst) { verify(f); return false; }
      setPublished(f);
      forgetRequest();
      clear();
      toast("Задача опубликована");
      setTimeout(()=>{if(action.current)onPublished(r.id);},400);
      return true;
    } catch(x) {
      return reject(x instanceof ApiError ? x.message : "Что-то пошло не так");
    } finally { setBusy(false); }
  }
  return <main className="page view live-composer">
    <fieldset ref={form} disabled={busy || !!published}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "14px 0" }}><button className="iconbtn" aria-label="Назад" onClick={() => history.back()}><Icon n="back" /></button><h1 className="h2">Разместить задачу</h1></div>
      <Suspense fallback={null}><AiTaskDraftHelper onApplyDraft={(d) => { select(undefined); forgetRequest(); mark(""); setF({ ...f, title: d.title, cat: cats.includes(d.cat) ? d.cat : f.cat, desc: d.desc, price: d.price, days: d.days, deliveryFormat: d.deliveryFormat }); verify(undefined); setE(""); }} /></Suspense>
      <section className="task-templates" aria-label="Быстрый старт · шаблон ТЗ">
        <header>Быстрый старт · шаблон ТЗ
          {selected && <button type="button" onClick={()=>applyTemplate()}>Сбросить шаблон</button>}
        </header>
        <div>{taskTemplates.map(item=><button type="button" key={item.label}
          aria-pressed={selected?.label===item.label} onClick={()=>applyTemplate(item)}>{item.label}</button>)}</div>
      </section>
      {(f.title||f.desc)&&<div className="sect"><small className="mut">Черновик в этой вкладке</small><button className="btn ghost sm" onClick={()=>{if(confirm("Удалить черновик?")){select(undefined);forgetRequest();clear();mark("");setE("");verify(undefined);}}}>Очистить</button></div>}
      <label className="field"><span>Что нужно сделать</span><input className="input" aria-invalid={invalid==="title"} value={f.title} maxLength={90} onChange={(x) => set("title", x.target.value)} placeholder="Обложка для подкаста" /></label>
      <div className="field"><span>Категория</span><div className="live-chips"><SilverBubble />{cats.map((c) => <button aria-pressed={f.cat===c} key={c} className={"chip" + (f.cat === c ? " on" : "")} onClick={() => set("cat", c)}>{c}</button>)}</div></div>
      <label className="simple-check"><input type="checkbox" checked={f.beginner} onChange={e => set("beginner",e.target.checked)}/>Можно без опыта</label>
      <label className="field"><span>Подробности ТЗ <small>{f.desc.length} / {limit}</small></span><textarea className="input" rows={5} maxLength={limit} aria-invalid={invalid==="desc"} value={f.desc} onChange={(x) => set("desc", x.target.value)} placeholder="Требования, результат и формат сдачи" /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label className="field"><span>Бюджет, ₽ (от {TASK_MIN})</span><PriceInput className="input num" inputMode="numeric" placeholder="1500" aria-invalid={invalid==="price"} value={f.price} onChange={(x) => set("price", x.target.value.replace(/\D/g, "").slice(0, 5))} /></label>
        <label className="field"><span>Срок, дней</span><input className="input num" inputMode="numeric" placeholder="2" aria-invalid={invalid==="days"} value={f.days} onChange={(x) => set("days", x.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
      </div>
      <label className="field">
        <span>В каком формате сдать результат</span>
        <select className="input" value={f.deliveryFormat ?? ""} aria-invalid={invalid==="deliveryFormat"}
          onChange={event=>set("deliveryFormat",event.target.value)}>
          <option value="">Выбери формат</option>
          {taskDeliveryFormats.map(format=><option key={format} value={format}>{taskDeliveryLabel(format)}</option>)}
        </select>
      </label>
      <small>{deliveryHelp}</small>
      <p>Только онлайн. Автопроверка отсеивает опасные, ночные и офлайн-задачи, а также задания 18+. Не добавляй контакты и ссылки.</p>
    </fieldset>
    <Preview f={f} rates={rates}/>
    <div className="live-action" ref={action}>
      {(e || warning) && <p role="alert">{e || warning}</p>}
      {!published && checked===f && !e && <p role="status">Проверка пройдена. Можно публиковать.</p>}
      <ContractSwipeAction onConfirm={submit} labels={{
        ready:checkFirst?"Проверить":"Опубликовать",
        pending:checkFirst?"Проверяем…":"Публикуем…",sent:"Задача опубликована"
      }}/>
    </div>
  </main>;
}
