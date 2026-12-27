import React, { useLayoutEffect } from "react";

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

const panelEase = "cubic-bezier(.32,.72,0,1)";
let restoreY:number | undefined;
let origin: {id:number; rect:DOMRect; time:number; scroll:number} | undefined;
export function rememberCard(id:number,card:HTMLElement){
  origin={id,rect:card.getBoundingClientRect(),time:performance.now(),scroll:window.scrollY};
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

// Use the same viewport rectangle on entry and when returning to the feed.
// Direct links, history and browsers without Web Animations keep the regular transition.
export function useTaskOpening(id:number, drawer:boolean){
  useLayoutEffect(()=>{
    const from=origin;
    origin=undefined;
    if(!from || from.id!==id || performance.now()-from.time>1200) return;
    const onLeave=()=>{
      if(!location.hash || location.hash==="#/"){
        if(!drawer)restoreY=from.scroll;
        if(!reduceMotion()&&typeof Element.prototype.animate==="function"){
          const panel=document.querySelector<HTMLElement>(drawer?".drawer.on, .task-sheet.on":".task-page");
          if(!panel)return;
          const copy=panel.cloneNode(true) as HTMLElement;
          copy.inert=true;
          const r=panel.getBoundingClientRect(),to=from.rect;
          Object.assign(copy.style,{position:"fixed",inset:"auto",top:r.top+"px",left:r.left+"px",width:r.width+"px",height:r.height+"px",pointerEvents:"none",zIndex:62,background:"white",transformOrigin:"top left"});
          document.body.append(copy);
          copy.scrollTop=panel.scrollTop;
          const anim=copy.animate([{transform:"none",opacity:1},{transform:`translate(${to.x-r.x}px,${to.y-r.y}px) scale(${to.width/r.width},${to.height/r.height})`,opacity:0}],{duration:280,easing:panelEase});
          anim.onfinish=anim.oncancel=()=>copy.remove();
        }
      }
    };
    if(reduceMotion()) return onLeave;
    const panel=document.querySelector<HTMLElement>(drawer ? ".drawer.on, .task-sheet.on" : ".task-page");
    if(!panel?.animate) return onLeave;
    if(!drawer) window.scrollTo(0,0);
    if(panel.matches(".task-sheet")){
      panel.style.transition="none";
      panel.style.transform="none";
      panel.style.height="92dvh";
    }
    panel.classList.add("unfolding");
    panel.scrollTop=0;
    const dest=panel.getBoundingClientRect(), card=from.rect;
    const dx=card.left+card.width/2-dest.left-dest.width/2;
    const dy=card.top+card.height/2-dest.top-dest.height/2;
    const reveal=panel.animate([
      {transform:`translate(${dx}px,${dy}px) scale(${card.width/dest.width},${card.height/dest.height})`,opacity:.45},
      {transform:"none",opacity:1}
    ],{duration:360,easing:panelEase});
    const clear=()=>{
      panel.classList.remove("unfolding");
      if(panel.matches(".task-sheet")){
        panel.style.removeProperty("transition");
        panel.style.removeProperty("transform");
      }
    };
    reveal.onfinish=clear;
    return ()=>{reveal.cancel();clear();onLeave();panel.style.removeProperty("height");};
  },[id,drawer]);
}

const mobileWidth = "(max-width: 767px)";
const isMobileWidth = () => matchMedia(mobileWidth).matches;
function subscribeMobileWidth(update: () => void) {
  const media = matchMedia(mobileWidth);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

type Cell = { x: number; y: number; height: number; animation?: Animation };

// Move surviving cards from their last visual position. Individual translate
// leaves transform free for the hover/press state, even halfway through a sort.
export function CardGrid({className, desktopKey, children}: React.PropsWithChildren<{
  className: string;
  desktopKey?: string;
}>) {
  const mobile = React.useSyncExternalStore(subscribeMobileWidth, isMobileWidth, () => false);
  const grid = React.useRef<HTMLDivElement>(null);
  const last = React.useRef(new Map<HTMLElement, Cell>());
  const width = React.useRef(0);

  useLayoutEffect(() => {
    if (!mobile) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      for (const cell of last.current.values()) cell.animation?.cancel();
      last.current.clear();
    };
    media.addEventListener("change", stop);
    return () => {
      media.removeEventListener("change", stop);
      stop();
    };
  }, [mobile]);

  useLayoutEffect(() => {
    const root = grid.current;
    if (!mobile || !root || reduceMotion() || !root.animate || !CSS.supports("translate", "0px")) return;
    const previous = last.current;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>(":scope > article, :scope > a.tcard"));
    const old = Array.from(previous.keys());
    if (nodes.length === old.length && nodes.every((node, i) => node === old[i])) return;

    // Batch layout reads before starting or cancelling any animations.
    const bounds = root.getBoundingClientRect();
    const resized = width.current && width.current !== bounds.width;
    width.current = bounds.width;
    const next = new Map<HTMLElement, Cell>();
    const moves = [];
    for (const node of nodes) {
      const cell = {x: node.offsetLeft, y: node.offsetTop, height: node.offsetHeight};
      next.set(node, cell);
      const before = previous.get(node);
      const top = bounds.top + cell.y;
      if (resized || top > innerHeight || top + cell.height < 0) continue;
      if (before && before.x === cell.x && before.y === cell.y) {
        next.set(node, {...cell, animation: before.animation});
        continue;
      }
      let dx = 0, dy = 8, opacity = .52;
      if (before) {
        dx = before.x - cell.x;
        dy = before.y - cell.y;
        opacity = 1;
        if (before.animation?.playState === "running") {
          const style = getComputedStyle(node);
          const [x, y] = style.translate.split(" ").map(parseFloat);
          dx += x || 0;
          dy += y || 0;
          opacity = Number(style.opacity);
        }
        // Avoid sending text across several columns or through the toolbar.
        if (Math.hypot(dx, dy) > 160) {
          dx = Math.sign(dx) * 14;
          dy = Math.sign(dy) * 16;
          opacity = .68;
        }
      }
      moves.push({node, dx, dy, opacity, entering: !before});
    }
    for (const [node, cell] of previous) {
      if (next.get(node)?.animation !== cell.animation) cell.animation?.cancel();
    }
    last.current = next;
    moves.forEach(({node, dx, dy, opacity, entering}, i) => {
      const cell = next.get(node)!;
      const animation = node.animate([
        {translate: `${dx}px ${dy}px`, opacity},
        {translate: "0px 0px", opacity: 1},
      ], {
        duration: entering ? 225 : 195, delay: entering ? Math.min(i * 34, 136) : 0,
        easing: "cubic-bezier(.2,.8,.24,1)", fill: "backwards",
      });
      cell.animation = animation;
    });
  });
  const classes = className + (mobile ? " card-grid" : desktopKey != null ? " feed-swap" : "");
  return <div ref={grid} className={classes} key={mobile ? "mobile" : desktopKey}>{children}</div>;
}
