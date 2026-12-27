import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {ApiError,auth,call} from "./api";
import {Reconciliation,TwoFactor} from "./Platform";
import {Wordmark,toast} from "./ui";
import "./owner-dashboard.css";

type Day={day:string,gmv:number,revenue:number,deals:number};
type Operation={id:number,source:string,type:string,userName:string,userId:number,dealId:number,receiptCode:string,
  termsVersion:number,amount:number,status:string,createdAt:number,note:string,isTest:boolean};
type Deal={id:number,taskId:number,taskTitle:string,customerName:string,performerName:string,amount:number,fee:number,
  stage:string,dueAt:number,payDueAt:number,termsVersion:number,overdue:boolean,disputed:boolean};
type Person={id:number,name:string,role:string,modRole:string,ageStatus:string,consent:boolean,banned:boolean,balance:number,dealsCount:number};
type Log={id:number,createdAt:number,detail?:string,action?:string,message?:string,kind?:string,actorId?:number};
type Control={paymentsMode:string,newDealsPaused:boolean,totpEnabled:boolean,recoveryRemaining:number,revision:number,
  feePercent:number,withdrawFeePercent:number,termsVersion:number,aiEnabled:boolean,paymentsConfigured:boolean,
  openTickets:number,guestTickets:number,openAppeals:number,openComplaints:number,errors24h:number,lastBackupAt:number,
  moderators:{id:number,name:string,role:string,locked:boolean}[],recentEvents:{cases:Log[],ops:Log[]}};
type Overview={
  money:{gmvTotal:number,gmv7d:number,platformRevenueTotal:number,platformRevenue30d:number,inEscrowNow:number,payoutsTotal:number,
    payoutsPendingCount:number,payoutsPendingAmount:number,refundsTotal:number,refundsCount:number,recommendedReserve:number,
    dailySeries:Day[],transactions:Operation[]},
  deals:{funnel:Record<string,number>,pilotMetrics:Record<string,number>,recentDeals:Deal[]},
  users:{total:number,new7d:number,minorsPendingAge:number,bannedTotal:number,recentUsers:Person[]},control:Control
};
const rub=(n:number)=>n.toLocaleString("ru-RU")+" ₽";
const date=(t:number)=>t?new Date(t).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"}):"—";
const roles:Record<string,string>={teen:"Исполнитель",customer:"Заказчик",parent:"Родитель",moderator:"Модератор",owner:"Владелец",support:"Поддержка",arbiter:"Арбитр"};
const tabs=["Обзор","Деньги","Сделки","Люди","Контроль"];

function Pills({items,index,select}:{items:string[],index:number,select:(i:number)=>void}){
  const bar=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el=bar.current!, target=el.querySelectorAll("button")[index];
    const measure=()=>{
      el.style.setProperty("--x",target.offsetLeft+"px");
      el.style.setProperty("--w",target.offsetWidth+"px");
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(target);
    return ()=>observer.disconnect();
  },[index]);
  return <div className="oc-scroll"><div className="oc-pills" ref={bar}>
    {items.map((label,i)=><button type="button" aria-pressed={i===index} key={label} onClick={e=>{
      select(i);
      e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});
    }}>{label}</button>)}
  </div></div>;
}

function Login({reload}:{reload:()=>Promise<void>}){
  const [factor,show]=useState(false),[busy,wait]=useState(false),[error,fail]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    wait(true);fail("");
    try{
      const data=await call("/auth/owner-login",values);
      if(data.needsTotp){show(true);return;}
      if(!data.token) throw Error("Не удалось открыть кабинет");
      auth.set(data.token);
      await call("/me");
      await reload();
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  return <form className="oc-login oc-panel" onSubmit={submit}>
    <Wordmark size={26}/><h1>Вход владельца</h1>
    <label>Логин<input name="login" autoComplete="username" required/></label>
    <label>Пароль<input name="password" autoComplete="current-password" type="password" required/></label>
    {factor&&<label className="oc-factor">Код 2FA или резервный код<input name="totpCode" autoFocus autoComplete="one-time-code" required/></label>}
    {error&&<div role="alert">{error}</div>}
    <button className="oc-primary" disabled={busy}>{busy?"Проверяем…":"Войти"}</button>
  </form>;
}

function Stats({values}:{values:[string,number|string,string?][]}){
  return <div className="oc-stats">{values.map(([label,value,detail])=><article key={label}>
    <span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}
  </article>)}</div>;
}

