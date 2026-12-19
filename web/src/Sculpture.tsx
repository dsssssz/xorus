import React, { useEffect, useRef } from "react";
import { XEmblem, X_OUTLINES } from "./ui";

// Build rounded rims around the three outlines of the XORUS mark.
function geometry() {
  const vertices:number[] = [];
  for (const [part,outline] of X_OUTLINES.entries()) {
    // Leave a little clearance for the thickness of the two short strokes.
    const offset = [0,-.045,.045][part];
    const points = outline.map(([x,y]) => [(x-488)/431+offset, (491.5-y)/431-offset]);
    const edges = points.map(([x,y],i) => {
      const [u,v] = points[(i+1)%points.length];
      return Math.atan2(v-y,u-x)-Math.PI/2;
    });
    const ring = (angle:number, side:number) => {
      const rows:number[][]=[];
      points.forEach(([x,y],i) => {
        const a=edges[(i+edges.length-1)%edges.length];
        const turn=(edges[i]-a+Math.PI*2)%(Math.PI*2);
        const mid=a+turn/2, d=.058/Math.cos(turn/2);
        for(let j=0;j<=10;j++){
          const nx=Math.cos(a+turn*j/10),ny=Math.sin(a+turn*j/10);
          const radius=.013+.045*Math.cos(angle);
          rows.push([x-d*Math.cos(mid)+radius*nx,y-d*Math.sin(mid)+radius*ny,
            side*(.132+.045*Math.sin(angle)),nx*Math.cos(angle),ny*Math.cos(angle),side*Math.sin(angle)]);
        }
      });
      return rows;
    };
    let prev:number[][]=[];
    for(const side of [-1,1]){
      for(let k=0;k<=12;k++){
        const next=ring((side<0 ? 12-k : k)*Math.PI/24,side);
        next.forEach((v,i)=>{
          const j=(i+1)%next.length;
          if(prev.length) vertices.push(...prev[i],...prev[j],...v,...prev[j],...next[j],...v);
          if((side<0 && k===0)||(side>0 && k===12)) vertices.push(...next[0],...v,...next[j]);
        });
        prev=next;
      }
    }
  }
  return new Float32Array(vertices);
}

const vertex = `
attribute vec3 pos, normal;
uniform vec3 angle;
varying vec3 n, p;
void main(){
  vec3 c=cos(angle),s=sin(angle);
  mat3 rot=mat3(c.z,s.z,0., -s.z,c.z,0., 0.,0.,1.)*
           mat3(c.y,0.,-s.y, 0.,1.,0., s.y,0.,c.y)*
           mat3(1.,0.,0., 0.,c.x,s.x, 0.,-s.x,c.x);
  p=rot*pos;
  n=rot*normalize(normal+vec3(pos.xy*.09,0.));
  gl_Position=vec4(p.xy*vec2(.72,.88),-p.z*.5,1.-p.z*.16);
}`;
const fragment = `
precision highp float;
uniform float sweep;
varying vec3 n,p;
float band(float x, float center,float w) {
  float v=(x-center)/w;
  return exp(-v*v);
}
void main(){
  vec3 N=normalize(n), V=normalize(vec3(-p.xy,5.-p.z));
  vec3 R=reflect(-V,N);
  // Long studio lights, a narrow rim and a gradual falloff below the horizon.
  float t=R.y+.48*R.x+.18*p.x-.24*p.y;
  float l=.055+.68*smoothstep(-.26,.57,t)+.3*band(t,.47,.23)
    +.74*band(t,-.31,.18)+.18*band(t,-.53,.1)+.26*band(t,-.97,.14);
  float bevel=1.-abs(N.z);
  l+=(.55+.12*bevel)*band(t,.08,.039)+.52*band(R.x+.24*R.y,.81,.1);
  l*=.74+.26*smoothstep(-.8,.3,p.y);
  float grazing=1.-abs(dot(N,V));
  l+=bevel*(.12*l-.10)+.43*grazing*grazing*grazing;
  // The travelling softbox reflects off the bevels as well as the front face.
  float strip = p.x-.38*p.y+.11*R.x-sweep;
  l+=(.27*band(strip,0.,.092)+.14*band(strip,0.,.31))*(1.-.49*bevel);
  gl_FragColor=vec4(vec3(.985,.993,1.)*l,1.);
}`;

