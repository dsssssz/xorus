import {badges} from "../../shared/reviews";
import {call} from "./api";
import {useSlidingBubble} from "./discovery";
import {toast} from "./ui";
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

export function ProfileStats({info,uid,market,refresh}:{info:Reputation;uid:number;market?:boolean;refresh:()=>void}){
  const [open,show]=useState(false),[selected,select]=useState(0),[busy,wait]=useState(false);
  const awards=badges(info);
  const key="xorus-style:"+uid;
  const [local,set]=useState(()=>{try{return JSON.parse(localStorage.getItem(key)||"{}")||{};}catch{return {};}});
  const badge=market?info.badge:local.badge,layout=market?info.layout:local.layout;
  const layoutBubble=useSlidingBubble<HTMLDivElement>('[aria-pressed="true"]',[layout]);
  const pinned=awards.find(a=>a.label===badge&&a.unlocked);
  const selectedAward=awards[selected];
  async function save(next:{layout?:string;badge?:string}){
    const value={layout:layout||"list",badge:badge||"",...next};
    wait(true);
    try{
      if(market){await call("/profile/style",value);refresh();}
      else {localStorage.setItem(key,JSON.stringify(value));set(value);}
      toast(market?"Профиль обновлён":"Сохранено в этом браузере");
    }catch(e){toast((e as Error).message);}finally{wait(false);}
  }
  return <section className="profile-stats card">
    <div className="profile-stats-title"><h2 className="h2">Репутация</h2>{info.verified && <span className="tag"><Icon n="shield" s={14}/> Проверен</span>}</div>
    <div className="profile-metrics">
      <div><b>{info.completed}</b>Завершено</div>
      <div><b>{info.rating==null ? "—" : info.rating.toFixed(1).replace(".",",")}</b>Рейтинг</div>
      <div><b>{info.count}</b>Отзывы</div>
    </div>
    <History own info={{...info,layout,badge}} compact/>
    {info.portfolio && <div className="market-row" style={{marginTop:10}}><small className="mut">Портфолио</small><div className="market-tabs has-bubble" ref={layoutBubble.ref}>
      <span className="sliding-bubble" aria-hidden="true" />
      <button disabled={busy} aria-pressed={layout!=="tiles"} onClick={()=>save({layout:"list"})}>Список</button>
      <button disabled={busy} aria-pressed={layout==="tiles"} onClick={()=>save({layout:"tiles"})}>Плитки</button></div></div>}
    <button className="awards-button" onClick={()=>show(true)} aria-haspopup="dialog">
      <span>{pinned?"★ "+pinned.name:"Награды"} <small>{awards.filter(a=>a.unlocked).length} из {awards.length}</small></span>
      <span>{awards.map(a=><Medal key={a.name} {...a}/>)}</span>
      <Icon n="chev" s={16}/>
    </button>
    <Sheet open={open} onClose={()=>show(false)} label="Награды">
      <div className="sect"><h2 className="h2">Награды</h2><button className="btn ghost sm" onClick={()=>show(false)}>Закрыть</button></div>
      <Coin {...selectedAward}/>
      <center><b>{selectedAward.name}</b><p className="mut">Вращай пальцем, мышью или стрелками</p>
        {selectedAward.unlocked && <button className="btn black sm" disabled={busy} onClick={()=>save({badge:badge===selectedAward.label?"":selectedAward.label})}>{badge===selectedAward.label?"Убрать с витрины":"На витрину"}</button>}
        <p className="mut">{market?"Выбранная награда появится в отзывах о тебе.":"Витрина в этом браузере"}</p></center>
      {awards.map((a,i)=><button aria-pressed={selected===i} onClick={()=>select(i)} key={a.name} className="award-detail">
        <Medal {...a}/><div><b>{a.name}</b><p>{a.desc}</p><small>{a.unlocked?"Получено":"Пока не получено"}</small></div>
      </button>)}
    </Sheet>
  </section>;
}

function Coin({label,unlocked}:{label:string;unlocked:boolean}){
  const [spin,turn]=useState({x:-10,y:-22});
  const drag=useRef<{x:number;y:number;rx:number;ry:number}|undefined>(undefined);
  return <div className="spin-zone" role="slider" aria-label="Повернуть награду" aria-valuenow={Math.round((spin.y%360+360)%360)} aria-valuemin={0} aria-valuemax={360} tabIndex={0}
    onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();turn({...spin,y:spin.y+(e.key==="ArrowLeft"?-20:20)});}}}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,rx:spin.x,ry:spin.y};}}
    onPointerMove={e=>{const d=drag.current;if(d)turn({x:Math.min(70,Math.max(-70,d.rx+(d.y-e.clientY)*.6)),y:d.ry+(e.clientX-d.x)*1.5});}}
    onLostPointerCapture={()=>drag.current=undefined}>
    <div className="coin" style={{...{"--shine":50+46*Math.sin(spin.y*Math.PI/180)+"%"},transform:"rotateX("+spin.x+"deg) rotateY("+spin.y+"deg)"}}>
      {Array.from({length:15},(_,i)=><i key={i} style={{transform:"translateZ("+(i-7)+"px)"}}/>)}
      <div><Medal label={label} unlocked={unlocked}/></div>
      <div><Medal label="X" unlocked={unlocked}/></div>
    </div>
  </div>;
}
