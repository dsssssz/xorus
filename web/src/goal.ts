import {searchItems} from "./taskSearch";
export type GoalMode = "earn" | "hire";
export type GoalFields = {
  cat:string; price:string; days:string; title:string; result:string; acceptance:string;
};
export type Goal = {mode:GoalMode; fields:GoalFields};
export type GoalListing = {
  id:number; cat:string; title:string; days:number; price:number; desc:string;
  mine?:boolean; paused?:boolean; demo?:boolean; customerId?:number; status?:string;
  privateOrder?:boolean; expired?:boolean; expiresAt?:number; responded?:boolean; responsesFull?:boolean;
};

export function shortlist(rows:GoalListing[], {mode,fields:f}:Goal, uid:number) {
  const seen=new Set<number>();
  const eligible=rows.filter(row=>{
    if(!row || !Number.isSafeInteger(row.id) || row.id<=0 || seen.has(row.id)
      || typeof row.desc!=="string" || typeof row.title!=="string" || !row.title.trim() || row.cat!==f.cat
      || row.demo || row.mine || row.paused || row.privateOrder || row.responded || row.responsesFull
      || row.customerId===uid || row.expired || (row.expiresAt!=null && row.expiresAt<=Date.now())
      || (row.status!=null && row.status!=="open")
      || !Number.isInteger(row.days) || row.days<1 || row.days>+f.days
      || !Number.isInteger(row.price) || row.price<=0
      || (mode==="earn" ? row.price<+f.price : row.price>+f.price)) return false;
    seen.add(row.id);
    return true;
  });
  // Prefer actual words in the brief, without sending the title to search.
  const terms=mode==="hire"?new Set(f.title.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)):new Set<string>();
  const scores=new Map<number,number>();
  for(const word of terms){
    for(const row of searchItems(eligible,word))scores.set(row.id,(scores.get(row.id)??0)+1);
  }
  return eligible.sort((a,b)=>(scores.get(b.id)??0)-(scores.get(a.id)??0)
    || Math.abs(a.price-Number(f.price))-Math.abs(b.price-Number(f.price)) || a.days-b.days).slice(0,3);
}

export function taskFromGoal(f:GoalFields) {
  return {
    cat:f.cat, price:f.price, days:f.days, beginner:false, title:f.title.trim(),
    desc:"Результат — "+f.result.trim()+"\n\nКритерии приёмки — "+f.acceptance.trim()
  };
}

// Local-only useDraft slots. Auth changes already purge the xorus-draft namespace.
export const goalKey=(uid:number,mode:GoalMode)=>"xorus-draft:"+uid+":goal-"+mode;
export const composerSlot=(uid:number)=>"goal-task:"+uid;
export function prepareComposer(uid:number,f:GoalFields) {
  const key="xorus-draft:0:"+composerSlot(uid);
  const next=JSON.stringify(taskFromGoal(f));
  const previous=sessionStorage.getItem(key);
  if(previous && previous!==next && !confirm("Заменить прошлый черновик из цели? Обычный черновик останется на месте."))return false;
  if(previous!==next)sessionStorage.removeItem(key+":publish-request");
  sessionStorage.setItem(key,next);
  return true;
}
