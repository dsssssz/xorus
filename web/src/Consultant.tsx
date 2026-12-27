import React,{useEffect,useSyncExternalStore,useRef,useState} from "react";
import {DotMatrixOrb} from "./DotMatrixOrb";
import {call} from "./api";
import {Sheet,rub,toast} from "./ui";

type Mode="analyze"|"hire"|"work"|"help";
type Match={id:number;serviceId?:number;kind:"service"|"task"|"executor";title:string;description:string;subtitle:string;price:number;reason:string;score:number};
type Result={refused:boolean;insight?:{headline:string;verdict:string;metrics:{label:string;value:string}[];bullets:string[]};reply:string;criteria:string[];items:Match[]};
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
const key="xorus_ai_companion_enabled";
const enabled=()=>localStorage.getItem(key)!=="false";
function subscribe(update:()=>void){
  window.addEventListener("storage",update);
  events.addEventListener("setting",update);
  return ()=>{window.removeEventListener("storage",update);events.removeEventListener("setting",update)};
}
export function CompanionSwitch(){
  const on=useSyncExternalStore(subscribe,enabled);
  return <button className="companion-setting" role="switch" aria-checked={on} onClick={()=>{
    localStorage.setItem(key,String(!on));events.dispatchEvent(new Event("setting"));
  }}>ИИ-компаньон XORUS<i/></button>;
}
function currentContext(){
  const [,tab,id]=location.hash.split("/");
  const taskId=tab==="task"?Number(id):undefined;
  const screen=document.querySelector(".finance")?"card":tab||"feed";
  const title=taskId?"Разбор задачи":screen==="profile"?"Разбор профиля":screen==="card"?"Анализ карты":screen==="feed"?"Анализ ленты":"Подбор XORUS";
  return {screen,tab,taskId,title};
}
export function Consultant(){
  const [actions,menu]=useState<Action[]>([]);
  const on=useSyncExternalStore(subscribe,enabled);
  const [session,start]=useState<{query:string;context:ReturnType<typeof currentContext>}|null>(null);
  useEffect(()=>{if(!on)start(null)},[on]);
  const open=(query="")=>{if(enabled())start({query,context:currentContext()})};
  const quickAt=useRef(0);
  useEffect(()=>{
    const show=(e:Event)=>open((e as CustomEvent).detail);
    const quick=(e:Event)=>{quickAt.current=Date.now();menu((e as CustomEvent).detail)};
    events.addEventListener("consult",show);
    events.addEventListener("quick",quick);
    return ()=>{events.removeEventListener("consult",show);events.removeEventListener("quick",quick)};
  },[]);
  return <>
    {on&&!session&&!actions.length&&<FloatingOrb open={()=>open()}/>}
    <Sheet open={!!actions.length} label="Быстрые действия" onClose={()=>{if(Date.now()-quickAt.current<500)return;menu([])}}>
      <div className="ai-quick">{actions.filter(([label])=>on||!label.includes("ИИ")).map(([label,run],i)=><button key={label} style={{animationDelay:i*55+"ms"}} onClick={()=>{menu([]);run()}}>{label}<span>↗</span></button>)}</div>
    </Sheet>
    <Sheet open={!!session} label={session?.context.title} onClose={()=>start(null)}>
      {session&&<ConsultForm {...session} close={()=>start(null)}/>}
    </Sheet>
  </>;
}

let selectedService:number|null=null;
export function consumeService(){const id=selectedService;selectedService=null;return id}

function FloatingOrb({open}:{open:()=>void}){
  const ref=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    let frame=0;
    function place(){
      frame=0;
      const tab=document.querySelector(".tabbar")?.getBoundingClientRect();
      const bottom=(tab?.height?tab.top:innerHeight)-60;
      const right=el.getBoundingClientRect().right;
      const surface=document.querySelector(".finance,.task-sheet.on,.drawer.on")||document.querySelector(".route-view");
      const obstacles=Array.from(surface?.querySelectorAll("button,a,input,textarea,img,h1,h2,h3,p,strong,b,small,span,[role=button],.tprice")??[])
        .map(n=>({box:n.getBoundingClientRect(),control:n.matches("button,a,input,textarea,[role=button]")}))
        .filter(({box:r})=>r.height&&r.right>right-50&&r.left<right+4&&r.bottom>0&&r.top<innerHeight)
        .sort((a,b)=>b.box.top-a.box.top);
      function fit(controlsOnly:boolean){
        let y=bottom;
        for(const {box:r,control} of obstacles){
          if((!controlsOnly||control)&&r.bottom>y-4&&r.top<y+50)y=r.top-52;
        }
        return y;
      }
      const clear=fit(false);
      let y=clear>=Math.min(190,bottom)?clear:fit(true);
      // Keep a visible gap from controls (e.g. card bookmarks) instead of touching them.
      for(let i=0;i<6;i++){
        const hit=obstacles.find(({box:r,control})=>control&&r.bottom>y-6&&r.top<y+52);
        if(!hit)break;
        y=hit.box.top-52;
      }
      el.style.visibility=y<60?"hidden":"";
      el.style.top=y+"px";
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(place)};
    const resizeObserver=new ResizeObserver(schedule);
    resizeObserver.observe(document.body);
    const routeView=document.querySelector(".route-view");
    if(routeView)resizeObserver.observe(routeView);
    document.fonts?.ready.then(schedule);
    const settle=[150,500,1200].map(ms=>window.setTimeout(schedule,ms));
    const observer=new MutationObserver(schedule);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
    window.addEventListener("scroll",schedule,true);
    window.addEventListener("resize",schedule);
    document.addEventListener("transitionend",schedule,true);
    place();
    return ()=>{observer.disconnect();resizeObserver.disconnect();settle.forEach(window.clearTimeout);document.removeEventListener("transitionend",schedule,true);cancelAnimationFrame(frame);window.removeEventListener("scroll",schedule,true);window.removeEventListener("resize",schedule)};
  },[]);
  return <button ref={ref} className="ai-float" aria-label="ИИ-компаньон XORUS" onClick={open}><DotMatrixOrb state="idle" size={34}/></button>;
}

