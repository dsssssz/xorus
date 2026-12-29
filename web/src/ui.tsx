import {useReconnect} from "./useReconnect";
import React, { useLayoutEffect, useEffect, useRef, useState } from "react";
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
const xPolygons = X_OUTLINES.map((points,i) => <polygon key={i} points={points.map(pair => pair.join(",")).join(" ")} />);

export function XEmblem(p: { h: number; color?: string; style?: React.CSSProperties; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="57 179 862 625" width={Math.round((p.h * 862) / 625 * 100) / 100} height={p.h} style={p.style} className={p.className} fill={p.color ?? "currentColor"}>
      {xPolygons}
    </svg>
  );
}
export function PlatinumX({ h, animated = false }: { h: number; animated?: boolean }) {
  const id = React.useId();
  return (
    <svg aria-hidden="true" className={animated ? "auth-x" : undefined}
      viewBox="57 179 862 625" width={h * 862 / 625} height={h}>
      <defs>
        <linearGradient id={id} x1="310" y1="179" x2="666" y2="804" gradientUnits="userSpaceOnUse">
          <stop stopColor="#475060" />
          <stop offset=".24" stopColor="#dfe6ef" />
          <stop offset=".36" stopColor="#79828e" />
          <stop offset=".49" stopColor="#3a4354" />
          <stop offset=".53" stopColor="#bcc2cc" />
          <stop offset=".65" stopColor="#fff" />
          <stop offset=".82" stopColor="#79828e" />
          <stop offset="1" stopColor="#475060" />
        </linearGradient>
        {animated && <>
          <clipPath id={id+"-clip"}>{xPolygons}</clipPath>
          <linearGradient id={id+"-light"} x2="100%" y2="12%">
            <stop stopColor="white" stopOpacity="0" />
            <stop offset=".5" stopColor="white" stopOpacity=".85" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </>}
      </defs>
      {animated && <g fill="#475060">
        <g transform="translate(0 36)">{xPolygons}</g>
        <g transform="translate(0 18)" fill="#79828e">{xPolygons}</g>
      </g>}
      <g fill={`url(#${id})`} stroke="#79828e" strokeWidth="9" strokeLinejoin="round">{xPolygons}</g>
      {animated && <g clipPath={`url(#${id}-clip)`}>
        <rect className="auth-x-light" x="-360" y="179" width="360" height="625" fill={`url(#${id}-light)`} />
      </g>}
    </svg>
  );
}

export function XWatermark(p: { h?: number }) {
  return <XEmblem h={p.h ?? 30} className="x-watermark" />;
}

export function XLoader(p: { h?: number }) {
  return <XEmblem h={p.h ?? 26} className="x-loader" />;
}

export function Wordmark(p: { size?: number; weight?: number; onClick?: () => void }) {
  const s = p.size ?? 24;
  return (
    <a className="wm" href="#/" onClick={p.onClick} role="img" aria-label="XORUS" style={{ fontSize: s, fontWeight: p.weight ?? 800 }}>
      <span className="wm-mark" style={{ marginRight: Math.round(s * 0.06 * 100) / 100 }}>
        <PlatinumX h={Math.round(s * 0.72 * 100) / 100} />
      </span>
      <span>ORUS</span>
    </a>
  );
}

const IC: Record<string, string> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.2-4.2",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4",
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
  radar: "M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l8-8 M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M21 20a5 5 0 0 0-4-4.9",
  case: "M4 7h16v13H4zM9 7V4h6v3M4 12h16",
  browser: "M3 5h18v14H3zM3 9h18",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  rotate: "M3 4v6h6M3 10a9 9 0 1 1 2 8",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  enter: "M20 5v10H4m5-5-5 5 5 5",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10Z",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  edit: "M4 20h4L19 9l-4-4L4 16v4Z",
  camera: "M4 8h3.5l1.8-2.5h5.4L16.5 8H20v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
};
// Each silhouette carries the tint. The second path cuts the facets and fine details.
const categoryMarks: Record<string, [string, string]> = {
  "": ["M12 2 15 8.5 22 11.5 15 14.5 12 21 9 14.5 2 11.5 9 8.5Z", "M4 16.5 9 19M20 16.5 15 19"],
  "ТГ-боты": ["M8 5H16Q19 5 19 8V16Q19 19 16 19H8Q5 19 5 16V8Q5 5 8 5Z", "M12 8.5 15.5 12 12 15.5 8.5 12ZM9 2V5M15 2V5M9 19V22M15 19V22M2 9H5M2 15H5M19 9H22M19 15H22"],
  "Превью и дизайн": ["M12 2 20 12A8 8 0 0 1 4 12Z", "M4 12H20M12 2 9 12 12 21 15 12Z"],
  "Монтаж": ["M5 4H19Q22 4 22 7V17Q22 20 19 20H5Q2 20 2 17V7Q2 4 5 4Z", "M10 8 16 12 10 16ZM8 4 6 8M18 20 20 16"],
  "Игры и Discord": ["M5 9H19Q22 9 22 12V16Q22 19 19 19H16L14 16H10L8 19H5Q2 19 2 16V12Q2 9 5 9Z", "M7 13H11M9 11V15M16 12.5H16.1M18 14.5H18.1"],
  "Оформление": ["M4 4H20V20H4Z", "M4 10H20M10 10V20"],
  "Тексты": ["M3 21 5 10 13 6 18 11 14 19Z", "M3 21 10 14M15 3 21 9M18 16H22M17 21H22"],
};