function Chart({series,days,change}:{series:Day[],days:number,change:(d:number)=>void}){
  const [metric,setMetric]=useState(0),[cursor,setCursor]=useState<number>();
  const field=metric?"revenue":"gmv", peak=Math.max(1,...series.map(d=>d[field]));
  const last=series.length-1, i=Math.min(cursor??last,last), current=series[i];
  const x=(j:number)=>600*j/last,y=(d:Day)=>188-170*d[field]/peak;
  const path=series.map((d,j)=>(j?"L":"M")+x(j)+" "+y(d)).join(" ");
  const label=(d:Day)=>new Date(d.day+"T00:00:00Z").toLocaleDateString("ru-RU",{day:"numeric",month:"short",timeZone:"UTC"});
  return <section className="oc-panel oc-chart">
    <div className="oc-row"><Pills items={["Оборот","Комиссия"]} index={metric} select={setMetric}/>
      <Pills items={["7д","14д","30д"]} index={[7,14,30].indexOf(days)} select={i=>{setCursor(undefined);change([7,14,30][i]);}}/></div>
    <strong>{rub(current[field])}</strong>
    <span>{new Date(current.day+"T00:00:00Z").toLocaleDateString("ru-RU",{timeZone:"UTC"})} · {metric?"Оборот":"Комиссия"} {rub(current[metric?"gmv":"revenue"])} · Сделок {current.deals}</span>
    <div className="oc-plot" tabIndex={0} role="slider" aria-label="День графика" aria-valuemin={0} aria-valuemax={last} aria-valuenow={i}
      aria-valuetext={label(current)+" "+rub(current[field])}
      onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight")setCursor(Math.max(0,Math.min(last,i+(e.key==="ArrowRight"?1:-1))));}}
      onPointerMove={scrub} onPointerDown={scrub} onPointerLeave={e=>{if(e.pointerType==="mouse") setCursor(undefined);}}>
      <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="oc-fill" x2="0" y2="1"><stop stopColor="#8a8f98" stopOpacity=".42"/><stop offset="1" stopColor="#d8dbe0" stopOpacity="0"/></linearGradient></defs>
        {[18,75,132,188].map(v=><path key={v} d={`M0 ${v}H600`} stroke="#e5e6e9" strokeDasharray="3 5"/>)}
        <path d={path+" L600 200 H0 Z"} fill="url(#oc-fill)"/>
        <path d={path} fill="none" stroke="#111" strokeLinejoin="round" strokeWidth="2.6" vectorEffect="non-scaling-stroke"/>
        <path d={`M${x(i)} 0V200`} stroke="#8a8f98"/>
      </svg><i style={{left:x(i)/6+"%",top:y(current)/2+"%"}}/>
    </div>
    <div className="oc-row">{[0,.25,.5,.75,1].map(n=><small key={n}>{label(series[Math.round(last*n)])}</small>)}</div>
  </section>;
  function scrub(e:React.PointerEvent<HTMLDivElement>){
    const box=e.currentTarget.getBoundingClientRect();
    setCursor(Math.max(0,Math.min(last,Math.round(last*(e.clientX-box.left)/box.width))));
  }
}

