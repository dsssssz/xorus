import {type SiteDoc,type Photo,ink,sections,typefaces,snapshot} from "./studio";
type Child=Node|string|null;
export type Node={tag:string;attrs:Record<string,string>;children:Child[]};
const tag=(tag:string,attrs:Node["attrs"],...children:Child[]):Node=>({tag,attrs,children});
const escape=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function siteTree(input:SiteDoc,src:(id:number,small:boolean)=>string,page="home"){
  const d=snapshot(input);
  const paged=d.format==="multipage"||d.format==="presentation";
  const picture=(photo:Photo|null,key:string)=>{
    if(!photo||!src(photo.id,false))return null;
    const url=src(photo.id,false);
    return tag("img",{class:key,alt:photo.alt,src:url,loading:key==="cover"?"eager":"lazy",
      ...(url.startsWith("/")?{srcset:src(photo.id,true)+" 560w, "+url+" 1600w",sizes:key==="logo"?"72px":"(max-width:640px) 100vw, 55vw"}:{})});
  };
  const names={home:"Главная",...sections};
  const keys=["home" as const,...d.blocks];
  const current=keys.find(k=>k===page)||"home";
  const link=(key:string,label:string,cl="")=>tag("a",{href:"#p-"+key,class:cl},label);
  const nav=tag("nav",{},link("home",d.brand,"brand"),...d.blocks.map(k=>link(k,names[k])));
  const hero=tag("section",{id:"p-home","data-part":"home",class:"hero"+(d.cover?" has-image":"")},
    tag("div",{class:"copy","data-part":"copy"},picture(d.logo,"logo"),tag("small",{},d.subtitle),
      tag("h1",{},d.title||d.brand),tag("p",{},d.description),
      d.cta?(d.blocks.length?link(d.blocks.includes("contacts")?"contacts":d.blocks[0],d.cta,"action"):tag("span",{class:"action"},d.cta)):null),
    picture(d.cover,"cover"));
  const body=d.blocks.map((k,i)=>{
    const children=k==="gallery"?d.gallery.map(p=>picture(p,"photo")):
      k==="services"?d.services.split("\n").filter(t=>t.trim()).map((line,j)=>tag("article",{"data-part":"svc"+j},tag("small",{},String(j+1).padStart(2,"0")),line)):
      [tag(k==="reviews"?"blockquote":"p",{},d[k])];
    return tag("section",{id:"p-"+k,class:k,"data-part":k},tag("h2",{},d.format==="proposal"?(i+1)+". ":"",names[k]),tag("div",{class:"content"},...children));
  });
  const i=keys.indexOf(current);
  return tag("div",{class:"studio-site "+d.format+(paged?" paged":"")},nav,hero,...body,
    ...(d.format==="presentation"&&body.length?keys.map((k,j)=>tag("footer",{class:"step step-"+k},
       link(keys[(j+keys.length-1)%keys.length],"← Назад"),(j+1)+" / "+keys.length,link(keys[(j+1)%keys.length],"Дальше →"))):[]));
}
export function siteStyle(d:SiteDoc){
  return `.studio-site{--paper:${d.bg};--ink:${ink(d.bg)};--accent:${d.accent};--cta:${ink(d.accent)};--face:${typefaces[d.font]}}`;
}
export const siteCSS=`
.studio-site{font:16px/1.5 Arial,sans-serif;container-type:inline-size;color:var(--ink);background:var(--paper);min-height:100%;overflow-wrap:anywhere;transition:background .22s,color .22s}
.studio-site *{box-sizing:border-box}
.studio-site :is(nav,footer){display:flex;align-items:center;gap:0 2.4cqw;padding:1.5cqw 4cqw;flex-wrap:wrap}
.studio-site a{color:inherit;text-decoration:none;display:inline-flex;align-items:center;min-height:44px;font-size:clamp(13px,1.55cqw,20px)}
.studio-site a:focus-visible{outline:2px solid currentColor}
.studio-site .brand{margin-right:auto;font: bold clamp(18px,3cqw,36px) var(--face)}
.studio-site section{padding:4cqw;border-block-start:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.studio-site .hero{position:relative;display:grid;align-items:center;min-height:36cqw}
.studio-site :is(h1,h2,p,blockquote){margin:0;white-space:pre-line}
.studio-site h1{font:normal clamp(32px,7cqw,116px)/1.01 var(--face);letter-spacing:-.045em;margin:2cqw 0;text-wrap:balance}
.studio-site h2{font:normal clamp(24px,4cqw,68px)/1.12 var(--face);letter-spacing:-.035em;margin-bottom:2cqw}
.studio-site p,.studio-site article{font-size:clamp(15px,1.8cqw,25px);max-width:63ch}
.studio-site small{font-size:clamp(12px,1.3cqw,19px);letter-spacing:.08em}
.studio-site img{display:block;width:100%;object-fit:cover;aspect-ratio:4/3}
.studio-site .logo{width:64px;object-fit:contain}
.studio-site .action{margin-top:3cqw;background:var(--accent);color:var(--cta);padding:12px 20px;display:inline-flex;font-weight:bold}
.studio-site .hero.has-image{grid-template-columns:45fr 55fr;gap:4cqw}
.studio-site .cover{height:100%;min-height:36cqw}
.studio-site .content{display:grid;gap:2cqw}
.studio-site article{border-top:1px solid currentColor;padding:2cqw 0;display:flex;gap:1em}
.studio-site :is(.services,.gallery) .content{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))}
.studio-site.immersive .hero{min-height:67cqw;text-align:center;display:grid;grid-template-columns:1fr;isolation:isolate}
.studio-site.immersive .cover{position:absolute;inset:0;z-index:-1}
.studio-site.immersive .copy{margin:auto;padding:3cqw;background:var(--paper);max-width:75%}
.studio-site.portfolio .hero{display:flex;flex-direction:column;align-items:stretch}
.studio-site.portfolio h1{font-size:11cqw}
.studio-site.portfolio .gallery .photo:first-child{grid-column:1/-1;aspect-ratio:2}
.studio-site.catalog .hero{min-height:0;grid-template-columns:2fr 1fr}
.studio-site.catalog .cover{min-height:0;max-height:24cqw}
.studio-site.catalog article{padding:3cqw;flex-direction:column;border:1px solid currentColor}
.studio-site.services .services .content{grid-template-columns:1fr}
.studio-site.services .cover{order:-1;border-radius:50%;aspect-ratio:1}
.studio-site.services article{max-width:none;justify-content:space-between}
.studio-site.proposal section{display:grid;grid-template-columns:1fr 2fr;gap:3cqw}
.studio-site.proposal .hero{display:flex;flex-direction:column;align-items:stretch;border-top:8px solid var(--accent)}
.studio-site.proposal .cover{min-height:0;max-height:30cqw}
.studio-site.paged :is(section,.step){display:none}
.studio-site.paged:not(:has(section:target)):not([data-page]) :is(.hero,.step-home),.studio-site.paged section:target{display:grid}
.studio-site.presentation section{min-height:52cqw;align-content:center}
.studio-site.presentation .copy{text-align:center}
.studio-site .step{justify-content:space-between;border-top:1px solid}
`+["home",...Object.keys(sections)].map(k=>`
.studio-site.paged[data-page="${k}"] #p-${k}{display:grid}
.studio-site.presentation[data-page="${k}"] .step-${k},.studio-site.presentation:has(#p-${k}:target) .step-${k}{display:flex}`).join("")+`
@container(max-width:520px){.studio-site :is(.hero.has-image,section:not(.hero)){grid-template-columns:1fr!important}.studio-site nav{gap:0 14px}.studio-site .brand{width:100%}.studio-site .cover{max-height:70cqw}}
@media(prefers-reduced-motion:reduce){.studio-site{transition:none}}
`;
function html(n:Child):string{
  if(!n)return "";
  if(typeof n==="string")return escape(n);
  return "<"+n.tag+Object.entries(n.attrs).map(([k,v])=>' '+k+'="'+escape(v)+'"').join("")+">"+
    (n.tag==="img"?"":n.children.map(html).join("")+"</"+n.tag+">");
}
export function clientPage(d:SiteDoc,token:string){
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+escape(d.brand)+' · Концепт</title><style>body{margin:0}aside{text-align:center;padding:10px;font:14px Arial;background:#1f2935;color:white}'+siteCSS+siteStyle(d)+'</style><aside>Концепт сайта · без оплаты и записи</aside>'+html(siteTree(d,(id,sm)=>"/api/studio-media/"+token+"/"+id+(sm?"?small=1":"")))+'</html>';
}
