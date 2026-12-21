import {API} from "./api";

type EventName = "feed_opened" | "task_opened" | "auth_started";
const seen=new Set<string>();
export function productEvent(event:EventName,view="") {
  const key=event+"|"+view;
  if(seen.has(key))return;
  seen.add(key);
  // Only the event name leaves the browser. The view key prevents repeat counts in this tab.
  void fetch(API+"/public/product-event",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event}),
    credentials:"omit",keepalive:true,
  }).catch(()=>{});
}
