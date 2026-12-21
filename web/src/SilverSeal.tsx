import React, {useEffect, useId, useRef, useState} from "react";
import {X_OUTLINES} from "./ui";
import type {Deal} from "./offer";

export function SilverSeal({dome=false}:{dome?:boolean}) {
  const id=useId();
  return <svg className="silver-seal" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1="0%" y1="0%" x2="90%" y2="100%">
        <stop stopColor="#595f67"/><stop offset=".18" stopColor="#fff"/>
        <stop offset=".42" stopColor="#9da3ab"/><stop offset=".48" stopColor="#555a61"/>
        <stop offset=".55" stopColor="#e1e4e9"/><stop offset=".74" stopColor="#fff"/>
        <stop offset="1" stopColor="#686e76"/>
      </linearGradient>
    </defs>
    {dome && <g className="seal-shell" stroke={`url(#${id})`} fill="none">
      <circle cx="50" cy="50" r="46" strokeWidth="2"/>
      <ellipse cx="50" cy="50" rx="46" ry="29"/>
      <ellipse cx="50" cy="50" rx="32" ry="46" transform="rotate(32 50 50)"/>
      <ellipse cx="50" cy="50" rx="32" ry="46" transform="rotate(-32 50 50)"/>
    </g>}
    <g transform="translate(17 17) scale(.068)" fill={`url(#${id})`} stroke="#fff" strokeWidth="6">
      {X_OUTLINES.map((points,i)=><polygon key={i} points={points.map(pair=>pair.join(",")).join(" ")}/>)}
    </g>
  </svg>;
}

// Only animate a transition observed while the conversation is open.
export function DealSignal({deal}:{deal:Deal|null}) {
  const stage=deal?.stage;
  const previous=useRef(stage);
  const [visible,show]=useState(false);
  useEffect(()=>{
    const before=previous.current;
    previous.current=stage;
    const arrived=before!==stage && (stage==="accepted" || (stage==="held" && deal?.role==="teen"));
    show(arrived);
    if(!arrived)return;
    const timer=setTimeout(()=>show(false),3200);
    return ()=>clearTimeout(timer);
  },[stage,deal?.id]);
  if(!visible || (stage!=="accepted" && stage!=="held"))return null;
  return <div className="deal-signal" role="status" key={stage}>
    <SilverSeal dome={stage==="held"}/>
    <div><b>{stage==="accepted"?"Сделка заключена":"Деньги на удержании"}</b>
      <small>{stage==="accepted"?"Ждём оплаты заказчика":"Тестовый режим · можно начинать"}</small></div>
  </div>;
}
