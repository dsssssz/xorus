import {profileQr} from "./profileQr";
import React, { useEffect, useState } from "react";
import { ApiError, profileUrl, publicUser, type PublicUser } from "./api";
import { XEmblem, toast, Icon, XWatermark } from "./ui";
import "./trust.css";

const steps = [
  ["Поставь задачу или выбери исполнителя", "Опиши результат, бюджет и срок. Обсуди детали в чате и закрепи условия сделки."],
  ["Зарезервируй сумму", "Деньги останутся в резерве до приёмки."],
  ["Проверь результат за 72 часа", "Сверь работу с условиями. Подтверди приёмку, чтобы исполнитель получил выплату, или открой спор."]
];
const protection = [
  ["Антифишинг", "Купол распознаёт попытки увести тебя из чата или запросить личные данные."],
  ["Файлы и ссылки", "Купол проверяет вложения и ссылки и блокирует опасные сообщения."],
  ["Автоприёмка", "Если за 72 часа после сдачи спор не открыт, система примет работу и отправит выплату."],
  ["Честный арбитраж", "При споре модератор сверит работу с условиями и перепиской. Возможны раздел суммы 50/50 или возврат."]
];

export function HowItWorks({create,switchMode}: {create: () => void; switchMode:boolean}) {
  return <main className="trust">
    <XEmblem h={54}/>
    <h1>Как работает XORUS и защита Купол</h1>
    <p className="trust-lead">Договорись о результате в чате. Пока ты проверяешь работу, деньги остаются в резерве.</p>
    <ol>{steps.map(([title,text],i) => <li key={title}><span>0{i+1}</span><h2>{title}</h2><p>{text}</p></li>)}</ol>
    <section><h2>Защита Купол</h2>
      <div>{protection.map(([title,text]) => <article key={title}><strong>{title}</strong><p>{text}</p></article>)}</div>
    </section>
    <section className="arbitration">
      <header><h2>Правила арбитража Купол</h2>
        <p>До оплаты зафиксируй результат, цену, срок и число правок. Если возникнет спор, укажи, какой пункт нарушен.</p>
      </header>
      <div>
        <article><strong>Только по зафиксированным условиям</strong><p>Арбитр принимает решение строго по зафиксированным условиям сделки и переписке в чате XORUS.</p></article>
        <article><strong>Без субъективных возвратов</strong><p>«Просто не нравится» без нарушения зафиксированного пункта условий не даёт оснований для возврата.</p></article>
        <article><strong>4 исхода спора</strong><p>Арбитр может назначить выплату исполнителю, возврат заказчику, разделение бюджета 50/50 (split) или доработку по зафиксированным условиям.</p></article>
        <article><strong>Сроки и независимая апелляция</strong><p>Разбор обычно занимает 1–2 дня. Апелляцию по финансовому спору всегда пересматривает другой арбитр.</p></article>
      </div>
    </section>
    {switchMode && <p>При создании задачи включится режим заказчика.</p>}
    <div className="trust-actions"><a href="#/">Перейти к задачам</a><button onClick={create}>Создать задачу</button></div>
  </main>;
}

const finishes=[
  ["#121214","#616166","#242426"],
  ["#555558","#101012","#767679","#19191b"],
  ["#4a3218","#946820","#513717"],
  ["#000","#000"]
];

