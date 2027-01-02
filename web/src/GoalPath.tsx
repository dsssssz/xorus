import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {TASK_MIN} from "../../shared/delivery";
import {call} from "./api";
import {Icon, PlatinumX, rub, plural} from "./ui";
import {goalKey, shortlist, type Goal, type GoalFields, type GoalListing, type GoalMode} from "./goal";
import "./goal.css";

type Props={
  uid:number; cats:string[]; cat:string; days:number; minBudget:number|null; maxBudget:number|null;
  proceed:(goal:Goal)=>void; openService:(row:GoalListing)=>void;
};
type Step={mode:GoalMode; review:boolean};
function readStep():Step|null {
  const step=history.state?.xorusGoal;
  return step?.mode==="earn"||step?.mode==="hire" ? step : null;
}
function initial(p:Props,mode:GoalMode):GoalFields {
  const amount=mode==="earn"?p.minBudget:p.maxBudget;
  const empty={cat:p.cat,price:amount?String(amount):"",days:p.days?String(p.days):"",title:"",result:"",acceptance:""};
  try {
    const saved=JSON.parse(sessionStorage.getItem(goalKey(p.uid,mode))||"null");
    if(saved && Object.keys(empty).every(k=>typeof saved[k]==="string"))return saved;
  }catch{}
  return empty;
}
function valid(f:GoalFields,earn:boolean,cats:string[]){
  return cats.includes(f.cat) && /^\d+$/.test(f.price) && +f.price>=TASK_MIN && +f.price<=50000 &&
    /^\d+$/.test(f.days) && +f.days>=1 && +f.days<=30 &&
    (earn || (f.title.trim().length>=5 && f.result.trim() && f.acceptance.trim()));
}

// No free text leaves the editor. Only catalog filters and public IDs are sent.
async function find(goal:Goal,uid:number) {
  const {cat,price,days}=goal.fields;
  const params=new URLSearchParams({cat,days,page:"1"});
  if(goal.mode==="hire"){
    params.set("summary","1");
    params.set("sort","cheap");
    const {services}=await call((uid?"/services?":"/public/services?")+params);
    if(!Array.isArray(services))throw Error();
    return shortlist(services,goal,uid);
  }
  params.set("minBudget",price);
  params.set("sort","fast");
  const {tasks}=await call("/public/task-feed?"+params);
  if(!Array.isArray(tasks))throw Error();
  const candidates=shortlist(tasks,goal,0);
  if(!uid || !candidates.length)return candidates;
  // Intersect public availability with account restrictions, own tasks and existing replies.
  params.set("ids",tasks.map((t:GoalListing)=>t?.id).filter(Number.isSafeInteger).join(","));
  const account=await call("/task-feed?"+params);
  if(!Array.isArray(account.tasks))throw Error();
  const ids=new Set(tasks.map((t:GoalListing)=>t?.id));
  return shortlist(account.tasks.filter((t:GoalListing)=>ids.has(t.id)),goal,uid);
}

