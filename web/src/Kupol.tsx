import {SilverSeal} from "./SilverSeal";
import {advice,earlyWorkRequest,contextRisk,type Concern} from "../../shared/safety";
import {contactWarning,riskWarning} from "../../shared/listing";
import {call} from "./api";
import React, { useEffect, useRef, useState } from "react";
import { Icon, Sheet, toast } from "./ui";

// An icosahedron with one subdivision. Draw the back of the shell first.
function shell(){
  const phi=(1+Math.sqrt(5))/2;
  const vertices:number[][]=[];
  function vertex(x:number,y:number,z:number){
    const len=Math.hypot(x,y,z);
    return vertices.push([x/len,y/len,z/len])-1;
  }
  for(const a of [-1,1]) for(const b of [-phi,phi]){
    vertex(0,a,b); vertex(a,b,0); vertex(b,0,a);
  }
  const adjacent=(a:number,b:number)=>vertices[a].reduce((d,v,k)=>d+v*vertices[b][k],0)>.44;
  const halves=new Map<number,number>();
  function split(a:number,b:number){
    const key=a*12+b;
    if(!halves.has(key)){
      const [x,y,z]=vertices[a].map((v,k)=>v+vertices[b][k]);
      halves.set(key,vertex(x,y,z));
    }
    return halves.get(key)!;
  }
  const faces:number[][]=[];
  for(let i=0;i<12;i++) for(let j=i+1;j<12;j++) for(let k=j+1;k<12;k++){
    if(!adjacent(i,j)||!adjacent(j,k)||!adjacent(i,k)) continue;
    const a=split(i,j),b=split(j,k),c=split(i,k);
    faces.push([i,a,c],[a,j,b],[c,b,k],[a,b,c]);
  }
  return {vertices,faces};
}

function Globe({active=false}:{active?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current!,ctx=canvas.getContext("2d");
    if(!ctx) return;
    const area:HTMLElement=canvas.closest("button") || canvas.parentElement || canvas;
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    const {vertices,faces}=shell();
    let angle=active?1.1:.2,rx=0,ry=0,x=0,y=0,last=0,frame=0,visible=false;
    const glass=ctx.createRadialGradient(99,58,4,139,145,145);
    glass.addColorStop(0,"#ffffff");glass.addColorStop(.38,"#edf0f4");
    glass.addColorStop(.72,"#c1c6ce");glass.addColorStop(.91,"#737a85");
    glass.addColorStop(1,"#eaeef4");
    function draw(){
      if(!ctx) return;
      const a=angle+x,b=.38+y;
      const points=vertices.map(([i,j,k])=>{
        const u=Math.cos(a)*i+Math.sin(a)*k, v=Math.cos(a)*k-Math.sin(a)*i;
        const z=j*Math.sin(b)+v*Math.cos(b), scale=130/(1-.11*z);
        return [144+scale*u,144+scale*(j*Math.cos(b)-v*Math.sin(b)),z];
      });
      ctx.clearRect(0,0,288,288);
      ctx.beginPath();ctx.arc(144,144,131,0,Math.PI*2);ctx.fillStyle=glass;ctx.fill();
      ctx.lineWidth=active?2.3:1.6;
      if(active){
        ctx.strokeStyle="#18191e";ctx.beginPath();
        ctx.arc(144,144,139,a,a+Math.PI*1.52);ctx.stroke();
      }
      for(const front of [false,true]){
        for(const [a,b,c] of faces){
          const p=points[a],q=points[b],r=points[c];
          const z=(p[2]+q[2]+r[2])/3;
          if((z>=0)!==front) continue;
          ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.lineTo(r[0],r[1]);ctx.closePath();
          if(front){
            const light=(p[0]+q[0]+r[0]+p[1]+q[1]+r[1])/864;
            ctx.fillStyle=light<.48 ? "rgba(255,255,255,"+(.55-light)+")" : "rgba(25,31,43,"+((light-.48)*.55)+")";
            ctx.fill();
          }
          ctx.strokeStyle=front ? "rgba(44,49,60,.32)" : "rgba(255,255,255,.32)";
          ctx.stroke();
        }
      }
      for(const [x,y,z] of points){
        if(z<0) continue;
        ctx.beginPath();ctx.arc(x,y,3.8,0,Math.PI*2);ctx.fillStyle="#32363e";ctx.fill();
        ctx.strokeStyle="white";ctx.stroke();
      }
    }
    function tick(now:number){
      if(now-last>40){
        angle+=Math.min(now-last,80)*(active ? .00058 : .00023);last=now;
        x+=(rx-x)*.12;y+=(ry-y)*.12;
        draw();
      }
      frame=requestAnimationFrame(tick);
    }
    function sync(){
      cancelAnimationFrame(frame);
      if(motion.matches) x=y=rx=ry=0;
      draw();
      if(visible && !motion.matches && !document.hidden) frame=requestAnimationFrame(tick);
    }
    function move(e:PointerEvent){
      if(motion.matches || e.pointerType!=="mouse") return;
      const r=area.getBoundingClientRect();
      rx=((e.clientX-r.left)/r.width-.5)*1.6;
      ry=((e.clientY-r.top)/r.height-.5)*.8;
    }
    function leave(){rx=ry=0;}
    const watcher=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
    watcher.observe(canvas);
    area.addEventListener("pointermove",move);area.addEventListener("pointerleave",leave);
    motion.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);
    sync();
    return ()=>{
      cancelAnimationFrame(frame);watcher.disconnect();
      area.removeEventListener("pointermove",move);area.removeEventListener("pointerleave",leave);
      motion.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);
    };
  },[active]);
  return <span aria-hidden="true" className="kupol-orb">
    <canvas width={288} height={288} ref={ref}/>
    <span><Icon n="shield" s={26}/></span>
  </span>;
}

