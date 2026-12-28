// The same closed document drives the editor and read-only customer pages.
export const formats={editorial:"Лендинг",immersive:"Иммерсивный",multipage:"Многостраничный",catalog:"Каталог",services:"Услуги и запись",portfolio:"Портфолио",proposal:"Предложение",presentation:"Презентация"};
export const sections={services:"Услуги и товары",about:"О компании",gallery:"Галерея",contacts:"Контакты",reviews:"Отзывы"};
export const typefaces={classic:"Georgia,serif",modern:"Arial,sans-serif",technical:"monospace",humanist:"Trebuchet MS,sans-serif"};
export const themes=["#ffffff","#fafafa","#e8edf2","#f1eee8","#f0e2d1","#262c34","#14171b","#d7c6ad","#e3e7dd","#dce6ee","#e6ccbd","#343b48"];
export const accents=["#252a32","#8f9ca9","#557389","#245c4b","#2759b7","#4c8274","#77513a","#ae6946","#d4943c","#783949","#ce685b","#9a8fbb","#6f7951","#a6c9df","#b9a16d","#ffffff"];
export const lengths={brand:80,title:140,subtitle:140,description:900,cta:60,services:1800,about:1800,contacts:400,reviews:1200};
export type Block=keyof typeof sections;
export type Photo={id:number;alt:string};
export type SiteDoc=Record<keyof typeof lengths,string>&{
  format:keyof typeof formats; font:keyof typeof typefaces; bg:string; accent:string;
  blocks:Block[]; logo:Photo|null; cover:Photo|null; gallery:Photo[]; confirmed:boolean;
};
export function blank(brand:string):SiteDoc{
  return {brand,title:"",subtitle:"",description:"",cta:"",services:"",about:"",contacts:"",reviews:"",
    format:"editorial",font:"classic",bg:themes[3],accent:accents[7],blocks:["services","about","contacts"],
    logo:null,cover:null,gallery:[],confirmed:false};
}
export function ink(hex:string){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b>.17913?"#000000":"#ffffff";
}
export const photoIds=(doc:SiteDoc)=>[doc.logo,doc.cover,...doc.gallery].flatMap(p=>p?[p.id]:[]);
export const filled=(d:SiteDoc,k:Block)=>k==="gallery"?!!d.gallery.length:!!d[k].trim()&&(k!=="reviews"||d.confirmed);
export function snapshot(d:SiteDoc):SiteDoc{
  const result={...d,blocks:d.blocks.filter(k=>filled(d,k))};
  for(const key of Object.keys(sections) as Block[])if(!result.blocks.includes(key)){
    if(key==="gallery")result.gallery=[];else result[key]="";
  }
  return result;
}
export function validateDoc(input:unknown,maxGallery:number):SiteDoc{
  const require=(ok:unknown)=>{if(!ok)throw Error("Проверь поля проекта")};
  const text=(s:unknown,n:number)=>{
    require(typeof s==="string"&&s.length<=n&&!/[<>]|(?:javascript|vbscript|data)\s*:/iu.test(s));
    return String(s).normalize("NFC").replace(/[\p{Cf}\p{Cc}]/gu,c=>c==="\n"?c:"");
  };
  const doc=input as SiteDoc;
  const keys=Object.keys(blank(""));
  require(doc&&typeof doc==="object"&&Object.keys(doc).length===keys.length&&keys.every(k=>Object.hasOwn(doc,k)));
  require(typeof doc.format==="string"&&Object.hasOwn(formats,doc.format)&&typeof doc.font==="string"&&Object.hasOwn(typefaces,doc.font));
  for(const color of [doc.bg,doc.accent])require(typeof color==="string"&&/^#[a-f\d]{6}$/i.test(color));
  require(typeof doc.confirmed==="boolean"&&Array.isArray(doc.blocks)&&doc.blocks.length<=5&&new Set(doc.blocks).size===doc.blocks.length);
  for(const k of doc.blocks)require(typeof k==="string"&&Object.hasOwn(sections,k));
  for(const k of Object.keys(lengths) as (keyof typeof lengths)[])doc[k]=text(doc[k],lengths[k]);
  require(Array.isArray(doc.gallery)&&doc.gallery.length<=maxGallery);
  for(const p of [...doc.gallery,...[doc.logo,doc.cover].filter(x=>x!==null)]){
    require(p&&Object.keys(p).length===2&&Number.isSafeInteger(p.id)&&p.id>0);
    if(p)p.alt=text(p.alt,160);
  }
  return doc;
}