export function renderMark(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext("webgl",{alpha:true,antialias:true,depth:true});
  if(!gl) return;
  const program=gl.createProgram();
  if(!program) return;
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type);
    if(!shader) return;
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) { gl.deleteProgram(program); return; }
  gl.useProgram(program);
  const buffer=gl.createBuffer(), mesh=geometry();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
  for(const [i,name] of ["pos","normal"].entries()) {
    const attr=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr,3,gl.FLOAT,false,24,i*12);
  }
  gl.enable(gl.DEPTH_TEST);
  const angle=gl.getUniformLocation(program,"angle");
  const sweep=gl.getUniformLocation(program,"sweep");
  return {
    draw(x:number,y:number,z:number,light=-2){
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(angle,x,y,z);
      gl.uniform1f(sweep,light);
      gl.drawArrays(gl.TRIANGLES,0,mesh.length/6);
    },
    dispose(){ gl.deleteBuffer(buffer);gl.deleteProgram(program); }
  };
}

// Project a dot field around the mark. Redraw only while the pointer is moving.
function dotField(canvas:HTMLCanvasElement) {
  const ctx=canvas.getContext("2d");
  if(!ctx) return;
  const w=canvas.width/2,h=canvas.height/2;
  ctx.scale(2,2);
  return (mx:number,my:number,weight:number)=>{
    ctx.clearRect(0,0,w,h);
    ctx.beginPath();
    for(let i=-16;i<=16;i++) for(let j=-9;j<=9;j++){
      const x=i*15,y=j*15;
      const bend=.34*Math.exp(-(x*x+y*y)/19000);
      const dx=x-mx,dy=y-my;
      const push=weight*.32*Math.exp(-(dx*dx+dy*dy)/4500);
      const u=w/2+x*(1+bend)+dx*push,v=h/2+y*(1+bend)+dy*push;
      const r=1.05+push;
      ctx.moveTo(u+r,v);
      ctx.arc(u,v,r,0,Math.PI*2);
    }
    ctx.fill();
  };
}

// Take one frame from the live renderer and fly it to the X in the sticky wordmark.
// The small canvas is anchored to the wordmark, so resizing won't move it off target.
function dockMark(source:HTMLCanvasElement, reduced:MediaQueryList, capture:()=>boolean, refresh:()=>void){
  const logo=document.querySelector<HTMLElement>(".topnav .wm");
  const target=logo?.querySelector("svg");
  const home=source.parentElement!;
  const tile=document.createElement("canvas");
  const ctx=tile.getContext("2d");
  if(!logo || !target || !ctx) return;
  tile.className="header-mark";
  tile.setAttribute("aria-hidden","true");
  // Use a smaller, prefiltered image when the mark is resting in the header.
  const snapshot=document.createElement("canvas");
  snapshot.width=source.width;
  snapshot.height=source.height;
  const buffer=snapshot.getContext("2d");
  if(!buffer) return;
  function size(compact:boolean){
    tile.width=compact ? 68 : 360;
    tile.height=compact ? 56 : 295;
    ctx!.imageSmoothingQuality="high";
    ctx!.drawImage(snapshot,0,0,tile.width,tile.height);
  }
  tile.hidden=true;
  logo.appendChild(tile);
  let progress=0, destination=0, frame=0, last=0;
  const smooth=(x:number)=>x*x*(3-2*x);
  function paint(now:number){
    const dt=Math.max(0,Math.min(50,now-last));
    last=now;
    progress=Math.max(0,Math.min(1,progress+(destination ? 1 : -1)*dt/560));
    const a=source.getBoundingClientRect(), b=target!.getBoundingClientRect();
    const amt=1-progress;
    // Rise above the content and shrink first, then travel along the edge of the header.
    const across=smooth(Math.min(1,amt*1.48));
    const rise=smooth(Math.max(0,(amt-.48)/.52));
    const x=(a.left+a.width/2-b.left-b.width/2)*across;
    const edge=40*Math.min(1,across*7);
    const y=(Math.max(b.bottom+8,a.top+a.height/2)-b.top-b.height/2)*rise+edge*(1-rise);
    const scale=1+(a.width/34-1)*rise;
    tile.style.transform="translate("+x+"px,"+y+"px) scale("+scale+")";
    target!.style.opacity=String(Math.min(1,amt*8));
    frame=progress!==destination ? requestAnimationFrame(paint) : 0;
    if(progress===0 && !destination) reset();
    if(progress===1 && destination) size(true);
  }
  function reset(){
    cancelAnimationFrame(frame);
    frame=progress=destination=0;
    target!.style.removeProperty("opacity");
    tile.hidden=true;
    home.classList.remove("in-header");
    refresh();
  }
  function update(immediate=false){
    if(reduced.matches || source.hidden){
      if(!tile.hidden) reset();
      return;
    }
    const next=window.scrollY>(destination ? 48 : 100) ? 1 : 0;
    if(next===destination) return;
    if(tile.hidden){
      if(!capture()) return;
      buffer!.clearRect(0,0,snapshot.width,snapshot.height);
      buffer!.drawImage(source,0,0);
      home.classList.add("in-header");
      tile.hidden=false;
      refresh();
    }
    size(false);
    destination=next;
    if(immediate) progress=destination;
    if(!frame){
      last=performance.now();
      paint(last);
    }
  }
  const scroll=()=>update();
  const sync=()=>update(true);
  window.addEventListener("scroll",scroll,{passive:true});
  reduced.addEventListener("change",sync);
  source.addEventListener("webglcontextlost",sync);
  source.addEventListener("webglcontextrestored",sync);
  sync();
  return ()=>{
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll",scroll);
    reduced.removeEventListener("change",sync);
    source.removeEventListener("webglcontextlost",sync);
    source.removeEventListener("webglcontextrestored",sync);
    target.style.removeProperty("opacity");
    home.classList.remove("in-header");
    tile.remove();
  };
}

