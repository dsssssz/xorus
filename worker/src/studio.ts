import {cloudStudioImage} from "./studio-image";
import type {XorusDB} from "./index";
import {HttpError} from "./payments";
import {PREVIEW_SEC_HEADERS,randomPreviewToken} from "./radar-sites";
import {blank,photoIds,snapshot,validateDoc,type SiteDoc} from "../../shared/studio";
import {clientPage} from "../../shared/studio-render";

export const studioSchema=[
  "CREATE TABLE IF NOT EXISTS studio_projects(id INTEGER PRIMARY KEY AUTOINCREMENT,owner INTEGER,company INTEGER,version INTEGER,revision INTEGER,document TEXT,updated INTEGER, UNIQUE(owner,company))",
  "CREATE TABLE IF NOT EXISTS studio_versions(id INTEGER PRIMARY KEY,owner INTEGER,project INTEGER,revision INTEGER,version INTEGER,document TEXT,assets TEXT,created INTEGER,UNIQUE(project,revision))",
  "CREATE TABLE IF NOT EXISTS studio_links(id INTEGER PRIMARY KEY,owner INTEGER,project INTEGER,snapshot INTEGER,request TEXT,token TEXT UNIQUE,created INTEGER,expires INTEGER,revoked INTEGER,UNIQUE(project,request))",
  "CREATE TABLE IF NOT EXISTS studio_assets(id INTEGER PRIMARY KEY,owner INTEGER,project INTEGER,full TEXT,small TEXT,created INTEGER)",
  "CREATE INDEX IF NOT EXISTS studio_assets_by_project ON studio_assets(project,owner)",
  "CREATE INDEX IF NOT EXISTS studio_history ON studio_links(project,id DESC)",
  ...["stage","city","niche","site_status"].map(k=>"CREATE INDEX IF NOT EXISTS radar_"+k+" ON radar_companies(user_id,"+k+",updated_at DESC,id DESC)")
];
const missing=()=>new HttpError(404,"Превью недоступно");
const invalid=()=>new HttpError(400,"Проверь поля и изображения проекта");
const conflict=()=>new HttpError(409,"Эта версия изменилась на другом устройстве");
export function removeStudio(db:XorusDB,owner:number,company:number){
  const row=db.one("SELECT id FROM studio_projects WHERE owner=? AND company=?",owner,company);
  if(!row)return;
  for(const table of ["studio_links","studio_versions","studio_assets"])
    db.run("DELETE FROM "+table+" WHERE owner=? AND project=?",owner,row.id);
  db.run("DELETE FROM studio_projects WHERE id=?",row.id);
}
export function publicStudio(db:XorusDB,token:string,asset?:number,small=false){
  const v=db.one(`SELECT v.document,v.assets,l.revoked,l.expires FROM studio_links l
    JOIN studio_versions v ON v.id=l.snapshot AND l.owner=v.owner AND l.project=v.project
    JOIN studio_projects p ON p.id=v.project AND p.owner=v.owner
    JOIN radar_companies c ON c.id=p.company AND c.user_id=p.owner
    WHERE l.token=?`,token);
  if(!v)return null;
  if(v.revoked||v.expires<=Date.now())return new Response("Ссылка больше не действует",{status:410,headers:PREVIEW_SEC_HEADERS});
  if(asset!==undefined){
    if(!JSON.parse(v.assets).includes(asset))throw missing();
    const image=db.one(`SELECT a.full,a.small FROM studio_assets a JOIN studio_links l ON l.owner=a.owner AND l.project=a.project WHERE l.token=? AND a.id=?`,token,asset);
    if(!image)throw missing();
    const bytes=Uint8Array.from(atob(small?image.small:image.full),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{...PREVIEW_SEC_HEADERS,"Content-Type":"image/webp"}});
  }
  return new Response(clientPage(JSON.parse(v.document),token),{headers:{...PREVIEW_SEC_HEADERS,"Content-Type":"text/html; charset=utf-8"}});
}
export async function studioRoute(db:XorusDB,owner:number,company:number,op:string,method:string,b:any){
  const c=db.one("SELECT name FROM radar_companies WHERE id=? AND user_id=?",company,owner);
  if(!c||db.env.XORUS_STUDIO!=="1")throw missing();
  const maxGallery=Math.min(12,Math.max(1,parseInt(db.env.XORUS_GALLERY_LIMIT||"6")||6));
  const read=()=>db.one("SELECT * FROM studio_projects WHERE owner=? AND company=?",owner,company);
  if(method==="POST"&&!op){
    db.limit("studio-new:"+owner,100,86400000);
    db.run("INSERT OR IGNORE INTO studio_projects(owner,company,version,revision,document,updated) VALUES(?,?,1,0,?,?)",
      owner,company,JSON.stringify(blank(String(c.name).replace(/[<>]/g,"").slice(0,80))),Date.now());
  }
  const p=read();
  if(!p)throw missing();
  const links=()=>db.q(`SELECT l.id,l.token,l.created,l.expires,l.revoked,v.revision FROM studio_links l
    JOIN studio_versions v ON v.id=l.snapshot AND l.project=v.project AND v.owner=l.owner
    WHERE l.project=? AND l.owner=? ORDER BY l.id DESC LIMIT 100`,p.id,owner);
  const assets=()=>db.q("SELECT id FROM studio_assets WHERE owner=? AND project=? ORDER BY id DESC",owner,p.id).map(a=>a.id);
  if(!op&&["GET","POST"].includes(method))return {project:p.id,revision:p.revision,document:JSON.parse(p.document),links:links(),assets:assets(),maxGallery,mediaEnabled:db.studioMediaReady};
  if(method==="GET"&&op.startsWith("asset/")){
    const a=db.one("SELECT small FROM studio_assets WHERE id=? AND owner=? AND project=?",+op.split("/")[1],owner,p.id);
    if(!a)throw missing();
    return Response.json(a,{headers:PREVIEW_SEC_HEADERS});
  }
  if(method!=="POST")throw missing();
  const now=Date.now();
  if(op==="asset"){
    db.limit("studio-upload:"+owner,60,3600000);
    if(!db.studioMediaReady)throw new HttpError(503,"Обработка фото недоступна");
    if(typeof b.data!=="string"||b.data.length>11184812||!/^image\/(png|webp|jpeg)$/.test(b.mime))throw invalid();
    if(assets().length>=32||db.one("SELECT count(*) n FROM studio_assets WHERE owner=?",owner).n>=256)
      throw new HttpError(409,"Достигнут лимит изображений");
    let image;
    try{
      const bytes=Uint8Array.from(atob(b.data),c=>c.charCodeAt(0));
      if(bytes.length>8388608)throw Error();
      if(db.env.studioImage)image=await db.env.studioImage(bytes,b.mime);
      else{
        // At most two transformations per upload. Keep this release within the included monthly allowance.
        db.limit("studio-cloud-media:"+new Date().toISOString().slice(0,7),1000,32*86400000);
        image=await cloudStudioImage(db.env.STUDIO_IMAGES!,bytes,b.mime);
      }
    }catch(error){if(error instanceof HttpError)throw error;throw invalid()}
    if(read()?.id!==p.id)throw missing();
    if(assets().length>=32||db.one("SELECT count(*) n FROM studio_assets WHERE owner=?",owner).n>=256)
      throw new HttpError(409,"Достигнут лимит изображений");
    const id=db.run("INSERT INTO studio_assets(owner,project,full,small,created) VALUES(?,?,?,?,?)",owner,p.id,image.full,image.small,now);
    return {id,small:image.small};
  }
  if(op==="revoke"){
    if(!links().some(v=>v.id===b.id))throw missing();
    db.run("UPDATE studio_links SET revoked=coalesce(revoked,?) WHERE id=? AND owner=? AND project=?",now,b.id,owner,p.id);
    return {links:links()};
  }
  if(op==="publish"){
    if(![24,72,168,336].includes(b.ttl)||typeof b.key!=="string"||!/^[-a-z0-9]{16,64}$/i.test(b.key))throw invalid();
    const prior=db.one("SELECT l.*,v.revision FROM studio_links l JOIN studio_versions v ON v.id=l.snapshot WHERE l.project=? AND l.owner=? AND l.request=?",p.id,owner,b.key);
    if(prior){
      if(prior.revision!==b.revision||prior.expires-prior.created!==b.ttl*3600000)throw conflict();
      return {id:prior.id,links:links()};
    }
    if(b.revision!==p.revision)throw conflict();
    if(links().length>=100)throw new HttpError(409,"Лимит ссылок проекта исчерпан");
    db.limit("studio-publish:"+owner,60,86400000);
    const doc=snapshot(JSON.parse(p.document));
    if(!doc.title.trim()||!doc.brand.trim())throw new HttpError(400,"Укажи бренд и заголовок");
    if([doc.cover,doc.logo,...doc.gallery].some(i=>i&&!i.alt.trim()))throw new HttpError(400,"Добавь описание каждого фото");
    const id=db.tx(()=>{
      db.run("INSERT OR IGNORE INTO studio_versions(owner,project,revision,version,document,assets,created) VALUES(?,?,?,1,?,?,?)",
        owner,p.id,p.revision,JSON.stringify(doc),JSON.stringify(photoIds(doc)),now);
      const v=db.one("SELECT id FROM studio_versions WHERE project=? AND owner=? AND revision=?",p.id,owner,p.revision);
      return db.run("INSERT INTO studio_links(owner,project,snapshot,request,token,created,expires) VALUES(?,?,?,?,?,?,?)",owner,p.id,v.id,b.key,randomPreviewToken(),now,now+b.ttl*3600000);
    });
    return {id,links:links()};
  }
  if(op==="save"){
    db.limit("studio-save:"+owner,180,60000);
    let doc:SiteDoc;
    try{doc=validateDoc(b.document,maxGallery)}catch{throw invalid()}
    const allowed=new Set(assets());
    if(photoIds(doc).some(id=>!allowed.has(id)))throw invalid();
    const json=JSON.stringify(doc);
    if(p.document===json)return {revision:p.revision};
    if(p.revision!==b.revision)throw conflict();
    db.run("UPDATE studio_projects SET revision=revision+1,document=?,updated=? WHERE id=? AND owner=? AND revision=?",json,now,p.id,owner,b.revision);
    return {revision:p.revision+1};
  }
  throw missing();
}
