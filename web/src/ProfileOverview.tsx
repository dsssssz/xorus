import React, { useEffect, useId, useRef, useState } from "react";
import type { Reputation } from "../../shared/reviews";
import { renderMark } from "./Sculpture";
import { History } from "./reputation";
import { Icon, Sheet, XEmblem, rub } from "./ui";

export function WalletCard({balance,held,children}:{balance?:number; held?:number; children:React.ReactNode}){
  const card=useRef<HTMLElement>(null);
  const mark=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const box=card.current!, canvas=mark.current!;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const model=renderMark(canvas);
    let frame=0,px=0,py=0;
    function draw(){
      frame=0;
      box.style.setProperty("--tilt-x",(-py*2.7)+"deg");
      box.style.setProperty("--tilt-y",px*3.2+"deg");
      box.style.setProperty("--glint",50-px*42+"%");
      model?.draw(-.32+py*.14,-.38+px*.26,.10);
    }
    function move(e:PointerEvent){
      if(reduced.matches || e.pointerType!=="mouse") return;
      const r=box.getBoundingClientRect();
      px=(e.clientX-r.left)*2/r.width-1;
      py=(e.clientY-r.top)*2/r.height-1;
      if(!frame) frame=requestAnimationFrame(draw);
    }
    function reset(){px=py=0;draw();}
    function lost(){canvas.hidden=true;}
    canvas.hidden=!model;
    canvas.addEventListener("webglcontextlost",lost);
    box.addEventListener("pointermove",move); box.addEventListener("pointerleave",reset);
    reduced.addEventListener("change",reset);
    draw();
    return ()=>{
      cancelAnimationFrame(frame);model?.dispose();
      canvas.removeEventListener("webglcontextlost",lost);
      box.removeEventListener("pointermove",move); box.removeEventListener("pointerleave",reset);
      reduced.removeEventListener("change",reset);
    };
  },[]);
  return <section className="wallet-stage" aria-label="Кошелёк XORUS" ref={card}>
    <div className="wallet-body">
      <div className="wallet-ridges" aria-hidden="true"/>
      <div className="wallet-emblem" aria-hidden="true">
        <canvas width={480} height={394} hidden ref={mark}/>
        <XEmblem h={110}/>
      </div>
      <div className="wallet-top"><b><XEmblem h={13}/>ORUS</b><span>Тестовые деньги</span></div>
      <div className="wallet-funds">
        <span>Баланс</span>
        <strong className="num" data-long={(balance??0)>=1000000} aria-live="polite">{balance==null ? "—" : rub(balance)}</strong>
        <span>На удержании <b className="num">{held==null ? "—" : rub(held)}</b></span>
      </div>
      <div className="wallet-action">{children}</div>
    </div>
  </section>;
}

function Medal({label,unlocked}:{label:string;unlocked:boolean}){
  const id=useId();
  return <svg className={"medal"+(unlocked?" earned":"")} aria-hidden="true" viewBox="0 0 64 68">
    <defs>
      <linearGradient id={id} x1="0%" y1="0%" x2="95%" y2="100%">
        <stop stopColor="#747983"/><stop offset=".22" stopColor="#fff"/><stop offset=".42" stopColor="#a1a5ac"/>
        <stop offset=".56" stopColor="#565b64"/><stop offset=".79" stopColor="#fafbff"/><stop offset="1" stopColor="#727986"/>
      </linearGradient>
      <linearGradient id={id+"face"} x1="0%" y1="0%" x2="60%" y2="100%">
        <stop stopColor="#5c616b"/><stop offset=".52" stopColor="#191c22"/><stop offset="1" stopColor="#333841"/>
      </linearGradient>
    </defs>
    <path d="M32 5 54 14 63 36 54 58 32 67 10 58 1 36 10 14Z" fill="#5b6069"/>
    <path d="M32 1 54 10 63 32 54 54 32 63 10 54 1 32 10 10Z" fill={"url(#"+id+")"}/>
    <circle cx="32" cy="32" r="25" fill={"url(#"+id+"face)"} stroke="white" strokeWidth=".9"/>
    <circle cx="32" cy="32" r="21.5" stroke="#f4f4f5" strokeOpacity=".64" fill="none" strokeDasharray="1 3.2" strokeWidth="2"/>
    {label==="★" ? <path d="M32 16 37 26 49 28 40 36 42 48 32 42 22 48 24 36 15 28 27 26Z" fill={"url(#"+id+")"}/> :
      <text x="32" y="40" fontSize="23" textAnchor="middle" fontWeight="850" fill="#fff">{label}</text>}
  </svg>;
}

export function ProfileStats({info}:{info:Reputation}){
  const [open,show]=useState(false);
  const awards=[
    {label:"1",name:"Первая сделка",desc:"Завершить одну сделку с выплатой",unlocked:info.completed>=1},
    {label:"10",name:"Десятка",desc:"Завершить 10 сделок с выплатой",unlocked:info.completed>=10},
    {label:"★",name:"Высокая оценка",desc:"Получить минимум 5 отзывов со средней оценкой от 4,8",unlocked:info.count>=5 && (info.rating??0)>=4.8}
  ];
  return <section className="profile-stats card">
    <div className="profile-stats-title"><h2 className="h2">Репутация</h2>{info.verified && <span className="tag"><Icon n="shield" s={14}/> Проверен</span>}</div>
    <div className="profile-metrics">
      <div><b>{info.completed}</b>Завершено</div>
      <div><b>{info.rating==null ? "—" : info.rating.toFixed(1).replace(".",",")}</b>Рейтинг</div>
      <div><b>{info.count}</b>Отзывы</div>
    </div>
    <History own info={info} compact/>
    <button className="awards-button" onClick={()=>show(true)} aria-haspopup="dialog">
      <span>Награды <small>{awards.filter(a=>a.unlocked).length} из {awards.length}</small></span>
      <span>{awards.map(a=><Medal key={a.name} {...a}/>)}</span>
      <Icon n="chev" s={16}/>
    </button>
    <Sheet open={open} onClose={()=>show(false)} label="Награды">
      <div className="sect"><h2 className="h2">Награды</h2><button className="btn ghost sm" onClick={()=>show(false)}>Закрыть</button></div>
      {awards.map(a=><div key={a.name} className="award-detail">
        <Medal {...a}/><div><b>{a.name}</b><p>{a.desc}</p><small>{a.unlocked?"Получено":"Пока не получено"}</small></div>
      </div>)}
    </Sheet>
  </section>;
}