function Summary({data,days,change}:{data:Overview,days:number,change:(n:number)=>void}){
  const {money:m,users:u,control:c,deals:{funnel:f,pilotMetrics:p}}=data;
  const steps:[string,number][]=[["Задачи",f.tasksTotal],["Отклики",f.offersTotal],["В работе",f.activeInWork],["Сдано",f.submitted],["Завершено",f.completed]];
  const max=Math.max(1,...steps.map(s=>s[1]));
  const attention:[string,number][]=[["Открытые споры",f.disputed],["Тикеты пользователей",c.openTickets-c.guestTickets],["Обращения гостей",c.guestTickets],["Оплата просрочена",f.overdueUnpaid],["Проверка возраста",u.minorsPendingAge]];
  return <>
    <Stats values={[["Оборот",rub(m.gmvTotal),rub(m.gmv7d)+" за 7 дней"],["Комиссия XORUS",rub(m.platformRevenueTotal),rub(m.platformRevenue30d)+" за 30 дней"],
      ["В резерве сейчас",rub(m.inEscrowNow)],["Активные сделки",f.activeInWork+f.submitted+f.disputed],["Пользователи",u.total,"+"+u.new7d+" за 7 дней"],["Тикеты и споры",c.openTickets+f.disputed]]}/>
    <div className="oc-columns">
      <Chart series={m.dailySeries} days={days} change={change}/>
      <section className="oc-panel"><h2>Воронка сделок</h2>
        {steps.map(([k,n])=><div className="oc-step" key={k}><div className="oc-row">{k}<b>{n}</b></div><div><i style={{width:100*n/max+"%"}}/></div></div>)}
      </section>
      <section className="oc-panel"><h2>Показатели пилота</h2>
        <div className="oc-metrics">{[["Первый отклик",p.avgFirstResponseMin==null?"—":p.avgFirstResponseMin+" мин"],["Завершено",p.completionRatePct+"%"],
          ["Повторные заказы",p.repeatOrdersRatePct+"%"],["Возвраты",p.refundsRatePct+"%"]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      </section>
      <section className="oc-panel"><h2>Требует внимания</h2>
        {attention.some(([,n])=>n)?attention.filter(([,n])=>n).map(([k,n])=><div key={k} className="oc-line oc-row">{k}<b>{n}</b></div>):"Срочных дел нет"}
      </section>
    </div>
  </>;
}

const operations:Record<string,string>={hold:"Резерв",release:"Снятие с резерва",fee:"Комиссия",payout:"Выплата",refund:"Возврат",topup:"Пополнение",other:"Операция"};
const statuses:Record<string,string>={succeeded:"Проведено",failed:"Ошибка",pending:"В ожидании",canceled:"Отменено"};
const stages:Record<string,string>={accepted:"Ожидает оплаты",awaiting_pay:"Ожидает оплаты",held:"В работе",in_progress:"В работе",revision:"Доработка",
  delivered:"Сдано",dispute:"Спор",paid:"Завершено",split:"Разделено",refunded:"Возврат",cancelled:"Отменено",cancelled_after_pay:"Отменено"};
function useSearch(items:string[]=[]){
  const [q,set]=useState(""),[index,select]=useState(0);
  const match=(...values:unknown[])=>values.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  return {index,match,search:<div className="oc-tools">
    <input aria-label="Поиск" type="search" placeholder="Поиск по имени или номеру" value={q} onChange={e=>set(e.target.value)}/>
    {!!items.length&&<Pills items={items} index={index} select={select}/>}</div>};
}
function Money({m}:{m:Overview["money"]}){
  const {search,index,match}=useSearch(["Все","Резерв","Выплаты","Возвраты","Комиссия"]);
  const [open,expand]=useState("");
  const rows=m.transactions.filter(t=>(!index||[[],["hold","release"],["payout"],["refund"],["fee"]][index].includes(t.type))&&
    match(t.id,t.dealId,t.receiptCode,t.userName,t.userId,t.note,operations[t.type],t.amount));
  return <>
    <Stats values={[["Оборот",rub(m.gmvTotal)],["Комиссия",rub(m.platformRevenueTotal)],["В резерве",rub(m.inEscrowNow)],
      ["Выплаты",rub(m.payoutsTotal),m.payoutsPendingCount+" в ожидании · "+rub(m.payoutsPendingAmount)],["Возвраты",rub(m.refundsTotal)],["Рекомендуемый резерв",rub(m.recommendedReserve)]]}/>
    {search}
    <section className="oc-panel"><h2>Последние операции</h2>
      {!rows.length&&"Операций нет"}
      {rows.map(t=>{
        const key=t.source+t.id, active=open===key;
        return <article className="oc-line" key={key}>
          <button className="oc-row oc-operation" aria-expanded={active} onClick={()=>expand(active?"":key)}>
            <span>{operations[t.type]}<small>{t.userName||"XORUS"} · {date(t.createdAt)}</small></span><b>{rub(t.amount)} {active?"−":"+"}</b>
          </button>
          <div className="oc-expand" aria-hidden={!active}><div>
            <p>{t.note} · {statuses[t.status]||t.status} · {t.source==="ledger"?"Реестр":"Провайдер"} №{t.id} {t.isTest?"· Тест":""}</p>
            <p>Квитанция {t.receiptCode||"—"} · Условия {t.termsVersion??"—"} · Сделка {t.dealId??"—"}</p>
            <p>{t.userName||"XORUS"} №{t.userId} · {date(t.createdAt)}</p>
          </div></div>
        </article>;
      })}
    </section>
    <Reconciliation/>
  </>;
}

function Deals({list}:{list:Deal[]}){
  const {search,index,match}=useSearch(["Все","В работе","Сдано","Споры","Завершено","Отменено"]);
  const groups=[[],["held","in_progress","revision"],["delivered"],["dispute"],["paid","split"],["refunded","cancelled","cancelled_after_pay"]];
  const rows=list.filter(d=>(!index||groups[index].includes(d.stage))&&match(d.id,d.taskId,d.taskTitle,d.customerName,d.performerName,stages[d.stage]));
  return <>{search}<div className="oc-grid">{!rows.length&&"Сделок нет"}{rows.map(d=><article className="oc-panel" key={d.id}>
    <div className="oc-row"><small>№{d.id} · Условия {d.termsVersion}</small><span className="oc-tag">{stages[d.stage]||d.stage}</span></div>
    <h3>{d.taskTitle||"Сделка №"+d.id}</h3>
    <p>{d.customerName} → {d.performerName}</p>
    <div className="oc-row"><b>{rub(d.amount)}</b><small>Комиссия {rub(d.fee)}</small></div>
    <p>{d.payDueAt?"Оплата до ":"Срок "}{date(d.payDueAt||d.dueAt)} {d.overdue&&<b className="oc-alert">Просрочено</b>}</p>
  </article>)}</div></>;
}

function People({u}:{u:Overview["users"]}){
  const {search,match}=useSearch();
  const rows=u.recentUsers.filter(p=>match(p.name,p.id,p.role,p.modRole,roles[p.role],roles[p.modRole]));
  return <><Stats values={[["Всего",u.total],["Новые за 7 дней",u.new7d],["14–17 на проверке",u.minorsPendingAge],["Заблокированные",u.bannedTotal]]}/>
    {search}<div className="oc-grid">{!rows.length&&"Никого не найдено"}{rows.map(p=><article className="oc-panel" key={p.id}>
      <small>№{p.id} · {roles[p.role]} {roles[p.modRole]}</small><h3>{p.name}</h3>
      <div className="oc-row"><b>{rub(p.balance)}</b>Сделок {p.dealsCount}</div>
      <div className="oc-tags">
        <span className="oc-tag">{p.ageStatus==="verified"?"Возраст подтверждён":p.ageStatus==="pending"?"На проверке":"Возраст не подтверждён"}</span>
        <span className="oc-tag">{p.consent?"Есть согласие":"Без согласия"}</span>{p.banned&&<b className="oc-alert">Заблокирован</b>}
      </div>
    </article>)}</div></>;
}

function Controls({c,reload}:{c:Control,reload:()=>Promise<void>}){
  const [busy,wait]=useState(false),[feed,setFeed]=useState(0);
  async function save(path:string,body:object){
    wait(true);
    try{
      const data=await call("/mod/"+path,body);
      toast(data.manifest?"Копия готова · частей "+data.manifest.chunks.length:"Изменения сохранены");
      await reload();
    }catch(e){toast((e as Error).message);}
    finally{wait(false);}
  }
  const events=feed?c.recentEvents.cases:c.recentEvents.ops;
  return <>
    <Stats values={[["Ошибки за сутки",c.errors24h],["Жалобы",c.openComplaints],["Апелляции",c.openAppeals],["Платежи",c.paymentsConfigured?"Настроены":"Нет настроек"],["ИИ",c.aiEnabled?"Включён":"Выключен"]]}/>
    <div className="oc-grid">
      <section className="oc-panel">
        <h2>Новые сделки</h2>
        <button className="oc-primary" disabled={busy} onClick={()=>save("platform",{revision:c.revision,new_deals_paused:!c.newDealsPaused})}>
          {c.newDealsPaused?"Возобновить сделки":"Приостановить сделки"}</button>
        <form key={c.revision} className="oc-settings" onSubmit={e=>{
          e.preventDefault();
          const fields=new FormData(e.currentTarget);
          save("platform",{revision:c.revision,fee:Number(fields.get("fee")),withdraw:Number(fields.get("withdraw")),terms_version:Number(fields.get("version"))});
        }}>
          <label>Комиссия заказчика, %<input type="number" min={0} max={100} name="fee" defaultValue={c.feePercent} required/></label>
          <label>Вывод, %<input type="number" min={0} max={100} name="withdraw" defaultValue={c.withdrawFeePercent} required/></label>
          <label>Версия условий<input type="number" min={c.termsVersion} max={c.termsVersion+1} name="version" defaultValue={c.termsVersion} required/></label>
          <small>При изменении комиссии версия увеличится на один.</small>
          <button className="oc-primary" disabled={busy}>Сохранить</button>
        </form>
      </section>
      <TwoFactor enabled={c.totpEnabled} remaining={c.recoveryRemaining} refresh={reload}/>
      <div className="oc-stack">
        <section className="oc-panel"><h2>Модераторы</h2>
          {c.moderators.map(m=><label className="oc-line oc-row" key={m.id}>{m.name}
            <select value={m.role} disabled={busy||m.locked} onChange={e=>{
              const role=e.target.value;
              if(confirm("Изменить роль для "+m.name+" на «"+roles[role]+"»?")) save("role",{role,userId:m.id});
            }}>{["owner","support","arbiter"].map(role=><option key={role} value={role}>{roles[role]}</option>)}</select>
          </label>)}
        </section>
        <section className="oc-panel"><h2>Резервная копия</h2>
          <p>Последняя копия · {date(c.lastBackupAt)}</p>
          <button className="oc-primary" disabled={busy} onClick={()=>save("backups/export",{})}>Создать копию по частям</button>
        </section>
      </div>
    </div>
    <section className="oc-panel"><div className="oc-row"><h2>Журнал</h2><Pills items={["События","Действия"]} index={feed} select={setFeed}/></div>
      {!events.length&&"Записей пока нет"}
      {events.map(e=><div key={e.id} className="oc-line"><small>{date(e.createdAt)} · {e.kind||e.action} {e.actorId?"· №"+e.actorId:""}</small>{e.message||e.detail}</div>)}
    </section>
  </>;
}

export function OwnerDashboard(){
  const [data,setData]=useState<Overview>(),[tab,setTab]=useState(0),[days,setDays]=useState(14);
  const [loading,wait]=useState(!!auth.token),[error,fail]=useState("");
  const request=useRef(0);
  async function reload(period=days){
    const id=++request.current;
    wait(true);fail("");
    try{
      if(!auth.token){setData(undefined);return;}
      const response=await call<Overview>("/mod/owner/overview?days="+period);
      if(id===request.current){setData(response);setDays(period);}
    }catch(e){
      if(id!==request.current)return;
      if(e instanceof ApiError&&[401,403].includes(e.status))setData(undefined);
      else fail((e as Error).message);
    }finally{if(id===request.current)wait(false);}
  }
  useEffect(()=>{
    window.scrollTo(0,0);
    void reload();
    const logout=()=>{request.current++;setData(undefined);wait(false);};
    window.addEventListener("xorus-logout",logout);
    return ()=>{request.current++;window.removeEventListener("xorus-logout",logout);};
  },[]);
  const c=data?.control;
  return <main className="oc"><div className="oc-shell">
    {error&&<div role="alert">{error} <button onClick={()=>reload()}>Повторить</button></div>}
    {!data||!c?loading?<p>Загрузка кабинета…</p>:<Login reload={reload}/>:<>
      <div className="oc-row oc-top"><Wordmark size={23}/><button onClick={async()=>{
        try{await call("/auth/logout",{});}
        catch{toast("Сеанс закрыт на этом устройстве. Сервер не подтвердил выход.");}
        finally{auth.set("");request.current++;setData(undefined);setTab(0);wait(false);}
      }}>Выйти ↗</button></div>
      <header className="oc-row"><h1>Кабинет владельца</h1>
        <div className="oc-tags"><span className="oc-tag">{c.paymentsMode==="live"?"Live":"Test"}</span><span className="oc-tag">{c.newDealsPaused?"Пауза":"Сделки активны"}</span><span className="oc-tag">2FA {c.totpEnabled?"вкл":"выкл"}</span></div>
        <button className="oc-refresh" aria-label="Обновить" disabled={loading} onClick={()=>reload()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 5v6h-6M20 11a8 8 0 1 0-2 6"/></svg>
        </button>
      </header>
      <nav><Pills items={tabs} index={tab} select={setTab}/></nav>
      {tab===0&&<Summary data={data} days={days} change={reload}/>}
      {tab===1&&<Money m={data.money}/>}
      {tab===2&&<Deals list={data.deals.recentDeals}/>}
      {tab===3&&<People u={data.users}/>}
      {tab===4&&<Controls c={c} reload={reload}/>}
    </>}
  </div></main>;
}
