import {useReconnect} from "./useReconnect";
import {useEffect,useState} from "react";
import {ApiError,call} from "./api";
import type {TaskHit} from "./taskSearch";

type Result = {tasks:TaskHit[]; total:number; page:number; size:number; counts:Record<string,number>};
export function useTaskPage(uid:number,enabled:boolean, filters:{q:string;cat:string;budget:string;sort:string;days:number;easy:boolean;minBudget?:number|null;maxBudget?:number|null;ids?:number[]}, openCount?:number) {
  const key = new URLSearchParams({
    ...(filters.ids?{ids:filters.ids.join(",")}:{}),minBudget:String(filters.minBudget??""),maxBudget:String(filters.maxBudget??""),q:filters.q,cat:filters.cat,budget:filters.budget,sort:filters.sort,
    days:String(filters.days),easy:filters.easy?"1":"0"
  }).toString();
  const cacheKey="xorus-page:"+uid;
  const [position,setPosition]=useState<{key:string;page:number}>(() => {
    try { return JSON.parse(sessionStorage.getItem(cacheKey)||"null") ?? {key,page:1}; }
    catch { return {key,page:1}; }
  });
  const page=position.key===key ? position.page : 1;
  const requestKey=uid+"|"+key+"|"+page;
  const [record,set]=useState<{key:string;data?:Result;error?:string;legacy?:boolean}>();
  const [retry,refresh]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    const t=setTimeout(()=>{
      call<Result>((uid?"/task-feed":"/public/task-feed")+"?"+key+"&page="+page)
        .then(data=>{if(active)set({key:requestKey,data});})
        .catch(e=>{
          if(!active)return;
          if(e instanceof ApiError && e.status===404)set({key:requestKey,legacy:true});
          else set({key:requestKey,error:"Не удалось загрузить результаты поиска."});
        });
    },160);
    return ()=>{active=false;clearTimeout(t);};
  },[requestKey,enabled,retry,openCount]);
  const current=enabled && record?.key===requestKey ? record : undefined;
  function retryPage() {
    if(!enabled)return;
    if(current?.error)set(undefined);
    refresh(n=>n+1);
  }
  useReconnect(retryPage,!!current?.error);
  function go(next:number) {
    const value={key,page:next};
    setPosition(value);
    try {sessionStorage.setItem(cacheKey,JSON.stringify(value));}catch{}
  }
  return {data:current?.data,error:current?.error,loading:enabled && !current,go,retry:retryPage};
}
