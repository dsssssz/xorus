import {useLayoutEffect,useRef,type ReactNode} from "react";
import {CategoryIcon} from "./ui";

// Original layered artwork from the approved XORUS header.
function Illustration({name}:{name:string}){
  switch(name){
    case "":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="all-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="all-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="all-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="all-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
</defs><g fill="url(#all-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"><rect className="tile-part tile-0" x="7" y="12" width="23" height="23" rx="6"/><rect className="tile-part tile-1" x="34" y="12" width="23" height="23" rx="6"/><rect className="tile-part tile-2" x="7" y="39" width="23" height="19" rx="6"/><rect className="tile-part tile-3" x="34" y="39" width="23" height="19" rx="6"/></g><g fill="url(#all-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"><rect className="tile-part tile-0" x="7" y="8" width="23" height="23" rx="6"/><rect className="tile-part tile-1" x="34" y="8" width="23" height="23" rx="6"/><rect className="tile-part tile-2" x="7" y="35" width="23" height="21" rx="6"/><rect className="tile-part tile-3" x="34" y="35" width="23" height="21" rx="6"/></g><path stroke="#f5f7fb" strokeWidth="1.35" fill="none" strokeLinecap="round" strokeLinejoin="round" d="M12 17v-2q0-3 3-3h10M39 17v-2q0-3 3-3h10M12 44v-2q0-3 3-3h10M39 44v-2q0-3 3-3h10"/></svg>;
    case "ТГ-боты":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="telegram-bots-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="telegram-bots-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="telegram-bots-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="telegram-bots-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="telegram-bots-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#a4ddff"/><stop offset=".36" stopColor="#2f99f5"/><stop offset=".7" stopColor="#1864bf"/><stop offset="1" stopColor="#123e77"/></linearGradient><linearGradient id="telegram-bots-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#1864bf"/><stop offset="1" stopColor="#123e77"/></linearGradient></defs><path d="M32 9V16M12 29H8v14h4M52 29h4v14h-4" stroke="#2974c3" strokeWidth="4" strokeLinecap="round" fill="none"/><circle className="antenna" cx="32" cy="8" r="4.3" fill="url(#telegram-bots-accent)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><rect x="12" y="20" width="40" height="36" rx="13" fill="url(#telegram-bots-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><rect x="12" y="16" width="40" height="36" rx="13" fill="url(#telegram-bots-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><rect x="18" y="24" width="28" height="18" rx="8" fill="url(#telegram-bots-accent-dark)" stroke="#535d69" strokeWidth="1"/><circle className="eye" cx="26" cy="33" r="3" fill="#e1f6ff"/><circle className="eye" cx="38" cy="33" r="3" fill="#e1f6ff"/><path d="M27 46h10" stroke="#555f6a" strokeWidth="2.2" strokeLinecap="round"/><path stroke="#f5f7fb" strokeWidth="1.35" fill="none" strokeLinecap="round" strokeLinejoin="round" d="M18 25q0-5 5-6h15"/></svg>;
    case "Превью и дизайн":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="preview-design-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="preview-design-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="preview-design-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="preview-design-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="preview-design-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#ffdab0"/><stop offset=".36" stopColor="#ff9b40"/><stop offset=".7" stopColor="#d97022"/><stop offset="1" stopColor="#984116"/></linearGradient><linearGradient id="preview-design-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d97022"/><stop offset="1" stopColor="#984116"/></linearGradient></defs><rect x="9" y="12" width="44" height="42" rx="7" transform="rotate(-10 31 33)" fill="url(#preview-design-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><rect x="12" y="11" width="44" height="42" rx="6" fill="url(#preview-design-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><rect x="17" y="16" width="34" height="31" rx="3.5" fill="url(#preview-design-glass)" stroke="#535d69" strokeWidth="1"/><circle cx="42" cy="23" r="4" fill="#ffe2a8"/><path d="M18 43 29 28 37 36 42 31 50 42v4H18z" fill="url(#preview-design-accent)"/><path d="M18 43 29 28 37 36" stroke="#f8fafc" strokeWidth="1.7" fill="none"/><g className="stroke-pencil"><g transform="rotate(33 46 45)"><path d="M42 31h8v20l-4 8-4-8z" fill="url(#preview-design-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><path d="M42 29q4-3 8 0v21h-8z" fill="url(#preview-design-accent)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M42 50l4 8 4-8z" fill="#e4e6eb" stroke="#68727c" strokeWidth="1.2"/><path d="M46 54v4" stroke="#262b31" strokeWidth="1.7"/></g></g><path className="draw-mark" d="M37 47 45 39" stroke="#f59b47" fill="none" strokeWidth="2.3" strokeLinecap="round"/></svg>;
    case "Монтаж":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="editing-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="editing-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="editing-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="editing-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="editing-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#ffc4c5"/><stop offset=".36" stopColor="#f36b6a"/><stop offset=".7" stopColor="#d33e45"/><stop offset="1" stopColor="#932631"/></linearGradient><linearGradient id="editing-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d33e45"/><stop offset="1" stopColor="#932631"/></linearGradient></defs><rect x="7" y="27" width="50" height="30" rx="5" fill="url(#editing-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><rect x="7" y="23" width="50" height="29" rx="4" fill="url(#editing-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><rect x="12" y="28" width="40" height="20" rx="3.5" fill="url(#editing-glass)" stroke="#535d69" strokeWidth="1"/><path d="M28 32.5 39 38 28 43.5z" fill="url(#editing-accent)" stroke="#ffb5b4" strokeWidth="1"/><g className="clapper"><g transform="rotate(-15 9 23)"><rect x="7" y="12" width="50" height="13" rx="3.5" fill="url(#editing-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M13 13h8l8 11h-8zm19 0h8l8 11h-8zM51 13h3q2 0 2 3v7z" fill="url(#editing-accent-dark)"/><path stroke="#f5f7fb" strokeWidth="1.35" fill="none" strokeLinecap="round" strokeLinejoin="round" d="M10 15h43"/></g></g><circle cx="10" cy="25" r="2" fill="#555e69"/></svg>;
    case "Игры и Discord":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="gaming-discord-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="gaming-discord-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="gaming-discord-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="gaming-discord-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="gaming-discord-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#ccf3b2"/><stop offset=".36" stopColor="#8ecc69"/><stop offset=".7" stopColor="#379049"/><stop offset="1" stopColor="#176039"/></linearGradient><linearGradient id="gaming-discord-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#379049"/><stop offset="1" stopColor="#176039"/></linearGradient></defs><path d="M18 16h28q9 0 12 12l4 15q2 9-5 12-6 2-13-7l-4-5H24l-4 5q-7 9-13 7-7-3-5-12l4-15q3-12 12-12Z" fill="url(#gaming-discord-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><path d="M18 12h28q9 0 12 12l4 15q2 9-5 12-6 2-13-7l-4-5H24l-4 5q-7 9-13 7-7-3-5-12l4-15q3-12 12-12Z" fill="url(#gaming-discord-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M14 25h5v-5h5v5h5v5h-5v5h-5v-5h-5Z" fill="url(#gaming-discord-accent-dark)" stroke="#535d69" strokeWidth="1"/><g fill="url(#gaming-discord-accent)" stroke="#306c40" strokeWidth="1"><circle className="game-btn game-0" cx="46" cy="22" r="3.5"/><circle className="game-btn game-1" cx="53" cy="29" r="3.5"/><circle className="game-btn game-2" cx="39" cy="29" r="3.5"/><circle className="game-btn game-3" cx="46" cy="36" r="3.5"/></g><path d="M7 39q1 7 6 8 4 0 7-5M57 39q-1 7-6 8-4 0-7-5" stroke="#69ad59" strokeWidth="2.7" fill="none" strokeLinecap="round"/><path stroke="#f5f7fb" strokeWidth="1.35" fill="none" strokeLinecap="round" strokeLinejoin="round" d="M10 25q3-9 10-9h24"/><path d="M29 33h6" stroke="#50984b" strokeWidth="2.5" strokeLinecap="round"/></svg>;
    case "Оформление":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="styling-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="styling-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="styling-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="styling-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="styling-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#adf0e2"/><stop offset=".36" stopColor="#44c4bd"/><stop offset=".7" stopColor="#139a93"/><stop offset="1" stopColor="#0d615f"/></linearGradient><linearGradient id="styling-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#139a93"/><stop offset="1" stopColor="#0d615f"/></linearGradient></defs><rect x="7" y="12" width="50" height="46" rx="6" fill="url(#styling-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><rect x="7" y="7" width="50" height="46" rx="6" fill="url(#styling-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M8 19h48" stroke="#747e89" strokeWidth="1.5"/><g fill="#626b78"><circle cx="14" cy="13" r="1.8"/><circle cx="20" cy="13" r="1.8"/><circle cx="26" cy="13" r="1.8"/></g><rect className="layout-block block-0" x="12" y="24" width="13" height="23" rx="2.5" fill="url(#styling-accent-dark)" stroke="#535d69" strokeWidth="1"/><rect className="layout-block block-1" x="29" y="24" width="23" height="10" rx="2.5" fill="url(#styling-accent)"/><rect className="layout-block block-2" x="29" y="38" width="10" height="9" rx="2" fill="#83d8ce" stroke="#838d98"/><rect className="layout-block block-3" x="42" y="38" width="10" height="9" rx="2" fill="#f3f5f8" stroke="#838d98"/><path stroke="#f5f7fb" strokeWidth="1.35" fill="none" strokeLinecap="round" strokeLinejoin="round" d="M12 17V13q0-2 2-2h35"/></svg>;
    case "Тексты":return <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs>
<linearGradient id="text-steel" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fcfdff"/><stop offset=".27" stopColor="#c5cad1"/><stop offset=".52" stopColor="#f8f9fa"/><stop offset=".78" stopColor="#9da5af"/><stop offset="1" stopColor="#666e79"/></linearGradient>
<linearGradient id="text-side" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#969eaa"/><stop offset="1" stopColor="#3d434d"/></linearGradient>
<linearGradient id="text-glass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4f5966"/><stop offset=".5" stopColor="#242b35"/><stop offset="1" stopColor="#0e1219"/></linearGradient>
<linearGradient id="text-light" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#bcc4ce"/></linearGradient>
<linearGradient id="text-accent" x1="0" y1="0" x2=".85" y2="1"><stop stopColor="#ffefbb"/><stop offset=".36" stopColor="#eec659"/><stop offset=".7" stopColor="#c9922b"/><stop offset="1" stopColor="#875b18"/></linearGradient><linearGradient id="text-accent-dark" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c9922b"/><stop offset="1" stopColor="#875b18"/></linearGradient></defs><path d="M15 7h25l12 12v32q0 6-6 6H15q-6 0-6-6V13q0-6 6-6Z" fill="url(#text-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><path d="M15 4h25l12 12v31q0 6-6 6H15q-6 0-6-6V10q0-6 6-6Z" fill="url(#text-steel)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M40 4v10q0 2 3 2h9" fill="#e3c272" stroke="#737e8b" strokeWidth="1.3"/><g stroke="#78633a" strokeWidth="2.5" strokeLinecap="round"><path d="M17 25h26M17 32h26M17 39h18"/></g><g className="write-pencil"><g transform="rotate(40 48 43)"><path d="M44 24h8v27l-4 9-4-9Z" fill="url(#text-side)" stroke="#505964" strokeWidth="1" strokeLinejoin="round"/><path d="M44 23q4-4 8 0v26h-8z" fill="url(#text-accent)" stroke="#757e89" strokeWidth="1.2" strokeLinejoin="round"/><path d="M44 49l4 9 4-9z" fill="#e9edf3" stroke="#717b86"/></g></g><path className="write-line" d="M17 45h18" stroke="#c9922b" strokeWidth="2.5" strokeLinecap="round"/></svg>;
    default:return <CategoryIcon name={name}/>;
  }
}
function press(el:HTMLElement){
  if(matchMedia("(prefers-reduced-motion:reduce)").matches || typeof el.animate !== "function") return;
  const animate=(selector:string,peak:string)=>el.querySelectorAll(selector).forEach(part=>{
    const current=getComputedStyle(part).transform;
    part.getAnimations().forEach(animation=>animation.cancel());
    part.animate([{transform:current},{transform:peak,offset:.42},{transform:"none"}],
      {duration:300,easing:"cubic-bezier(.22,.74,.27,1)"});
  });
  animate(".x-rail-icon > svg","translateY(-2px) scale(1.09)");
  [".tile-0",".tile-1",".tile-2",".tile-3"].forEach((q,i)=>animate(q,"translate("+(i%2?3:-3)+"px,"+(i<2?-3:3)+"px)"));
  animate(".eye","scaleY(.08)");animate(".antenna","scale(1.2)");
  animate(".stroke-pencil,.write-pencil","translate(-7px,2px)");
  animate(".draw-mark,.write-line","scaleX(.45)");
  animate(".clapper","rotate(14deg)");animate(".game-btn","scale(.56)");
  animate(".layout-block","scale(.74)");
}
export function SearchDock({children,cat,cats,select}:{children:ReactNode;cat:string;cats:string[];select:(v:string)=>void}){
  const dock=useRef<HTMLDivElement>(null), rail=useRef<HTMLElement>(null);
  const mounted=useRef(false);
  useLayoutEffect(()=>{
    const row=rail.current;
    const active=row?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!row || !active) return;
    const bounds=row.getBoundingClientRect();
    const item=active.getBoundingClientRect();
    // Leave room for subpixel rounding and the swap to the loaded typeface.
    const gap=4;
    const delta=item.left<bounds.left ? Math.floor(item.left-bounds.left-gap) :
      item.right>bounds.right ? Math.ceil(item.right-bounds.right+gap) : 0;
    row.scrollTo({
      left:row.scrollLeft+delta,
      behavior:delta && mounted.current && !matchMedia("(prefers-reduced-motion:reduce)").matches ? "smooth" : "instant"
    });
    mounted.current=true;
  },[cat]);
  useLayoutEffect(()=>{
    const el=dock.current!;
    const reduced=matchMedia("(prefers-reduced-motion:reduce)");
    let frame=0;
    function paint(){
      frame=0;
      const nav=document.querySelector<HTMLElement>(".topnav,.mhead");
      const top=Math.max(0,nav?.getBoundingClientRect().bottom??0);
      const delta=top-(el.previousElementSibling?.getBoundingClientRect().bottom??top);
      el.style.setProperty("--dock-top",Math.max(0,top)+"px");
      el.style.setProperty("--p",String(reduced.matches?1:Math.max(0,Math.min(1,delta/110))));
    }
    const update=()=>{if(!frame)frame=requestAnimationFrame(paint)};
    paint();
    window.addEventListener("scroll",update,{passive:true});
    window.addEventListener("resize",update);
    reduced.addEventListener("change",update);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("scroll",update);window.removeEventListener("resize",update);reduced.removeEventListener("change",update)};
  },[]);
  return <div className="x-dock" ref={dock}>
    {children}
    <nav className="x-rail" ref={rail} aria-label="Категории">
      {["",...cats].map(c=><button type="button" key={c} aria-pressed={cat===c} onClick={e=>{select(c);press(e.currentTarget)}}>
        <span className="x-rail-icon" aria-hidden="true"><Illustration name={c}/></span>{c||"Все"}
      </button>)}
    </nav>
  </div>;
}
