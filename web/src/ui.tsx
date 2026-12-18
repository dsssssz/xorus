import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fileUrl } from "./api";

export const rub = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ") + " ₽";
export const num = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ");
export function plural(n: number, a: string, b: string, c: string) { const m = Math.abs(n) % 100; const k = m % 10; if (m > 10 && m < 20) return c; if (k > 1 && k < 5) return b; if (k === 1) return a; return c; }
export function ago(t: number) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "только что"; if (s < 3600) return Math.floor(s / 60) + " мин"; if (s < 86400) return Math.floor(s / 3600) + " ч";
  return Math.floor(s / 86400) + " дн";
}
export function time(t: number) { return new Date(t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" }); }
export function dateShort(t: number) { return new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "Europe/Moscow" }).replace(".", ""); }
export function dateTime(t: number) { return dateShort(t) + ", " + time(t); }
export function initials(n: string) { const p = (n || "?").replace(/[«»"№]/g, "").trim().split(/\s+/); return ((p[0]?.[0] || "") + (p[1]?.[0] || "")).toUpperCase() || "?"; }

/* эмблема «Стык»: геометрический X из трёх плоских частей */
export const X_OUTLINES = [
  [[57,804],[265,804],[890,179],[682,179]],
  [[57,179],[322,444],[427,340],[265,179]],
  [[531,624],[711,804],[919,804],[635,521]],
];
export function XEmblem(p: { h: number; color?: string; style?: React.CSSProperties; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="57 179 862 625" width={Math.round((p.h * 862) / 625 * 100) / 100} height={p.h} style={p.style} className={p.className} fill={p.color ?? "currentColor"}>
      {X_OUTLINES.map((points,i) => <polygon key={i} points={points.map(pair => pair.join(",")).join(" ")} />)}
    </svg>
  );
}
export function Wordmark(p: { size?: number; weight?: number; onClick?: () => void }) {
  const s = p.size ?? 24;
  return (
    <a className="wm" href="#/" onClick={p.onClick} role="img" aria-label="XORUS" style={{ fontSize: s, fontWeight: p.weight ?? 800 }}>
      <XEmblem h={Math.round(s * 0.72 * 100) / 100} color="currentColor" style={{ marginRight: Math.round(s * 0.06 * 100) / 100 }} />
      <span>ORUS</span>
    </a>
  );
}

const IC: Record<string, string> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.2-4.2",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  bag: "M4 8h16v12H4zM9 8V6a3 3 0 0 1 6 0v2",
  plus: "M12 5v14M5 12h14",
  chat: "M4 5h16v11H9l-5 4V5Z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  back: "M15 5l-7 7 7 7",
  send: "M5 12h13M13 6l6 6-6 6",
  flag: "M5 21V4h11l-2 4 2 4H5",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  check: "M5 12.5l4.5 4.5L19 7",
  shield: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z",
  x: "M6 6l12 12M18 6 6 18",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  wallet: "M4 7h15v12H4zM4 7l11-3v3M16 13h2",
  chev: "M9 6l6 6-6 6",
  log: "M6 4h12v16H6zM9 8h6M9 12h6M9 16h4",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9",
  case: "M4 7h16v13H4zM9 7V4h6v3M4 12h16",
  moon: "M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10Z",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  edit: "M4 20h4L19 9l-4-4L4 16v4Z",
  camera: "M4 8h3.5l1.8-2.5h5.4L16.5 8H20v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
};
export function Icon(p: { n: string; s?: number; sw?: number; style?: React.CSSProperties }) {
  return <svg width={p.s ?? 22} height={p.s ?? 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.sw ?? 1.9} strokeLinecap="round" strokeLinejoin="round" style={p.style} aria-hidden="true"><path d={IC[p.n] || ""} /></svg>;
}
export function Avatar(p: { name: string; size?: number; dark?: boolean; img?: number | null }) {
  const s = p.size ?? 36;
  return <span className="avatar" style={{ width: s, height: s, fontSize: Math.round(s * 0.36), background: p.dark ? "#111" : undefined, color: p.dark ? "#fff" : undefined, overflow: "hidden" }}>{p.img ? <AuthImg id={p.img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} fallback={initials(p.name)} /> : initials(p.name)}</span>;
}
export function AuthImg(p: { id: number; alt: string; className?: string; style?: React.CSSProperties; zoom?: boolean; fallback?: React.ReactNode }) {
  const [src, setSrc] = useState(""); const [bad, setBad] = useState(false);
  useEffect(() => { let on = true; setSrc(""); setBad(false); fileUrl(p.id).then((u) => on && setSrc(u)).catch(() => on && setBad(true)); return () => { on = false; }; }, [p.id]);
  if (bad) return p.fallback !== undefined ? <>{p.fallback}</> : <span className={"imgph " + (p.className || "")} style={p.style}>Фото недоступно</span>;
  if (!src) return p.fallback !== undefined ? <>{p.fallback}</> : <span className={"imgph " + (p.className || "")} style={p.style} aria-label="Загружаем фото" />;
  const img = <img src={src} alt={p.alt} className={p.className} style={p.style} />;
  return p.zoom ? <button type="button" className="imgbtn" aria-label="Открыть фото" onClick={() => window.dispatchEvent(new CustomEvent("xorus-photo", { detail: src }))}>{img}</button> : img;
}
export function PhotoViewer() {
  const [src, setSrc] = useState("");
  useEffect(() => { const h = (e: Event) => setSrc((e as CustomEvent).detail); window.addEventListener("xorus-photo", h); return () => window.removeEventListener("xorus-photo", h); }, []);
  useEffect(() => { if (!src) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setSrc(""); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [src]);
  if (!src) return null;
  return <div className="photoview" role="dialog" aria-label="Фото" onClick={() => setSrc("")}><img src={src} alt="Фото" /><button className="iconbtn" aria-label="Закрыть" onClick={() => setSrc("")}><Icon n="x" /></button></div>;
}
export function PhotoButton(p: { onPick: (f: File) => void; disabled?: boolean; label?: string; className?: string; children?: React.ReactNode; style?: React.CSSProperties }) {
  const r = useRef<HTMLInputElement>(null);
  return <><button type="button" className={p.className || "iconbtn"} style={p.style} aria-label={p.label || "Добавить фото"} disabled={p.disabled} onClick={() => r.current?.click()}>{p.children || <Icon n="camera" s={21} />}</button><input ref={r} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) p.onPick(f); }} /></>;
}
export function Sheet(p: { open: boolean; onClose: () => void; children: React.ReactNode; label?: string }) {
  const [mounted, setMounted] = useState(p.open);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (p.open) { setMounted(true); const t = setTimeout(() => setOn(true), 20); return () => clearTimeout(t); } // таймер, а не кадры анимации: в фоновой вкладке кадры не идут, и шторка не открывалась
    else { setOn(false); const t = setTimeout(() => setMounted(false), 380); return () => clearTimeout(t); }
  }, [p.open]);
  useEffect(() => { if (!p.open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [p.open]);
  if (!mounted) return null;
  // в body: анимация .view оставляет transform-матрицу, из-за неё position:fixed считался от страницы, и шторка уезжала вниз за экран
  return createPortal(<>
    <div className={"scrim" + (on ? " on" : "")} onClick={p.onClose} />
    <div className={"sheet" + (on ? " on" : "")} role="dialog" aria-modal="true" aria-label={p.label}><div className="grab" />{p.children}</div>
  </>, document.body);
}
let toastFn: (t: string) => void = () => {};
export function toast(t: string) { toastFn(t); }
export function Toaster() {
  const [t, setT] = useState(""); const [on, setOn] = useState(false); const tm = useRef<any>(0);
  useEffect(() => { toastFn = (x) => { setT(x); setOn(true); clearTimeout(tm.current); tm.current = setTimeout(() => setOn(false), 2600); }; }, []);
  return <div className={"toast" + (on ? " on" : "")} role="status" aria-live="polite">{t}</div>;
}
export function useWide() {
  const get = () => (typeof window !== "undefined" ? window.innerWidth : 390);
  const [w, setW] = useState(get());
  useEffect(() => { const f = () => setW(get()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return { w, wide: w >= 760, desk: w >= 1100 };
}
export function usePoll(fn: () => void, ms: number, deps: unknown[],live=false) {
  useEffect(() => {
    let last=0;
    const sync=()=>{if(!document.hidden){last=Date.now();fn();}};
    fn();last=Date.now();
    const id=setInterval(()=>{if(!live||document.documentElement.dataset.live!=="on"||Date.now()-last>=20000)sync();},ms);
    if(live)window.addEventListener("xorus-sync",sync);
    return ()=>{clearInterval(id);window.removeEventListener("xorus-sync",sync);};
  }, deps);
}

/** Ник и отдельная плашка «Модератор» (по роли, не часть имени) */
export function Nick(p: { name: string; role?: string | null }) {
  return <span className="nick">{p.name}{p.role === "moderator" && <span className="mbadge">Модератор</span>}</span>;
}
