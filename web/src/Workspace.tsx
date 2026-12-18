import React,{useState} from "react";
import {dateTime,rub,Icon} from "./ui";
import type {Deal,Offer} from "./offer";
import {normalizeWatch,type Watch} from "../../shared/feed";
import {useList} from "./preferences";

function searchName(w:Watch){
  const budgets:Record<string,string>={lt1:"до 999 ₽","1-3":"1 000–2 999 ₽",gt3:"от 3 000 ₽"};
  return [w.q&&"«"+w.q+"»",w.cat,budgets[w.budget],w.days?(w.days===1?"за день":"до "+w.days+" дней"):"",w.easy&&"без опыта"].filter(Boolean).join(" · ");
}
export function SearchAlerts({uid,filters,restore}:{uid:number;filters:Watch;restore:(w:Watch)=>void}){
  const [items,toggle]=useList(uid,"watches");
  const w=normalizeWatch(filters);
  const existing=items.some(x=>JSON.stringify(x)===JSON.stringify(w));
  const [open,setOpen]=useState(false);
  return <section className="alert-search">
    <button className="tool-link" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Icon n="bell" s={17}/> Сохранённые поиски · {items.length}
    </button>
    {w&&!existing&&<button className="tool-link" onClick={()=>{toggle(w);setOpen(true);}}>Уведомлять о новых</button>}
    {open&&<div className="search-panel">
      <p>{!w?"Задай категорию, бюджет, срок или запрос до 80 символов. ":""}Уведомления приходят о новых задачах. До пяти поисков.</p>
      {items.map(item=><div key={JSON.stringify(item)}>
        <button onClick={()=>restore(item)}>{searchName(item)}</button>
        <button aria-label={"Удалить поиск "+searchName(item)} onClick={()=>toggle(item)}><Icon n="x" s={18}/></button>
      </div>)}
    </div>}
  </section>;
}
export function CustomerStats({stats:s}:{stats:{closed:number;paid:number;repeatOrders:number;replyMinutes:number|null}}){
  const minutes=s.replyMinutes;
  return <div className="customer-stats">
    <span><b>{s.closed?Math.round(s.paid/s.closed*100)+"%":"—"}</b>{s.closed?"оплачено ("+s.paid+" из "+s.closed+")":"нет закрытых сделок"}</span>
    <span><b>{minutes==null?"—":minutes<60?minutes+" мин":Math.round(minutes/60)+" ч"}</b>первый ответ</span>
    <span><b>{s.repeatOrders}</b>повторных заказов</span>
  </div>;
}
export function TermsLog({chat:c}:{chat:any}){
  const bids=c.bids?.length?c.bids:c.bid?[c.bid]:[];
  const items=[
    ...bids.map((b:any)=>({...b,label:"Исполнитель"})),
    ...c.offers.map((o:Offer)=>({amount:o.amount,days:o.days,at:o.createdAt,label:"Заказчик",note:o.doneText})),
    ...c.offers.filter((o:Offer)=>o.decidedAt).map((o:Offer)=>({at:o.decidedAt,label:o.status==="accepted"?"Принято":o.status==="withdrawn"?"Отозвано":"Отклонено"}))
  ].sort((a,b)=>(a.at||0)-(b.at||0));
  if(!items.length||c.view!=="open"||c.restricted)return null;
  return <details className="terms-log">
    <summary>История условий</summary>
    <div><p>Задача · <b>{rub(c.task.price)} · {c.task.days} дн.</b></p>
      {items.map((e,i)=><p key={i}>{e.at&&<small>{dateTime(e.at)}</small>}{e.label}
        {e.amount&&<b> · {rub(e.amount)} · {e.days} дн.</b>}{e.note&&<span>{e.note}</span>}
      </p>)}
    </div>
  </details>;
}
// Group deadlines in Moscow time, matching dateTime() in chats and deals.
const moscow=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Moscow",year:"numeric",month:"numeric",day:"numeric"});
function calendarDate(t:number){
  const parts=Object.fromEntries(moscow.formatToParts(t).map(p=>[p.type,+p.value]));
  return new Date(parts.year,parts.month-1,parts.day,12);
}
const dayKey=(t:number)=>calendarDate(t).toDateString();
const monthKey=(d:Date)=>d.getFullYear()*12+d.getMonth();
export function Deadlines({deals}:{deals:Deal[]}){
  const active=deals.filter(d=>d.stage==="held"&&d.dueAt>0).sort((a,b)=>a.dueAt-b.dueAt);
  const [month,choose]=useState<number|null>(null);
  const [selected,select]=useState("");
  if(!active.length)return null;
  const today=calendarDate(Date.now());
  const next=active.find(d=>d.dueAt>=Date.now())||active[0];
  const m=month??monthKey(calendarDate(next.dueAt));
  const start=new Date(Math.floor(m/12),m%12,1);
  const offset=(start.getDay()+6)%7;
  const count=new Date(start.getFullYear(),start.getMonth()+1,0).getDate();
  const current=active.filter(d=>monthKey(calendarDate(d.dueAt))===m);
  const dueDays=new Set(current.map(d=>dayKey(d.dueAt)));
  const focus=current.some(d=>dayKey(d.dueAt)===selected)?selected:"";
  const move=(step:number)=>{choose(m+step);select("");};
  return <details className="deadline-calendar card">
    <summary>Календарь сроков · {active.length}<span>{active[0].dueAt<Date.now()?"Есть просрочка":dateTime(next.dueAt)}</span></summary>
    <div className="calendar-inner">
      <section>
        <div className="month"><button aria-label="Предыдущий месяц" onClick={()=>move(-1)}>‹</button>
          <b>{start.toLocaleDateString("ru-RU",{year:"numeric",month:"long"})}</b>
          <button aria-label="Следующий месяц" onClick={()=>move(1)}>›</button></div>
        <div className="days">
          {"Пн Вт Ср Чт Пт Сб Вс".split(" ").map(x=><span key={x}>{x}</span>)}
          {Array.from({length:count},(_,i)=>{
            const key=new Date(start.getFullYear(),start.getMonth(),i+1).toDateString();
            const n=dueDays.has(key);
            return <button key={key} style={!i?{gridColumnStart:offset+1}:undefined} disabled={!n} aria-current={key===today.toDateString()?"date":undefined}
              aria-pressed={key===focus} onClick={()=>select(key===focus?"":key)}>{i+1}</button>;
          })}
        </div>
      </section>
      <section className="due-list">
        {!current.length&&<p>В этом месяце сроков нет</p>}
        {current.filter(d=>!focus||dayKey(d.dueAt)===focus).map(d=><a href={"#/deal/"+d.id} key={d.id}>
          <small>{d.frozen?"На проверке · ":d.dueAt<Date.now()?"Просрочено · ":"Сдать до "}{dateTime(d.dueAt)} МСК</small>
          <b>{d.title}</b><span>{d.other} · {rub(d.payout)}</span>
        </a>)}
      </section>
    </div>
  </details>;
}
