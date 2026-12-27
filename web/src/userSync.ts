import {auth,call,ApiError} from "./api";
import {toast} from "./ui";
type Patch={favorites?:number[];interests?:string[];settings?:Record<string,unknown>;drafts?:Record<string,unknown>};
type State=Required<Patch>&{updatedAt:number};
const versions=new Map<number,number>();
const timers=new Map<string,ReturnType<typeof setTimeout>>();
let chain=Promise.resolve();

export function pushUserSync(uid:number,patch:Patch){
  const token=auth.token;
  if(!uid||!token)return;
  const key=uid+":"+Object.keys(patch)+":"+Object.keys(patch.drafts??{});
  clearTimeout(timers.get(key));
  timers.set(key,setTimeout(()=>{
    timers.delete(key);
    chain=chain.then(async()=>{
      if(token!==auth.token)return;
      if(!versions.has(uid))await pullUserSync(uid);
      if(token!==auth.token)return;
      if(!versions.has(uid))throw Error();
      const saved=await call<State>("/me/sync",{...patch,expectedAt:versions.get(uid)});
      if(token===auth.token)versions.set(uid,saved.updatedAt);
    }).catch(e=>{if(token===auth.token)toast(e instanceof ApiError&&e.status===409?e.message:"Изменения остались на устройстве. Сервер недоступен.")});
  },450));
}
export async function pullUserSync(uid:number){
  const token=auth.token;
  if(!uid||!token)return null;
  try{
    const sync=await call<State>("/me/sync");
    if(token!==auth.token||sync.updatedAt<(versions.get(uid)??0))return null;
    versions.set(uid,sync.updatedAt);
    return sync;
  }catch{return null}
}