export function ProfileQr({id,name,close}:{id:number;name:string;close:()=>void}){
  const [style,setStyle]=useState(0);
  const dialog=React.useRef<HTMLDialogElement>(null);
  const start=React.useRef([0,0]);
  const url=new URL(profileUrl(id),location.origin);
  const grid=React.useMemo(()=>profileQr(url.href),[url.href]);
  const n=grid.length,mid=n/2;
  React.useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  async function copy(){
    try{await navigator.clipboard.writeText(url.href)}
    catch{toast("Не удалось скопировать ссылку")}
  }
  return <dialog ref={dialog} className="qr-profile" aria-label="Поделиться" onCancel={close}>
    <header><h2>Поделиться</h2><button aria-label="Закрыть" onClick={close}><Icon n="x"/></button></header>
    <div className="qr-center">
      <strong>{name}</strong>
      <button onClick={copy} aria-label="Скопировать адрес">{url.host.replace(/(.{9}).{9,}(.{5})/,"$1…$2")}{url.pathname}
        <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.5">
          <rect x="6" y="6" width="8" height="8" rx="2"/><path d="M4 10Q2 10 2 8V4Q2 2 4 2H8Q10 2 10 4"/>
        </svg>
      </button>
      <svg className="qr-tile" role="img" aria-label="QR-код профиля" viewBox={`-4 -4 ${n+8} ${n+8}`}
        onTouchStart={e=>start.current=[e.touches[0].clientX,e.touches[0].clientY]}
        onTouchEnd={e=>{
          const dx=e.changedTouches[0].clientX-start.current[0];
          if(Math.abs(dx)>Math.max(35,Math.abs(e.changedTouches[0].clientY-start.current[1])))
            setStyle(i=>(i+(dx<0?1:3))%4);
        }}>
        <defs>{finishes.map((colors,i)=><linearGradient key={i} id={"finish"+i} gradientUnits="userSpaceOnUse" x1={0} y1={n} x2={n} y2={0}>
          {colors.map((color,j)=><stop key={j} offset={j/(colors.length-1)} stopColor={color}/>)}
        </linearGradient>)}</defs>
        <rect x="-4" y="-4" width={n+8} height={n+8} fill="white"/>
        <g fill={`url(#finish${style})`}>
          {grid.map((row,y)=><g key={style+"-"+y} className="qr-row" style={{animationDelay:y*6+"ms"}}>
            {row.map((v,x)=>v&&!(x<7&&y<7||x>=n-7&&y<7||x<7&&y>=n-7)&&
              Math.max(Math.abs(x+.5-mid),Math.abs(y+.5-mid))>Math.floor(n/10)
              ?<circle key={x} cx={x+.5} cy={y+.5} r=".46"/>:null)}
          </g>)}
          {[[0,0],[n-7,0],[0,n-7]].map(([x,y])=><g key={x+y*10}>
            <rect x={x+.5} y={y+.5} width="6" height="6" rx="1.6" fill="none" stroke={`url(#finish${style})`}/>
            <rect x={x+2} y={y+2} width="3" height="3" rx=".65"/>
          </g>)}
        </g>
        <path fill={finishes[style][0]} transform={`translate(${mid} ${mid}) scale(${n*.00017}) translate(-488 -492)`}
          d="M57 804H265L890 179H682Z M57 179H265L427 340L322 444Z M531 624L635 521L919 804H711Z"/>
      </svg>
    </div>
    <button className="qr-copy" onClick={copy}>Скопировать ссылку</button>
  </dialog>;
}
export function ShareProfile({id, name, compact, onShare}: {id:number; name:string; compact?:boolean; onShare?:()=>void}) {
  const [open,setOpen]=useState(false);
  return <><button className="trust-share" aria-label="Поделиться профилем" onClick={onShare??(()=>setOpen(true))}>
    {compact?<Icon n="share"/>:"Поделиться профилем"}
  </button>
  {!onShare&&open&&<ProfileQr id={id} name={name} close={()=>setOpen(false)}/>}</>;

}



export function PublicProfile({id}: {id:number}) {
  const [user,setUser] = useState<PublicUser>();
  const [error,setError] = useState("");
  useEffect(() => {
    let active = true;
    publicUser(id).then(data => { if (active) setUser(data); }).catch(e => {
      if (active) setError(e instanceof ApiError && e.status === 404 ? "Профиль недоступен" : "Не удалось загрузить профиль. Попробуй обновить страницу.");
    });
    return () => { active = false; };
  },[id]);
  return <main className="trust">
    <XEmblem h={40}/>
    {user ? <>
      <h1>{user.name}</h1>
      <div className="trust-badges">{[user.cardTier, ...user.badges, ...(user.verified ? ["Профиль подтверждён"] : [])].map(label => <span key={label}>{label}</span>)}</div>
      {user.bio && <p className="trust-lead">{user.bio}</p>}
      <p>Рейтинг {user.rating ?? "—"} · Завершённых сделок — {user.completedDeals}{user.repeatDealsCount>0 && " · Повторных сделок — "+user.repeatDealsCount}</p>
      <section><h2>Портфолио</h2><div>{user.portfolio.length ? user.portfolio.map((item,i) =>
        <article key={i}><strong>{item.title}</strong><p>{item.description}</p></article>) : "Работ пока нет"}</div></section>
      <section><h2>Отзывы ({user.reviewsCount})</h2><div>{user.reviews.length ? user.reviews.map((review,i) =>
        <article key={i}><strong>{review.name} · {review.rating}/5</strong><p>{review.comment}</p>
          <small>{new Date(review.date).toLocaleDateString("ru-RU")}</small></article>) : <div className="empty"><XWatermark/>Отзывов пока нет</div>}</div></section>
    </> : <p role="status">{error || "Загрузка профиля…"}</p>}
    <div className="trust-actions"><a href="#/">Перейти к задачам</a>{user && <ShareProfile name={user.name} id={id}/>}</div>
  </main>;
}

export function Checklist({id,done,actions}: {id:number;done:boolean[];actions:(()=>void)[]}) {
  const key = "xorus-onboarding-hidden:" + id;
  const [hidden,hide] = useState(() => {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
  });
  const count = done.filter(Boolean).length;
  if (hidden || count === 3) return null;
  return <section className="trust-start">
    <div><strong>Первые шаги · {count} из 3</strong><button onClick={() => {
      hide(true);
      try { localStorage.setItem(key,"1"); } catch { /* Hidden for this visit. */ }
    }}>Скрыть</button></div>
    {["Заполни имя и описание профиля","Выбери интересы в «Для тебя»","Создай первую задачу или отправь первый отклик"].map((label,i) =>
      done[i] ? <span key={label}>✓ {label}</span> : <button key={label} onClick={actions[i]}>{i+1}. {label} →</button>)}
  </section>;
}
