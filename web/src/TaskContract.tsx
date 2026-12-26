import React, {useRef,useState} from "react";
import {ago,CategoryIcon,Icon,plural,rub} from "./ui";
import {isTaskDeliveryFormat,taskDeliveryLabel} from "../../shared/delivery";

type Brief={id:number;status:string;cat:string;title:string;desc:string;days:number;price:number;createdAt:number;deliveryFormat?:string};
const statuses:Record<string,string>={hidden:"Скрыт",open:"Открыт",assigned:"В работе",active:"В работе",in_progress:"В работе",work:"В работе",done:"Завершён",completed:"Завершён",closed:"Закрыт",cancelled:"Отменён",dispute:"Спор",review:"На проверке"};
export function TaskContract({t,rates,beginner,compact}:{compact?:boolean;t:Brief;rates?:{withdraw:number;fee:number};beginner:boolean}){
  const age=ago(t.createdAt);
  return <>
    <header className="brief-head">
      <div>
        {!compact && <span><CategoryIcon name={t.cat} size={16}/>{t.cat}</span>}
        {t.status && t.status !== "open" && <b>{statuses[t.status] ?? t.status}</b>}
        {beginner && <span>Без опыта</span>}
        {!compact && <>{age}{age!=="только что" && " назад"}</>}</div>
      <h1>{t.title}</h1>
    </header>
    <div className="task-summary">
      <div><small>Бюджет</small><strong>{rub(t.price)}</strong></div>
      <div><small>{compact ? "Срок" : "Срок после удержания"}</small><strong>{t.days} {plural(t.days,"день","дня","дней")}</strong></div>
    </div>
    <section className="brief-spec"><h2>Что нужно сделать</h2><p>{t.desc}</p>{isTaskDeliveryFormat(t.deliveryFormat) && <p><b>Формат результата</b> · {taskDeliveryLabel(t.deliveryFormat)}</p>}</section>
    <details className="brief-cost num">
      <summary>Условия тестовой сделки</summary>
      <dl>
        <dt>Чистыми на баланс исполнителя <small>0% при получении</small></dt><dd>{rub(t.price)}</dd>
        {rates && <>
          <dt>Вывод на СБП (−{rates.withdraw}%)</dt><dd>{rub(t.price-Math.round(t.price*rates.withdraw/100))}</dd>
          <dt>К оплате заказчику (+{rates.fee}%)</dt><dd>{rub(t.price+Math.round(t.price*rates.fee/100))}</dd>
        </>}
        <dt>Автоприёмка</dt><dd>Через 72 часа после сдачи без спора</dd>
        <dt>Защита</dt><dd>Эскроу-сейф XORUS</dd>
      </dl>
      <small>Тестовый режим · реальных выплат нет</small>
    </details>
  </>;
}

export function ContractSwipeAction({onConfirm,labels}:{
  onConfirm:()=>Promise<boolean>;
  labels?:{ready:string;pending:string;sent:string};
}){
  const track=useRef<HTMLButtonElement>(null),thumb=useRef<HTMLSpanElement>(null),fill=useRef<HTMLSpanElement>(null);
  const gesture=useRef({id:-1,start:0,max:0,moved:false,fromThumb:false,pending:false});
  const g=gesture.current;
  const [status,setStatus]=useState<"ready"|"pending"|"sent">("ready");
  function paint(x:number){
    thumb.current!.style.transform=`translate3d(${x}px,0,0)`;
    fill.current!.style.transform=`translate3d(${x-g.max}px,0,0)`;
  }
  async function confirm(){
    if(g.pending)return;
    g.pending=true;g.id=-1;
    const node=track.current!;
    node.classList.remove("dragging");
    g.max=node.clientWidth-56;
    paint(g.max);
    setStatus("pending");
    const sent=await onConfirm();
    if(!track.current)return;
    if(sent)setStatus("sent");
    else {g.pending=false;paint(0);setStatus("ready");}
  }
  function cancel(){
    g.id=-1;
    track.current!.classList.remove("dragging");
    if(!g.pending)paint(0);
  }
  return <button type="button" ref={track} className="brief-swipe" disabled={status!=="ready"}
    onPointerDown={e=>{
      if(!e.isPrimary || e.button!==0 || g.pending)return;
      g.moved=false;
      g.fromThumb=!!thumb.current?.contains(e.target as Node);
      if(!g.fromThumb)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      Object.assign(g,{start:e.clientX,max:e.currentTarget.clientWidth-56,id:e.pointerId,moved:false});
      e.currentTarget.classList.add("dragging");
    }}
    onPointerMove={e=>{
      if(g.id!==e.pointerId)return;
      const dx=e.clientX-g.start;
      if(Math.abs(dx)>4)g.moved=true;
      if(dx>g.max*.78)void confirm();
      else paint(Math.max(0,dx));
    }}
    onPointerUp={e=>{
      if(g.id!==e.pointerId)return;
      if(!g.moved)void confirm();
      else cancel();
    }}
    onPointerCancel={e=>{if(g.id===e.pointerId)cancel()}}
    onLostPointerCapture={e=>{if(g.id===e.pointerId)cancel()}}
    onClick={e=>{if(e.detail===0 || (labels && !g.moved && e.target===e.currentTarget && !g.fromThumb))void confirm()}}>
    <span ref={fill} className="brief-fill"/>
    <span aria-live="polite">{labels ? labels[status] : status==="ready"?"Потяни, чтобы откликнуться":status==="sent"?"✓ Отклик отправлен":"Отправляем…"}</span>
    <span aria-hidden ref={thumb} className="brief-thumb">{status==="sent"?<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{pointerEvents:"none"}}><path d="M5 13l4 4L19 7"/></svg>:<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{pointerEvents:"none"}}><path d="M5 12h13.5"/><path d="M13 6.5 18.5 12 13 17.5"/></svg>}</span>
  </button>;
}
