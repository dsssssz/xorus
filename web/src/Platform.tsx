import { withChunkCss } from "./lazyCss";
import { SilverBubble } from "./SilverBubble";
import React,{lazy, Suspense, useEffect,useRef,useState} from "react";
import {API,auth,call} from "./api";
import {Icon,Sheet,toast,usePoll,dateTime} from "./ui";
import { pushUserSync, pullUserSync } from "./userSync";

const ReleasePanel = lazy(() => withChunkCss("SecurityCenter", import("./SecurityCenter")).then(m => ({ default: m.ReleasePanel })));

export type Platform={cats:string[];fee:number;withdraw:number;notice:string;new_deals_paused:boolean;revision:number};
export function useLive(uid?:number){
  useEffect(()=>{
    if(!uid || !("WebSocket" in window))return;
    let active=true,socket:WebSocket|undefined,retry=0,timer=0,debounce=0;
    function refresh(){
      if(!debounce)debounce=window.setTimeout(()=>{debounce=0;window.dispatchEvent(new Event("xorus-sync"));},100);
    }
    function later(){
      if(active)timer=window.setTimeout(connect,Math.min(60000,1500*2**Math.min(retry++,6)));
    }
    async function connect(){
      if(!active||!auth.token||document.hidden||socket)return;
      clearTimeout(timer);
      try{
        const token=auth.token;
        const {ticket}=await call("/live-ticket",{});
        if(!active||document.hidden||socket)return;
        const url=new URL(API+"/live",location.href);
        url.protocol=url.protocol==="https:"?"wss:":"ws:";
        const peer=new WebSocket(url,["xorus",ticket]);
        socket=peer;
        peer.onopen=()=>{if(!active)return;retry=0;document.documentElement.dataset.live="on";refresh();};
        peer.onmessage=e=>{if(active&&e.data==="sync")refresh();if(active&&e.data==="logout"&&auth.token===token){peer.close();auth.set("");window.dispatchEvent(new Event("xorus-logout"));}};
        peer.onclose=()=>{if(socket!==peer)return;socket=undefined;delete document.documentElement.dataset.live;later();};
      }catch{later();}
    }
    function stop(){socket?.close();socket=undefined;delete document.documentElement.dataset.live;clearTimeout(timer);}
    function visible(){if(document.hidden)stop();else connect();}
    document.addEventListener("visibilitychange",visible);window.addEventListener("online",visible);connect();
    return ()=>{active=false;stop();clearTimeout(debounce);document.removeEventListener("visibilitychange",visible);window.removeEventListener("online",visible);};
  },[uid]);
}

export function useDraft<T>(uid:number,name:string,initial:T){
  const key="xorus-draft:"+uid+":"+name;
  const [value,set]=useState<T>(()=>{
    try{return JSON.parse(sessionStorage.getItem(key)||"null")??initial;}catch{return initial;}
  });
  const first=useRef(true);
  useEffect(()=>{
    if(!uid) return;
    let alive = true;
    pullUserSync(uid).then((s)=>{
      if(!alive || !s?.drafts || !(name in s.drafts)) return;
      const local = sessionStorage.getItem(key);
      if(!local && s.drafts[name] !== undefined && s.drafts[name] !== null){
        set(s.drafts[name] as T);
        try{ sessionStorage.setItem(key, JSON.stringify(s.drafts[name])); }catch{}
      }
    });
    return ()=>{ alive = false; };
  },[uid,name,key]);
  useEffect(()=>{
    if(first.current){first.current=false;return;}
    const isEmpty = !value || JSON.stringify(initial)===JSON.stringify(value);
    try{if(isEmpty)sessionStorage.removeItem(key);
      else sessionStorage.setItem(key,JSON.stringify(value));}catch{}
    if(uid) pushUserSync(uid, { drafts: { [name]: isEmpty ? null : value } });
  },[value,key,uid,name]);
  const clear=()=>{
    try{sessionStorage.removeItem(key);}catch{}
    set(initial);
    if(uid) pushUserSync(uid, { drafts: { [name]: null } });
  };
  return [value,set,clear] as const;
}

