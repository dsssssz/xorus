import React,{useEffect,useState} from "react";
import {Avatar,rub} from "./ui";
import {Bookmark} from "./discovery";
import {fileUrl} from "./api";
type Props={t:any;saved:boolean;toggle:()=>void;open:()=>void;action:()=>void;actionLabel:string;onCard?:React.HTMLAttributes<HTMLElement>;warning?:string};
export function ApprovedListing({t,saved,toggle,open,action,actionLabel,onCard,warning}:Props){
 const service=t.kind==="service";
 const [media,setMedia]=useState("");
 const [failed,fail]=useState(false);
 const image=t.coverUrl||media;
 useEffect(()=>{let active=true;setMedia("");fail(false);if(service&&t.coverFileId)fileUrl(t.coverFileId).then(src=>{if(active)setMedia(src)}).catch(()=>{});return()=>{active=false};},[service,t.id,t.coverFileId,t.coverUrl]);
 const picture=image&&!failed;
 const title=service?<button className="uw-title" type="button" onClick={open}>{t.title}</button>:<a className="uw-title" href={"#/task/"+t.id} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();open()}}}>{t.title}</a>;
 const author=t.customer||t.name||(service?"Исполнитель":"Заказчик");
 return <article {...onCard} className={"uw-card"+(picture?" uw-with-cover":" uw-text")} data-task={service?undefined:t.id} data-service={service?t.serviceId:undefined} onClick={e=>{if(!e.defaultPrevented&&!(e.target as Element).closest("a,button,input,[role=button],details"))open()}}>
  <div className="uw-lead">
   {picture?<img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>fail(true)}/>:<div className="uw-brief"><div className="uw-kicker">{t.cat}</div>{title}<p>{t.desc}</p></div>}
   <Bookmark active={saved} toggle={toggle}/>
  </div>
  <div className="uw-body">{picture&&title}
    <div className="uw-meta"><span className="uw-type">{service?"Услуга":"Задача"}</span><span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{t.days} дн.</span></div>
  </div>
  {warning&&<div className="uw-warning">{warning}</div>}
  <div className="uw-bottom"><div className="uw-author"><Avatar name={author} size={24} img={t.customerAvatar}/><span className="uw-name" title={author}>{author}{t.verified?" ✓":""}</span></div><b className="num uw-price">{rub(t.price)}</b></div>
  <div className="uw-footer"><button className="uw-action" type="button" onClick={action}>{actionLabel}</button></div>
 </article>
}
