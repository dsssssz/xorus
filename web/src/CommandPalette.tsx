import { toggleTheme, useTheme } from "./theme";
import React, { useEffect, useRef, useState } from "react";
import { call } from "./api";
import { CategoryIcon, Icon, rub } from "./ui";
import type { Deal } from "./offer";
import type { TaskHit } from "./taskSearch";
import "./command-palette.css";

export type SortKey = "new" | "price" | "cheap" | "fast";
export const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
export function openPalette() { window.dispatchEvent(new Event("xorus-cmd")); }

function SearchIcon() {
  return <Icon n="search" s={19} sw={2} style={{pointerEvents:"none"}}/>;
}

export function SearchButton({mobile=false}) {
  return <button className={mobile ? "iconbtn" : "nav-cmdk-btn"} aria-label="Поиск" onClick={openPalette}>
    <SearchIcon/>{!mobile && <>Поиск <kbd>{shortcut}</kbd></>}
  </button>;
}

type Props = {
  role?: string;
  cats: string[];
  stages: Record<string,string>;
  login: () => void;
  post: () => void;
  selectCategory: (cat:string) => void;
};
type Item = {
  group:string; label:string; run:()=>void; icon?:string; cat?:string;
  meta?:string; price?:number; search?:string;
};
type Chat = {id:number; other:string; title:string};
const navigate = (path:string) => () => { location.hash = path; };
const normalize = (s:string) => s.toLowerCase().replace(/ё/g,"е").replace(/(\d)\s+(?=\d)/g,"$1");

export function CommandPalette(p:Props) {
  const [open,setOpen] = useState(false);
  useEffect(() => {
    const blocked = () => document.querySelector("dialog[open]:not(.cmdk-dialog)");
    const show = () => { if (!blocked()) setOpen(true); };
    function key(e:KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || blocked()) return;
      if ((e.metaKey || e.ctrlKey) && (e.code==="KeyK" || e.key.toLowerCase()==="k")) {
        e.preventDefault();
        setOpen(v=>!v);
      } else if (e.key==="/" && !e.metaKey && !e.ctrlKey && !e.altKey &&
        !(e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]")) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown",key);
    window.addEventListener("xorus-cmd",show);
    return () => {
      window.removeEventListener("keydown",key);
      window.removeEventListener("xorus-cmd",show);
    };
  },[]);
  return open ? <PaletteDialog {...p} close={()=>setOpen(false)}/> : null;
}

function PaletteDialog(p:Props & {close:()=>void}) {
  const theme = useTheme();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState("");
  const [index,setIndex] = useState(0);
  const [tasks,setTasks] = useState<TaskHit[]>([]);
  const [cats,setCats] = useState(p.cats);
  const [deals,setDeals] = useState<Deal[]>([]);
  const [chats,setChats] = useState<Chat[]>([]);
  const [loading,setLoading] = useState(true);
  const [failed,setFailed] = useState(false);

  React.useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    input.current?.focus();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    const requests = [
      call(p.role ? "/tasks" : "/public/tasks").then(r=>{
        setTasks(r.tasks);
        setCats(r.cats || r.platform?.cats || p.cats);
      })
    ];
    if (p.role) requests.push(
      call("/deals").then(r=>setDeals(r.deals)),
      call("/chats").then(r=>setChats(r.chats))
    );
    Promise.allSettled(requests).then(results=>{
      setFailed(results.some(r=>r.status==="rejected"));
      setLoading(false);
    });
  },[]);

  const items:Item[]=[];
  function action(label:string,icon:string,run:()=>void) {
    items.push({group:"Быстрые действия",label,icon,run});
  }
  if (!p.role || p.role==="customer") action("Разместить задачу","plus",p.post);
  action("Открыть ленту","grid",navigate("/"));
  action(theme === "dark" ? "Включить светлую тему" : "Включить тему «Обсидиан»", theme === "dark" ? "sun" : "moon", toggleTheme);
  if (p.role) {
    action("Мои сделки","bag",navigate("/deals"));
    action("Чаты","chat",navigate("/chats"));
    action("Профиль","user",navigate("/profile"));
  } else action("Войти","user",p.login);
  for (const cat of cats) items.push({group:"Категории",label:cat,cat,run:()=>p.selectCategory(cat)});
  for (const t of tasks) items.push({group:"Задачи из ленты",label:t.title,cat:t.cat,meta:t.cat,
    search:t.desc,price:t.price,run:navigate("/task/"+t.id)});
  const group="Мои сделки и чаты";
  for (const d of deals) items.push({group,label:d.title,icon:"bag",meta:p.stages[d.stage] || "На проверке",
    price:d.amount,run:navigate("/deal/"+d.id)});
  for (const c of chats) items.push({group,label:c.other,icon:"chat",meta:c.title,run:navigate("/chats/"+c.id)});

  const q=normalize(query.trim());
  const results=items.filter(it=>!q || [it.label,it.meta,it.search,it.price].some(v=>normalize(String(v??"")).includes(q)));
  const active=results[index];
  useEffect(()=>{
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:"nearest"});
  },[index,query,results.length]);
  function change(value:string) { setQuery(value); setIndex(0); input.current?.focus(); }
  function choose(it:Item) { p.close(); it.run(); }

  return <dialog className="cmdk-dialog" ref={dialog} aria-label="Поиск и команды"
    onCancel={p.close} onClick={e=>{if(e.target===e.currentTarget)p.close();}}>
    <div className="cmdk-box">
      <div className="cmdk-head">
        <SearchIcon/>
        <input ref={input} role="combobox" aria-expanded="true" aria-controls="cmdk-list"
          aria-activedescendant={active ? "cmd-"+index : undefined} aria-label="Поиск и команды"
          placeholder="Поиск задач и команд" value={query} onChange={e=>change(e.target.value)}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing || !results.length)return;
            if(e.key==="ArrowDown" || e.key==="ArrowUp") {
              e.preventDefault();
              setIndex((index+(e.key==="ArrowDown"?1:-1)+results.length)%results.length);
            } else if(e.key==="Enter" && active) { e.preventDefault(); choose(active); }
          }}/>
        {query && <button aria-label="Очистить" onClick={()=>change("")}><Icon n="x" sw={2}/></button>}
        <button aria-label="Закрыть" onClick={p.close}><kbd>ESC</kbd></button>
      </div>
      <div id="cmdk-list" role="listbox">
        {results.map((it,i)=><React.Fragment key={i}>
          {it.group!==results[i-1]?.group && <div className="cmdk-group">{it.group}</div>}
          <button role="option" tabIndex={-1} id={"cmd-"+i} aria-selected={i===index}
            onMouseMove={()=>setIndex(i)} onClick={()=>choose(it)}>
            {it.cat ? <CategoryIcon name={it.cat}/> : <Icon n={it.icon!} sw={2} s={17}/>}
            <span>{it.label}{it.meta && <small>{it.meta}</small>}</span>
            {it.price!=null && <b>{rub(it.price)}</b>}
          </button>
        </React.Fragment>)}
        {loading ? <p>Загружаем…</p> : failed ? <p>Часть данных недоступна</p> : !active && <p>Ничего не найдено</p>}
      </div>
      <div className="cmdk-foot"><kbd><Icon n="arrow" s={12} sw={2} style={{transform:"rotate(-90deg)"}}/></kbd><kbd><Icon n="arrow" s={12} sw={2} style={{transform:"rotate(90deg)"}}/></kbd> навигация · <kbd><Icon n="enter" s={12} sw={2}/></kbd> открыть · <kbd>esc</kbd> закрыть</div>
    </div>
  </dialog>;
}
