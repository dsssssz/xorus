import {shortcut} from "./CommandPalette";
import React,{useEffect,useId,useRef,useState} from "react";
import {Icon,rub,plural,toast,useWide} from "./ui";

import type {TaskHit} from "./taskSearch";

// Per-tab IDs only. Never persist the task text, queries or customer details.
function recent(uid:number):number[]{
  try {
    const ids=JSON.parse(sessionStorage.getItem("xorus-recent:"+uid)||"[]");
    return Array.isArray(ids)?ids.filter(Number.isSafeInteger).slice(0,5):[];
  }catch{return [];}
}
export function recordView(uid:number,id:number){
  try{sessionStorage.setItem("xorus-recent:"+uid,JSON.stringify([id,...recent(uid).filter(x=>x!==id)].slice(0,5)));}catch{}
}

type FinderAI = {
  active:boolean;
  busy:boolean;
  onToggle:()=>void;
  onSubmit:()=>void;
  onClear:()=>void;
};

export function Finder({category,ai,uid=0,route,mobile,hits,onCommand,query,change,onSearch,onService}:{category?:string;ai?:FinderAI;onSearch?:(category:string)=>void;onService?:(item:TaskHit)=>void;query:string;change:(q:string)=>void;uid?:number;route:string;mobile?:boolean;hits?:TaskHit[];onCommand?:()=>void}){

  const [focus,setFocus]=useState(false),[selected,select]=useState(-1);
  const input=useRef<HTMLInputElement>(null);
  const id=useId();
  const [recentIds,setRecent]=useState<number[]>([]);
  const typed=!!query.trim();
  const results=typed ? (hits?.slice(0,5)||[]) :
    recentIds.map(n=>hits?.find(t=>t.id===n)).filter((t):t is TaskHit=>!!t);
  const show=!!(!ai?.active && focus && route==="/" && hits && results.length);
  const active=show?results[selected]:undefined;
  const services=route==="/services";
  const label=(services?"Поиск услуг":"Поиск объявлений")+(category?": "+category:"");
  const {w}=useWide();
  const placeholder=ai?.active?"Опиши задачу…":mobile?(w<375||category ? (services?"Поиск услуг":"Поиск") : label):
    services?"Найти услугу":ai?"Найти объявление или описать для ИИ":"Найти объявление";
  useEffect(()=>{
    const el=input.current;
    if(!mobile||!el||el.value||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    el.getAnimations().forEach(a=>a.cancel());
    el.animate([{opacity:.42},{opacity:1}],{duration:230});
  },[placeholder,mobile]);
  function open(){setRecent(recent(uid));select(-1);setFocus(true);}
  function close(){select(-1);setFocus(false);}
  function choose(task:TaskHit){
    if(typed)onSearch?.(task.cat);
    input.current?.blur();close();
    if(task.id<0&&onService){onService(task);return;}
    location.hash="#/task/"+task.id;
  }
  function submit(){
    if(typed && results.length)onSearch?.(results[0].cat);
    input.current?.blur();close();
    if(route!=="/" && !services)location.hash="#/";
    else if(typed)document.querySelector(services?".market":".discovery-tabs")?.scrollIntoView({block:"start"});
  }
  useEffect(()=>{close();},[route,uid]);
  useEffect(()=>{
    if(active)document.getElementById(id+"-"+active.id)?.scrollIntoView({block:"nearest"});
  },[active?.id,id]);
  return <div onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))close();}} className={"search finder"+(mobile?" mobile-finder":"")}>
    <Icon n="search" s={mobile?20:18}/>
    <input ref={input} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={show}
      aria-controls={show?id:undefined} aria-activedescendant={active?id+"-"+active.id:undefined}
      placeholder={placeholder} value={query} maxLength={100} autoComplete="off" enterKeyHint="search"
      onFocus={open} onClick={()=>{if(!focus)open();}}
      onChange={e=>{change(e.target.value);select(-1);setFocus(true);}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return;
        if(e.key==="Escape"){e.stopPropagation();e.preventDefault();e.currentTarget.blur();close();}
        if(e.key==="Enter"){
          e.preventDefault();
          if(ai?.active){
            if(!ai.busy && query.trim().length>=2){
              e.currentTarget.blur();
              ai.onSubmit();
            }
          }else if(active)choose(active);
          else submit();
        }
        if((e.key==="ArrowDown"||e.key==="ArrowUp")&&show&&results.length){
          e.preventDefault();
          select(e.key==="ArrowDown"?(selected+1)%results.length:selected<=0?results.length-1:selected-1);
        }
      }}/>
    {query?<button type="button" className="clear-query" aria-label="Очистить поиск" onMouseDown={e=>e.preventDefault()} onClick={()=>{if(ai?.active)ai.onClear();else change("");input.current?.focus();open();}}><Icon n="x" s={15}/></button>:!mobile&&<button type="button" className="kbd kbd-btn" aria-label="Быстрый поиск и команды" title={shortcut} onMouseDown={e=>e.preventDefault()} onClick={()=>{close();onCommand?.();}}>{shortcut}</button>}
    {ai && <button type="button" className="finder-ai" aria-label="ИИ-поиск"
      aria-pressed={ai.active} disabled={ai.busy} onClick={()=>{
        close();
        ai.onToggle();
        if(!ai.active && query.trim().length<2)input.current?.focus();
      }}>{ai.busy?"…":"✦ ИИ"}</button>}
    {show && <div className="suggest" onMouseDown={e=>e.preventDefault()}>
      <div className="suggest-title">{typed?"Найдено · "+hits!.length:"Недавно открывали"}
        {typed?<span>Бюджет</span>:<button onClick={()=>{try{sessionStorage.removeItem("xorus-recent:"+uid);}catch{}setRecent([]);close();}}>Очистить</button>}
      </div>
      <div role="listbox" id={id} aria-label="Задачи">
        {results.map((t,i)=><div key={t.id} role="option" aria-selected={selected===i} id={id+"-"+t.id} onClick={()=>choose(t)}>
          <div><b>{t.title}</b><small>{t.cat} · {t.days} {plural(t.days,"день","дня","дней")}</small></div>
          <strong className="num">{rub(t.price)}</strong>
        </div>)}
      </div>
      {typed && results.length>0 && <button className="all-hits" onClick={submit}>К результатам <Icon n="chev" s={15}/></button>}
    </div>}
  </div>;
}

