import { withChunkCss } from "./lazyCss";
import {lazy, Suspense, useState,type FormEvent} from "react";
import {call} from "./api";
import type { CodeResult, EmailChallenge } from "./EmailCode";
import {Sheet,Icon} from "./ui";

const EmailCode = lazy(() => withChunkCss("EmailCode", import("./EmailCode")).then(m => ({ default: m.EmailCode })));

export type Eligibility = {
  pilot:boolean; underage:boolean; ageVerified:boolean; emailVerified:boolean;
  guardianVerified:boolean; orderAllowed:boolean; mailEnabled:boolean;
};

export function PilotReadiness({status,refresh}:{status:Eligibility;refresh:()=>void}) {
  const [open,show]=useState(false);
  const [email,edit]=useState("");
  const [password,secret]=useState("");
  const [challenge,setChallenge]=useState<EmailChallenge>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  async function send() {
    setChallenge(await call<EmailChallenge>("/profile/email/start",{email,password}));
  }
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(busy)return;
    wait(true); fail("");
    try { await send(); }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  function close() {
    show(false); setChallenge(undefined); edit(""); secret(""); fail("");
  }
  return <section className="card pilot-readiness">
    <h2>Готовность к сделкам</h2>
    <ul>
      <li>Почта · {status.emailVerified ? "подтверждена" : "ожидает подтверждения"}</li>
      <li>Возраст · {status.ageVerified ? "подтверждён" : "ожидает проверки"}</li>
      {status.underage && <li>Согласие родителя · {status.guardianVerified ? "подтверждено" : "ожидает проверки"}</li>}
    </ul>
    <div className="market-row">
      {status.mailEnabled && <button className="btn line sm" onClick={()=>show(true)}>{status.emailVerified?"Изменить почту":"Подтвердить почту"}</button>}
      {(!status.ageVerified || (status.underage && !status.guardianVerified)) && <a className="btn line sm" href="#/help">Как пройти проверку</a>}
    </div>
    <Sheet open={open} onClose={close} label="Подтверждение почты">
      <div className="pilot-mail">
        <button className="iconbtn pilot-mail-close" aria-label="Закрыть" onClick={close}><Icon n="x"/></button>
        {challenge ? <Suspense fallback={null}><EmailCode key={challenge.id} challenge={challenge} changeEmail={()=>setChallenge(undefined)}
          resend={send} complete={()=>{close();refresh();}} verify={async (id,code)=>{
            const {result}=await call<{result:CodeResult}>("/profile/email/verify",{id,code});
            return result;
          }}/></Suspense>
          : <form onSubmit={submit}>
            <h2>Подтверждение почты</h2>
            <label className="field"><span>Почта</span><input className="input" type="email" autoComplete="email" maxLength={254} required value={email} onChange={event=>edit(event.target.value)}/></label>
            <label className="field"><span>Текущий пароль XORUS</span><input className="input" type="password" autoComplete="current-password" required value={password} onChange={event=>secret(event.target.value)}/></label>
            {error && <p role="alert" className="err">{error}</p>}
            <button type="submit" className="btn black" disabled={busy}>{busy?"Отправляем…":"Получить код"}</button>
          </form>}
      </div>
    </Sheet>
  </section>;
}
