import React,{useEffect,useRef,useState} from "react";
import {CategoryIcon,Icon} from "./ui";

type Props={names:string[];counts:Record<string,number>;total:number;active:string;choose:(name:string)=>void;services:boolean};
const storageKey="xorus-compact-categories";

function CategoryList({names,counts,total,active,choose,services}:Props){
  const values=["",...names];
  const index=Math.max(0,values.indexOf(active));
  return <div className="category-list">
    <i className="selection" aria-hidden="true" style={{transform:"translateY("+index*100+"%)"}}/>
    {values.map(name=>{
      const label=name||(services?"Все услуги":"Все задачи");
      return <button key={name} type="button" aria-pressed={name===active} aria-label={label} onClick={()=>choose(name)}>
        <CategoryIcon name={name} size={21}/><span className="cat-name">{label}</span>
        <span className="cat-number">{name?counts[name]||0:total}</span>
        <span className="cat-tip" aria-hidden="true">{label}</span>
      </button>;
    })}
  </div>;
}

export function Categories(props:Props & {filters:React.ReactNode}){
  const [mini,change]=useState(()=>{try{return localStorage.getItem(storageKey)==="1";}catch{return false;}});
  function toggle(){
    try{localStorage.setItem(storageKey,mini?"0":"1");}catch{}
    change(!mini);
  }
  return <aside className={"feed-sidebar"+(mini?" mini":"")}>
    <nav className="categories" aria-label="Категории">
      <div className="cat-heading">
        <span>Категории</span>
        <button aria-expanded={!mini} aria-label={mini?"Раскрыть категории":"Свернуть категории"} onClick={toggle}>
          <Icon n="chev" s={18}/>
        </button>
      </div>
      <CategoryList {...props}/>
    </nav>
    {props.filters}
  </aside>;
}

export function CategorySheet(props:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const close=()=>dialog.current?.close();
  useEffect(()=>{
    const node=dialog.current;
    return ()=>node?.close();
  },[]);
  return <>
    <button className="category-trigger" aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
      <CategoryIcon name={props.active} size={19}/><span>{props.active||"Категории"}</span><Icon n="chev" s={16}/>
    </button>
    <dialog className="category-sheet" ref={dialog} aria-label="Категории" onClick={e=>{if(e.target===dialog.current)close();}}>
      <section>
        <header>Категории<button aria-label="Закрыть" onClick={close}><Icon n="x"/></button></header>
        <CategoryList {...props} choose={c=>{props.choose(c);close();}}/>
      </section>
    </dialog>
  </>;
}