function ConsultForm({query,context,close}:{query:string;context:ReturnType<typeof currentContext>;close:()=>void}){
  const [mode,setMode]=useState<Mode>(query?"work":"analyze");
  const [text,edit]=useState("");
  const [priority,rank]=useState(0);
  const [busy,wait]=useState(false);
  const [result,set]=useState<Result>();
  const [detail,inspect]=useState<Match>();
  const seq=useRef(0),last=useRef({value:"",mode});
  async function submit(value:string,p=priority,next=mode,save=false){
    if(!value.trim())return;
    const id=++seq.current;
    last.current={value,mode:next};
    wait(true);
    try{
      const data=await call<Result>("/ai/consult",{query:value,mode:next,priority:p,saveProfile:save,context});
      if(seq.current===id)set(data);
    }catch(e){if(id===seq.current)toast((e as Error).message)}
    finally{if(seq.current===id)wait(false)}
  }
  useEffect(()=>{void submit(query||context.title);return ()=>{seq.current++}},[]);
  function change(next:Mode){
    setMode(next);edit("");rank(0);set(undefined);
    void submit(next==="hire"?"Найди исполнителей":next==="work"?"Найди задачи":context.title,0,next);
  }
  const work=mode!=="hire";
  const chips=mode==="hire"?["Дизайн","Монтаж","ТГ-боты"]:mode==="analyze"&&context.taskId?["Оценить бюджет","Проверить риски","Усилить отклик"]:
    mode==="analyze"&&["profile","card"].includes(context.screen)?["Как поднять чек","Усилить профиль"]:["Лучшие под меня","Выше рынка","Быстрые задачи"];
  const insight=result?.insight;
  return <section className="ai-studio">
    <div className="ai-heading"><DotMatrixOrb size={40} state={busy?"analyzing":result?.refused?"refused":result?"insight":"idle"}/><b>{context.title}</b><button aria-label="Закрыть" onClick={close}>×</button></div>
    <div className="ai-tabs">{(["analyze","hire","work"] as Mode[]).map((m,i)=><button key={m} aria-pressed={mode===m} onClick={()=>change(m)}>{["Разбор","Заказчик","Исполнитель"][i]}</button>)}</div>
    <div className="ai-actions">{chips.map(c=><button key={c} onClick={()=>{rank(0);void submit(work?c:"Найди исполнителя: "+c,0,work?"analyze":"hire")}}>{c}</button>)}</div>
    <div className="ai-summary" aria-live="polite">
      {insight?<><h3>{insight.headline}</h3><p>{insight.verdict}</p>
        {!!insight.metrics.length&&<div className="ai-metrics">{insight.metrics.map(m=><div key={m.label}>{m.label}<b>{m.value}</b></div>)}</div>}
        {!!insight.bullets.length&&<ul>{insight.bullets.map(b=><li key={b}>{b}</li>)}</ul>}</>:<p>{result?.reply||(busy?"Анализирую…":"")}</p>}
      {!!result?.criteria.length&&<div className="ai-chips">{result.criteria.map((c,i)=><span key={c} style={{animationDelay:i*60+"ms"}}>{c}</span>)}</div>}
    </div>
    {!!result?.items.length&&<>
      <label className="ai-priority"><span>{work?"Срочнее":"Дешевле"}</span><span>{work?"Дороже":"Опытнее"}</span>
        <input aria-label="Приоритет" type="range" min="-1" max="1" step=".1" value={priority} onChange={e=>rank(+e.target.value)} onPointerUp={e=>submit(last.current.value,+e.currentTarget.value,last.current.mode)} onKeyUp={e=>{if(/^(Arrow|Home|End|Page)/.test(e.key))submit(last.current.value,priority,last.current.mode)}}/>
      </label>
      <div className="ai-track" key={result.items.map(x=>x.id).join("-")}>{result.items.map((x,i)=><article key={x.id} style={{animationDelay:i*65+"ms"}}>
        <div><i>{x.subtitle[0]}</i>{x.subtitle}<b>{rub(x.price)}</b></div>
        <h3>{x.title}</h3><small>{x.reason}</small>
        <button onClick={()=>inspect(x)}>Открыть</button>
      </article>)}</div>
    </>}
    <form className={"ai-bar"+(busy?" active":"")} onSubmit={e=>{e.preventDefault();document.activeElement instanceof HTMLElement&&document.activeElement.blur();void submit(text,priority,mode,true);edit("")}}>
      <input maxLength={500} aria-label="Запрос" value={text} placeholder="Вопрос о XORUS" onChange={e=>edit(e.target.value)}/>
      <button disabled={busy||!text.trim()} aria-label="Отправить">↑</button>
    </form>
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
