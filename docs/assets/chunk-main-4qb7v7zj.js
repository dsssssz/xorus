import{e}from"./main-kytydwv8.js";function z({value:r,format:s}){let n=s?s(r):String(r);return e("span",{className:"number-flip","aria-label":n,children:Array.from(n,(a,t)=>e("span",{"aria-hidden":!0,children:/\d/.test(a)?e("span",{className:"digit-drum",style:{transform:"translateY(-"+Number(a)*10+"%)"},children:`0
1
2
3
4
5
6
7
8
9`}):a},n.length-t))})}
export{z};
