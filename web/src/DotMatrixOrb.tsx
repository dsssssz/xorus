import React from "react";

type State="idle"|"analyzing"|"insight"|"refused";
const grid=Array.from({length:49},(_,i)=>[i%7-3,Math.floor(i/7)-3])
  .filter(([x,y])=>x*x+y*y<=10);

export function DotMatrixOrb({state,size}:{state:State;size:number}){
  return <svg className={"dot-orb "+state} width={size} height={size} viewBox="-20 -20 40 40" aria-hidden="true">
    <g>{grid.map(([x,y],i)=>{
      const angle=Math.atan2(y,x);
      const distance=Math.hypot(x,y);
      const radius=distance>2.5?16:distance>1.5?11:distance?6:0;
      const orbit=state==="analyzing";
      const dx=orbit?radius*Math.cos(angle):state==="insight"?(x-y)*3.65:x*5;
      const dy=orbit?radius*Math.sin(angle):state==="insight"?(x+y)*3.65:y*(state==="refused"?1.5:5);
      const alpha=orbit?.6+.39*Math.cos(angle):state==="insight"?Math.abs(x+y)<=1?1:.48:1-distance*.17;
      return <circle key={i} style={{transform:`translate(${dx}px,${dy}px) scale(${.55+alpha*.55})`,opacity:alpha}} r="2.15"/>;
    })}</g>
  </svg>;
}
