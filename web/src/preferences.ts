import {useEffect,useMemo,useSyncExternalStore} from "react";
import {auth,call,ApiError} from "./api";
import {normalizeWatch,updatePreferences,type Preferences} from "../../shared/feed";
import {toast} from "./ui";

type Key=keyof Preferences;
type Change={key:Key;value:unknown;on:boolean};
const keys=["saved","skills","interests","hidden","watches"] as const;
const storageKey=(uid:number,k:Key)=>"xorus-"+k+":"+uid;
const outbox=(uid:number)=>"xorus-pref-changes:"+uid;
function read<T>(key:string,fallback:T):T{
  try{const a=JSON.parse(localStorage.getItem(key)||"null");return Array.isArray(a)?a as T:fallback;}catch{return fallback;}
}
function decode<K extends Key>(key:K,json:string):Preferences[K]{
  try{
    const list=JSON.parse(json);
    if(Array.isArray(list)){
      if(key==="watches")return list.map(normalizeWatch).filter(Boolean) as Preferences[K];
      const ids=key==="hidden"||key==="saved";
      return list.filter(x=>ids?Number.isSafeInteger(x):typeof x==="string") as Preferences[K];
    }
  }catch{}
  return [];
}
function snapshot(uid:number,key:Key){
  try{return localStorage.getItem(storageKey(uid,key))||"[]";}catch{return "[]";}
}
function current(uid:number):Preferences{
  const get=<K extends Key>(k:K)=>decode(k,snapshot(uid,k));
  return {saved:get("saved"),skills:get("skills"),hidden:get("hidden"),interests:get("interests"),watches:get("watches")};
}
function subscribe(fn:()=>void){
  window.addEventListener("storage",fn);
  window.addEventListener("xorus-list",fn);
  return ()=>{window.removeEventListener("storage",fn);window.removeEventListener("xorus-list",fn);};
}
export function useList<K extends Key>(uid:number,key:K){
  const json=useSyncExternalStore(subscribe,()=>snapshot(uid,key));
  const values=useMemo(()=>decode(key,json),[key,json]);
  function toggle(value:Preferences[K][number]){
    const list=decode(key,snapshot(uid,key));
    editPreference(uid,{key,value,on:!list.some(x=>JSON.stringify(x)===JSON.stringify(value))});
  }
  return [values,toggle] as const;
}
function apply(uid:number,prefs:Preferences){
  let changed=false;
  for(const k of keys){
    const value=JSON.stringify(prefs[k]), key=storageKey(uid,k);
    if(localStorage.getItem(key)!==value){localStorage.setItem(key,value);changed=true;}
  }
  if(changed)window.dispatchEvent(new Event("xorus-list"));
}
let active:{uid:number;sync:()=>void}|undefined;
function editPreference(uid:number,change:Change){
  try{
    const prefs=current(uid);
    if(!updatePreferences(prefs,change.key,change.value,change.on)){toast("Лимит сохранений. Удали одно из старых.");return;}
    if(uid){
      const pending=read<Change[]>(outbox(uid),[]);
      pending.push(change);
      localStorage.setItem(outbox(uid),JSON.stringify(pending));
    }
    apply(uid,prefs);
    if(active?.uid===uid)active.sync();
  }catch{toast("Браузер не разрешил сохранить выбор");}
}

export function useAccountPreferences(uid:number){
  useEffect(()=>{
    if(!uid)return;
    const token=auth.token;
    let alive=true,busy=false,warned=false;
    const valid=()=>alive&&token===auth.token;
    async function sync(){
      if(busy||!valid()||document.hidden||!navigator.onLine)return;
      busy=true;
      try{
        let {prefs}=await call("/preferences");
        if(!valid())return;
        if(!prefs){
          const {saved,hidden,interests,skills}=current(uid);
          prefs=(await call("/preferences",{initial:{saved,hidden,interests,skills}})).prefs;
        }
        // Only acknowledge the exact head that completed, even if another tab synced it first.
        while(valid()){
          const pending=read<Change[]>(outbox(uid),[]);
          if(!pending.length){apply(uid,prefs);break;}
          const first=pending[0];
          try{prefs=(await call("/preferences",first)).prefs;}
          catch(e){
            if(!(e instanceof ApiError)||e.status!==400)throw e;
            toast(e.message);
          }
          if(!valid())return;
          const now=read<Change[]>(outbox(uid),[]);
          if(JSON.stringify(now[0])!==JSON.stringify(first))return;
          localStorage.setItem(outbox(uid),JSON.stringify(now.slice(1)));
        }
        warned=false;
      }catch{
        if(valid()&&!warned&&read<Change[]>(outbox(uid),[]).length){
          warned=true;toast("Сохранено на устройстве. Синхронизацию повторим позже.");
        }
      }finally{busy=false;}
    }
    active={uid,sync};
    const timer=setInterval(sync,60000);
    window.addEventListener("online",sync);
    document.addEventListener("visibilitychange",sync);
    void sync();
    return ()=>{alive=false;active=undefined;clearInterval(timer);window.removeEventListener("online",sync);document.removeEventListener("visibilitychange",sync);};
  },[uid]);
}