function Phones(){
  return <>
    <p>Если тебе угрожает опасность, сразу звони 112. Не жди ответа модератора. Обратись к взрослому, которому доверяешь.</p>
    <a className="phone" href="tel:112"><b>112</b><span>Экстренные службы</span></a>
    <a className="phone" href="tel:124"><b>124</b><span>Телефон доверия с мобильного</span></a>
    <a className="phone" href="tel:88002000122"><b>8 800 2000 122</b><span>Детский телефон доверия</span></a>
  </>;
}

export function SafetyHelp({result,close}:{result:any;close:()=>void}){
  return <Sheet open={!!result} onClose={close} label="Помощь рядом">
    <div className="profile-sheet">
      <h2 className="h2">Помощь рядом</h2>
      {result?.privateHelp && <p>Сообщение передано модератору. Собеседник его не увидит. Подключённый родитель получит уведомление о проверке без текста сообщения.</p>}
      <Phones/>
      <button className="btn line wide" onClick={close}>Закрыть</button>
    </div>
  </Sheet>;
}

export function Warning({text}:{text:string}){
  return text ? <div role="status" className="guard-hint"><Icon n="shield" s={17}/>{text}</div> : null;
}

// Older servers return a receipt, but have no endpoint for listing cases.
function receipts(uid:number):{id:number;createdAt:number;quiet?:boolean}[]{
  try {
    const rows=JSON.parse(sessionStorage.getItem("xorus-reports:"+uid)||"[]");
    return Array.isArray(rows)?rows.filter(r=>Number.isSafeInteger(r?.id)&&Number.isFinite(r?.createdAt)):[];
  } catch{return [];}
}
export function rememberReport(uid:number,id:number,quiet=false){
  if(!Number.isSafeInteger(id))return;
  const rows=[{id,createdAt:Date.now(),quiet},...receipts(uid).filter(r=>r.id!==id)];
  try{sessionStorage.setItem("xorus-reports:"+uid,JSON.stringify(rows.slice(0,20)));}catch{}
}