export function GoalPath(p:Props) {
  const [step,setStep]=useState(readStep);
  const [fields,setFields]=useState(()=>initial(p,step?.mode??"earn"));
  const [volatile,warn]=useState(false);
  const [invalid,report]=useState(false);
  const entry=useRef<HTMLDivElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const previous=useRef<GoalMode|null>(null);
  useEffect(()=>{
    function back(){
      if(location.hash.startsWith("#/task/"))return;
      const next=readStep();
      if(next)setFields(initial(p,next.mode));
      setStep(next);
    }
    window.addEventListener("popstate",back);
    return ()=>window.removeEventListener("popstate",back);
  },[p.uid,p.cat,p.minBudget,p.maxBudget,p.days]);
  useLayoutEffect(()=>{
    if(step){
      heading.current?.focus({preventScroll:true});
      entry.current?.scrollIntoView({block:"start"});
    }else if(previous.current)entry.current?.querySelector<HTMLButtonElement>('[data-goal="'+previous.current+'"]')?.focus();
    previous.current=step?.mode??null;
  },[step]);
  function move(next:Step){
    report(false);
    const state={...history.state,xorusGoal:next};
    if(step)history.replaceState(state,"");
    else history.pushState(state,"");
    if(next.mode!==step?.mode)setFields(initial(p,next.mode));
    setStep(next);
  }
  function change(patch:Partial<GoalFields>){
    const updated={...fields,...patch};
    setFields(updated);
    try{sessionStorage.setItem(goalKey(p.uid,step!.mode),JSON.stringify(updated));warn(false)}catch{warn(true)}
  }
  const earn=step?.mode==="earn";
  const review=step?.review && valid(fields,earn,p.cats);
  return <section className="goal-path" aria-label="От цели к действию" onKeyDown={e=>{
    if(step && e.key==="Escape" && !e.nativeEvent.isComposing){e.preventDefault();history.back()}
  }}>
    <div ref={entry} className="goal-entry">
      <PlatinumX h={14}/>
      {(["earn","hire"] as const).map(mode=><button type="button" key={mode} data-goal={mode}
        aria-expanded={step?.mode===mode} onClick={()=>step?.mode===mode?history.back():move({mode,review:false})}>
        {mode==="earn"?"Хочу заработать":"Нужен исполнитель"}
      </button>)}
    </div>
    {step && <div className="goal-body" key={step.mode+!!review}>
      <div className="goal-head">
        <h2 tabIndex={-1} ref={heading}>{earn?(review?"Подбор задач":"Какие задачи искать?"):(review?"Черновик задачи":"Что нужно сделать?")}</h2>
        <button type="button" aria-label="Свернуть цель" onClick={()=>history.back()}><Icon n="x" s={18}/></button>
      </div>
      {volatile && <small role="alert">Хранилище недоступно. После обновления поля очистятся.</small>}
      {review ? <GoalResults {...p} goal={{mode:step.mode,fields}} edit={()=>move({...step,review:false})}/> :
      <form onSubmit={e=>{
        e.preventDefault();
        if(valid(fields,earn,p.cats)){change({});move({...step,review:true})}
        else report(true);
      }}>
        {!earn && <label>Задача<input required minLength={5} maxLength={90} placeholder="Сделать обложку подкаста"
          value={fields.title} onChange={e=>change({title:e.target.value})}/></label>}
        <label>{earn?"Мой навык":"Категория"}
          <select required value={fields.cat} onChange={e=>change({cat:e.target.value})}>
            <option value="">Выбери направление</option>
            {p.cats.map(cat=><option key={cat}>{cat}</option>)}
          </select>
        </label>
        {!earn && <>
          <label>Нужный результат<textarea required rows={2} maxLength={600} placeholder="Два варианта обложки в JPG"
            value={fields.result} onChange={e=>change({result:e.target.value})}/></label>
          <label>Как проверить работу<textarea required rows={2} maxLength={440} placeholder="Квадрат 1500 × 1500, текст читается на телефоне"
            value={fields.acceptance} onChange={e=>change({acceptance:e.target.value})}/></label>
        </>}
        <div className="goal-pair">
          <label>{earn?"Бюджет от, ₽":"Бюджет, ₽"}<input required type="number" inputMode="numeric" min={TASK_MIN} max={50000}
            placeholder="1 500" value={fields.price} onChange={e=>change({price:e.target.value})}/></label>
          <label>{earn?"Срок до (дн.)":"Срок, дней"}<input required type="number" inputMode="numeric" min={1} max={30}
            placeholder="3" value={fields.days} onChange={e=>change({days:e.target.value})}/></label>
        </div>
        <small>{earn?"Покажем до трёх задач с подходящим бюджетом и сроком.":"Без контактов и личных данных. Черновик останется в этой вкладке."}</small>
        {invalid && !valid(fields,earn,p.cats) && <small role="alert">Проверь поля. В названии нужно хотя бы 5 символов, в остальных полях — текст или целое число.</small>}
        <button className="goal-primary">{earn?"Подобрать задачи":"Собрать черновик"} <span aria-hidden="true">→</span></button>
      </form>}
    </div>}
  </section>;
}

function GoalResults({goal,uid,proceed,edit,openService}:Props & {goal:Goal; edit:()=>void}){
  const [rows,show]=useState<GoalListing[]|null>();
  const [revision,retry]=useState(0);
  const {fields:f,mode}=goal;
  const earn=mode==="earn";
  useEffect(()=>{
    let current=true;
    show(undefined);
    const timer=setTimeout(()=>find({mode,fields:f},uid).then(data=>{if(current)show(data)}).catch(()=>{if(current)show(null)}),120);
    return ()=>{current=false;clearTimeout(timer)};
  },[mode,f,uid,revision]);
  return <>
    <div className="goal-summary">
      <p>{f.cat} · {earn?"от ":""}{rub(+f.price)} · до {f.days} дн.</p>
      <button onClick={edit}>Изменить</button>
    </div>
    {!earn && <div className="goal-brief">
      <strong>{f.title}</strong>
      <p><b>Результат</b> {f.result}</p>
      <p><b>Приёмка</b> {f.acceptance}</p>
      <button className="goal-primary" onClick={()=>proceed(goal)}>{uid?"Открыть форму задачи":"Войти и открыть форму"} →</button>
      <small>Публикация только после твоего подтверждения.</small>
    </div>}
    <div className="goal-list" aria-live="polite">
      {rows===undefined?<p>Ищем {earn?"задачи":"услуги"}…</p>:
        rows===null?<><p>Не удалось загрузить объявления.</p><button onClick={()=>retry(n=>n+1)}>Повторить поиск</button></>:
        !rows.length?<p>{earn?"Среди проверенных задач совпадений нет. Измени сумму или срок.":"Среди проверенных услуг нет совпадений по условиям."}</p>:
        <>
          <small>{earn?"Совпали навык, бюджет и срок":"Услуги в этой категории в пределах бюджета и срока"}</small>
          {rows.map(row=>{
            const content=<><strong>{row.title}</strong><span>{rub(row.price)} · {row.days} {plural(row.days,"день","дня","дней")} ↗</span></>;
            return earn?<a key={row.id} href={"#/task/"+row.id}>{content}</a>:
              <button key={row.id} onClick={()=>openService(row)}>{content}</button>;
          })}
        </>}
    </div>
    {earn && rows?.length===0 && <div className="goal-actions">
      <button onClick={()=>proceed(goal)}>Черновик услуги</button><a href="#/radar">Открыть Радар ↗</a>
    </div>}
  </>;
}
