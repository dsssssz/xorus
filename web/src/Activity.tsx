import { useSilverBubble } from "./SilverBubble";
import {FeedNumber} from "./discovery";
import React,{useEffect,useState} from "react";
import {rub} from "./ui";
import {call} from "./api";

type Insights={earnings:{day:number;amount:number}[]; actions:{day:number;count:number}[]};
type Item={at:number;amount:number;type:string};
const DAY=86400000;
const day=(stamp:number)=>Math.floor((stamp+10800000)/DAY);
const date=(n:number)=>new Date(n*DAY);
const short=(n:number)=>date(n).toLocaleDateString("ru-RU",{day:"numeric",month:"short",timeZone:"UTC"});

function periods(range:number,today:number){
  const now=date(today);
  const month=(offset:number)=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,1)/DAY;
  const count=[7,5,12][range];
  const start=(i:number)=>range===2?month(i-11):today+1-(count-i)*(range===0?1:6);
  return Array.from({length:count},(_,i)=>{
    const from=start(i),until=Math.min(today+1,start(i+1));
    const label=range===2?date(from).toLocaleDateString("ru-RU",{month:"long",year:"numeric",timeZone:"UTC"}):
      range===1?short(from)+" – "+short(until-1):short(from);
    return {from,until,label,tick:range===2?label[0].toUpperCase():range===0?date(from).getUTCDate():date(from).getUTCDate()+"–"+date(until-1).getUTCDate()};
  });
}

export function Activity({items,data,market,deals}:{items:Item[];data?:Insights;market?:boolean;deals?:{at:number}[]}){
  const [range,choose]=useState(0),[selected,select]=useState<number>();
  const rangeBubble=useSilverBubble<HTMLDivElement>('[aria-pressed="true"]',[range]);
  const [loaded,set]=useState<Insights>();
  useEffect(()=>{
    if(!market)return;
    let live=true;
    call("/insights").then(x=>{if(live)set(x);}).catch(()=>{if(live)set(undefined);});
    return ()=>{live=false;};
  },[market,items]);
  const summary=data||loaded;
  const earnings=summary?.earnings??items.filter(x=>x.type==="release").map(x=>({day:day(x.at),amount:x.amount}));
  const actions=summary?.actions??deals?.map(x=>({day:day(x.at),count:1}));
  const bars=periods(range,day(Date.now())).map(p=>{
    const contains=(x:{day:number})=>x.day>=p.from&&x.day<p.until;
    return {...p,value:earnings.filter(contains).reduce((sum,x)=>sum+x.amount,0),
      count:actions?.filter(contains).reduce((sum,x)=>sum+x.count,0)??0};
  });
  const peak=Math.max(1,...bars.map(x=>x.value));
  const b=selected==null?null:bars[selected];
  const amount=b?b.value:bars.reduce((sum,x)=>sum+x.value,0);
  const events=b?b.count:bars.reduce((sum,x)=>sum+x.count,0);
  return <section className="card activity-plot">
    <div className="market-row"><b>Доход · тест</b><div className="market-tabs has-bubble" ref={rangeBubble.ref}>
      <span className="sliding-bubble" aria-hidden="true" />
      {["Неделя","Месяц","Год"].map((x,i)=><button key={x} aria-pressed={i===range} onClick={()=>{choose(i);select(undefined);}}>{x}</button>)}
    </div></div>
    <div aria-live="polite">
      <strong className="num"><FeedNumber value={amount} money/></strong>
      <span>{b?b.label:["Последние 7 дней","Последние 30 дней","Последние 12 месяцев"][range]}</span>
      {actions&&<p>{summary?"Отклики и заказы":"Сделки"} · {events}</p>}
    </div>
    <div key={range} className="activity-bars">{bars.map((x,i)=><button key={x.from} aria-label={x.label+" · "+rub(x.value)} title={x.label+" · "+rub(x.value)}
      aria-pressed={i===selected} onClick={()=>select(i===selected?undefined:i)}>
      <i style={{animationDelay:i*24+"ms",height:Math.max(3,Math.round(78*x.value/peak))}}/>{x.tick}
    </button>)}</div>
    <small className="mut">{!summary && "По последним операциям · "+items.length+" · "}МСК · {selected==null?"Выбери столбец для деталей":"Нажми ещё раз для итога"}</small>
  </section>;
}
