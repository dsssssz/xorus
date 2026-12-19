import React from "react";

type Option<T> = {value:T; text:string; label?:string; icon?:React.ReactNode};
type Props<T> = {
  name:string; title:string; hint?:string;
  options:readonly Option<T>[]; value:T; change:(value:T)=>void;
};

// Each group owns one moving highlight. The compact layout only changes
// the number of columns, so an interrupted transition can retarget in place.
function Choices<T extends string | number>({name,title,hint,options,value,change}:Props<T>) {
  const index = Math.max(0,options.findIndex(o=>o.value===value));
  const days = name==="days";
  const position = {
    "--col":days ? index : index%2,
    "--row":days ? 0 : Math.floor(index/2),
    "--small-col":days ? index%3 : 0,
    "--small-row":days ? Math.floor(index/3) : index,
  } as React.CSSProperties;
  return <fieldset className={"feed-choice choice-"+name}>
    <legend>{title}{hint && <span>{hint}</span>}</legend>
    <div className="choice-track" style={position}>
      <i aria-hidden="true"/>
      {options.map(o=><label key={o.value} title={o.label}>
        <input type="radio" name={"feed-"+name} value={o.value} checked={value===o.value}
          aria-label={o.label??o.text} onChange={()=>change(o.value)}/>
        <span>{o.icon}{o.text}</span>
      </label>)}
    </div>
  </fieldset>;
}

function symbol(path:string){
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

const formats = [
  {value:"all",text:"Все",label:"Все форматы",icon:symbol("M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z")},
  {value:"online",text:"Онлайн",icon:symbol("M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z")},
] as const;
const order = [
  {value:"new",text:"Новые",label:"Сначала новые",icon:symbol("M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2")},
  {value:"price",text:"Дороже",label:"Сначала дороже",icon:symbol("M6 4v16m-3-3 3 3 3-3M12 5h9m-9 5h7m-7 5h5m-5 5h3")},
] as const;
export const budgets = [
  {value:"",text:"Любой",label:"Любой бюджет"},
  {value:"lt1",text:"< 1 000 ₽",label:"Меньше 1 000 ₽"},
  {value:"1-3",text:"1 000–2 999 ₽",label:"1 000 – 2 999 ₽"},
  {value:"gt3",text:"от 3 000 ₽",label:"от 3 000 ₽"},
];
export const deadlineName=(n:number)=>!n?"Любой срок":n===1?"За день":"До "+n+" дней";
const deadlines=[0,1,3,7,14].map(value=>({value,text:value?String(value):"Все",label:deadlineName(value)}));

export type WorkFormat = typeof formats[number]["value"];
// The current API is online-only and omits the format on legacy listings.
// Presence of the customer is independent of the assignment's work format.
export function matchesFormat(item:{online?:boolean;offline?:boolean},format:WorkFormat){
  return format==="all" || (item.online!==false && !item.offline);
}

type Filters = {
  format:WorkFormat;setFormat:(v:WorkFormat)=>void;
  days:number;setDays:(v:number)=>void;
  budget:string;setBudget:(v:string)=>void;
  easy:boolean;setEasy:(v:boolean)=>void;
  sort:"new"|"price";setSort:(v:"new"|"price")=>void;
};
export function FeedChoices({filters:f,services}:{filters:Filters;services:boolean}){
  return <>
    <Choices name="format" title="Формат" value={f.format} change={f.setFormat} options={formats}/>
    <Choices name="days" title="Срок" hint={deadlineName(f.days)} value={f.days} change={f.setDays} options={deadlines}/>
    <Choices name="budget" title="Бюджет" value={f.budget} change={f.setBudget} options={budgets}/>
    {!services && <label className="choice-experience">Без опыта
      <input type="checkbox" role="switch" checked={f.easy} onChange={e=>f.setEasy(e.target.checked)}/>
    </label>}
    <Choices name="sort" title="Сортировка" value={f.sort} change={f.setSort} options={order}/>
  </>;
}
