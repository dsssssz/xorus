import React, {useEffect, useRef, useState} from "react";
import {call} from "./api";
import {dateTime, Icon, Sheet, toast, usePoll} from "./ui";

const events:Record<string,string> = {
  login:"Вход", failed:"Неудачная попытка входа", freeze:"Вход заморожен",
  reset:"Пароль восстановлен", revoked:"Сеанс завершён", link:"Telegram подключён", unlink:"Telegram отключён",
};
type Session = {id:string;current:number;seen:number|null;started:number;device:string|null;mfa:number};
type Security = {
  sessions:Session[];
  history:{event:string;device:string|null;at:number}[];
  canFreeze:boolean;
  recovery:boolean;
};

export function SecurityCenter({onLogout}:{onLogout:()=>void}) {
  const [open,show]=useState(false);
  return <>
    <button className="security-entry" onClick={()=>show(true)} aria-haspopup="dialog">
      <Icon n="shield" s={23}/><span><b>Центр безопасности</b><small>Устройства и история входов</small></span><Icon n="chev" s={18}/>
    </button>
    <Sheet open={open} onClose={()=>show(false)} label="Центр безопасности">
      {open && <SecurityPanel close={()=>show(false)} onLogout={onLogout}/>}
    </Sheet>
  </>;
}

function SecurityPanel({close,onLogout}:{close:()=>void;onLogout:()=>void}) {
  const [data,set]=useState<Security>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [lock,confirmLock]=useState(false);
  const [password,change]=useState("");
  const sequence=useRef(0);
  async function load(){
    const n=++sequence.current;
    try {
      const current=await call<Security>("/security");
      if(n===sequence.current)set(current);
    } catch(e){if(n===sequence.current)fail((e as Error).message);}
  }
  usePoll(load,20000,[],true);
  async function act(id?:string) {
    if (busy) return;
    wait(true);fail("");
    try {
      if (id) {
        await call("/security/revoke",{id});
        await load();
        toast("Сеанс завершён");
      } else {
        await call("/security/freeze",{password});
        close();
        onLogout();
      }
    } catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  return <section className="profile-sheet security-panel">
    <div className="sect"><h2 className="h2">Центр безопасности</h2>
      <button className="iconbtn" aria-label="Закрыть" onClick={close}><Icon n="x"/></button></div>
    {!data && !error && <p role="status">Загружаем устройства…</p>}
    {data && !lock && <>
      <h3>Активные сеансы</h3>
      {data.sessions.map(s=><div className="security-line" key={s.id}>
        <div><b>{s.device||"Устройство не определено"}</b>
          <small>{s.current?"Этот сеанс · ":!s.mfa?"Ждёт кода · ":""}{s.seen?"Активность":"Начало"} · {dateTime(s.seen||s.started)}</small>
        </div>
        {!s.current && <button className="btn line sm" disabled={busy} onClick={()=>act(s.id)}>Завершить</button>}
      </div>)}
      <details><summary>История входов за 30 дней</summary>
        {!data.history.length && <p>Пока нет событий</p>}
        {data.history.map((item,i)=><div className="security-line" key={i}>
          <div><b>{events[item.event]}</b><small>{item.device||"Устройство не определено"} · {dateTime(item.at)}</small></div>
        </div>)}
      </details>
      {data.canFreeze && <button className="btn line wide" onClick={()=>{fail("");confirmLock(true);}}>Заморозить вход на 24 часа</button>}
    </>}
    {data && lock && <form onSubmit={e=>{e.preventDefault();act();}}>
      <h3>Заморозить вход на 24 часа?</h3>
      <p>Все устройства выйдут из аккаунта. Сроки сделок и автоприёмки продолжат идти.</p>
      <p>{data.recovery?"Снять заморозку раньше можно через сброс пароля в подключённом Telegram.":"Снова войти можно будет через сутки."}</p>
      <label className="field"><span>Текущий пароль</span>
        <input required className="input" type="password" autoComplete="current-password" value={password} onChange={e=>change(e.target.value)}/>
      </label>
      <div className="sect"><button type="button" className="btn ghost" onClick={()=>{confirmLock(false);change("");fail("");}}>Отмена</button>
        <button disabled={busy||!password} className="btn black">Заморозить вход</button></div>
    </form>}
    {error && <p role="alert" className="err">{error} {!data && <button onClick={()=>{fail("");load();}}>Повторить</button>}</p>}
  </section>;
}

type Readiness = {
  metrics?:{event:string;n:number}[];
  version:string;now:number;db:boolean;rules:boolean;fresh:boolean;
  checks:{at:number;revision:string;suites:string[]}|null;
  backup:{at:number;ok:boolean;bytes?:number}|null;
};

export function ReleasePanel() {
  const [data,set]=useState<Readiness>();
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  const revision=useRef(0);
  async function refresh(){
    const n=++revision.current;
    wait(true);
    try {
      const result=await call<Readiness>("/mod/release");
      if(n===revision.current){set(result);fail("");}
    } catch(e){if(n===revision.current)fail((e as Error).message);}
    finally{if(n===revision.current)wait(false);}
  }
  useEffect(()=>{
    refresh();
    const timer=setInterval(()=>{if(!document.hidden)refresh();},60000);
    return ()=>clearInterval(timer);
  },[]);
  const backup=data?.backup;
  const recent=!!backup?.ok && !!data && data.now-backup.at<36*3600000;
  const checks=data?.checks;
  return <section className="card release-panel">
    <div className="sect"><h2 className="h2">Контроль выпуска {data?.version}</h2>
      <button className="btn line sm" onClick={refresh} disabled={busy}>Обновить</button></div>
    {error ? <p className="err" role="alert">Проверка недоступна · {error}</p> : data && <>
      <div className="release-grid">
        <div><small>API и база</small><b>{data.db?"На связи":"Нет ответа"}</b></div>
        <div><small>Правила Купола</small><b>{!data.rules?"Нет правил":data.fresh?"Загружены":"Из памяти"}</b></div>
        <div><small>Резервная копия</small><b>{!backup?"Нет отчёта":!backup.ok?"Ошибка записи":recent?"Записана":"Устарела"}</b>
          {backup && <small>{dateTime(backup.at)}</small>}</div>
      </div>
      {!!data.metrics?.length && <details><summary>Действия за последние 7 дней</summary>
        <dl>{data.metrics.map(({event,n})=><React.Fragment key={event}>
          <dt>{{feed_opened:"Открытия ленты",task_opened:"Открытия задач",auth_started:"Начатый вход",account_created:"Новые аккаунты",task_published:"Опубликованные задачи",response_sent:"Отправленные отклики",deal_held:"Удержания в тесте",deal_finished:"Завершённые тестовые сделки"}[event] ?? event}</dt><dd>{n}</dd>
        </React.Fragment>)}</dl>
        <small>Количество действий. Счётчики включают тестовый трафик.</small>
      </details>}
      {checks ? <details><summary>Пройдены проверки · {checks.suites.length} · {checks.revision}</summary>
        <p className="mut">Тестовая база · {dateTime(checks.at)}</p>
        {checks.suites.map(s=><div key={s}>✓ {s}</div>)}
      </details> : <p>Для этой сборки нет отчёта автотестов.</p>}
    </>}
  </section>;
}
