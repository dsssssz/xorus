import { OperationPill, type OperationPhase } from "./OperationPill";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {API,ApiError,auth,call,previewUrl} from "./api";
import {type SiteDoc,type Photo,type Block,sections,formats,accents,themes,typefaces,filled,lengths,validateDoc} from "../../shared/studio";
import {siteTree,siteCSS,siteStyle,type Node} from "../../shared/studio-render";
import "./preview-studio.css";

type Link={id:number;token:string;revision:number;expires:number;revoked:number|null};
type Draft={project:number;document:SiteDoc;revision:number;links:Link[];assets:number[];maxGallery:number;mediaEnabled?:boolean};
type Props={owner:number;company:{id:number;name:string};close:()=>void};
const tabs=["Композиция","Цвет","Текст","Медиа"];
const labels={brand:"Название бренда",title:"Заголовок",subtitle:"Надзаголовок",description:"Описание",cta:"Текст кнопки",services:"Услуги и цены · по одной на строку",about:"О компании",contacts:"Публичные контакты",reviews:"Подтверждённые отзывы"};
const keys=Object.keys(sections) as Block[];
const errorText=(e:unknown)=>e instanceof Error?e.message:"Не удалось выполнить действие";
function Glyph({n}:{n:number}){
 return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 {n===0?<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18"/><path d="M10 9v12"/></>:
 n===1?<><circle cx="12" cy="8" r="6"/><circle cx="8" cy="15" r="6"/><circle cx="16" cy="15" r="6"/></>:
 n===2?<><path d="M4 5h16M12 5v15"/><path d="M7 20h10"/></>:
 n===3?<><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.6"/><path d="m3 17 5-4 3 2 5-5 5 5"/></>:
 n===4?<path d="m14 5-7 7 7 7"/>:n===5?<path d="M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5"/>:
 n===6?<path d="M12 15V2m-5 5 5-5 5 5M4 11v9h16v-9"/>:
 n===7?<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>:
 n===8?<><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M12 18v3M7 21h10"/></>:<rect x="6" y="2" width="12" height="20" rx="2"/>}
 </svg>
}

function previewNode(n:Node|string|null,key=0):React.ReactNode{
 if(!n||typeof n==="string")return n;
 const {class:className,srcset:srcSet,...props}=n.attrs;
 return React.createElement(n.tag,{...props,key:props["data-part"]||props.id||key,className,srcSet},
   ...(n.tag==="img"?[]:n.children.map(previewNode)));
}

type LayoutProps={signature:string;root:React.RefObject<HTMLDivElement|null>;children:React.ReactNode};
// Read the actual on-screen positions before React mutates the layout, even mid-transition.
class Reflow extends React.Component<LayoutProps>{
 parts(){return Array.from(this.props.root.current?.querySelectorAll<HTMLElement>("[data-part]")??[])}
 getSnapshotBeforeUpdate(prev:LayoutProps){
   if(prev.signature===this.props.signature||matchMedia("(prefers-reduced-motion:reduce)").matches)return null;
   return new Map(this.parts().map(el=>[el.dataset.part!,el.getBoundingClientRect()]));
 }
 componentDidUpdate(_prev:LayoutProps,_state:unknown,old:Map<string,DOMRect>|null){
   if(!old)return;
   const parts=this.parts();
   for(const el of parts)el.getAnimations().forEach(a=>a.cancel());
   const target=parts.map(el=>el.getBoundingClientRect());
   parts.forEach((el,i)=>{
     const from=old.get(el.dataset.part!),to=target[i];
     if(!to.width||!from?.width||!from.height||!to.height)return;
     el.animate([{transformOrigin:"top left",transform:"translate("+(from.x-to.x)+"px,"+(from.y-to.y)+"px) scale("+(from.width/to.width)+","+(from.height/to.height)+")"},
       {transformOrigin:"top left",transform:"none"}],{duration:350,easing:"cubic-bezier(.2,.72,.2,1)"});
   });
 }
 render(){return this.props.children}
}
function Canvas({doc,images}:{doc:SiteDoc;images:Record<number,string>}){
 const ref=useRef<HTMLDivElement>(null);
 const [page,go]=useState("home");
 const tree=siteTree(doc,id=>images[id]||"");
 tree.attrs["data-page"]=doc.blocks.some(k=>k===page)?page:"home";
 const signature=doc.format+doc.blocks.join();
 return <div ref={ref} className="xs-paper" onClick={e=>{
   const a=(e.target as HTMLElement).closest("a");if(!a)return;
   e.preventDefault();const dest=a.hash.slice(3);
   if(["multipage","presentation"].includes(doc.format)){go(dest);ref.current!.scrollTop=0}
   else ref.current!.querySelector(a.hash)?.scrollIntoView({block:"start"});
 }}><style>{siteCSS+siteStyle(doc)}</style><Reflow signature={signature} root={ref}>{previewNode(tree)}</Reflow></div>;
}
export function PreviewStudio(props:Props){
 const modal=useRef<HTMLDialogElement>(null);
 const [start,init]=useState<Draft>(),[error,fail]=useState(""),[retry,bump]=useState(0);
 const path="/radar/companies/"+props.company.id+"/studio";
 useLayoutEffect(()=>{const el=modal.current!;el.showModal();return ()=>el.close()},[]);
 useEffect(()=>{
   let active=true;
   call<Draft>(path,{}).then(d=>{if(active)init(d)}).catch(e=>{if(active)fail(errorText(e))});
   return ()=>{active=false};
 },[path,retry]);
 return createPortal(<dialog className="x-editor" ref={modal} aria-label="Студия превью" onCancel={e=>{
   e.preventDefault();modal.current?.querySelector<HTMLButtonElement>(".xs-back")?.click();
 }}>
  {start?<Editor {...props} path={path} start={start}/>:<div className="xs-start">
    <button className="xs-back" onClick={props.close}>← Радар</button> {error||"Открываем проект…"}
    {error&&<button onClick={()=>{fail("");bump(retry+1)}}>Повторить</button>}</div>}
 </dialog>,document.body);
}

function Editor({start,path,company,owner,close}:Props&{start:Draft;path:string}){
 const storage="xorus:studio:"+owner+":"+company.id+":"+start.project;
 const [pending]=useState(()=>{
   try{const x=JSON.parse(localStorage.getItem(storage)||"null");if(x)return {doc:validateDoc(x.doc,start.maxGallery),revision:x.revision}}catch{}
 });
 const [doc,update]=useState<SiteDoc>(pending?.doc??start.document);
 const [status,setStatus]=useState(pending?"В очереди":"Сохранено");
 const [images,setImages]=useState<Record<number,string>>({});
 const [assets,setAssets]=useState(start.assets);
 const [links,setLinks]=useState(start.links);
 const [publication, setPublication] = useState<OperationPhase>("idle");
 const publishing = useRef(false);
 const [share,setShare]=useState(false),[ttl,setTtl]=useState(72),[busy,wait]=useState(false);
 const [tab,select]=useState(0),[phone,mobile]=useState(false),[zoom,expand]=useState(false);
 const [message,warn]=useState("");
 const [retry,again]=useState(0);
 const last=useRef({key:"",time:0}),undo=useRef<SiteDoc[]>([]),redo=useRef<SiteDoc[]>([]);
 const saved=useRef(start.document),current=useRef(doc),revision=useRef(pending?.revision??start.revision);
 const posting=useRef(false),live=useRef(true),token=useRef(auth.token);
 const publishKey=useRef("");
 function queue(d:SiteDoc){
   try{localStorage.setItem(storage,JSON.stringify({doc:d,revision:revision.current}));return true}catch{return false}
 }
 function change(d:SiteDoc){
   current.current=d;update(d);
   const ok=queue(d);
   setStatus(ok?"В очереди":"Только в памяти");
   publishKey.current="";
 }
 function patch(fields:Partial<SiteDoc>,group=""){
   const now=Date.now();
   if(!group||group!==last.current.key||now-last.current.time>800){
     undo.current=[...undo.current.slice(-49),doc];
   }
   last.current={key:group,time:now};redo.current=[];
   change({...doc,...fields});
 }
 function travel(back:boolean){
   const from=back?undo:redo,to=back?redo:undo;
   const d=from.current.pop();if(!d)return;
   to.current.push(doc);last.current.key="";change(d);
 }
 useEffect(()=>{
   live.current=true;
   const online=()=>again(n=>n+1);
   window.addEventListener("online",online);
   return ()=>{live.current=false;window.removeEventListener("online",online)};
 },[]);
 useEffect(()=>{
   if(doc===saved.current&&!pending&&status==="Сохранено")return;
   const timer=setTimeout(async()=>{
     if(posting.current||!live.current||token.current!==auth.token)return;
     posting.current=true;setStatus("Сохранение…");
     try{
       const result=await call(path+"/save",{document:doc,revision:revision.current});
       if(!live.current)return;
       if(!Number.isSafeInteger(result.revision))throw Error("Сохранение не подтверждено сервером");
       revision.current=result.revision;saved.current=doc;
       if(current.current===doc){
         try{localStorage.removeItem(storage)}catch{}
         setStatus("Сохранено");
       }else{queue(current.current);again(n=>n+1)}
     }catch(e){
       if(!live.current)return;
       setStatus(e instanceof ApiError&&e.status===409?"Конфликт":"Не удалось");
       warn(errorText(e));if(current.current!==doc)again(n=>n+1);
     }finally{posting.current=false}
   },550);
   return ()=>clearTimeout(timer);
 },[doc,retry]);
 useEffect(()=>{
   let active=true;
   (async()=>{
     for(const id of start.assets){
       if(!active||token.current!==auth.token)return;
       try{
         const r=await call(path+"/asset/"+id);
         if(active)setImages(prev=>({...prev,[id]:"data:image/webp;base64,"+r.small}));
       }catch{if(active)warn("Не удалось загрузить фото. Открой проект повторно.")}
     }
   })();
   return ()=>{active=false}
 },[start]);
 const [filePhase, setFilePhase] = useState<OperationPhase>("idle");
 const [transfer, progress] = useState<number>();
 const uploadInFlight = useRef(false);
 const uploading = filePhase === "pending" || filePhase === "processing";
 const [failed,repeat]=useState<{file:File;key:Slot}|null>(null);
 const xhr=useRef<XMLHttpRequest|null>(null);
 useEffect(()=>()=>{xhr.current?.abort()},[]);
 type Slot="cover"|"logo"|"gallery";
 function attach(key:Slot,id:number){
   const d=current.current;
   if(key==="gallery"&&(d.gallery.length>=start.maxGallery||d.gallery.some(p=>p.id===id)))return;
   const photo={id,alt:""};
   undo.current=[...undo.current.slice(-49),d];redo.current=[];
   change(key==="gallery"?{...d,gallery:[...d.gallery,photo],blocks:d.blocks.includes(key)?d.blocks:[...d.blocks,key]}:{...d,[key]:photo});
 }
 async function upload(file:File,key:Slot){
   if(uploadInFlight.current)return;
   if(file.size>8388608||!["image/png","image/jpeg","image/webp"].includes(file.type)){warn("Выбери PNG, JPEG или WebP до 8 МБ");return}
   uploadInFlight.current = true;
   setFilePhase("pending");progress(undefined);repeat(null);warn("");
   const reader=new FileReader();
   const stopped=(reason:string)=>{
     uploadInFlight.current = false;
     xhr.current = null;
     if(!live.current)return;
     setFilePhase("error");repeat({file,key});warn(reason);
   };
   reader.onerror=()=>stopped("Не удалось прочитать файл");
   reader.onload=()=>{
     if(!live.current||auth.token!==token.current)return stopped("Загрузка отменена");
     setFilePhase("processing");
     const req=xhr.current=new XMLHttpRequest();
     req.open("POST",API+path+"/asset");req.timeout=45000;
     req.setRequestHeader("Authorization","Bearer "+token.current);req.setRequestHeader("Content-Type","application/json");
     req.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(100*e.loaded/e.total))};
     req.onerror=req.ontimeout=()=>stopped("Фото не загружено");
     req.onabort=()=>stopped("Загрузка приостановлена. Можно начать заново.");
     req.onload=()=>{
       try{
         const data=JSON.parse(req.responseText);
         if(req.status!==200)return stopped(data.error||"Не удалось загрузить фото");
         if(!Number.isSafeInteger(data.id)||typeof data.small!=="string")return stopped("Сервер не подтвердил загрузку");
         uploadInFlight.current=false;
         xhr.current=null;
         if(!live.current||auth.token!==token.current)return;
         setFilePhase("success");setImages(prev=>({...prev,[data.id]:"data:image/webp;base64,"+data.small}));
         setAssets(list=>[data.id,...list]);attach(key,data.id);
       }catch{stopped("Не удалось обработать фото")}
     };
     req.send(JSON.stringify({data:String(reader.result).split(",")[1],mime:file.type}));
   };
   reader.readAsDataURL(file);
 }
 const canPublish = status==="Сохранено" && !uploading;
 async function send(id?:number){
   if(publishing.current || (!id && !canPublish) || (id && !confirm("Отозвать ссылку? Клиент потеряет доступ.")))return;
   publishing.current = true;
   wait(true);warn("");
   if(!id)setPublication("processing");
   try{
     if(!id && !publishKey.current)publishKey.current=crypto.randomUUID();
     const res=await call(path+(id?"/revoke":"/publish"),id?{id}:{revision:revision.current,key:publishKey.current,ttl});
     if(!Array.isArray(res.links) || (!id && !res.links.some((link:Link)=>link.id===res.id && !!link.token)))
       throw Error("Сервер не подтвердил создание ссылки");
     setLinks(res.links);
     if(!id){
       publishKey.current="";
       setPublication("success");
     }
   }catch(e){
     if(!id)setPublication("error");
     warn(errorText(e));
   }finally{
     publishing.current=false;
     wait(false);
   }
 }
 const savePhase = status === "Сохранено" ? "success" : status === "Сохранение…" ? "processing"
   : status === "Конфликт" || status === "Не удалось" ? "error" : "pending";
 const omitted=doc.blocks.filter(k=>!filled(doc,k)).map(k=>sections[k]);
 function move(i:number,by:number){
   const order=[...doc.blocks];const removed=order.splice(i,1);
   if(by)order.splice(i+by,0,...removed);
   patch({blocks:order});
 }
 const [slot,target]=useState<Slot>("cover");
 function imageField(key:Slot,p:Photo,i:number){
   const gallery=key==="gallery";
   return <div key={p.id} className="xs-image">
    <img alt={p.alt} src={images[p.id]||undefined}/>
    <input aria-label={"Описание фото "+(i+1)} placeholder="Описание фото" maxLength={160} value={p.alt} onChange={e=>{
      const value={...p,alt:e.target.value};patch(gallery?{gallery:doc.gallery.map(x=>x===p?value:x)}:{[key]:value},"photo"+p.id);
    }}/>
    <button aria-label="Убрать фото" onClick={()=>patch(gallery?{gallery:doc.gallery.filter(x=>x!==p)}:{[key]:null})}>×</button>
   </div>
 }
 function back(){
   if(share){setShare(false);return}
   if(zoom){expand(false);return}
   if(status!=="Сохранено"&&!confirm("Сервер ещё не подтвердил изменения. Закрыть редактор?"))return;
   close();
 }
 const conflict=status==="Конфликт";
 return <>
  <header className="xs-head">
    <button className="xs-back" aria-label="Назад" onClick={back}><Glyph n={4}/></button>
    <div><strong>{company.name}</strong></div>
    <button aria-label="Отменить" disabled={!undo.current.length||share} onClick={()=>travel(true)}><Glyph n={5}/></button>
    <button aria-label="Повторить" disabled={!redo.current.length||share} onClick={()=>travel(false)} style={{transform:"scaleX(-1)"}}><Glyph n={5}/></button>
    <button className="xs-primary" aria-label="Поделиться" onClick={()=>{setShare(!share);expand(false)}}><Glyph n={6}/><span>Поделиться</span></button>
  </header>
  <div className="xs-operation">
    <OperationPill phase={savePhase}
      label={status==="Сохранено"?"Проект сохранён":status}
      onRetry={status==="Не удалось"?()=>{warn("");again(n=>n+1)}:undefined} />
  </div>
  {(message||conflict)&&<div role="alert" className="xs-warning">{message}
    {conflict?<><button onClick={()=>{
      const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:"application/json"}));
      a.download="xorus-draft.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    }}>Скачать копию</button>
    <button onClick={()=>{if(confirm("Загрузить серверную версию вместо локальной?")){localStorage.removeItem(storage);close()}}}>Принять серверную</button></>:
    <button aria-label="Закрыть сообщение" onClick={()=>warn("")}>×</button>}
  </div>}
  <div className={"xs-work"+(zoom?" enlarged":"")}>
    <div className="xs-live">
      <div className="xs-devices"><strong>Превью</strong>
        <button aria-label="Компьютер" aria-pressed={!phone} onClick={()=>mobile(false)}><Glyph n={8}/></button>
        <button aria-label="Телефон" aria-pressed={phone} onClick={()=>mobile(true)}><Glyph n={9}/></button>
        <button aria-label={zoom?"Свернуть":"Увеличить"} aria-pressed={zoom} onClick={()=>expand(!zoom)}><Glyph n={7}/></button>
      </div>
      <div className={"xs-frame"+(phone?" phone":"")}><Canvas doc={doc} images={images}/></div>
    </div>
    <div className="xs-inspect" hidden={zoom}>
     {!share&&<nav aria-label="Инструменты" className="xs-tools" style={{"--selected":tab} as React.CSSProperties}>
       {tabs.map((name,i)=><button key={i} aria-pressed={tab===i} onClick={()=>select(i)}><Glyph n={i}/>{name}</button>)}
     </nav>}
     <div className="xs-scroll" key={share?"share":tab}>
      <h2>{share?"Клиентский просмотр":tabs[tab]}</h2>
      {share?<><p>Клиент увидит только макет. Проверь публичные тексты, контакты и права на фото. Отправка вручную.</p>
       {omitted.length>0&&<p>Пустые или неподтверждённые блоки будут скрыты · {omitted.join(", ")}</p>}
       <label>Срок ссылки<select value={ttl} onChange={e=>{setTtl(+e.target.value);publishKey.current=""}}>{[24,72,168,336].map(v=><option value={v} key={v}>{v} ч</option>)}</select></label>
       <button className="xs-primary" disabled={busy||!canPublish} onClick={()=>send()}>Создать ссылку</button>
       <OperationPill phase={publication}
         label={{idle:"Ожидает публикации",pending:"В очереди",processing:"Создаём ссылку…",success:"Ссылка готова",error:"Ссылка не создана"}[publication]}
         onRetry={canPublish&&!busy?()=>send():undefined}/>
       <h3>Версии</h3>
       {links.length===0&&<p>Ссылок пока нет</p>}
       {links.map(l=><div key={l.id} className="xs-version"><b>Версия {l.revision}</b> · {l.revoked?"Отозвана":l.expires<Date.now()?"Истекла":<>до {new Date(l.expires).toLocaleString("ru-RU")}
         <div><a target="_blank" rel="noreferrer" href={previewUrl(l.token)}>Открыть</a>
         <button onClick={()=>navigator.clipboard.writeText(previewUrl(l.token)).then(()=>warn("Ссылка скопирована")).catch(()=>warn(previewUrl(l.token)))}>Копировать</button>
         <button disabled={busy} onClick={()=>send(l.id)}>Отозвать</button></div></>}</div>)}
      </>:tab===0?<><h3>Блоки страницы</h3>
       <div className="xs-row"><strong>Главный экран</strong><small>Всегда</small></div>
       {doc.blocks.map((k,i)=><div className="xs-row" key={k}><strong>{sections[k]}</strong>
         <button disabled={!i} aria-label={sections[k]+" выше"} onClick={()=>move(i,-1)}>↑</button>
         <button disabled={i===doc.blocks.length-1} aria-label={sections[k]+" ниже"} onClick={()=>move(i,1)}>↓</button>
         <button aria-label={"Убрать "+sections[k]} onClick={()=>move(i,0)}>×</button></div>)}
       {doc.blocks.length<keys.length&&<select value="" aria-label="Добавить блок" onChange={e=>patch({blocks:[...doc.blocks,e.target.value as Block]})}><option disabled value="">＋ Добавить блок</option>{keys.filter(k=>!doc.blocks.includes(k)).map(k=><option key={k} value={k}>{sections[k]}</option>)}</select>}
       <h3>Формат проекта</h3><div className="xs-formats">
        {(Object.keys(formats) as (keyof typeof formats)[]).map((k,i)=><button key={k} aria-pressed={doc.format===k} onClick={()=>patch({format:k})}>
          <div className={"xs-layout layout"+i} style={{background:doc.bg,color:doc.accent}}><i/><i/><i/><i/></div>{formats[k]}</button>)}
       </div>
      </>:tab===1?<>{(["bg","accent"] as const).map(k=><div key={k}>
        <h3>{k==="bg"?"Фон":"Акцент"}</h3>
        <div className="xs-palette">{(k==="bg"?themes:accents).map(c=><button key={c} aria-label={c} aria-pressed={doc[k]===c} onClick={()=>patch({[k]:c})}><i style={{background:c}}/></button>)}</div>
        <label>Свой HEX<input key={doc[k]} maxLength={7} pattern="#[a-fA-F0-9]{6}" defaultValue={doc[k]} onBlur={e=>{const val=e.target.value;if(/^#[a-f0-9]{6}$/i.test(val))patch({[k]:val});else{e.target.value=doc[k];warn("Нужен цвет в формате #RRGGBB")}}} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}/></label>
      </div>)}</>:tab===2?<><label>Типографика<select value={doc.font} onChange={e=>patch({font:e.target.value as SiteDoc["font"]})}>{Object.keys(typefaces).map((k,i)=><option value={k} key={k}>{["Классика","Гротеск","Техническая","Гуманистическая"][i]}</option>)}</select></label>
        {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{labels[k]}
          <textarea maxLength={lengths[k]} rows={lengths[k]>300?3:1} value={doc[k]} onChange={e=>patch({[k]:e.target.value,...(k==="reviews"?{confirmed:false}:{})},k)}/>
        </label>)}
        <label><input type="checkbox" checked={doc.confirmed} onChange={e=>patch({confirmed:e.target.checked})}/> Подтверждаю подлинность отзывов</label>
      </>:<>
        <label>Назначение<select value={slot} onChange={e=>target(e.target.value as Slot)}><option value="cover">Главное фото</option><option value="logo">Логотип</option><option value="gallery">Галерея · до {start.maxGallery} фото</option></select></label>
        {slot==="gallery"?doc.gallery.map((p,i)=>imageField(slot,p,i)):doc[slot]&&imageField(slot,doc[slot],0)}
        <label>PNG, JPEG или WebP · до 8 МБ<input type="file" accept="image/jpeg,image/png,image/webp" disabled={start.mediaEnabled===false||uploading||slot==="gallery"&&doc.gallery.length>=start.maxGallery} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f,slot);e.target.value=""}}/></label>
        {start.mediaEnabled===false&&<small>Загрузка фото сейчас недоступна. Остальные настройки проекта доступны.</small>}
        <OperationPill phase={filePhase} progress={transfer}
          label={{idle:"Файл не выбран",pending:"Читаем файл…",processing:transfer===100?"Проверяем файл…":"Загружаем файл…",success:"Файл загружен",error:"Файл не загружен"}[filePhase]}
          onRetry={failed?()=>upload(failed.file,failed.key):undefined}/>
        {filePhase==="processing"&&<button onClick={()=>xhr.current?.abort()}>Приостановить</button>}
        <h3>Фото проекта</h3><div className="xs-assets">{assets.map(id=><button key={id} aria-label={"Выбрать фото "+id} onClick={()=>attach(slot,id)}><img alt="" src={images[id]||undefined}/></button>)}</div>
      </>}
     </div>
    </div>
  </div>
 </>
}
