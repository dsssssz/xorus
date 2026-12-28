import { OperationPill } from "./OperationPill";
import React,{useEffect,useSyncExternalStore,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ParticleSphere} from "./ParticleSphere";
import {ApiError,call} from "./api";
import {Sheet,rub,useSheetLock} from "./ui";

type Mode="analyze"|"work";
type Match={id:number;serviceId?:number;kind:"service"|"task"|"executor";title:string;price:number;reason:string};
type Result={refused:boolean;reply:string;items:Match[]};
type Turn={role:"user"|"assistant";text:string};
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
      if(!e.isPrimary||e.button!==0||(e.target as Element).closest(".tcard button,.uw-card button"))return;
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
  return {screen,tab,taskId};
}
export function Consultant(){
  const [actions,menu]=useState<Action[]>([]);
  const on=useSyncExternalStore(subscribe,enabled);
  const serial=useRef(0);
  const [session,start]=useState<{id:number;query:string;context:ReturnType<typeof currentContext>}|null>(null);
  useEffect(()=>{if(!on)start(null)},[on]);
  const open=(query="")=>{if(enabled())start({id:++serial.current,query,context:currentContext()})};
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
    {session&&<ConsultForm key={session.id} {...session} close={()=>start(null)}/>}
  </>;
}

let selectedService:number|null=null;
export function consumeService(){const id=selectedService;selectedService=null;return id}

function FloatingOrb({open}:{open:()=>void}){
  const [slot,dock]=useState<HTMLElement|null>(null);
  React.useLayoutEffect(()=>{dock(document.getElementById("x-assistant-bottom-slot")||document.getElementById("x-assistant-slot"))});
  const orb=<button className="ai-float" aria-label="ИИ-компаньон XORUS" onClick={open}>
    <ParticleSphere variant="mini" state="idle" size={slot?.id==="x-assistant-bottom-slot"?48:slot?42:62}/>
  </button>;
  return slot?createPortal(orb,slot):orb;
}

type Recognition={
  lang:string;interimResults:boolean;continuous:boolean;
  start():void;stop():void;abort():void;
  onresult:(event:{results:SpeechRecognitionResultList})=>void;
  onend:()=>void;onerror:()=>void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};

function useVoice(send:(message:string)=>void,fallback:()=>void){
  const [listening,listen]=useState(false);
  const [transcript,show]=useState("");
  const [level,setLevel]=useState(0);
  const active=useRef<Recognition|null>(null);
  const cleanup=useRef(()=>{});
  const stopMeter=useRef(()=>{});
  useEffect(()=>()=>cleanup.current(),[]);
  function toggle(){
    if(active.current){
      stopMeter.current();
      active.current.stop();
      return;
    }
    const browser=window as SpeechWindow;
    const Speech=browser.SpeechRecognition||browser.webkitSpeechRecognition;
    if(!Speech){fallback();return}
    const rec=new Speech();
    active.current=rec;
    rec.lang="ru-RU";rec.interimResults=true;rec.continuous=false;
    let stream:MediaStream|undefined,audio:AudioContext|undefined,frame=0;
    const stopTracks=(source:MediaStream)=>source.getTracks().forEach(track=>track.stop());
    function disconnect(){
      cancelAnimationFrame(frame);
      if(stream)stopTracks(stream);
      if(audio)void audio.close();
      stream=undefined;audio=undefined;
    }
    let metering=true;
    stopMeter.current=()=>{metering=false;disconnect()};
    cleanup.current=()=>{
      active.current=null;
      disconnect();
      rec.abort();
    };
    function finish(){
      cleanup.current=()=>{};
      active.current=null;disconnect();listen(false);show("");setLevel(0);
    }
    rec.onresult=e=>{
      if(active.current!==rec)return;
      const result=e.results[e.results.length-1],message=result[0].transcript.trim();
      if(result.isFinal){
        finish();rec.abort();
        if(message)send(message);
      }else show(message);
    };
    rec.onend=()=>{if(active.current===rec)finish()};
    rec.onerror=()=>{if(active.current===rec){finish();fallback()}};
    listen(true);
    try{rec.start()}catch{rec.onerror();return}
    async function meter(){
      try{
        const source=await navigator.mediaDevices?.getUserMedia({audio:true});
        if(!source)return;
        if(!metering||active.current!==rec){stopTracks(source);return}
        stream=source;
        audio=new AudioContext();
        const analyser=audio.createAnalyser();
        analyser.fftSize=512;
        audio.createMediaStreamSource(stream).connect(analyser);
        const samples=new Uint8Array(analyser.fftSize);
        function sample(){
          analyser.getByteTimeDomainData(samples);
          let power=0;
          for(const value of samples)power+=(value-128)**2;
          setLevel(Math.min(1,Math.sqrt(power/samples.length)/16));
          frame=requestAnimationFrame(sample);
        }
        sample();
      }catch{disconnect()} // Recognition can still work without a separate audio meter.
    }
    void meter();
  }
  return {listening,level,transcript,toggle};
}