export function ScanStatus(){
  const [active,set]=useState(false);
  useEffect(()=>{
    const update=(e:Event)=>set((e as CustomEvent).detail);
    window.addEventListener("xorus-scan",update);
    return ()=>window.removeEventListener("xorus-scan",update);
  },[]);
  return active?<div className="scan-notice" role="status"><Icon n="shield" s={18}/>Купол проверяет фото на устройстве…</div>:null;
}

export function browserKey(){
  try{
    const key="xorus-browser-v1";
    const saved=localStorage.getItem(key)?.split(".");
    const id=saved && Number(saved[1])>Date.now() ? saved[0] :
      Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
    localStorage.setItem(key,id+"."+(Date.now()+30*86400000));
    return id;
  }catch{return undefined;}
}

function detectRisk(chat:any) {
  const messages=(chat?.messages||[]).slice(-20).filter((m:any)=>!m.mine && m.kind==="text" && !m.pending && Date.now()-m.at<15*60000).slice(-6);
  const beforePayment=chat?.role==="teen" && (!chat.deal || ["accepted","cancelled","refunded"].includes(chat.deal.stage));
  let risk:{id:number;kind:Concern|"unpaid"}|undefined;
  for(let i=0;i<messages.length;i++){
    const m=messages[i], text=m.text||"";
    const match=contextRisk(messages.slice(0,i).map((x:any)=>x.text||""),text);
    if(match==="threat")return {id:m.id,kind:match} as const;
    if(match)risk={id:m.id,kind:match};
    else if(risk?.kind!=="pressure"){
      if(riskWarning(text))risk={id:m.id,kind:"request"};
      else if(m.hint||contactWarning(text))risk={id:m.id,kind:"contact"};
      else if(beforePayment && earlyWorkRequest(text) && (!risk||risk.kind==="unpaid"))risk={id:m.id,kind:"unpaid"};
    }
  }
  return risk;
}

function guidance(kind:Concern|"unpaid") {
  return kind==="unpaid" ? "Похоже, тебя просят начать до оплаты. Дождись статуса «На удержании» в сделке." : advice(kind);
}

export function KupolAlert({chat}:{chat:any}) {
  const risk=detectRisk(chat);
  const [closed,dismiss]=useState<number>();
  const [receipt,received]=useState<{id:number;caseId:number}>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  if(!risk || closed===risk.id || chat.view!=="open" || chat.restricted || chat.kupolVersion<3)return null;
  const sent=receipt && receipt.id===risk.id;
  return <div className="kupol-alert" key={risk.id}>
    <SilverSeal/>
    <div><b>Купол · {sent?"Проверка запрошена":"Обрати внимание"}</b>
      <div role="status">{sent?"Обращение № "+receipt.caseId+". Собеседнику уведомление не отправлено.":guidance(risk.kind)}</div>
      {!sent && <>
        <small>Модератор увидит до 20 последних сообщений. Чат останется открытым.</small>
        <button className="btn black sm" disabled={busy} onClick={async()=>{
          wait(true);fail("");
          try {
            const result=await call("/safety/quiet",{chatId:chat.id,note:guidance(risk.kind)});
            received({id:risk.id,caseId:result.id});
          } catch(e){fail((e as Error).message);}
          finally{wait(false);}
        }}>Попросить проверить</button>
      </>}
      {error && <div role="alert">{error}</div>}
    </div>
    <button className="iconbtn" aria-label="Скрыть подсказку" onClick={()=>dismiss(risk.id)}><Icon n="x" s={17}/></button>
  </div>;
}

const stages:Record<string,[string,string]>={
  accepted:["Ждём оплаты","Перед началом работы дождись удержания денег в сделке."],
  held:["На удержании","Тестовая сумма удерживается в XORUS. Сдавай работу через сделку."],
  delivered:["На проверке у заказчика","Результат отправлен. При разногласиях открой спор в сделке."],
  dispute:["Открыт спор","Сохрани переписку и приложи доказательства через сделку."],
  paid:["Сделка завершена","Проверь тестовую выплату в истории операций."],
  split:["Сумма разделена","Посмотри решение по спору и историю операций."],
  refunded:["Сумма возвращена","Оплата возвращена заказчику. Не продолжай работу без новой сделки."],
  cancelled:["Сделка отменена","Не начинай работу по отменённой сделке."]
};
function status(chat:any):[string,string]{
  if(chat?.view!=="open")return ["Чат приостановлен","Писать сейчас нельзя. За помощью можно обратиться в поддержку."];
  const risk=detectRisk(chat);
  if(risk)return ["Обрати внимание",guidance(risk.kind)];
  return stages[chat?.deal?.stage]||["Без сделки","Согласуй условия в оффере. Дождись удержания денег и не переводи их напрямую."];
}

