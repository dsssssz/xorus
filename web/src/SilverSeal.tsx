import React, {useEffect, useId, useRef, useState} from "react";
import {X_OUTLINES, rub} from "./ui";
import "./silver-seal.css";
import type {Deal} from "./offer";

export function SilverSeal({dome=false}:{dome?:boolean}) {
  const id=useId();
  return <svg className="silver-seal" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1="0%" y1="0%" x2="90%" y2="100%">
        <stop stopColor="#595f67"/><stop offset=".18" stopColor="#fff"/>
        <stop offset=".42" stopColor="#9da3ab"/><stop offset=".48" stopColor="#555a61"/>
        <stop offset=".55" stopColor="#e1e4e9"/><stop offset=".74" stopColor="#fff"/>
        <stop offset="1" stopColor="#686e76"/>
      </linearGradient>
    </defs>
    {dome && <g className="seal-shell" stroke={`url(#${id})`} fill="none">
      <circle cx="50" cy="50" r="46" strokeWidth="2"/>
      <ellipse cx="50" cy="50" rx="46" ry="29"/>
      <ellipse cx="50" cy="50" rx="32" ry="46" transform="rotate(32 50 50)"/>
      <ellipse cx="50" cy="50" rx="32" ry="46" transform="rotate(-32 50 50)"/>
    </g>}
    <g transform="translate(17 17) scale(.068)" fill={`url(#${id})`} stroke="#fff" strokeWidth="6">
      {X_OUTLINES.map((points,i)=><polygon key={i} points={points.map(pair=>pair.join(",")).join(" ")}/>)}
    </g>
  </svg>;
}

// Only animate a transition observed while the conversation is open.
export function DealSignal({deal}:{deal:Deal|null}) {
  const stage=deal?.stage;
  const previous=useRef(stage);
  const [visible,show]=useState(false);
  useEffect(()=>{
    const before=previous.current;
    previous.current=stage;
    const arrived=before!==stage && (stage==="accepted" || (stage==="held" && deal?.role==="teen"));
    show(arrived);
    if(!arrived)return;
    const timer=setTimeout(()=>show(false),3200);
    return ()=>clearTimeout(timer);
  },[stage,deal?.id]);
  if(!visible || (stage!=="accepted" && stage!=="held"))return null;
  return <div className="deal-signal" role="status" key={stage}>
    <SilverSeal dome={stage==="held"}/>
    <div><b>{stage==="accepted"?"Сделка заключена":"Деньги на удержании"}</b>
      <small>{stage==="accepted"?"Ждём оплаты заказчика":"Можно начинать"}</small></div>
  </div>;
}

export function confirmedPayout(deal: Deal | null | undefined) {
  const settlement = deal?.settlement;
  if (!settlement || !Number.isFinite(settlement.paid) || settlement.paid <= 0) return null;
  if (deal.stage === "paid") return settlement.paid;
  if (deal.stage === "split" && Number.isFinite(settlement.refunded) && settlement.refunded > 0) return settlement.paid;
  return null;
}

function VerifiedCoin({ strike }: { strike: boolean }) {
  return <span className="verified-coin" data-strike={strike || undefined} aria-hidden="true">
    <span className="verified-coin-face"><SilverSeal /></span>
  </span>;
}

export function XorusVerified({ deal, testMode = false, forceStrike = false }:
  { deal: Deal | null; testMode?: boolean; forceStrike?: boolean }) {
  const payout = confirmedPayout(deal);
  const returned = deal?.settlement?.refunded ?? 0;
  const refund = Number.isFinite(returned) && returned > 0 ? returned : null;
  const confirmed = deal?.stage === "paid" ? payout !== null
    : deal?.stage === "split" ? payout !== null && refund !== null
    : deal?.stage === "refunded" && refund !== null;
  const identity = deal?.id;
  const state = confirmed ? deal?.stage : undefined;
  const previous = useRef({ identity, state });
  const [stamp, setStamp] = useState("");
  useEffect(() => {
    const before = previous.current;
    previous.current = { identity, state };
    if (identity === undefined || !state || before.state === state || (before.identity !== undefined && before.identity !== identity)) return;
    if (before.identity === identity) setStamp(identity + ":" + state);
  }, [identity, state]);

  if (!deal || !state) return null;
  const key = identity + ":" + state;
  const title = state === "paid" ? "Выплата подтверждена" : state === "split" ? "Частичная выплата подтверждена" : "Возврат подтверждён";
  return <div className="xorus-verified" data-settlement={state} role="status">
    <VerifiedCoin key={key} strike={stamp === key || forceStrike} />
    <div>
      <span className="verified-wordmark">XORUS VERIFIED</span>
      <b>{title}</b>
      <span className="verified-amounts">
        {payout !== null && <span>Исполнителю {rub(payout)}</span>}
        {refund !== null && <span>Заказчику {rub(refund)}</span>}
        {testMode && <span>Тестовая операция</span>}
      </span>
    </div>
  </div>;
}
