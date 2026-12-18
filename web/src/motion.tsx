import React, { useLayoutEffect, useRef } from "react";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The hit area stays put even at the edge of the button.
export function MagneticButton({children,className,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>){
  function move(e:React.PointerEvent<HTMLButtonElement>){
    if(e.pointerType!=="mouse" || reduceMotion()) return;
    const rect=e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx",((e.clientX-rect.left)/rect.width-.5)*8+"px");
    e.currentTarget.style.setProperty("--my",((e.clientY-rect.top)/rect.height-.5)*5+"px");
  }
  function reset(e:React.PointerEvent<HTMLButtonElement>){
    e.currentTarget.style.removeProperty("--mx");
    e.currentTarget.style.removeProperty("--my");
  }
  return <button {...props} className={className+" magnetic"} onPointerMove={move} onPointerLeave={reset} onPointerCancel={reset}>
    <span>{children}</span>
  </button>;
}

let restoreY:number | undefined;
let origin: {id:number; rect:DOMRect; time:number; scroll:number; reply:boolean} | undefined;
export function rememberCard(id:number,card:HTMLElement,reply=false){
  origin={id,reply,rect:card.getBoundingClientRect(),time:performance.now(),scroll:window.scrollY};
}

// On mobile the feed is remounted. Restore only after the actual cards replace the placeholders.
export function useFeedReturn(loaded:boolean){
  useLayoutEffect(()=>{
    if(loaded && restoreY!==undefined){
      window.scrollTo(0,restoreY);
      restoreY=undefined;
    }
  },[loaded]);
  useLayoutEffect(()=>()=>{restoreY=undefined;},[]);
}

// Clip the panel to the clicked card, then reveal it without stretching the text.
// Direct links, history and browsers without Web Animations keep the regular transition.
export function useTaskOpening(id:number, drawer:boolean){
  const focusReply = useRef(false);
  useLayoutEffect(()=>{
    const from=origin;
    origin=undefined;
    focusReply.current=false;
    if(!from || from.id!==id || performance.now()-from.time>1200) return;
    focusReply.current=from.reply;
    const onLeave=()=>{
      if(!drawer && (!location.hash || location.hash==="#/")) restoreY=from.scroll;
    };
    if(reduceMotion()) return onLeave;
    const panel=document.querySelector<HTMLElement>(drawer ? ".drawer.on" : ".task-page");
    if(!panel?.animate) return onLeave;
    if(!drawer) window.scrollTo(0,0);
    panel.classList.add("unfolding");
    panel.scrollTop=0;
    const dest=panel.getBoundingClientRect(), card=from.rect;
    const dx=card.left+card.width/2-dest.left-dest.width/2;
    const dy=card.top+card.height/2-dest.top-dest.height/2;
    const cropX=Math.max(0,(dest.width-card.width)/2);
    const cropY=Math.max(0,(dest.height-card.height)/2);
    const reveal=panel.animate([
      {transform:"translate("+dx+"px,"+dy+"px)",clipPath:"inset("+cropY+"px "+cropX+"px round 20px)"},
      {transform:"translate(0,0)",clipPath:"inset(0px 0px round 0px)"}
    ],{duration:drawer ? 420 : 340,easing:"cubic-bezier(.2,.82,.22,1)"});
    const clear=()=>panel.classList.remove("unfolding");
    reveal.onfinish=clear;
    return ()=>{reveal.cancel();clear();onLeave();};
  },[id,drawer]);
  return focusReply;
}
