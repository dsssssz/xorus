import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {auth,call} from "./api";
import {Sheet,rub,toast} from "./ui";

type Mode="hire"|"work"|"help";
type Match={id:number;serviceId?:number;kind:"service"|"task"|"executor";title:string;description:string;subtitle:string;price:number;reason:string;score:number};
type Result={reply:string;criteria:string[];items:Match[]};
type Action=[string,()=>void];
const events=new EventTarget();
export function consult(query=""){
  events.dispatchEvent(new CustomEvent("consult",{detail:query}));
}
export function usePress(actions:Action[]){
  const state=useRef({x:0,y:0,timer:0,skip:0});
  const g=state.current;
  const cancel=()=>{window.clearTimeout(g.timer);window.removeEventListener("scroll",cancel,true)};
  useEffect(()=>cancel,[]);
  return {
    onPointerDown(e:React.PointerEvent){
      cancel();
      if(!e.isPrimary||e.button!==0||(e.target as Element).closest(".tcard button"))return;
      g.x=e.clientX;g.y=e.clientY;g.skip=0;
      window.addEventListener("scroll",cancel,true);
      g.timer=window.setTimeout(()=>{
        cancel();
        g.skip=Date.now()+1000;
        events.dispatchEvent(new CustomEvent("quick",{detail:actions}));
      },420);
    },
    onPointerMove(e:React.PointerEvent){if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>8)cancel()},
    onPointerUp:cancel,onPointerCancel:cancel,onPointerLeave:cancel,
    onContextMenu(e:React.MouseEvent){e.preventDefault()},
    onClickCapture(e:React.MouseEvent){if(g.skip>Date.now()){e.stopPropagation();e.preventDefault()}}
  };
}
export function Consultant(){
  const [actions,menu]=useState<Action[]>([]);
  const [session,start]=useState<{query:string;origin?:DOMRect}|null>(null);
  const quickAt=useRef(0);
  useEffect(()=>{
    const show=(e:Event)=>start({query:(e as CustomEvent).detail});
    const quick=(e:Event)=>{quickAt.current=Date.now();menu((e as CustomEvent).detail)};
    events.addEventListener("consult",show);
    events.addEventListener("quick",quick);
    return ()=>{events.removeEventListener("consult",show);events.removeEventListener("quick",quick)};
  },[]);
  return <>
    <button className="ai-launch" onClick={e=>start({query:"",origin:e.currentTarget.getBoundingClientRect()})}>ИИ</button>
    <Sheet open={!!actions.length} label="Быстрые действия" onClose={()=>{if(Date.now()-quickAt.current<500)return;menu([])}}>
      <div className="ai-quick">{actions.map(([label,run],i)=><button key={label} style={{animationDelay:i*55+"ms"}} onClick={()=>{menu([]);run()}}>{label}<span>↗</span></button>)}</div>
    </Sheet>
    <Sheet open={!!session} label="Консультант XORUS" onClose={()=>start(null)}>
      {session&&<ConsultForm {...session} close={()=>start(null)}/>}
    </Sheet>
  </>;
}

let selectedService:number|null=null;
export function consumeService(){const id=selectedService;selectedService=null;return id}

