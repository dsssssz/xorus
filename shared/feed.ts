import {searchItems, type SearchItem} from "./taskSearch";
// Explicit selection by the publisher. These pilot examples were manually curated.
export const beginnerPrefix = "Без опыта. ";
const samples = new Set(["Проверить орфографию в реферате на 12 страниц", "Придумать 10 названий для школьного подкаста", "Расшифровать подкаст на 40 минут", "Пять коротких текстов для школьной выставки"]);
export function beginner(t: { title: string; desc: string }) {
  return t.desc.startsWith(beginnerPrefix) || samples.has(t.title);
}
export type MatchTask = {id:number;cat:string;responded?:boolean;title?:string;desc?:string};
export const skillPatterns:Record<string,RegExp>={
  Figma:/figma|фигм/i,Canva:/canva|канв[аеу]/i,Photoshop:/photoshop|фотошоп/i,
  Python:/python|питон|пайтон/i,JavaScript:/javascript|typescript|node\.js|\bjs\b/i,
  "Монтаж видео":/монтаж|видеоролик|рилс|capcut|premiere/i,
  "Английский":/английск|english/i,"Работа с текстом":/редактир|рерайт|копирайт|корректур|текст|субтитр/i,
  "Таблицы":/excel|таблиц|sheets/i
};

export type Watch = {q:string;cat:string;budget:string;days:number;easy:boolean};
export type Preferences = {saved:number[];hidden:number[];skills:string[];interests:string[];watches:Watch[]};
export function emptyPreferences():Preferences {
  return {saved:[],hidden:[],skills:[],interests:[],watches:[]};
}
export function normalizeWatch(w:any):Watch|null {
  if(!w || typeof w.q!=="string" || w.q.length>80 || typeof w.cat!=="string" || w.cat.length>80 ||
     !["","lt1","1-3","gt3"].includes(w.budget) || ![0,1,3,7,14].includes(w.days) || typeof w.easy!=="boolean")return null;
  const q=w.q.trim().toLowerCase();
  if(!q&&!w.cat&&!w.budget&&!w.days&&!w.easy)return null;
  return {q,cat:w.cat,budget:w.budget,days:w.days,easy:w.easy};
}
export function withinBudget(price:number,budget:string){
  return budget==="lt1"?price<1000:budget==="1-3"?price>=1000&&price<3000:budget==="gt3"?price>=3000:true;
}
export function matchesWatch(w:Watch,t:SearchItem & {price:number;days:number}){
  return (!w.cat||w.cat===t.cat)&&(!w.days||t.days<=w.days)&&withinBudget(t.price,w.budget)
    &&(!w.easy||beginner(t))&&(!w.q||searchItems([t],w.q).length>0);
}
// Apply single-item changes to the latest server version, never replace another device's list.
export function updatePreferences(p:Preferences,k:keyof Preferences,v:any,on:boolean):boolean {
  if(k==="watches"){v=normalizeWatch(v);if(!v)return false;}
  else if(k==="saved"||k==="hidden"){if(!Number.isSafeInteger(v)||v<=0)return false;}
  else if(k==="skills"){if(typeof v!=="string"||!Object.hasOwn(skillPatterns,v))return false;}
  else if(k!=="interests"||typeof v!=="string"||!v.trim()||v.length>80)return false;
  const list:unknown[]=p[k];
  const i=list.findIndex(x=>JSON.stringify(x)===JSON.stringify(v));
  if(on&&i<0){
    if(list.length>=(k==="watches"?5:k==="interests"?80:1000))return false;
    list.push(v);
  }else if(!on&&i>=0)list.splice(i,1);
  return true;
}
