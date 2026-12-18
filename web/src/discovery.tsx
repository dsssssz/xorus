import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast, num, rub } from "./ui";

// Keep search in memory while navigating between the header, feed and drawer.
let query = "";
const listeners = new Set<() => void>();
function subscribe(change: () => void) {
  listeners.add(change);
  return () => { listeners.delete(change); };
}
export function useSearch() {
  const value = useSyncExternalStore(subscribe, () => query);
  return [value, (next: string) => {
    query = next;
    listeners.forEach(change => change());
  }] as const;
}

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
        {transform:active ? "scale(1.09)" : "scale(1.26)",offset:.48},
        {transform:"scale(.96)",offset:.78}, {transform:"scale(1)"}
      ],{duration:360,easing:"ease-out"});
    }
  }}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/>
      <path className="bookmark-fill" fill="currentColor" stroke="none" d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/>
    </svg>
  </button>;
}

const themeKey = "xorus-dark";
function setTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#101113" : "#ffffff");
}
try { setTheme(localStorage.getItem(themeKey) === "1"); } catch {}
export function ThemeSwitch() {
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  const label = dark ? "Светлая тема" : "Тёмная тема";
  return <button className="iconbtn theme-switch" aria-label={label} title={label} onClick={() => {
    setTheme(!dark); setDark(!dark);
    try { localStorage.setItem(themeKey, dark ? "0" : "1"); } catch {}
  }}>
    <svg width="20" height="20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/></> : <path d="M21 14A9 9 0 0 1 10 3A9 9 0 1 0 21 14Z"/>}
    </svg>
  </button>;
}

// Explicit selection by the publisher. These pilot examples were manually curated.
export const beginnerPrefix = "Без опыта. ";
const samples = new Set(["Проверить орфографию в реферате на 12 страниц", "Придумать 10 названий для школьного подкаста", "Расшифровать подкаст на 40 минут", "Пять коротких текстов для школьной выставки"]);
export function beginner(t: { title: string; desc: string }) {
  return t.desc.startsWith(beginnerPrefix) || samples.has(t.title);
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
  return <div className="feed-number num">
    <i ref={meter} aria-hidden="true"/><b>{value===undefined ? "—" : format(value)}</b>
  </div>;
}
