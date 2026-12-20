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

// Clip the panel to the clicked card, then reveal it without stretching the text.
// Direct links, history and browsers without Web Animations keep the regular transition.
export function useTaskOpening(id:number, drawer:boolean){
  useLayoutEffect(()=>{
    const from=origin;
    origin=undefined;
    if(!from || from.id!==id || performance.now()-from.time>1200) return;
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
        duration: entering ? 225 : 195, delay: entering ? Math.min(i * 12, 48) : 0,
        easing: "cubic-bezier(.2,.8,.24,1)", fill: "backwards",
      });
      cell.animation = animation;
    });
  });
  const classes = className + (mobile ? " card-grid" : desktopKey != null ? " feed-swap" : "");
  return <div ref={grid} className={classes} key={mobile ? "mobile" : desktopKey}>{children}</div>;
}