export function Sculpture(){
  const ref=useRef<HTMLCanvasElement>(null);
  const field=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current!;
    const hero=canvas.closest("section")!;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const dots=dotField(field.current!);
    dots?.(0,0,0);
    let mx=0,my=0,px=0,py=0,strength=0,target=0;
    let model=renderMark(canvas);
    if(!model) return;
    let visible=false,frame=0,last=0,elapsed=0,x=0,y=0,tx=0,ty=0;
    function drawFrame(){
      const sweep=Math.min(2,(elapsed%9-1.6)*2.1);
      model?.draw(-.28+.07*Math.sin(elapsed*.67)+y,-.46+.16*Math.sin(elapsed*.87)+x,.12+.04*Math.sin(elapsed*.57),sweep);
    }
    function tick(now:number){
      if(now-last>=32){
        const dt=Math.min(60,now-last);
        last=now;
        elapsed+=dt*.001;
        x+=(tx-x)*.12; y+=(ty-y)*.12;
        if(Math.abs(strength-target)>.005 || Math.hypot(mx-px,my-py)>.2){
          px+=(mx-px)*.21; py+=(my-py)*.21;
          strength+=(target-strength)*.18;
          dots?.(px,py,strength);
        }
        drawFrame();
      }
      frame=requestAnimationFrame(tick);
    }
    function sync(){
      cancelAnimationFrame(frame);
      canvas.hidden=!model;
      if(!model || canvas.parentElement?.classList.contains("in-header")) return;
      if(reduced.matches){
        tx=ty=x=y=target=strength=0;
        dots?.(0,0,0);
      }
      if(reduced.matches) model.draw(-.28,-.46,.12);
      else drawFrame();
      if(visible && !document.hidden && !reduced.matches) frame=requestAnimationFrame(tick);
    }
    function move(e:PointerEvent){
      if(reduced.matches || e.pointerType!=="mouse") return;
      const grid=field.current!.getBoundingClientRect();
      mx=((e.clientX-grid.left)/grid.width-.5)*480;
      my=((e.clientY-grid.top)/grid.height-.5)*270;
      target=Math.abs(mx)<260 && Math.abs(my)<150 ? 1 : 0;
      const rect=canvas.getBoundingClientRect();
      tx=Math.max(-.24,Math.min(.34,(e.clientX-rect.left-rect.width/2)*.002));
      ty=(e.clientY-rect.top-rect.height/2)*.0015;
    }
    function leave(){tx=ty=target=0;}
    function lost(e:Event){e.preventDefault();model=undefined;sync();}
    function restored(){model=renderMark(canvas);sync();}
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
    observer.observe(canvas);
    hero.addEventListener("pointermove",move);
    hero.addEventListener("pointerleave",leave);
    canvas.addEventListener("webglcontextlost",lost);
    canvas.addEventListener("webglcontextrestored",restored);
    document.addEventListener("visibilitychange",sync);
    reduced.addEventListener("change",sync);
    sync();
    const releaseDock=dockMark(canvas,reduced,()=>{drawFrame();return !!model;},sync);
    return ()=>{
      releaseDock?.();
      observer.disconnect();
      hero.removeEventListener("pointermove",move);
      hero.removeEventListener("pointerleave",leave);
      canvas.removeEventListener("webglcontextlost",lost);
      canvas.removeEventListener("webglcontextrestored",restored);
      document.removeEventListener("visibilitychange",sync);
      reduced.removeEventListener("change",sync);
      cancelAnimationFrame(frame);
      model?.dispose();
    };
  },[]);
  return <div aria-hidden="true" className="sculpture">
    <canvas className="dot-field" width={960} height={540} ref={field}/>
    <canvas hidden width={720} height={590} ref={ref}/>
    <XEmblem h={144}/>
  </div>;
}
