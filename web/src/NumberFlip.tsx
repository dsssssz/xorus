import React from "react";

export function NumberFlip<T extends number|string>({value,format}:{value:T;format?:(v:T)=>string}){
  const label=format?format(value):String(value);
  return <span className="number-flip" aria-label={label}>{Array.from(label,(c,i)=>
    <span key={label.length-i} aria-hidden>{/\d/.test(c)?
      <span className="digit-drum" style={{transform:"translateY(-"+Number(c)*10+"%)"}}>{"0\n1\n2\n3\n4\n5\n6\n7\n8\n9"}</span>:c}</span>)}</span>;
}
