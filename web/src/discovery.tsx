import React, { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "./ui";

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
  return <button className="bookmark" title={title} aria-label={title} aria-pressed={active} onClick={(e) => { e.stopPropagation(); toggle(); }}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16L5 21Z"/>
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
type MatchTask = {id:number;cat:string;responded?:boolean};
export function recommendations(tasks: MatchTask[], interests: string[], saved: number[]) {
  const affinity = new Set(tasks.filter(t => saved.includes(t.id) || t.responded).map(t => t.cat));
  return new Set(tasks.filter(t => !t.responded && (interests.length ? interests.includes(t.cat) : affinity.has(t.cat))).map(t => t.id));
}