export function DealSafety({chat}:{chat:any}){
  const [title,detail]=status(chat);
  return <div className="risk-note"><Icon n="shield" s={19}/><div><b>Купол · {title}</b><div>{detail}</div></div></div>;
}

function Protect({chat,done}:{chat:any;done:(id:number,emergency:boolean)=>void}){
  const [writing,write]=useState(false);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const snapshot=chat.kupolVersion>=3;
  async function send(emergency:boolean){
    if(busy)return;
    setBusy(true);setError("");
    try{
      if(emergency){
        const r=await call("/reports",{chatId:chat.id,reason:"Мне небезопасно",note:"Срочная остановка чата"});
        if(!r.frozen)throw Error("Остановка чата не подтверждена. Попробуй ещё раз.");
        done(r.caseId,true);
      }else{
        const r=snapshot?await call("/safety/quiet",{chatId:chat.id,note}):
          await call("/support",{topic:"Безопасность",text:"Тихая проверка чата № "+chat.id+". Прошу проверить общение без уведомления собеседника. "+note});
        done(r.id,false);
        setNote("");write(false);
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="protect">
    <button className="btn black wide" disabled={busy} onClick={()=>send(true)}><Icon n="flag" s={18}/>Остановить чат и пожаловаться</button>
    <p>Остановит переписку для обоих сразу после подтверждения сервером.</p>
    {!writing?<button className="btn line wide" disabled={busy} onClick={()=>write(true)}>Тихая проверка</button>:
      <div className="quiet-form">
        <b>Тихая проверка</b>
        <p>Чат останется открытым. Собеседник не получит уведомления. {snapshot?"Модератор увидит комментарий и до 20 последних видимых текстовых сообщений. При опасности он может остановить чат.":"В поддержку уйдут номер чата и твой комментарий. Опиши, что тебя беспокоит."}</p>
        <textarea className="input" rows={3} maxLength={400} value={note} onChange={e=>setNote(e.target.value)} aria-label="Комментарий для проверки" placeholder="Что произошло?"/>
        <div className="sect"><button className="btn ghost sm" disabled={busy} onClick={()=>write(false)}>Отмена</button>
        <button className="btn black sm" disabled={busy} onClick={()=>send(false)}>Попросить проверить</button></div>
      </div>}
    {error&&<p role="alert" className="err">{error}</p>}
  </div>;
}

export function Kupol({market,uid,compact,chat,onReport,onPause,onChange}:{onChange?:()=>void;market?:boolean;uid:number;compact?:boolean;chat?:any;onReport?:()=>void;onPause?:()=>void}){
  const risk=chat && detectRisk(chat);
  const [receipt,received]=useState("");
  const done=(id:number,emergency:boolean)=>{
    if(!market)rememberReport(uid,id,!emergency);
    if(emergency){
      window.dispatchEvent(new CustomEvent("xorus-chat-paused",{detail:chat.id}));
      onPause?.();
      toast("Чат остановлен. Жалоба"+(id?" № "+id:"")+" принята.");
      close();
    }else{
      received("Запрос № "+id+" принят. Чат остаётся открытым.");
      reload(x=>x+1);
    }
  };
  const [cases,set]=useState<any[]>();
  const [error,fail]=useState("");
  const names:Record<string,string>={quiet:"Тихая проверка",support:"Поддержка",report:"Жалоба на чат",task_report:"Жалоба на задачу",dispute:"Спор",no_response:"Нет ответа"};
  const [open,setOpen]=useState(false);
  const [revision,reload]=useState(0);
  const close=()=>{setOpen(false);received("");};
  useEffect(()=>{
    if(!open)return;
    if(!market){set(receipts(uid));return;}
    let active=true;
    set(undefined);fail("");
    call("/safety").then(data=>{if(active)set(data.cases);}).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[uid,market,open,revision]);
  return <>
    {compact ? <button className={"guard-open"+(risk?" attention":"")} onClick={()=>setOpen(true)} aria-haspopup="dialog"><Icon n="shield" s={17}/>Купол{risk?" · риск":""}</button> :
      <button className="kupol-panel" onClick={()=>setOpen(true)} aria-haspopup="dialog">
        <Globe active={!!receipt||!!cases?.some(c=>c.status==="open")}/>
        <span className="kupol-copy"><strong>Купол</strong><span>Мои обращения, помощь и защита в чате</span></span>
        <Icon n="chev" s={19}/>
      </button>}
    <Sheet open={open} onClose={close} label="Купол">
      <div className="profile-sheet">
        <div className="sect"><h2 className="h2">Купол</h2><button className="btn ghost sm" onClick={close}>Закрыть</button></div>
        {chat && <div className="guard-summary">
          <Globe active={!!risk||!!receipt||chat.view!=="open"}/>
          <div><b>{status(chat)[0]}</b><p>{status(chat)[1]}</p></div>
        </div>}
        {receipt&&chat?.view==="open"&&<div className="note" role="status">{receipt}</div>}
        {chat?.kupolVersion>=4&&<button className="btn line wide" onClick={async()=>{
          if(!chat.blockedByMe&&!confirm("Отключить общение и новые заказы во всех чатах с этим человеком? Предложения без ответа будут отозваны. Для действующих сделок остаётся доступен спор."))return;
          try{await call("/blocks",{chatId:chat.id,block:!chat.blockedByMe});onChange?.();close();toast(chat.blockedByMe?"Блокировка снята":"Собеседник заблокирован");}catch(e){toast((e as Error).message);}
        }}>{chat.blockedByMe?"Разблокировать":"Заблокировать собеседника"}</button>}
        {onReport&&chat&&<Protect chat={chat} done={done}/>}
        {onReport && <button className="btn text wide" onClick={()=>{close();onReport();}}><Icon n="flag" s={17}/>Выбрать причину жалобы</button>}
        <Phones/>
        <a className="btn line wide" href="#/help" onClick={close}>Написать в поддержку</a>
        <div className="sect"><h3>Мои обращения</h3>
          {market && <button className="btn ghost sm" disabled={!cases&&!error} onClick={()=>reload(v=>v+1)}>Обновить</button>}</div>
        {!cases && <p role="status">{error||"Загрузка…"}</p>}
        {market && cases?.length===0 && <p>Здесь появятся твои жалобы и обращения в поддержку.</p>}
        {!market && <p>Здесь видны номера обращений, отправленных из этой вкладки. Ответ ищи в уведомлениях.</p>}
        <div className="safety-list">{cases?.map(c=><div className="logi" key={c.id}>
          <b>{market?names[c.type]||"Обращение":c.quiet?"Тихая проверка":"Жалоба"} № {c.id}</b>
          <p>{!market?"Отправлено":c.status==="open"?"На проверке":"Рассмотрено"} · {new Date(c.updatedAt||c.createdAt).toLocaleDateString("ru-RU")}</p>
        </div>)}</div>
        <a className="btn line wide" href="#/appeal" onClick={close}>Решения и апелляции</a>
        <h3>Переписка и сделки</h3>
        <p>Купол может скрыть контакты или приостановить чат. Фильтр может ошибиться. Не отправляй коды, документы и деньги собеседнику.</p>
        <p>Начинай работу после оплаты и удержания денег в сделке. Если возник спор, открой его в сделке. Сейчас платежи тестовые.</p>
      </div>
    </Sheet>
  </>;
}
