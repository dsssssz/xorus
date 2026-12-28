import {call} from "./api";
import {useEffect,useState} from "react";
import {useReconnect} from "./useReconnect";

type Filter={q:string;cat:string;budget:string;sort:string;days:number;easy:boolean;minBudget?:number|null;maxBudget?:number|null;ids?:number[];serviceIds?:number[];includeServices:boolean};
type Result={tasks:any[];total:number;page:number;size:number;counts:Record<string,number>};
const size=24;
const serviceRow=(s:any)=>({...s,kind:"service",serviceId:s.id,id:-s.id,customer:s.name||"Исполнитель"});
export function mergeRows(tasks:any[],services:any[],sort:string){
 const rows:any[]=[];
 let ti=0,si=0;
 // The current public service API exposes newest-first ordering but not a creation timestamp.
 // Alternate the two independently newest-first streams rather than inventing dates.
 const compare=(a:any,b:any)=>sort==="price"?b.price-a.price:sort==="cheap"?a.price-b.price:sort==="fast"?a.days-b.days:0;
 while(ti<tasks.length||si<services.length){
   if(ti>=tasks.length)rows.push(services[si++]);
   else if(si>=services.length)rows.push(tasks[ti++]);
   else {const c=compare(tasks[ti],services[si]);if(c<0||(c===0&&ti<=si))rows.push(tasks[ti++]);else rows.push(services[si++]);}
 }
 return rows;
}
export async function readMixedPage(uid:number,f:Filter,requested:number):Promise<Result>{
 const tParams=new URLSearchParams({q:f.q,cat:f.cat,budget:f.budget,sort:f.sort,days:String(f.days),easy:f.easy?"1":"0",minBudget:String(f.minBudget??""),maxBudget:String(f.maxBudget??""),...(f.ids?{ids:f.ids.join(",")}: {})});
 const sParams=new URLSearchParams({q:f.q,cat:f.cat,budget:f.budget,sort:f.sort,days:String(f.days),summary:"1"});
 const taskCall=(n:number)=>call((uid?"/task-feed?":"/public/task-feed?")+tParams+"&page="+n);
 const serviceCall=(n:number)=>call((uid?"/services?":"/public/services?")+sParams+"&page="+n);
 const showServices=f.includeServices&&!f.easy&&(!f.serviceIds||f.serviceIds.length>0);
 const [firstT,firstS]=await Promise.all([taskCall(1),showServices?serviceCall(1):Promise.resolve({services:[],total:0})]);
 if(!Array.isArray(firstT.tasks)||!Array.isArray(firstS.services))throw Error("Некорректный ответ ленты");
 const taskCount=Number(firstT.total)||0;
 const actualServices=Number(firstS.total)||0;
 const serviceFilter=(s:any)=>(f.minBudget==null||s.price>=f.minBudget)&&(f.maxBudget==null||s.price<=f.maxBudget)&&(!f.serviceIds||f.serviceIds.includes(s.id));
 const exactServices=f.minBudget!=null||f.maxBudget!=null||f.serviceIds!=null;
 let taskRows=[...firstT.tasks],serviceRows=firstS.services.filter(serviceFilter).map(serviceRow);
 let serviceCount=actualServices;
 // For filters absent on the service API, scan available pages before calculating the displayed count.
 if(showServices&&exactServices){
  for(let n=2;n<=Math.ceil(actualServices/size);n++){
   const page=await serviceCall(n);
   serviceRows.push(...page.services.filter(serviceFilter).map(serviceRow));
  }
  serviceCount=serviceRows.length;
 }
 const total=taskCount+serviceCount;
 const page=Math.min(requested,Math.max(1,Math.ceil(total/size)));
 // Each stream contributes at most page*size items to the first page*size mixed results.
 for(let n=2;n<=Math.min(page,Math.ceil(taskCount/size));n++)taskRows.push(...(await taskCall(n)).tasks);
 if(showServices&&!exactServices)for(let n=2;n<=Math.min(page,Math.ceil(actualServices/size));n++)serviceRows.push(...(await serviceCall(n)).services.filter(serviceFilter).map(serviceRow));
 const rows=mergeRows(taskRows,serviceRows,f.sort);
 return {tasks:rows.slice((page-1)*size,page*size),total,page,size,counts:firstT.counts||{}};
}
export function useMixedPage(uid:number,enabled:boolean,filters:Filter,openCount?:number){
 const key=JSON.stringify(filters);
 const [pos,setPos]=useState({key,page:1});
 const page=pos.key===key?pos.page:1;
 const requestKey=uid+"|"+key+"|"+page;
 const [record,setRecord]=useState<{key:string;data?:Result;error?:string}>();
 const [revision,refresh]=useState(0);
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  const timer=setTimeout(()=>readMixedPage(uid,JSON.parse(key),page).then(data=>{if(active)setRecord({key:requestKey,data})}).catch(()=>{if(active)setRecord({key:requestKey,error:"Не удалось загрузить объявления."})}),160);
  return()=>{active=false;clearTimeout(timer)};
 },[enabled,requestKey,revision,openCount]);
 const current=enabled&&record?.key===requestKey?record:undefined;
 const retry=()=>{setRecord(undefined);refresh(n=>n+1)};
 useReconnect(retry,!!current?.error);
 return {data:current?.data,error:current?.error,loading:enabled&&!current,go:(page:number)=>setPos({key,page}),retry};
}
