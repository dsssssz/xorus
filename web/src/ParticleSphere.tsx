import {useEffect,useRef,type PointerEvent} from "react";

type Props={
  variant?:"full"|"mini";
  state:"idle"|"listening"|"analyzing"|"speaking"|"refused";
  size:number;
  audioLevel?:number;
  interactive?:boolean;
  className?:string;
};
const {sin,cos,PI}=Math;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));

export function ParticleSphere({variant="full",state,size,audioLevel=0,interactive=false,className}:Props){
  const canvas=useRef<HTMLCanvasElement>(null);
  const input=useRef({state,audioLevel});
  useEffect(()=>{input.current={state,audioLevel}},[state,audioLevel]);
  const gesture=useRef({id:-1,x:0,y:0,rotVelX:0,rotVelY:0});
  function move(e:PointerEvent<HTMLCanvasElement>,down=false){
    const g=gesture.current;
    if(!interactive||!e.isPrimary||(!down&&e.pointerId!==g.id))return;
    const rect=e.currentTarget.getBoundingClientRect();
    const x=(e.clientX-rect.left)*size/rect.width-size/2;
    const y=(e.clientY-rect.top)*size/rect.height-size/2;
    if(down){
      e.currentTarget.setPointerCapture(e.pointerId);
      g.id=e.pointerId;
    }else{
      g.rotVelX-=.0036*(y-g.y);
      g.rotVelY+=.0036*(x-g.x);
    }
    g.x=x;g.y=y;
  }
  function release(e:PointerEvent<HTMLCanvasElement>){
    if(gesture.current.id===e.pointerId)gesture.current.id=-1;
  }
  useEffect(()=>{
    const el=canvas.current!;
    const context=el.getContext("2d");
    if(!context)return;
    const ctx=context;
    const mini=variant==="mini",count=mini?186:520,R=size*(mini?.392:.348);
    const points=Array.from({length:count},(_,i)=>{
      const h=1-2*(i+.5)/count,a=i*PI*(3-Math.sqrt(5)),r=Math.sqrt(1-h*h);
      return {h,a,r,noise:sin(i*137.1),lx:r*cos(a),ly:h,lz:r*sin(a),x:0,y:0,z:0,dx:0,dy:0,dz:0,vx:0,vy:0,vz:0};
    });
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const g=gesture.current;
    let frame=0,last=0,t=0,rx=.3,ry=0,elapsed=0,previous=input.current.state,level=0;
    function draw(now:number){
      const dt=last?Math.min(2,(now-last)*.06):1;
      const pixels=Math.round(size*window.devicePixelRatio);
      if(el.width!==pixels||el.height!==pixels||!last){
        el.width=el.height=pixels;
        ctx.setTransform(pixels/size,0,0,pixels/size,pixels/2,pixels/2);
      }
      ctx.clearRect(-size/2,-size/2,size,size);
      const {state,audioLevel}=input.current;
      if(previous!==state){elapsed=0;previous=state}
      const step=reduced.matches?0:dt/60;
      t+=step;elapsed+=step;
      level+=(clamp(audioLevel)-level)*.25*dt;
      rx+=dt*g.rotVelX;
      ry+=dt*g.rotVelY;
      g.rotVelX*=.943**dt;g.rotVelY*=.943**dt;
      const phase=elapsed*.76%4,stage=Math.floor(phase);
      const blend=.5-.5*cos(PI*(phase-stage));
      const weight=(i:number)=>stage===i?1-blend:(stage+1)%4===i?blend:0;
      const tilt=state==="listening"?.32:state==="analyzing"?weight(3):1;
      const ax=rx+tilt*.3*sin(t*.4),ay=ry+(state==="listening"?.16*sin(t):state==="analyzing"?.38*sin(elapsed):t*.21);
      const sx=sin(ax),cx=cos(ax),sy=sin(ay),cy=cos(ay);
      const follow=last?1-.86**dt:1;
      for(const p of points){
        const {h,a,r,noise}=p;
        const wave=sin(a*4+t*2+h*6);
        const shell=state==="speaking"?.86+.034*sin(t*4)+.034*wave:
          1+.09*noise+.047*wave+.038*sin(t*1.6+a*3)+.024*sin(t*1.7);
        let tx=r*cos(a)*shell,ty=h*shell,tz=r*sin(a)*shell;
        if(state==="listening"){
          const radius=.83+.11*h+.055*noise+.043*wave+level*(.27+.11*sin(7*a-8*t));
          tx=radius*cos(a);ty=radius*sin(a)*.87;tz=h*.39+.18*wave;
        }else if(state==="analyzing"){
          const v=weight(0),arc=weight(1),ring=weight(2),ball=weight(3);
          const twist=h*5+t*2+noise*.45,angle=h*2.52+t*.8;
          const orbit=a+t*2,radius=.96+.09*noise;
          tx=tx*ball+v*(.65+.43*h)*cos(twist)+arc*radius*cos(angle)+ring*radius*cos(orbit);
          ty=ty*ball+v*h+arc*radius*sin(angle)+ring*(.54*sin(orbit)+.1*h);
          tz=tz*ball+v*sin(twist)*.7+arc*.32*sin(a)+ring*.77*sin(orbit);
        }
        p.lx+=(tx-p.lx)*follow;
        p.ly+=(ty-p.ly)*follow;
        p.lz+=(tz-p.lz)*follow;
        const scatter=state==="refused"?noise*.54*sin(elapsed*15)*Math.exp(-elapsed*4):0;
        const depth=p.lz*cy-p.lx*sy;
        p.x=R*(p.lx*cy+p.lz*sy+scatter);
        p.y=R*(p.ly*cx-depth*sx);
        p.z=R*(p.ly*sx+depth*cx);
        const perspective=1/(1-.14*(p.z+p.dz)/R);
        if(interactive&&g.id!==-1){
          const u=(p.x+p.dx)*perspective-g.x,w=(p.y+p.dy)*perspective-g.y;
          const distance=Math.hypot(u,w);
          const force=clamp(1-distance/(R*.78))*dt*5.5;
          p.vx+=force*u/(distance||1);p.vy+=force*w/(distance||1);p.vz+=force*noise*1.3;
        }
        const drag=.86**dt;
        p.vx=(p.vx-p.dx*.042*dt)*drag;
        p.vy=(p.vy-p.dy*.042*dt)*drag;
        p.vz=(p.vz-p.dz*.042*dt)*drag;
        p.dx+=p.vx*dt;p.dy+=p.vy*dt;p.dz+=p.vz*dt;
      }
      points.sort((a,b)=>a.z+a.dz-b.z-b.dz);
      for(const p of points){
        const z=(p.z+p.dz)/R,d=clamp(.5+.5*z),scale=1/(1-.14*z);
        ctx.fillStyle=d>.78?"#111215":d>.51?"#2A2D34":d>.26?"#7A828E":"#B4BBC6";
        ctx.globalAlpha=mini?.72+.28*d:.28+.66*d;
        ctx.beginPath();
        ctx.arc((p.x+p.dx)*scale,(p.y+p.dy)*scale,(mini?.78+.65*d:.98+1.5*d)+.09*p.noise,0,2*PI);
        ctx.fill();
      }
      last=now;frame=requestAnimationFrame(draw);
    }
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[size,variant,interactive]);
  return <canvas ref={canvas} className={className} aria-hidden="true" data-sphere-state={state}
    style={{width:size,height:size,touchAction:interactive?"none":"auto"}}
    onPointerDown={e=>move(e,true)} onPointerMove={e=>move(e)} onPointerUp={release} onPointerCancel={release}/>;
}