export function CategoryIcon({name="", size=17}:{name?:string; size?:number}) {
  const [body, detail] = Object.hasOwn(categoryMarks, name) ? categoryMarks[name] : categoryMarks[""];
  return <svg className="category-icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <path d={body} fill="currentColor" fillOpacity="0.22"/>
    <path d={detail}/>
  </svg>;
}

export function Icon(p: { n: string; s?: number; sw?: number; style?: React.CSSProperties }) {
  if (p.n === "grid") return <CategoryIcon size={p.s ?? 22}/>;
  return <svg width={p.s ?? 22} height={p.s ?? 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.sw ?? (p.n === "radar" ? 1.75 : 1.9)} strokeLinecap="round" strokeLinejoin="round" style={p.style} aria-hidden="true"><path d={IC[p.n] || ""} /></svg>;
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
export function PhotoButton(p: { accept?: string; onPick: (f: File) => void; disabled?: boolean; label?: string; className?: string; children?: React.ReactNode; style?: React.CSSProperties }) {
  const r = useRef<HTMLInputElement>(null);
  return <><button type="button" className={p.className || "iconbtn"} style={p.style} aria-label={p.label || "Добавить фото"} disabled={p.disabled} onClick={() => r.current?.click()}>{p.children || <Icon n="camera" s={21} />}</button><input ref={r} type="file" accept={p.accept ?? "image/*"} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) p.onPick(f); }} /></>;
}
let sheetCount = 0;
let releasePage: () => void;

