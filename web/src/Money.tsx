import React from "react";

export const Privacy=React.createContext(false);
export function useMoney(format:(n:number)=>string){
  return React.useContext(Privacy)?()=>"•••• ₽":format;
}
export function Digits({value}:{value:string}){
  return <span className="rolling" aria-label={value}>{Array.from(value,(c,i)=>
    <span aria-hidden key={String(value.length-i)+c}>{c}</span>)}</span>;
}
export function PriceInput(p:React.InputHTMLAttributes<HTMLInputElement>){
  const value=String(p.value??"");
  const [editing,setEditing]=React.useState(false);
  return <span className="fluid-price">
    <input {...p} inputMode="numeric" onSelect={e=>{
      const input=e.currentTarget;
      setEditing(input.selectionStart!==input.value.length);
      p.onSelect?.(e);
    }} onBlur={e=>{setEditing(false);p.onBlur?.(e)}}/>
    {value && !editing && <span aria-hidden><Digits value={value.replace(/\B(?=(\d{3})+(?!\d))/g," ")}/></span>}
  </span>;
}

export function AmountPreview({title,limit,close}:{title:string;limit?:number;close:()=>void}){
  const [value,setValue]=React.useState("");
  const [check,confirm]=React.useState(false);
  const hidden=React.useContext(Privacy);
  const invalid=limit!=null&&Number(value)>limit;
  return <div key={String(check)} className="amount-step">
    <h2 className="h2">{check?"Проверь сумму":title}</h2>
    {check?<><h2>{hidden?"••••":Number(value).toLocaleString("ru")} ₽</h2>
      <button className="btn line wide" onClick={()=>confirm(false)}>Изменить сумму</button>
      <button className="btn black wide" onClick={close}>Закрыть</button></>:
      <><PriceInput className="input" placeholder="Сумма, ₽" aria-label="Сумма" value={value}
        onChange={e=>setValue(e.target.value.replace(/\D/g,"").slice(0,8))}/>
      {invalid&&<small>Недостаточно средств</small>}
      <button className="btn black wide" disabled={!Number(value)||invalid} onClick={()=>confirm(true)}>Проверить сумму</button></>}
  </div>;
}