function ConsultForm({query,origin,close}:{query:string;origin?:DOMRect;close:()=>void}){
  const [mode,setMode]=useState<Mode>(query?"work":"hire");
  const [text,edit]=useState(query);
  const [priority,rank]=useState(0);
  const [busy,wait]=useState(false);
  const [result,set]=useState<Result>();
  const [detail,inspect]=useState<Match>();
  const seq=useRef(0),bar=useRef<HTMLFormElement>(null);
  const similar=useRef(!!query);
  async function submit(value=text,p=priority){
    if(!value.trim())return;
    const id=++seq.current;
    wait(true);
    try{
      const data=await call<Result>("/ai/consult",{query:value,mode,priority:p,saveProfile:!similar.current});
      if(seq.current===id)set(data);
    }catch(e){if(id===seq.current)toast((e as Error).message)}
    finally{if(seq.current===id)wait(false)}
  }
  useLayoutEffect(()=>{
    if(query)void submit();
    if(!origin||!bar.current||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const el=bar.current;
    const panel=el.closest<HTMLElement>(".sheet")!;
    const dest=el.getBoundingClientRect();
    const y=dest.top-panel.getBoundingClientRect().top+innerHeight-panel.offsetHeight;
    panel.style.transition="none";panel.style.transform="none";
    const a=el.animate([{transformOrigin:"top left",transform:`translate(${origin.left-dest.left}px,${origin.top-y}px) scale(${origin.width/dest.width},.8)`},{transformOrigin:"top left",transform:"none"}],{duration:480,easing:"cubic-bezier(.2,.85,.25,1.04)"});
    const clear=()=>{panel.style.removeProperty("transition");panel.style.removeProperty("transform")};
    a.onfinish=clear;
    return ()=>{a.cancel();clear()};
  },[]);
  function reset(){
    seq.current++;wait(false);set(undefined);similar.current=false;
  }
  async function change(next:Mode){
    reset();setMode(next);edit("");rank(0);
    const id=seq.current;
    if(next==="work"&&auth.token){
      try{const data=await call("/ai/consult/profile");if(id===seq.current)edit(data.profile?.query||"")}
      catch(e){toast((e as Error).message)}
    }
  }
  const work=mode==="work";
  const chips=result?.criteria??[text.match(/ТГ-бот|python|монтаж|дизайн|видео/i)?.[0],text.match(/(?:до|от) [\d ]+₽?/i)?.[0]].filter(Boolean);
  return <section className="ai-studio">
    <div className="ai-heading"><b>Консультант XORUS</b><button aria-label="Закрыть" onClick={close}>×</button></div>
    <div className="ai-tabs">{(["hire","work","help"] as Mode[]).map((m,i)=><button key={m} aria-pressed={mode===m} onClick={()=>change(m)}>{["Найти исполнителя","Найти задачу","По сайту"][i]}</button>)}</div>
    <form ref={bar} className={"ai-bar"+(!result||busy?" active":"")} onSubmit={e=>{e.preventDefault();document.activeElement instanceof HTMLElement&&document.activeElement.blur();void submit()}}>
      <textarea rows={2} maxLength={500} aria-label="Запрос" value={text} placeholder={work?"Навыки, сроки и минимальная цена":mode==="help"?"Вопрос о XORUS":"Задача, бюджет и сроки"} onChange={e=>{reset();edit(e.target.value)}}/>
      <button disabled={busy||!text.trim()} aria-label="Отправить">↑</button>
    </form>
    <div aria-live="polite" className={busy?"ai-thinking":""}>
      {(busy||result)&&<div className="ai-chips">{chips.map(c=><span key={c}>{c}</span>)}</div>}
      {(busy||result)&&<p>{busy?(mode==="help"?"Проверяю правила…":"Подбираю по критериям…"):result?.reply}</p>}
    </div>
    {!!result?.items.length&&<>
      <label className="ai-priority"><span>{work?"Срочнее":"Дешевле"}</span><span>{work?"Дороже":"Опытнее"}</span>
        <input aria-label="Приоритет" type="range" min="-1" max="1" step=".1" value={priority} onChange={e=>rank(+e.target.value)} onPointerUp={e=>submit(text,+e.currentTarget.value)} onKeyUp={e=>{if(/^(Arrow|Home|End|Page)/.test(e.key))submit()}}/>
      </label>
      <div className="ai-track" key={result.items.map(x=>x.id).join("-")}>{result.items.map((x,i)=><article key={x.id} style={{animationDelay:i*65+"ms"}}>
        <div><i>{x.subtitle[0]}</i>{x.subtitle}<b>{rub(x.price)}</b></div>
        <h3>{x.title}</h3><small>{x.reason}</small>
        <button onClick={()=>inspect(x)}>Открыть</button>
      </article>)}</div>
    </>}
    <Sheet open={!!detail} onClose={()=>inspect(undefined)} label="Совпадение">
      {detail&&<div className="ai-detail"><h2>{detail.title}</h2><p>{detail.subtitle} · {rub(detail.price)}</p><p>{detail.description}</p><p>{detail.reason}</p>
        <button className="btn black wide" onClick={()=>{
          if(detail.kind!=="task")selectedService=detail.serviceId??detail.id;
          close();location.hash=detail.kind!=="task"?"/services":"/task/"+detail.id;
          window.dispatchEvent(new Event("consultSelection"));
        }}>{work?"К задаче":"К услуге"}</button></div>}
    </Sheet>
  </section>;
}