export function ShareTask({task}:{task:TaskHit & {shareUrl?:string}}){
  const [manual,setManual]=useState(false);
  const ownShare = task.shareUrl === "https://xorus-api.pitlane-taksimaga.workers.dev/task/"+task.id;
  const url=ownShare && location.hostname==="dsssssz.github.io" ? task.shareUrl! : location.origin+location.pathname+"#/task/"+task.id;
  async function share(){
    if(navigator.share){
      try{await navigator.share({title:"XORUS · "+task.title,url});return;}
      catch(e){if((e as Error).name==="AbortError")return;}
    }
    try{await navigator.clipboard.writeText(url);toast("Ссылка на задачу скопирована");}
    catch{setManual(true);}
  }
  return <>
    <button className="iconbtn share-task" aria-label="Поделиться задачей" title="Поделиться задачей" onClick={share}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 15V3m-4.5 4.5L12 3l4.5 4.5M7 10H5a1 1 0 0 0-1 1v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a1 1 0 0 0-1-1h-2"/>
      </svg>
    </button>
    {manual && <input className="input copy-link" aria-label="Скопируй ссылку на задачу" value={url} readOnly autoFocus onFocus={e=>e.currentTarget.select()} onBlur={()=>setManual(false)}/>}
  </>;
}

export function LoadingCards(){
  return <div className="loading-cards" role="status" aria-label="Загружаем задачи">
    {[0,1,2,3,4,5].map(i=><div className="placeholder-card" key={i} aria-hidden="true">
      <div><i/><i/></div><i/><span><i/><i/></span>
    </div>)}
  </div>;
}