export function PushControl(){
  const [enabled,set]=useState(false),[busy,wait]=useState(false),[key,update]=useState(""),[err,fail]=useState("");
  const supported="serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  useEffect(()=>{
    if(!supported)return;
    call("/push").then(async v=>{
      update(v.key);
      const reg=await navigator.serviceWorker.getRegistration();
      set(!!v.enabled&&!!await reg?.pushManager.getSubscription());
    }).catch(()=>fail("Не удалось загрузить настройки уведомлений."));
  },[]);
  async function toggle(){
    wait(true);fail("");
    try{
      if(!enabled && await Notification.requestPermission()!=="granted")throw Error("Разреши уведомления для XORUS в настройках браузера.");
      const reg=await navigator.serviceWorker.getRegistration();
      if(!reg?.active)throw Error("Обнови страницу после установки приложения.");
      const old=await reg.pushManager.getSubscription();
      if(enabled){
        await call("/push",{endpoint:null});set(false);
        await old?.unsubscribe();
      }else{
        const bytes=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
        if(old)await old.unsubscribe();
        const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        try{await call("/push",{endpoint:sub.endpoint});}catch(e){await sub.unsubscribe();throw e;}
        set(true);
        await reg.showNotification("XORUS",{body:"Уведомления включены",tag:"xorus"});
      }
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  return <section className="card push-settings">
    <div className="sect"><b>Уведомления на устройстве</b>
      {supported && <button className="btn line sm" aria-pressed={enabled} disabled={busy||!key} onClick={toggle}>{enabled?"Выключить":"Включить"}</button>}</div>
    <p className="mut">{supported?"О новых сообщениях и событиях. Без имён, текста переписки и сумм. После выхода уведомления отключатся.":"На iPhone добавь XORUS на экран «Домой» и открой оттуда. На других устройствах нужен браузер с поддержкой Push."}</p>
    {err&&<p className="err" role="alert">{err}</p>}
  </section>;
}

export function BlockList(){
  const [people,set]=useState<any[]>([]),[open,show]=useState(false);
  async function load(){try{set((await call("/blocks")).people);}catch(e){toast((e as Error).message);}}
  useEffect(()=>{load();},[]);
  return <><button className="btn line wide" style={{marginTop:12}} onClick={()=>{load();show(true);}}>Чёрный список · {people.length}</button>
    <Sheet open={open} onClose={()=>show(false)} label="Чёрный список">
      <div className="sect"><h2 className="h2">Чёрный список</h2><button className="btn ghost sm" onClick={()=>show(false)}>Закрыть</button></div>
      {!people.length&&<p>Заблокированных собеседников нет. Добавить человека можно через «Купол» в чате.</p>}
      {people.map(p=><div key={p.chatId} className="sect"><b>{p.name}</b><button className="btn line sm" onClick={async()=>{
        try{await call("/blocks",{chatId:p.chatId,block:false});await load();}catch(e){toast((e as Error).message);}
      }}>Разблокировать</button></div>)}
    </Sheet></>;
}

export function FamilySafety({child,change,busy}:{child:any;change:(limits:any)=>void;busy:boolean}){
  if(!child.limits)return null;
  return <section className="family card">
    <h3>Семейная безопасность</h3>
    <p className="mut">Ограничения действуют сразу. Завершение текущих сделок и отправка доказательств остаются доступны.</p>
    {([["orders","Новые отклики и заказы"],["photos","Фото в чатах, сделках и профиле"]] as const).map(([field,label])=>
      <label key={field} className="simple-check"><input type="checkbox" checked={child.limits[field]} disabled={busy}
        onChange={e=>change({...child.limits,[field]:e.target.checked})}/>{label}</label>)}
    <details><summary>События Купола · {child.alerts.length}</summary>
      {!child.alerts.length&&<p className="mut">Проверок после подключения пока нет.</p>}
      {child.alerts.map((a:any)=><p key={a.id}>№ {a.id} · {a.status==="open"?"На проверке":"Рассмотрено"} · {dateTime(a.at)}</p>)}
    </details>
  </section>;
}

export const profileCovers={none:"Без обложки",orbit:"Орбита",grid:"Сетка",wave:"Волна",facet:"Грани"};
export function Cover({name}:{name?:string}){
  return !name||name==="none"?null:<div className={"profile-art art-"+name} aria-hidden="true">
    <span>XORUS</span><i/><i/><i/><i/><i/><i/><i/><i/>
  </div>;
}
export function Quarantine({c,refresh}:{c:any;refresh:()=>void}){
  const [reason,set]=useState(""),[hours,choose]=useState(1),[busy,wait]=useState(false);
  if(!c.canQuarantine||c.status!=="open")return null;
  const current=c.quarantineUntil>Date.now();
  return <details className="card ops-hold"><summary>Карантин заказчика{current?" до "+dateTime(c.quarantineUntil):""}</summary>
    <p>Временно ограничивает публикации, общение и новые сделки. Поддержка, жалобы и споры остаются доступны.</p>
    <div className="chips"><SilverBubble />{[1,6,24,0].map(n=><button key={n} disabled={!n&&!current} onClick={()=>choose(n)} className={"chip"+(n===hours?" on":"")}>{n?n+" ч":"Снять"}</button>)}</div>
    <textarea className="input" placeholder="Причина для журнала" value={reason} onChange={e=>set(e.target.value)}/>
    <button className="btn black" disabled={busy||reason.trim().length<5} onClick={async()=>{wait(true);try{await call("/mod/quarantine",{caseId:c.id,hours,reason});set("");refresh();}catch(e){toast((e as Error).message);}finally{wait(false);}}}>Применить</button>
  </details>;
}
const kinds:Record<string,string>={quiet:"Тихие проверки",report:"Жалобы на чат",kupol:"Сигналы Купола",repeat:"Повторные регистрации",dispute:"Споры",support:"Поддержка",task_report:"Жалобы на задачи",spam:"Спам",avatar:"Фото профиля",image:"Фото",selfharm:"Помощь",manual:"Проверки аккаунтов",no_response:"Нет ответа",intervention:"Вмешательства",hold_ban:"Проверки выплат",hold_ban_teen:"Проверки выплат исполнителям"};
const roles={owner:"Владелец",arbiter:"Арбитр",support:"Поддержка"};
type Staff={id:number;name:string;role:keyof typeof roles;locked:boolean};

function PilotStats({metrics:m}:{metrics:Record<string,number|null>}) {
  const minutes=(n:number|null)=>n==null ? "—" : n.toLocaleString("ru")+" мин";
  const share=(key:string)=>m[key+"_count"]+" · "+m[key+"_rate_pct"]+"%";
  const stats=[
    ["Первый отклик · среднее",minutes(m.avg_first_response_min)],
    ["Первый отклик · медиана",minutes(m.median_first_response_min)],
    ["Завершено",m.completed_deals+" из "+m.total_deals+" · "+m.completion_rate_pct+"%"],
    ["Полные возвраты",share("refunds")],["Жалобы",m.complaints_count],
    ["Повторные заказы",share("repeat_orders")],["Вернулись",share("repeat_clients")]
  ];
  return <section>
    <h2 className="h2">Пилот · за всё время</h2>
    <div className="ops-stats">{stats.map(([label,value])=>
      <div className="card" key={label}><strong className="num" style={{fontSize:20}}>{value}</strong>{label}</div>)}</div>
    <p className="mut">Завершения и возвраты — от всех закрытых оплаченных сделок, включая разделённые выплаты.
      Повторные заказы — со второго завершённого заказа. Доля вернувшихся — среди клиентов с завершёнными заказами.</p>
  </section>;
}

type GuestTicket={id:number;guest_contact:string;topic:string;lastMessage:string;status:string};
function GuestQueue(){
  const [tickets,set]=useState<GuestTicket[]>([]);
  const [error,fail]=useState("");
  async function load(){
    try {
      const data=await call<{tickets:GuestTicket[]}>("/mod/support?guest=1");
      set(data.tickets);
      fail("");
    } catch(e){fail((e as Error).message);}
  }
  usePoll(load,30000,[]);
  async function close(id:number){
    try {
      await call("/mod/support/"+id+"/reply",{text:"Ответ отправлен по контакту гостя",status:"closed"});
      await load();
    } catch(e){fail((e as Error).message);}
  }
  return <details className="card">
    <summary style={{lineHeight:"44px",cursor:"pointer"}}>Обращения гостей · {tickets.length}</summary>
    {error && <p role="alert">{error}</p>}
    {tickets.map(t=><article key={t.id} style={{overflowWrap:"anywhere"}}>
      <b>№{t.id} · {t.topic}</b><p>{t.guest_contact}</p>
      <p style={{whiteSpace:"pre-wrap"}}>{t.lastMessage}</p>
      <button className="btn black" style={{minHeight:44}} onClick={()=>close(t.id)}>Я ответил, закрыть</button>
    </article>)}
  </details>;
}

export function Dashboard(){
  const [d,set]=useState<any>(),[error,fail]=useState(""),[ms,latency]=useState(0);
  const [edit,setEdit]=useState<Platform>(),[cats,change]=useState(""),[busy,wait]=useState(false);
  async function load(){
    const t=performance.now();
    try{const x=await call("/mod/dashboard");set(x);latency(Math.round(performance.now()-t));fail("");}
    catch(e){fail((e as Error).message);}
  }
  usePoll(load,15000,[]);
  async function save(){
    if(!edit||busy)return;
    const next={...edit,cats:cats.split(",").map(x=>x.trim()).filter(Boolean)};
    if(!confirm("Сохранить настройки для всех пользователей? Комиссии по отправленным офферам не изменятся."))return;
    wait(true);
    try{await call("/mod/platform",next);setEdit(undefined);toast("Настройки сохранены");await load();}
    catch(e){toast((e as Error).message);}finally{wait(false);}
  }
  return <div className="page view ops">
    <div className="sect"><h1 className="h1">Обзор платформы</h1><a className="btn ghost sm" href="#/mod">К делам</a></div>
    {error&&<p className="err">Не удалось обновить данные. {error}</p>}
    {d&&<>
      {d.mod_role==="owner" && <a className="btn black" href="#/owner">Кабинет владельца</a>}
      <div className="ops-state"><span>{error?"Нет связи":"API · "+ms+" мс"}</span><span>{d.rules?(d.fresh?"Правила загружены":"Правила из памяти"):"Нет правил!"}</span>
        <span>Ошибки API за сутки · {d.errors}</span><span>{d.ws?"WebSocket доступен":"Опрос сервера"}</span><button onClick={load}>Обновить</button></div>
      <p className="mut">Данные на {dateTime(d.now)} · обновление каждые 15 секунд</p>
      <p>Твоя роль · {roles[d.mod_role as keyof typeof roles]}</p>
      <TwoFactor enabled={d.totp_enabled} remaining={d.recovery_remaining} refresh={load}/>
      {(d.mod_role==="owner"||d.mod_role==="arbiter") && <Reconciliation/>}
      {d.owner && <details className="card">
        <summary style={{lineHeight:"44px",cursor:"pointer"}}>Роли модераторов</summary>
        {d.moderators.map((u:Staff)=><label className="field" key={u.id}>
          <span>{u.name} · №{u.id}</span>
          <select className="input" style={{fontSize:16,minHeight:44}} disabled={busy||u.locked} value={u.role}
            onChange={async e=>{
              const role=e.target.value as keyof typeof roles;
              if(!confirm("Назначить роль «"+roles[role]+"» для "+u.name+"?"))return;
              wait(true);
              try {await call("/mod/role",{userId:u.id,role});await load();}
              catch(e){toast((e as Error).message);}finally{wait(false);}
            }}>
            {Object.entries(roles).map(([key,title])=><option key={key} value={key}>{title}</option>)}
          </select>
        </label>)}
      </details>}
      <GuestQueue/>
      <PilotStats metrics={d.pilot_metrics}/>
      {d.owner && <Suspense fallback={null}><ReleasePanel/></Suspense>}
      <div className="ops-stats">{[["Активны за 2 мин",d.online],["За сутки¹",d.daily],["Аккаунты",d.users],["Открытые задачи",d.tasks],["Сообщения за сутки",d.messages],["Выплаты за сутки",d.deals],["Критические дела",d.critical],["Карантин",d.quarantine]].map(([label,n])=>
        <div className="card" key={label}><strong className="num">{n}</strong>{label}</div>)}</div>
      <p className="mut">¹ Аккаунты с действующими сессиями.</p>
      <div className="ops-cols"><div className="card">
        <h2 className="h2">Купол · 7 дней</h2>
        <p>Сигналы · {d.signals}　Задержано сообщений · {d.held}</p>
        <p>Рассмотрено дел · {d.reviewed}　Меры сняты · {d.lifted}</p>
        <p className="mut">Все открытые дела · {d.open}. По типам ниже показаны дела за неделю.</p>
        {d.breakdown.map((x:any)=><div className="ops-bar" key={x.type}>
          <div className="sect"><span>{kinds[x.type]||x.type}</span><small>{x.pending} открыто / {x.n}</small></div>
          <div><i style={{width:100*x.n/d.breakdown[0].n+"%"}}/></div></div>)}
      </div>
      <div className="card"><div className="sect"><h2 className="h2">Настройки</h2>
        {d.editable&&!edit&&<button className="btn line sm" onClick={()=>{setEdit(d.platform);change(d.platform.cats.join(", "));}}>Изменить</button>}</div>
        {!edit?<><p>Комиссия заказчика · {d.platform.fee}%</p><p>Вывод исполнителя · {d.platform.withdraw}%</p>
          <p>Новые сделки · {d.platform.new_deals_paused?"на паузе":"открыты"}</p>
          <p>{d.platform.cats.join(" · ")}</p><p>Объявление · {d.platform.notice||"не опубликовано"}</p>
          {!d.editable&&d.mod_role==="owner"&&<p className="mut">Для изменений войди с паролем и подтверди вход кодом модератора.</p>}</>:
          <><label className="field"><span>Категории через запятую</span><textarea rows={3} className="input" value={cats} onChange={e=>change(e.target.value)}/></label>
          <p className="mut">Изменения применяются к новым публикациям. Старые задачи сохранят категории.</p>
          {(["fee","withdraw"] as const).map(k=><label key={k} className="field"><span>{k==="fee"?"Комиссия заказчика, %":"Комиссия за вывод, %"}</span>
            <input type="number" className="input" min={0} max={100} value={edit[k]} onChange={e=>setEdit({...edit,[k]:+e.target.value})}/></label>)}
          <label className="simple-check" style={{minHeight:44,display:"flex",alignItems:"center"}}>
            <input type="checkbox" checked={edit.new_deals_paused} onChange={e=>setEdit({...edit,new_deals_paused:e.target.checked})}/>
            Приостановить новые сделки
          </label>
          <label className="field"><span>Объявление в ленте</span><textarea className="input" maxLength={240} value={edit.notice} onChange={e=>setEdit({...edit,notice:e.target.value})} placeholder="Очисти, чтобы снять объявление"/></label>
          <div className="sect"><button className="btn ghost" onClick={()=>setEdit(undefined)}>Отмена</button><button className="btn black" disabled={busy} onClick={save}>Сохранить</button></div></>}
      </div></div>
    </>}
  </div>;
}

const control={minHeight:44,fontSize:16};
async function copyText(value:string){
  try{await navigator.clipboard.writeText(value);toast("Скопировано");}
  catch{toast("Не удалось скопировать");}
}

export function TwoFactor({enabled,remaining,refresh}:{enabled:boolean;remaining:number;refresh:()=>Promise<void>}){
  const [setup,setSetup]=useState<{secret:string;otpauthUri:string}>();
  const [codes,setCodes]=useState<string[]>([]);
  const [code,setCode]=useState(""), [busy,setBusy]=useState(false);
  async function submit(action:"setup"|"confirm"|"disable"){
    setBusy(true);
    try{
      const data=await call("/mod/2fa/"+action,action==="setup"?{}:{code});
      setSetup(action==="setup"?data:undefined);
      setCodes(data.recoveryCodes||[]);
      setCode("");
      if(action!=="setup") await refresh();
    }catch(e){toast((e as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="card" style={{display:"grid",gap:12,overflowWrap:"anywhere"}}>
    <h2 className="h3">Двухфакторная защита</h2>
    <div className="mut">{enabled?"Включена · резервных кодов "+remaining:"Не подключена"}</div>
    {!enabled && !setup && <button className="btn black" style={control} disabled={busy} onClick={()=>submit("setup")}>Включить 2FA</button>}
    {!enabled && setup && <>
      <code>{setup.secret}</code><code>{setup.otpauthUri}</code>
      <button className="btn line" style={control} onClick={()=>copyText(setup.otpauthUri)}>Скопировать URI</button>
    </>}
    {!!codes.length && <>
      <b>Одноразовые резервные коды</b>
      <code style={{whiteSpace:"pre-line"}}>{codes.join("\n")}</code>
      <button className="btn line" style={control} onClick={()=>copyText(codes.join("\n"))}>Скопировать коды</button>
      <button className="btn line" style={control} onClick={()=>setCodes([])}>Скрыть коды</button>
    </>}
    {(enabled||setup) && <form onSubmit={e=>{e.preventDefault();submit(enabled?"disable":"confirm");}}>
      <label className="field">{enabled?"Код 2FA или резервный код":"Код из 6 цифр"}
        <input className="input" style={control} inputMode={enabled?"text":"numeric"} autoComplete="one-time-code"
          pattern={enabled?"[0-9]{6}|[A-Za-z2-7]{4}-[A-Za-z2-7]{4}":"[0-9]{6}"} required value={code} onChange={e=>setCode(e.target.value)}/>
      </label>
      <button className={enabled?"btn line":"btn black"} style={control} disabled={busy}>{enabled?"Отключить 2FA":"Подтвердить"}</button>
    </form>}
  </section>;
}

export function Reconciliation(){
  const [summary,setSummary]=useState<any>(),[result,setResult]=useState<any>();
  const [raw,setRaw]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const path="/mod/finance/reconcile";
  async function load(){
    try{setSummary({...await call(path),at:Date.now()});}
    catch(e){setError((e as Error).message);}
  }
  useEffect(()=>{void load();},[]);
  async function compare(){
    setError("");setResult(undefined);
    let records;
    try{
      const data=JSON.parse(raw);
      records=Array.isArray(data)?data:data.records;
      if(!Array.isArray(records)) throw Error();
    }catch{return setError("Нужен JSON с массивом операций");}
    setBusy(true);
    try{setResult(await call(path,{records}));await load();}
    catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="card" style={{display:"grid",gap:10,overflowWrap:"anywhere"}}>
    <h2 className="h3">Сверка реестра и резерв</h2>
    {summary && <>
      <span className="mut">{dateTime(summary.at)}</span>
      <b>Активный холд · {summary.activeEscrowRub} ₽</b>
      <div>Разница с реестром · {summary.escrowDiffRub} ₽</div>
      <details><summary>В ожидании · {summary.pendingOps.count} на {summary.pendingOps.totalAmount} ₽</summary>
        {summary.pendingOps.items.map((op:any)=><p key={op.id}>№{op.id} · {op.kind} · {op.amount} ₽ · {dateTime(op.created_at)}</p>)}
      </details>
      <div>Ошибки · {summary.opsByStatus.failed} · Отмены · {summary.opsByStatus.canceled}</div>
      <b>Рекомендуемый резерв на возвраты · {summary.recommendedReserveRub} ₽</b>
    </>}
    <label className="field">Выписка провайдера (JSON)
      <textarea className="input" style={{...control,height:112}} disabled={busy} value={raw} onChange={e=>{setRaw(e.target.value);setResult(undefined);setError("");}}/>
    </label>
    <button className="btn black" style={control} disabled={busy||!raw.trim()} onClick={compare}>Сверить</button>
    {error&&<div role="alert">{error}</div>}
    {result&&<div aria-live="polite">
      <b>Совпало · {result.matchedCount}</b>
      {Object.entries({amountMismatch:"Расхождения сумм",statusMismatch:"Расхождения статусов",missingInLocal:"Нет в реестре",missingInProvider:"Нет у провайдера"}).map(([key,title])=>
        <details key={key}><summary style={{lineHeight:"44px"}}>{title} · {result[key].length}</summary>
          {result[key].map((r:any)=><p key={r.kind+":"+r.providerRef}>{r.kind} · {r.providerRef} · {key==="amountMismatch"?
            r.localAmount+" ₽ / "+r.providerAmount+" ₽":key==="statusMismatch"?r.localStatus+" / "+r.providerStatus:r.amount+" ₽ · "+r.status}</p>)}
        </details>)}
    </div>}
  </section>;
}
