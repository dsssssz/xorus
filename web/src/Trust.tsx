import {profileQr} from "./profileQr";
import React, { useEffect, useState } from "react";
import { ApiError, profileUrl, publicUser, type PublicUser } from "./api";
import { XEmblem, toast, Sheet, Icon, XWatermark } from "./ui";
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

export function ProfileQr({id,close}:{id:number;close:()=>void}){
  const [light,setLight]=useState(false);
  const x=React.useRef(0);
  const url=new URL(profileUrl(id),location.origin).href;
  const path=React.useMemo(()=>profileQr(url).map((row,y)=>row.map((v,x)=>v?`M${x} ${y}h1v1h-1z`:"").join("")).join(""),[url]);
  async function share(native=false){
    try{
      if(native&&navigator.share){await navigator.share({title:"Профиль XORUS",url});return}
      await navigator.clipboard.writeText(url);
      toast("Ссылка на профиль скопирована");
    }catch(e){if(!(e instanceof Error&&e.name==="AbortError"))toast("Не удалось поделиться ссылкой")}
  }
  return <section className="qr-profile">
    <header><h2 className="h2">Поделиться профилем</h2><button className="iconbtn" aria-label="Назад" onClick={close}><Icon n="x"/></button></header>
    <button className={"qr-card"+(light?" silver":"")} onClick={()=>setLight(!light)}
      onTouchStart={e=>x.current=e.touches[0].clientX} onTouchEnd={e=>{if(Math.abs(e.changedTouches[0].clientX-x.current)>40)setLight(!light)}}>
      <b>XORUS</b>
      <svg role="img" aria-label="QR-код профиля" viewBox="-4 -4 41 41" shapeRendering="crispEdges">
        <path d={path} fill="#101114"/>
      </svg>
      <small>{light?"Platinum":"Obsidian"} · № {id}</small>
    </button>
    <button className="btn black wide" onClick={()=>share()}>Скопировать ссылку</button>
    {typeof navigator.share==="function"&&<button className="btn line wide" onClick={()=>share(true)}>Поделиться</button>}
  </section>;
}
export function ShareProfile({id, compact, onShare}: {id:number; compact?:boolean; onShare?:()=>void}) {
  const [open,setOpen]=useState(false);
  return <><button className="trust-share" aria-label="Поделиться профилем" onClick={onShare??(()=>setOpen(true))}>
    {compact?<Icon n="share"/>:"Поделиться профилем"}
  </button>
  {!onShare&&<Sheet open={open} label="Поделиться профилем" onClose={()=>setOpen(false)}><ProfileQr id={id} close={()=>setOpen(false)}/></Sheet>}</>;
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
    <div className="trust-actions"><a href="#/">Перейти к задачам</a>{user && <ShareProfile id={id}/>}</div>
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
