import React, {useEffect, useId, useRef} from "react";
import type {badges, Reputation} from "../../shared/reviews";
import {Icon,XEmblem} from "./ui";
import "./medal-vault.css";

type Award = ReturnType<typeof badges>[number];
const edition = (a:Award) => a.label==="★"?"gold":a.label==="10"?"titanium":"obsidian";
function progress(a:Award, info:Reputation) {
  const star=a.label==="★", goal=star?5:Number(a.label);
  const count=Math.min(goal,star?info.count:info.completed);
  const rating=star && info.rating!=null ? " · "+String(info.rating).replace(".",",")+" ★":"";
  return {compact:count+" / "+goal+(count===goal?rating:""),
    full:count+" из "+goal+(star?" отзывов":goal===1?" сделки":" сделок")+rating,
    serial:"#"+String(goal).padStart(3,"0")};
}

export function MedalTile({award,info,inspect}:{award:Award;info:Reputation;inspect:()=>void}) {
  return <button type="button" aria-haspopup="dialog" className={"awards-medal-tile "+(award.unlocked?"is-earned":"")} onClick={inspect}>
    <b aria-hidden className={"mint-mini "+edition(award)}>{award.label}</b>
    <span>{award.name}</span>
    {!award.unlocked && <span className="num">{progress(award,info).compact}</span>}
  </button>;
}

const clamp=(x:number)=>Math.max(-40,Math.min(40,x));
function Sculpture({award,serial}:{award:Award;serial:string}) {
  const id=useId(), coin=useRef<HTMLDivElement>(null);
  const motion=useRef({x:-8,y:-18,v:0,target:null as number|null,drag:-1,left:0,top:0,time:0});
  const m=motion.current;
  const animate=useRef(()=>{});
  useEffect(()=>{
    const node=coin.current!, lights=node.querySelectorAll<HTMLElement>(".mint-light");
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let frame=0, last=0;
    function tick(now:number){
      const dt=Math.min(3,(now-last)/16.67 || 1);
      last=now;
      frame=0;
      if(m.drag<0){
        if(reduced.matches){m.v=0;m.y=m.target??m.y;m.target=null;}
        if(m.target!==null){
          m.y+=(m.target-m.y)*(1-.8**dt);
          if(Math.abs(m.target-m.y)<.1){m.y=m.target;m.target=null;}
        }else {m.y+=m.v*dt;m.v*=.94**dt;}
        if(!reduced.matches)m.x+=(-8-m.x)*(1-.9**dt);
      }
      node.style.transform=`rotateX(${m.x}deg) rotateY(${m.y}deg)`;
      const shift=Math.sin(m.y*Math.PI/180);
      lights.forEach((light,i)=>{
        light.style.transform=`translate3d(${shift*(i?-65:65)}%,${m.x}%,0) rotate(28deg)`;
        light.style.opacity=String(.36-.2*Math.abs(shift));
      });
      if(m.drag<0 && (m.target!==null || Math.abs(m.v)>.02 || (!reduced.matches && Math.abs(m.x+8)>.05))) animate.current();
    }
    animate.current=()=>{if(!frame)frame=requestAnimationFrame(tick)};
    animate.current();
    return ()=>cancelAnimationFrame(frame);
  },[m]);
  function turn(degrees:number){
    m.v=0;m.target=(m.target??m.y)+degrees;animate.current();
  }
  function release(e:React.PointerEvent){
    if(m.drag!==e.pointerId)return;
    m.drag=-1;
    if(e.timeStamp-m.time>80 || e.type!=="pointerup")m.v=0;
    animate.current();
  }
  return <>
    <div className="mint-stage" tabIndex={0} role="group" aria-label="Вращай медаль пальцем или стрелками"
      onKeyDown={e=>{
        if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
        e.preventDefault();
        if(e.key==="ArrowLeft"||e.key==="ArrowRight")turn(e.key==="ArrowLeft"?-25:25);
        else {m.x=clamp(m.x+(e.key==="ArrowUp"?15:-15));animate.current();}
      }}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        Object.assign(m,{drag:e.pointerId,left:e.clientX,top:e.clientY,time:e.timeStamp,target:null,v:0});
      }}
      onPointerMove={e=>{
        if(m.drag!==e.pointerId)return;
        const dy=(e.clientX-m.left)*.95;
        m.v=Math.max(-22,Math.min(22,dy*16.67/Math.max(5,e.timeStamp-m.time)));
        m.y+=dy;m.x=clamp(m.x+(m.top-e.clientY)*.65);
        m.left=e.clientX;m.top=e.clientY;m.time=e.timeStamp;animate.current();
      }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <div ref={coin} className={"mint-body "+edition(award)}>
        {Array.from({length:16},(_,i)=><i key={i} style={{transform:`translateZ(${-8+i*16/15}px)`}}/>)}
        {[false,true].map(back=><div key={String(back)} className={"mint-face "+(back?"reverse":"")}>
          <svg viewBox="0 0 236 236" aria-hidden="true">
            <defs><path id={id+back} d="M118 118m-82 0a82 82 0 1 1 164 0a82 82 0 1 1 -164 0"/></defs>
            <circle cx="118" cy="118" r="99" stroke="currentColor" strokeDasharray="1 3.147" strokeWidth="7" fill="none"/>
            <text fill="currentColor"><textPath href={"#"+id+back} textLength="515">{"XORUS · EDITION · ".repeat(4)}</textPath></text>
          </svg>
          <div className="mint-field">{back?<><XEmblem h={54}/><small>{serial} · XORUS</small></>:award.label}</div>
          <div className="mint-light"/>
        </div>)}
      </div>
    </div>
    <button type="button" onClick={()=>turn(180)}><Icon n="rotate" s={14} sw={2}/> Оборот</button>
  </>;
}

type Props={awards:Award[];selected:number;select:(i:number)=>void;close:()=>void;info:Reputation;badge?:string;busy:boolean;pin:(value:string)=>void};
export function MedalVault({awards,selected,select,close,info,badge,busy,pin}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[]);
  const a=awards[selected], {serial,full}=progress(a,info), pinned=badge===a.label;
  return <dialog ref={dialog} className="medal-studio" aria-label="Награды" onCancel={close}>
    <section>
      <Sculpture key={a.label} award={a} serial={serial}/>
      <div className="mint-strip">{awards.map((item,i)=><button type="button" key={item.label} aria-label={item.name}
        aria-pressed={selected===i} onClick={()=>select(i)}><b className={"mint-mini "+edition(item)}>{item.label}</b></button>)}</div>
      <div aria-live="polite">
        <h2>{a.name}</h2>
        <strong>{a.unlocked?"Получен · "+serial:"Прогресс · "+full}</strong>
        <p>{a.desc}</p>
      </div>
      {a.unlocked && <button type="button" disabled={busy} onClick={()=>pin(pinned?"":a.label)}>{pinned?"Убрать с витрины":"На витрину"}</button>}
      <button type="button" className="mint-close" onClick={close}>Закрыть</button>
    </section>
  </dialog>
}