function ConsultForm({query,context,close}:{query:string;context:ReturnType<typeof currentContext>;close:()=>void}){
  const [keyboard,toggleKeyboard]=useState(false);
  const [text,edit]=useState("");
  const [priority,rank]=useState(0);
  const [busy,wait]=useState(false);
  const [result,set]=useState<Result>();
  const [error,setError]=useState("");
  const panel=useSheetLock(true);
  const dialog=useRef<HTMLDivElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const seq=useRef(0),last=useRef<{value:string;mode:Mode;priority?:number}>({value:"",mode:"analyze"});
  const history=useRef<Turn[]>([]);
  async function submit(value:string,mode:Mode="analyze",priority?:number){
    if(!value.trim())return;
    const id=++seq.current;
    const query=value==="Разбор карты"?"Анализ карты":value.trim();
    // Adjusting the slider replaces this answer without adding a duplicate exchange.
    const previous=priority===undefined?history.current:history.current.slice(0,-2);
    last.current={value,mode,priority};
    rank(priority??0);wait(true);setError("");set(undefined);
    try{
      const data=await call<Result>("/ai/consult",{query,mode,priority:priority??0,saveProfile:false,context,history:previous});
      if(seq.current!==id)return;
      if(typeof data.reply!=="string"||!data.reply.trim()||!Array.isArray(data.items)){
        setError("Не удалось прочитать ответ XORUS.");
        return;
      }
      history.current=[...previous.slice(-4),{role:"user",text:query},{role:"assistant",text:data.reply}];
      set(data);
    }catch(e){
      if(id===seq.current)setError(e instanceof ApiError && /[а-яё]/i.test(e.message)?e.message:"Не удалось получить ответ XORUS.");
    }finally{if(seq.current===id)wait(false)}
  }
  useEffect(()=>{content.current?.scrollTo(0,keyboard ? content.current.scrollHeight : 0)},[result,error,busy,keyboard]);
  const voice=useVoice(message=>void submit(message),()=>toggleKeyboard(true));
  useEffect(()=>{
    const el=dialog.current!;
    const viewport=window.visualViewport;
    const frame=panel.current!;
    let t1=0,t2=0;
    function syncViewport(){
      const focused=!!document.activeElement?.matches(".ai-input input");
      const shrunk=!!(viewport&&viewport.height<window.innerHeight*.8);
      const kb=focused||shrunk;
      el.dataset.kb=kb?"1":"0";
      if(viewport&&kb){
        frame.style.height=Math.round(viewport.height)+"px";
        if(viewport.offsetTop>0)window.scrollTo(0,0);
      }else{
        frame.style.height="";
      }
    }
    function onFocus(){
      syncViewport();
      window.clearTimeout(t1);window.clearTimeout(t2);
      t1=window.setTimeout(syncViewport,80);
      t2=window.setTimeout(syncViewport,280);
    }
    function onKey(e:KeyboardEvent){if(e.key==="Escape"){e.preventDefault();close()}}
    syncViewport();
    viewport?.addEventListener("resize",syncViewport);
    viewport?.addEventListener("scroll",syncViewport);
    el.addEventListener("focusin",onFocus);
    el.addEventListener("focusout",onFocus);
    window.addEventListener("keydown",onKey);
    void submit(query,"work");
    return ()=>{
      seq.current++;
      window.clearTimeout(t1);window.clearTimeout(t2);
      viewport?.removeEventListener("resize",syncViewport);
      viewport?.removeEventListener("scroll",syncViewport);
      el.removeEventListener("focusin",onFocus);
      el.removeEventListener("focusout",onFocus);
      window.removeEventListener("keydown",onKey);
    };
  },[]);
  const chips=context.taskId?["Оценить бюджет","Проверить риски","Разбери задачу"]:
    ["profile","card"].includes(context.screen)?["Как поднять чек","Усилить профиль","Разбор карты"]:["Лучшие под меня","Выше рынка","Разбери задачу"];
  const answer=!busy&&!voice.listening?result:undefined;
  const work=answer?.items[0]?.kind==="task";
  const state=voice.listening?"listening":busy?"analyzing":answer?.refused?"refused":answer?"speaking":"idle";
  function openMatch(item:Match){
    if(item.kind!=="task")selectedService=item.serviceId??item.id;
    close();location.hash=item.kind==="task"?"/task/"+item.id:"/services";
    window.dispatchEvent(new Event("consultSelection"));
  }
  return createPortal(<div ref={dialog} className={keyboard?"ai-studio text-chat":"ai-studio"} role="dialog" aria-modal="true" aria-label="XORUS">
    <div ref={panel} className="ai-viewport">
      <div className="ai-status">
        {keyboard && <ParticleSphere variant="mini" state={state} size={72}/>}
        <OperationPill phase={busy?"processing":error?"error":answer?"success":voice.listening?"pending":"idle"}
          label={busy?"Обрабатываем запрос…":error?"Ответ недоступен":answer?"Ответ получен":voice.listening?"Слушаю…":"ИИ-компаньон XORUS"}
          onRetry={()=>void submit(last.current.value,last.current.mode,last.current.priority)} />
      </div>
      <div className={"ai-content"+(answer||error?" answered":"")} ref={content}>
        {keyboard ? <>
          {!history.current.length && !busy && <p className="chat-turn">Подберу задачу или исполнителя по бюджету.</p>}
          {history.current.slice(0,answer?-1:undefined).map((turn,i)=><p key={i} className={"chat-turn "+turn.role}>{turn.text}</p>)}
          {busy && <p className="chat-turn user">{last.current.value}</p>}
        </> : <div className="ai-orbit"><ParticleSphere state={state} size={264} interactive audioLevel={voice.level}/></div>}
        {state==="idle"&&!error&&<div className="ai-actions">{chips.map(c=><button key={c} onClick={()=>submit(c)}>{c}</button>)}</div>}
        {error&&<div className="ai-answer" role="alert"><p>{error}</p></div>}
        {answer&&<div className="ai-answer" aria-live="polite">
          <p>{answer.reply}</p>
          {!!answer.items.length&&<>
            <label className="ai-priority">{work?"Срочнее":"Дешевле"}
              <input aria-label="Приоритет" type="range" min="-1" max="1" step=".1" value={priority} onChange={e=>rank(+e.target.value)}
                onPointerUp={e=>submit(last.current.value,last.current.mode,+e.currentTarget.value)}
                onKeyUp={e=>{if(/^(Arrow|Home|End|Page)/.test(e.key))submit(last.current.value,last.current.mode,priority)}}/>
              {work?"Дороже":"Опытнее"}
            </label>
            <div className="ai-track">{answer.items.map(x=><article key={x.id}>
              <b>{rub(x.price)}</b><h3>{x.title}</h3><small>{x.reason}</small>
              <button onClick={()=>openMatch(x)}>Открыть</button>
            </article>)}</div>
          </>}
        </div>}
      </div>
      {voice.transcript&&<div className="ai-transcript">{voice.transcript}</div>}
      {keyboard&&<form className={"ai-input"+(busy?" active":"")} onSubmit={e=>{
        e.preventDefault();if(!busy&&text.trim()){void submit(text);edit("");e.currentTarget.querySelector("input")?.blur()}
      }}>
        <input autoFocus maxLength={500} aria-label="Запрос" value={text} placeholder="Спросить XORUS" onChange={e=>edit(e.target.value)}/>
        <button disabled={busy||!text.trim()} aria-label="Отправить">↑</button>
      </form>}
      <div className="ai-controls">
        <button aria-label="Клавиатура" aria-pressed={keyboard} disabled={voice.listening} onClick={()=>toggleKeyboard(!keyboard)}>
          <svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8"/></svg>
        </button>
        <button className="ai-mic" aria-label="Голосовой ввод" aria-pressed={voice.listening} disabled={busy} onClick={()=>{toggleKeyboard(false);voice.toggle()}}>
          <svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/></svg>
        </button>
        <button aria-label="Закрыть" onClick={close}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
    </div>
  </div>,document.body);
}