const panels:HTMLElement[]=[];
function syncSheets(){
  panels.forEach((panel,index)=>{
    const behind=index<panels.length-1;
    panel.classList.toggle("sheet-behind",behind);
    panel.inert=behind;
    const scrim=panel.previousElementSibling;
    if(!panel.matches(".task-sheet,.drawer") && scrim instanceof HTMLElement && scrim.matches(".scrim")){
      scrim.style.zIndex=String(60+index*2);
      panel.style.zIndex=String(61+index*2);
    }
  });
}
export function useSheetLock(open: boolean, dismiss?:()=>void) {
  const close=useRef(dismiss);
  close.current=dismiss;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    panels.push(panel);
    syncSheets();
    if (++sheetCount === 1) {
      const y = window.scrollY;
      const body = document.body.style;
      const root = document.documentElement.style;
      const {position, top, left, right, width, overflow} = body;
      const rootOverflow = root.overflow;
      Object.assign(body, {position:"fixed", top:-y+"px", left:"0", right:"0", width:"100%", overflow:"hidden"});
      root.overflow = "hidden";
      releasePage = () => {
        Object.assign(body, {position, top, left, right, width, overflow});
        root.overflow = rootOverflow;
        window.scrollTo({left:0, top:y, behavior:"instant"});
      };
    }

    const previous=document.activeElement;
    const manageFocus=!!close.current;
    if(manageFocus && !panel.contains(previous))panel.focus({preventScroll:true});
    function keys(e:KeyboardEvent){
      if (!panel || panels.at(-1)!==panel || e.defaultPrevented || e.isComposing ||
          document.querySelector("dialog:modal,.photoview")) return;
      if(e.key==="Escape" && close.current){
        e.preventDefault();
        close.current();
        return;
      }
      if(e.key!=="Tab")return;
      const nodes=Array.from(panel.querySelectorAll<HTMLElement>(
        'a[href],button,input,textarea,select,summary,[tabindex],[contenteditable="true"]'
      )).filter(el=>el.tabIndex>=0 && !el.matches(":disabled") && !el.closest("[inert],[aria-hidden=true]") &&
        el.getClientRects().length && getComputedStyle(el).visibility!=="hidden");
      const index=nodes.indexOf(document.activeElement as HTMLElement);
      if(index===-1 || index===(e.shiftKey?0:nodes.length-1)){
        e.preventDefault();
        (nodes[e.shiftKey?nodes.length-1:0]||panel).focus();
      }
    }
    window.addEventListener("keydown",keys);
    let x = 0, y = 0;
    const start = (e: TouchEvent) => {
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      const finger = e.touches[0];
      const dx = finger.clientX - x, dy = finger.clientY - y;
      x = finger.clientX;
      y = finger.clientY;
      if (Math.abs(dx) >= Math.abs(dy)) return;
      // Allow vertical scrolling in the panel or a nested scrollable control.
      for (let el: Element | null = e.target as Element; el; el = el.parentElement) {
        const max = el.scrollHeight - el.clientHeight;
        if (max > 0 && /auto|scroll/.test(getComputedStyle(el).overflowY)
          && (dy > 0 ? el.scrollTop > 0 : el.scrollTop < max - 0.5)) return;
        if (el === panel) break;
      }
      e.preventDefault();
    };
    panel.addEventListener("touchstart", start, {passive:true});
    panel.addEventListener("touchmove", move, {passive:false});
    return () => {
      window.removeEventListener("keydown",keys);
      panel.removeEventListener("touchstart", start);
      panel.removeEventListener("touchmove", move);
      panels.splice(panels.indexOf(panel),1);
      panel.classList.remove("sheet-behind");
      panel.inert=false;
      syncSheets();
      if (--sheetCount === 0) releasePage();
      if(manageFocus && previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, [open]);
  return ref;
}

export function Sheet(p: { open: boolean; onClose: () => void; children: React.ReactNode; label?: string }) {
  const [mounted, setMounted] = useState(p.open);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (p.open) { setMounted(true); const t = setTimeout(() => setOn(true), 20); return () => clearTimeout(t); } // таймер, а не кадры анимации: в фоновой вкладке кадры не идут, и шторка не открывалась
    else { setOn(false); const t = setTimeout(() => setMounted(false), 380); return () => clearTimeout(t); }
  }, [p.open]);
  useEffect(() => { if (!p.open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !document.querySelector("dialog:modal,.photoview") && panels.at(-1)===ref.current) p.onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [p.open,p.onClose]);
  const ref=useSheetLock(mounted);
  useEffect(()=>{
    const panel=ref.current;
    if(!on||!panel)return;
    const finance=document.querySelector<HTMLElement>(".finance");
    const prev=document.activeElement;
    if(finance)finance.inert=true;
    if(!panel.contains(prev))panel.focus({preventScroll:true});
    let height=panel.offsetHeight;
    const observer=new ResizeObserver(()=>{
      const next=panel.offsetHeight;
      if(Math.abs(height-next)>12&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
        panel.animate([{scale:"1 "+height/next},{scale:"1 1"}],{duration:340,easing:"cubic-bezier(.2,.94,.28,1.1)"});
        for(const child of panel.children)child.animate([{opacity:.28},{opacity:1}],220);
      }
      height=next;
    });
    observer.observe(panel);
    return ()=>{observer.disconnect();if(finance)finance.inert=false;if(prev instanceof HTMLElement)prev.focus({preventScroll:true})};
  },[on]);
  if (!mounted) return null;
  // в body: анимация .view оставляет transform-матрицу, из-за неё position:fixed считался от страницы, и шторка уезжала вниз за экран
  return createPortal(<>
    <div className={"scrim" + (on ? " on" : "")} onClick={p.onClose} />
    <div ref={ref} tabIndex={-1} className={"sheet" + (on ? " on" : "")} role="dialog" aria-modal="true" aria-label={p.label}><div className="grab" />{p.children}</div>
  </>, document.body);
}
let toastFn: (t: string) => void = () => {};
export function toast(t: string) { toastFn(t); }
export function Toaster() {
  const [t, setT] = useState(""); const [on, setOn] = useState(false); const tm = useRef<any>(0);
  useEffect(() => { toastFn = (x) => { setT(x); setOn(true); clearTimeout(tm.current); if(x!=="Выполняется…")tm.current = setTimeout(() => setOn(false), 2600); }; }, []);
  return createPortal(<div className={"toast" + (on ? " on" : "")} role="status" aria-live="polite">{t==="Выполняется…"&&<i/>}{t}</div>,document.body);
}
export function useWide() {
  const get = () => (typeof window !== "undefined" ? window.innerWidth : 390);
  const [w, setW] = useState(get());
  useEffect(() => { const f = () => setW(get()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return { w, wide: w >= 769, desk: w >= 1100 };
}
export function usePoll(fn: () => void, ms: number, deps: unknown[],live=false, reconnect=fn) {
  useReconnect(reconnect);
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
