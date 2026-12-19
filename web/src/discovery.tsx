import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast, num, rub } from "./ui";

function readList<T extends number | string>(key: string, type: "number" | "string"): T[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(saved) ? saved.filter(v => typeof v === type) : [];
  } catch { return []; }
}

export function useList<T extends number | string>(key: string, type: "number" | "string") {
  const [values, set] = useState(() => readList<T>(key, type));
  useEffect(() => {
    const sync = () => set(readList<T>(key, type));
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("xorus-list", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("xorus-list", sync);
    };
  }, [key, type]);
  function toggle(value: T) {
    const current = readList<T>(key, type);
    const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event("xorus-list"));
    } catch { toast("Браузер не разрешил сохранить выбор"); }
  }
  return [values, toggle] as const;
}
export function useFavorites(uid: number) {
  return useList<number>("xorus-saved:" + uid, "number");
}
export function GuestBookmarks({uid}:{uid:number}) {
  const [guest]=useFavorites(0);
  const [dismissed,skip]=useState(false);
  if(!guest.length || dismissed)return null;
  function merge(){
    try{
      const key="xorus-saved:"+uid;
      const all=new Set([...readList<number>(key,"number"),...guest]);
      localStorage.setItem(key,JSON.stringify([...all]));
      localStorage.removeItem("xorus-saved:0");
      window.dispatchEvent(new Event("xorus-list"));
      toast("Избранное перенесено в этом браузере");
    }catch{toast("Не удалось перенести избранное")}
  }
  return <div className="note import-saved">Перенести избранное гостя в этот профиль на устройстве? ({guest.length})
    <button className="btn black sm" onClick={merge}>Перенести</button>
    <button className="btn text sm" onClick={()=>skip(true)}>Позже</button>
  </div>;
}
export function Bookmark({active, toggle}: {active: boolean; toggle: () => void}) {
  const title = active ? "Убрать из избранного" : "В избранное";
  return <button className="bookmark" title={title} aria-label={title} aria-pressed={active} onClick={(e) => {
    e.stopPropagation();
    toggle();
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
      const icon=e.currentTarget.querySelector("svg");
      icon?.getAnimations?.().forEach(animation=>animation.cancel());
      icon?.animate?.([
        {transform:"scale(1)"}, {transform:"scale(.8)",offset:.2},
        {transform:active ? "scale(1.09)" : "scale(1.15) translateY(-1px)",offset:.48},
        {transform:"scale(.96)",offset:.78}, {transform:"scale(1)"}
      ],{duration:360,easing:"cubic-bezier(.22,1,.36,1)"});
    }
  }}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/>
      <path className="bookmark-fill" fill="currentColor" stroke="none" d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/>
    </svg>
  </button>;
}

document.documentElement.classList.remove("dark");
document.documentElement.dataset.theme = "light";
try { localStorage.removeItem("xorus-dark"); } catch {}
document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#FFFFFF");

// Explicit selection by the publisher. These pilot examples were manually curated.
export const beginnerPrefix = "Без опыта. ";
const beginnerPattern = /\bбез\s+опыта\b|для\s+новичк/i;
export function beginner(t: { title: string; desc: string }) {
  return t.desc.startsWith(beginnerPrefix) || beginnerPattern.test(`${t.title} ${t.desc}`);
}
type MatchTask = {id:number;cat:string;responded?:boolean;title?:string;desc?:string};
export const skillPatterns:Record<string,RegExp>={
  Figma:/figma|фигм/i,Canva:/canva|канв[аеу]/i,Photoshop:/photoshop|фотошоп/i,
  Python:/python|питон|пайтон/i,JavaScript:/javascript|typescript|node\.js|\bjs\b/i,
  "Монтаж видео":/монтаж|видеоролик|рилс|capcut|premiere/i,
  "Английский":/английск|english/i,"Работа с текстом":/редактир|рерайт|копирайт|корректур|текст|субтитр/i,
  "Таблицы":/excel|таблиц|sheets/i
};
export function recommendations(tasks: MatchTask[], interests: string[], saved: number[], experience:{cat:string;n:number}[]=[], novice=false,skills:string[]=[]) {
  const score=new Map(experience.map(x=>[x.cat,Math.min(x.n,5)*3]));
  for(const t of tasks) if(saved.includes(t.id)||t.responded) score.set(t.cat,(score.get(t.cat)||0)+(t.responded?2:1));
  const hits=(t:MatchTask)=>skills.filter(k=>skillPatterns[k]?.test(t.title+" "+t.desc+" "+t.cat)).length;
  const rank=(t:MatchTask)=>hits(t)*100+(score.get(t.cat)||0)+(novice&&beginner({title:t.title||"",desc:t.desc||""})?4:0);
  const items=tasks.filter(t=>!t.responded && (interests.length ? interests.includes(t.cat)||hits(t)>0 : skills.length || !score.size || rank(t)>0));
  return new Set(items.sort((a,b)=>rank(b)-rank(a)).map(t=>t.id));
}

// Keep the final number in the layout and accessibility tree throughout the count.
export function FeedNumber({value, money=false}:{value:number | undefined; money?:boolean}) {
  const meter=useRef<HTMLElement>(null);
  const previous=useRef(0);
  const format=money ? rub : num;
  useLayoutEffect(()=>{
    const live=meter.current!;
    const start=previous.current;
    if(value===undefined || value===start) return;
    previous.current=value;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    if(reduced.matches || document.hidden) return;
    let frame=0;
    const begin=performance.now();
    function tick(now:number){
      const progress=Math.min(1,Math.max(0,now-begin)/620);
      if(progress>=1 || reduced.matches){
        live.textContent="";
        return;
      }
      live.textContent=format(Math.round(start+(value!-start)*(1-(1-progress)**3)));
      frame=requestAnimationFrame(tick);
    }
    tick(begin);
    return ()=>{cancelAnimationFrame(frame);live.textContent="";};
  },[value,format]);
  return <span className="feed-number num">
    <i ref={meter} aria-hidden="true"/><b>{value===undefined ? "—" : format(value)}</b>
  </span>;
}

export function useSlidingBubble<T extends HTMLElement>(activeSelector: string, deps: unknown[]) {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number; ready: boolean; animate: boolean }>({
    x: 0, y: 0, w: 0, h: 0, ready: false, animate: false,
  });
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = (animate: boolean) => {
      const target = el.querySelector<HTMLElement>(activeSelector);
      if (!target) return;
      const w = target.offsetWidth;
      const h = target.offsetHeight;
      if (w === 0 || h === 0) return;
      const next = {
        x: target.offsetLeft,
        y: target.offsetTop,
        w,
        h,
      };
      setBox((prev) => {
        if (prev.ready && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h) return prev;
        return { ...next, ready: true, animate: animate && prev.ready };
      });
    };
    measure(mounted.current);
    mounted.current = true;
    frame = requestAnimationFrame(() => measure(false));
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => measure(false)) : null;
    ro?.observe(el);
    const onResize = () => measure(false);
    window.addEventListener("resize", onResize);
    let alive = true;
    document.fonts?.ready?.then(() => { if (alive) measure(false); });
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, deps);

  const style: React.CSSProperties = box.ready
    ? {
        transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
        width: box.w,
        height: box.h,
        opacity: 1,
        transition: box.animate ? undefined : "none",
      }
    : { opacity: 0, transition: "none" };

  return { ref, style };
}
