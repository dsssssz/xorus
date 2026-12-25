import React, {useEffect, useRef, useState} from "react";

export function useReconnect(reload:()=>void, failed=true) {
  const latest=useRef({reload,failed});
  React.useLayoutEffect(()=>{latest.current={reload,failed};});
  useEffect(()=>{
    let offline=!navigator.onLine;
    const lost=()=>{offline=true;};
    const online=()=>{
      offline=document.hidden;
      latest.current.reload();
    };
    const resume=()=>{
      if (!document.hidden && (offline || latest.current.failed)) online();
    };
    window.addEventListener("offline",lost);
    window.addEventListener("online",online);
    document.addEventListener("visibilitychange",resume);
    return ()=>{
      window.removeEventListener("offline",lost);
      window.removeEventListener("online",online);
      document.removeEventListener("visibilitychange",resume);
    };
  },[]);
}

export function NetworkStatus(){
  const [message,set]=useState(navigator.onLine ? "" : "offline");
  useEffect(()=>{
    let timer:number, offline=!navigator.onLine;
    const lost=()=>{offline=true;clearTimeout(timer);set("offline");};
    const restored=()=>{
      clearTimeout(timer);
      offline=false;set("online");
      timer=window.setTimeout(()=>set(""),2000);
    };
    const resume=()=>{
      if(document.hidden)return;
      if(!navigator.onLine)lost();
      else if(offline)restored();
    };
    window.addEventListener("offline",lost);
    window.addEventListener("online",restored);
    document.addEventListener("visibilitychange",resume);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("offline",lost);
      window.removeEventListener("online",restored);
      document.removeEventListener("visibilitychange",resume);
    };
  },[]);
  return <div role="status" className="network-status">{message==="offline"
    ? "Нет сети — обновим автоматически, когда связь вернётся"
    : message && "Связь восстановлена"}</div>;
}
