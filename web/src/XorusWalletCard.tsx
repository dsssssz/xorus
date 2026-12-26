import { skinThreshold, type CardProgress } from "../../shared/card-tiers";
import React, { useEffect, useId, useRef, useState, useLayoutEffect } from "react";
import { CARD_SKINS, useCardSkin, type CardSkin } from "./cardSkins";
import { createPortal } from "react-dom";
import { Privacy, Digits } from "./Money";
import type { CardSkinId } from "../../shared/card-tiers";
import { Icon, rub, toast } from "./ui";

// Preload Centurion botanical artwork once so skin switching never flickers
if (typeof window !== "undefined" && typeof Image !== "undefined") {
  const img = new Image();
  img.decoding = "async";
  img.src = "./img/xorus-botanical.webp";
}

function AmexMetalSurfaceSvg({ id }: { id: string }) {
  return (
    <svg className="xcard-metal" viewBox="0 0 318 188" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id={id} width="137" height="13" patternUnits="userSpaceOnUse">
          <path stroke="white" strokeOpacity=".13" strokeWidth=".35"
            d="M0 .5H137 M17 2H91 M0 3.8H48 M75 3.8H137 M6 6H130 M49 7.5H126 M0 10H137 M26 12H65" />
          <path stroke="black" strokeOpacity=".14" strokeWidth=".45"
            d="M3 1H87 M0 2.8H137 M45 5H120 M0 6.7H71 M0 9H137 M8 11H110 M96 12.5H137" />
        </pattern>
        <linearGradient id={id + "light"} x2="95%" y2="62%">
          <stop stopOpacity=".13" />
          <stop offset=".18" stopColor="white" stopOpacity="0" />
          <stop offset=".39" stopColor="white" stopOpacity=".15" />
          <stop offset=".62" stopColor="white" stopOpacity="0" />
          <stop offset=".83" stopOpacity=".07" />
          <stop offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="318" height="188" fill={`url(#${id}light)`} />
      <rect width="318" height="188" fill={`url(#${id})`} />
    </svg>
  );
}

function GuillocheFrame({ id, skin, back }: { id: string; skin: CardSkin; back?: boolean }) {
  return (
    <svg className="xcard-frame" viewBox="0 0 318 188" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <defs>
        <pattern id={id} width="12" height="6" patternUnits="userSpaceOnUse" strokeWidth=".48">
          <path d="M0 3Q3 -1.6 6 3T12 3 M0 3Q3 7.6 6 3T12 3" stroke={skin.frameStroke} />
          <path d="M0 1Q3 1 3 3T6 5T9 3T12 1 M0 5Q3 5 3 3T6 1T9 3T12 5" stroke={skin.vignetteCorner} opacity=".68" />
        </pattern>
        <g id={id + "scroll"} stroke={skin.frameStroke} strokeWidth=".64">
          <path d="M27 9C19 9 14 12 14 17C14 22 21 21 20 17C19 15 16 16 17 18
                   M9 27C9 19 12 14 17 14C22 14 21 21 17 20C15 19 16 16 18 17" />
          <path d="M10 19Q10 10 19 10 M12 24Q15 23 19 24Q25 25 24 19Q23 15 24 12" />
          <circle cx="21.5" cy="21.5" r="1" />
        </g>
      </defs>
      <g opacity={skin.frameOpacity}>
        <rect x="6" y="6" width="306" height="176" rx="14" stroke={skin.frameStroke} strokeWidth=".85" />
        <rect x="12" y="12" width="294" height="164" rx="10" stroke={skin.frameStroke} strokeWidth=".56" />
        <g fill={`url(#${id})`}>
          <rect transform="translate(27 6)" width="264" height="6" />
          <rect transform="translate(27 176)" width="264" height="6" />
          <rect transform="translate(12 28) rotate(90)" width="132" height="6" />
          <rect transform="translate(312 28) rotate(90)" width="132" height="6" />
        </g>
        <use href={`#${id}scroll`} />
        <use href={`#${id}scroll`} transform="translate(318 0) scale(-1 1)" />
        <use href={`#${id}scroll`} transform="translate(0 188) scale(1 -1)" />
        <use href={`#${id}scroll`} transform="translate(318 188) scale(-1 -1)" />
      </g>
      {!back && (
        <g fill={skin.subColor} fontSize="4.6" fontWeight="700" letterSpacing="1.1">
          <text x="29" y="22">METAL EDITION</text>
          <text x="289" y="22" textAnchor="end">{skin.id === "rose" ? "ROSE GOLD" : skin.id.toUpperCase()}</text>
        </g>
      )}
    </svg>
  );
}

function MetalChip({ id, skin }: { id: string; skin: CardSkin }) {
  const seams = "M19 1V29 M1 10H11Q14 10 14 7V1 M24 1V7Q24 10 27 10H37 M1 20H11Q14 20 14 23V29 M24 29V23Q24 20 27 20H37";
  return (
    <svg className="xcard-emv" viewBox="0 0 38 30" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="92%" y2="52%">
          <stop stopColor={skin.chipGrad[1]} />
          <stop offset=".32" stopColor={skin.chipGrad[0]} />
          <stop offset=".7" stopColor={skin.chipGrad[1]} />
          <stop offset="1" stopColor={skin.chipGrad[2]} />
        </linearGradient>
        <pattern id={id + "grain"} width="38" height="1.5" patternUnits="userSpaceOnUse">
          <path d="M0 .5H38" stroke="#fff" strokeWidth=".45" opacity=".22" />
        </pattern>
      </defs>
      <rect width="38" height="30" rx="6" fill="#141417" />
      <rect x="1" y="1" width="36" height="28" rx="5" fill={`url(#${id})`} stroke={skin.chipStroke} strokeWidth=".5" />
      <rect x="1" y="1" width="36" height="28" rx="5" fill={`url(#${id}grain)`} />
      <path d={seams} stroke="white" opacity=".5" transform="translate(.45 .45)" />
      <path d={seams} stroke={skin.chipLine} strokeWidth=".85" />
    </svg>
  );
}

function CardFrameSvg({ id, skin, back }: { id: string; skin: CardSkin; back?: boolean }) {
  return <GuillocheFrame id={id} skin={skin} back={back} />;
}

function skinCssVars(skin: CardSkin): React.CSSProperties {
  return {
    "--xc-bg": skin.frontBg,
    "--xc-back-bg": skin.backBg,
    "--xc-border": skin.border,
    "--xc-shadow": skin.shadow,
    "--xc-brand-0": skin.brandGrad[0],
    "--xc-brand-1": skin.brandGrad[1],
    "--xc-brand-2": skin.brandGrad[2],
    "--xc-brand-shadow": skin.brandShadow,
    "--xc-val": skin.valColor,
    "--xc-sub": skin.subColor,
    "--xc-text-shadow": skin.textShadow,
    "--xc-since-bg": skin.sinceNumBg,
    "--xc-since-color": skin.sinceNumColor,
    "--xc-mag-bg": skin.magstripeBg,
    "--xc-mag-border": skin.magstripeBorder,
    "--xc-sig-bg": skin.sigBg,
    "--xc-sig-border": skin.sigBorder,
    "--xc-sig-text": skin.sigText,
    "--xc-guar-bg": skin.guarBg,
    "--xc-guar-border": skin.guarBorder,
    "--xc-guar-strong": skin.guarStrong,
    "--xc-guar-sub": skin.guarSub,
    "--xc-serial": skin.serialColor,
    "--xc-btn-bg": skin.btnBg,
    "--xc-btn-border": skin.btnBorder,
    "--xc-btn-text": skin.btnText,
    "--xc-btn-hover-bg": skin.btnHoverBg,
    "--xc-btn-hover-border": skin.btnHoverBorder,
    "--xc-btn-hover-text": skin.btnHoverText,
    "--xc-sheen-hi": skin.sheenHighlight,
    "--xc-sheen-glow": skin.sheenGlow,
  } as React.CSSProperties;
}

export type CardStat = { strong: string; label: string };

export type XorusCardVisualProps = {
  skin: CardSkin;
  variant: "hero" | "wallet";
  primaryValue: React.ReactNode;
  isLongValue?: boolean;
  secondaryLine: string;
  ribbonTop: string;
  ribbonBottom: string;
  backStats?: [CardStat, CardStat, CardStat];
  progress?: CardProgress;
  serial?: string;
  backAction?: { label: React.ReactNode; onClick: () => void };
  showFilament?: boolean;
  badge?: string;
  valKey?: string | number;
};

export function XorusCardVisual({
  skin,
  variant,
  primaryValue,
  isLongValue,
  secondaryLine,
  ribbonTop,
  ribbonBottom,
  backStats,
  progress,
  serial,
  backAction,
  showFilament,
  badge,
  valKey,
}: XorusCardVisualProps) {
  const rawId = useId();
  const money = React.useContext(Privacy) ? () => "•••• ₽" : rub;
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const vars = skinCssVars(skin);

  return (
    <>
      {/* FRONT FACE */}
      <div
        className="xcard-face xcard-face-front"
        data-skin={skin.id}
        data-light={skin.isLight ? "true" : "false"}
        data-variant={variant}
        style={vars}
      >
        <div className="xcard-inner">
          {skin.hasBotanical && (
            <>
              <img
                className="xcard-botanical"
                src="./img/xorus-botanical.webp"
                loading="eager"
                decoding="async"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <div className="xcard-vignette" aria-hidden="true" />
            </>
          )}
          <AmexMetalSurfaceSvg id={uid + "metalFront"} />
          {badge&&<>
            <svg className="metal-lines" viewBox="0 0 318 188" fill="none" stroke="currentColor" aria-hidden>
              <path d="M118 -4L268 192M158 -4L290 192M194 -4L306 192"/>
              <path d="M102 192Q190 66 322 27" strokeDasharray="13 12"/>
              <circle cx="211" cy="72" r="11"/>
            </svg>
            <span className="metal-badge">{badge}</span>
          </>}
          {!badge&&<>
          {showFilament && <div className="vx5-filament" aria-hidden="true" />}
          <CardFrameSvg id={uid + "gf"} skin={skin} />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-sweep" aria-hidden="true" />

          {/* Top center monumental XORUS wordmark */}
          <div className="xcard-top">
            <span className="xcard-brand">XORUS</span>
          </div>


          {/* Left EMV chip */}
          <MetalChip id={uid + "chip"} skin={skin} />

          {/* Center engraved oval medallion with untouched XORUS "Styk" X */}
          <div className="xcard-medallion" aria-hidden="true">
            <svg className="xcard-medallion-svg" viewBox="0 0 80 98" fill="none">
              <defs>
                <linearGradient id={uid + "bezel"} x1="10" y1="6" x2="70" y2="92" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={skin.medBezel[0]} />
                  <stop offset="45%" stopColor={skin.medBezel[1]} />
                  {skin.id !== "centurion" && <stop offset="76%" stopColor={skin.medBezel[0]} />}
                  <stop offset="100%" stopColor={skin.medBezel[2]} />
                </linearGradient>
                <linearGradient id={uid + "xgrad"} x1="12" y1="18" x2="68" y2="80" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={skin.medXGrad[0]} />
                  <stop offset="48%" stopColor={skin.medXGrad[1]} />
                  {skin.id !== "centurion" && <stop offset="76%" stopColor={skin.medXGrad[0]} />}
                  <stop offset="100%" stopColor={skin.medXGrad[2]} />
                </linearGradient>
                <radialGradient id={uid + "medbg"} cx="50%" cy="38%" r="65%">
                  <stop offset="0%" stopColor={skin.medBg[0]} />
                  <stop offset="68%" stopColor={skin.medBg[1]} />
                  <stop offset="100%" stopColor={skin.medBg[2]} />
                </radialGradient>
                <radialGradient id={uid + "hmaskg"} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                  <stop offset="72%" stopColor="#FFFFFF" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </radialGradient>
                <pattern id={uid + "hatch"} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
                  <line x1="0" y1="0" x2="0" y2="4" stroke={skin.medHatch} strokeWidth="0.6" strokeOpacity={skin.isLight ? "0.26" : "0.34"} />
                </pattern>
                <clipPath id={uid + "oclip"}>
                  <ellipse cx="40" cy="49" rx="31.5" ry="40.5" />
                </clipPath>
                <mask id={uid + "hmask"}>
                  <rect width="80" height="98" fill={`url(#${uid}hmaskg)`} />
                </mask>
              </defs>
              <ellipse cx="40" cy="49" rx="37.5" ry="46.5" fill={`url(#${uid}medbg)`} stroke={`url(#${uid}bezel)`} strokeWidth="1.45" />
              <ellipse cx="40" cy="49" rx="34.2" ry="43.2" fill="none" stroke={skin.medRing} strokeOpacity="0.58" strokeWidth="0.85" strokeDasharray={skin.minimalFrame ? "none" : "1.8 1.6"} />
              <ellipse cx="40" cy="49" rx="31.5" ry="40.5" fill="none" stroke={skin.medRing} strokeOpacity="0.44" strokeWidth="0.65" />

              {!skin.minimalFrame && (
                <g clipPath={`url(#${uid}oclip)`} mask={`url(#${uid}hmask)`}>
                  <rect x="6" y="6" width="68" height="86" fill={`url(#${uid}hatch)`} opacity="0.65" />
                  <ellipse cx="40" cy="49" rx="26" ry="34" stroke={skin.medHatch} strokeOpacity="0.2" strokeWidth="0.55" />
                  <ellipse cx="40" cy="49" rx="20" ry="27" stroke={skin.medHatch} strokeOpacity="0.16" strokeWidth="0.5" />
                  <line x1="40" y1="8" x2="40" y2="90" stroke={skin.medHatch} strokeOpacity="0.15" strokeWidth="0.5" />
                  <line x1="9" y1="49" x2="71" y2="49" stroke={skin.medHatch} strokeOpacity="0.15" strokeWidth="0.5" />
                </g>
              )}

              {/* Relief undercut under untouched "Styk" X */}
              <g transform="translate(9.3 20.1) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill={skin.medUndercut} opacity="0.92" />
                <polygon points="57,179 265,179 427,340 322,444" fill={skin.medUndercut} opacity="0.92" />
                <polygon points="531,624 635,521 919,804 711,804" fill={skin.medUndercut} opacity="0.92" />
              </g>

              {/* Original untouched XORUS "Styk" X with minted metal relief */}
              <g transform="translate(9.3 18.0) scale(0.063)">
                <polygon points="57,804 265,804 890,179 682,179" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
                <polygon points="57,179 265,179 427,340 322,444" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
                <polygon points="531,624 635,521 919,804 711,804" fill={`url(#${uid}xgrad)`} stroke={skin.medXStroke} strokeWidth="9" strokeLinejoin="miter" />
              </g>
            </svg>
          </div>

          </>}
          {/* Bottom left: Balance / Budget + Holder */}
          <div key={valKey ?? "base"} className={"xcard-holder" + (valKey !== undefined ? " hero-pass-val-fade" : "")}>
            <strong className="xcard-val num" data-long={isLongValue ? "true" : "false"} aria-live="polite">
              {primaryValue}
            </strong>
            <span className="xcard-sub num">{secondaryLine}</span>
          </div>

          {/* Bottom right: Curved ribbon banner (or engraved metal plaque) */}
          <div className="xcard-since xcard-plaque" aria-hidden="true">
            <span className="xcard-plaque-label">{ribbonTop}</span>
            <span className="xcard-since-num">{ribbonBottom}</span>
          </div>
        </div>
      </div>

      {/* BACK FACE */}
      <div
        className="xcard-face xcard-face-back"
        data-skin={skin.id}
        data-light={skin.isLight ? "true" : "false"}
        data-variant={variant}
        style={vars}
      >
        <div className="xcard-inner">
          <AmexMetalSurfaceSvg id={uid + "metalBack"} />
          <CardFrameSvg id={uid + "gb"} skin={skin} back />
          <div className="xcard-sheen" aria-hidden="true" />
          <div className="xcard-sweep" aria-hidden="true" />
          <div className="xcard-magstripe" aria-hidden="true" />
          <div className="xcard-back-body">
            <div className="xcard-sig-row">
              <div className="xcard-sig-strip"><span>{progress ? progress.level==="Emerald"?"Уровень 2":"Уровень " + progress.level : "XORUS SAFE DEAL"}</span></div>
            </div>
            {progress ? <div className="xcard-level-next">
              {progress.next ? <>До {progress.next.level==="Emerald"?"следующего уровня":progress.next.level} осталось <b>{money(progress.next.remaining)}</b></> : "Максимальный уровень достигнут"}
            </div> : backStats && <div className="xcard-guarantees">
              {backStats.map((st, idx) => (
                <div key={idx}>
                  <strong>{st.strong}</strong>
                  <span>{st.label}</span>
                </div>
              ))}
            </div>}
            <div className="xcard-back-foot">
              <span className="xcard-serial">{serial}</span>
              {backAction && (
                <button
                  type="button"
                  className="xcard-plaque-btn vx5-best-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    backAction.onClick();
                  }}
                >
                  {backAction.label}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

type WalletCardProps = {
  balance?: number;
  held?: number;
  holderName: string;
  progress: CardProgress;
  action: React.ReactNode;
  children: React.ReactNode;
};

const styles:CardSkinId[]=["obsidian","platinum","gold","centurion"];
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
type OrientationApi=typeof DeviceOrientationEvent & {requestPermission?:()=>Promise<string>};
const orientation=typeof window==="undefined"?undefined:window.DeviceOrientationEvent as OrientationApi|undefined;
const privacyKey="xorus-private-money";

function useTilt(ref:React.RefObject<HTMLDivElement|null>){
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const media=matchMedia("(prefers-reduced-motion: reduce)");
    const limit=(v:number)=>Math.min(1,Math.max(-1,v));
    function move(x:number,y:number){
      if(!el)return;
      el.style.transform=media.matches?"":`perspective(900px) rotateY(${limit(x)*4}deg) rotateX(${-limit(y)*3}deg)`;
      el.style.setProperty("--light",media.matches?"0px":limit(x)*38+"px");
    }
    const reset=()=>move(0,0);
    const pointer=(e:PointerEvent)=>{
      if(e.pointerType!=="mouse")return;
      const r=el.getBoundingClientRect();
      move((e.clientX-r.left)*2/r.width-1,(e.clientY-r.top)*2/r.height-1);
    };
    let base:number|undefined;
    const gyro=(e:DeviceOrientationEvent)=>{
      if(e.gamma==null||e.beta==null)return;
      base??=e.beta;
      move(e.gamma/25,(e.beta-base)/25);
    };
    window.addEventListener("deviceorientation",gyro);
    media.addEventListener("change",reset);
    el.addEventListener("pointermove",pointer);
    el.addEventListener("pointerleave",reset);
    return ()=>{
      window.removeEventListener("deviceorientation",gyro);
      media.removeEventListener("change",reset);
      el.removeEventListener("pointermove",pointer);
      el.removeEventListener("pointerleave",reset);
    };
  },[ref]);
}

function Tilt({children}:{children:React.ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  useTilt(ref);
  return <div ref={ref} className="metal-tilt">{children}</div>;
}

export function XorusWalletCard({balance,held,holderName,progress,action,children}:WalletCardProps){
  const [active,save]=useCardSkin();
  const [preview,setPreview]=useState<CardSkinId>(active);
  const [open,setOpen]=useState(false);
  const [back,flip]=useState(false);
  const [picker,customize]=useState(false);
  const [asked,setAsked]=useState(false);
  const [saving,setSaving]=useState(false);
  const [hidden,hide]=useState(()=>{try{return localStorage.getItem(privacyKey)==="1"}catch{return false}});
  const pocket=useRef<HTMLDivElement>(null),stack=useRef<HTMLDivElement>(null),hero=useRef<HTMLDivElement>(null),sheet=useRef<HTMLDivElement>(null);
  const start=useRef({x:0,y:0});
  const closing=useRef(false);
  const money=hidden?()=>"•••• ₽":rub;
  const left=skinThreshold(preview)-progress.earned;
  const index=Math.max(0,styles.indexOf(preview));
  async function pick(id:CardSkinId){
    if(saving)return;
    flip(false);
    setPreview(id);
    if(id===active||skinThreshold(id)>progress.earned)return;
    setSaving(true);
    try{await save(id)}
    catch{setPreview(active);toast("Не удалось сохранить оформление")}
    finally{setSaving(false)}
  }
  function morph(reverse=false){
    const target=hero.current!,panel=sheet.current!;
    if(reverse)panel.parentElement!.scrollTop=0;
    const a=stack.current!.getBoundingClientRect(),b=target.getBoundingClientRect();
    // Clip in the hero’s local coordinates, before the uniform scale.
    const bottom=pocket.current!.getBoundingClientRect().bottom;
    const cut=Math.max(0,100*(a.bottom-bottom)/a.height);
    const options:KeyframeAnimationOptions={duration:reduced()?0:reverse?285:430,direction:reverse?"reverse":"normal",easing:reverse?"ease-in":"cubic-bezier(.2,.88,.25,1)" ,fill:"both"};
    const animations=[
      target.animate([
        {clipPath:`inset(0 0 ${cut}% 0)`,transform:`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width})`},
        {clipPath:"inset(-20% -100% 0 -100%)",transform:"none"}
      ],options),
      panel.parentElement!.parentElement!.animate([{opacity:0},{opacity:1}],options)
    ];
    return Promise.all(animations.map(a=>a.finished.catch(()=>{}))).then(()=>animations.forEach(a=>a.cancel()));
  }
  function close(){
    if(closing.current)return;
    closing.current=true;
    flip(false);
    setPreview(active);
    void morph(true).then(()=>setOpen(false));
  }
  useLayoutEffect(()=>{
    if(!open)return;
    closing.current=false;
    const root=document.getElementById("root")!;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    root.inert=true;
    sheet.current!.parentElement!.querySelector("button")!.focus({preventScroll:true});
    void morph();
    return ()=>{
      document.body.style.overflow=previous;
      root.inert=false;
      pocket.current?.focus({preventScroll:true});
    };
  },[open]);
  function card(id:CardSkinId,front=true,label=id){
    return <div className={"metal-face"+(!front?" turned":"")}>
      <XorusCardVisual variant="wallet" badge={CARD_SKINS[label].name} skin={CARD_SKINS[id]} primaryValue={<Digits value={balance==null?"—":money(balance)}/>}
        secondaryLine={holderName.toUpperCase().slice(0,18)} isLongValue={(balance??0)>=1000000}
        ribbonTop="В РЕЗЕРВЕ" ribbonBottom={held==null?"—":money(held)} progress={progress}/>
    </div>;
  }
  function resetDrag(){
    hero.current?.style.removeProperty("--drag");
    hero.current?.classList.remove("dragging");
  }
  function show(){setPreview(active);customize(false);setOpen(true)}
  return <Privacy.Provider value={hidden}>
    <div className="wallet-stack" role="button" ref={pocket} tabIndex={0} aria-label="Карта и финансы"
      onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();show()}}} onClick={show}>
      <div className="metal-under" aria-hidden>{card("platinum")}</div>
      <div className="wallet-card" ref={stack}>
        {card("obsidian",true,active)}
      </div>
    </div>
    {open&&createPortal(<div className="finance-mask" onClick={e=>{if(e.target===e.currentTarget)close()}}>
      <div className="finance" role="dialog" aria-modal="true" aria-label="Карта и финансы"
        onKeyDown={e=>{
          if(!(e.currentTarget.contains(e.target as Node)))return;
          if(e.key==="Escape"){e.stopPropagation();close()}
          if(e.key==="Tab"){
            const nodes=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled)")).filter(n=>n.offsetWidth);
            if(document.activeElement===nodes[e.shiftKey?0:nodes.length-1]){
              e.preventDefault();nodes[e.shiftKey?nodes.length-1:0]?.focus();
            }
          }
        }}
        onTouchStart={e=>{if(!e.currentTarget.contains(e.target as Node))return;start.current={x:e.touches[0].clientX,y:e.touches[0].clientY}}}
        onTouchMove={e=>{
          const el=hero.current;
          if(!el?.contains(e.target as Node)||e.touches.length!==1)return;
          const dx=e.touches[0].clientX-start.current.x,dy=e.touches[0].clientY-start.current.y;
          if(Math.abs(dx)<Math.abs(dy)*1.4||reduced())return;
          el.classList.add("dragging");
          el.style.setProperty("--drag",Math.max(-180,Math.min(180,dx*.8))+"px");
        }}
        onTouchCancel={resetDrag}
        onTouchEnd={e=>{
          resetDrag();
          if(!e.currentTarget.contains(e.target as Node))return;
          const {x,y}=start.current,dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;
          if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.4&&hero.current?.contains(e.target as Node))
            void pick(styles[(index+(dx<0?1:3))%4]);
        }}>
        <header>
          <button aria-label="Закрыть" onClick={close}><Icon n="x" s={21}/></button>
          <b>Карта XORUS</b>
          <button aria-label={hidden?"Показать суммы":"Скрыть суммы"} onClick={()=>{
            hide(!hidden);try{localStorage.setItem(privacyKey,hidden?"0":"1")}catch{}
          }}><svg width="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>{hidden&&<path d="M3 3L21 21"/>}</svg></button>
        </header>
        <div className="metal-hero" ref={hero}>
          {styles.map((id,i)=>{
            const delta=(i-index+5)%4-1;
            return <div key={id} className={"metal-slide"+(delta===-1?" previous":delta===2?" offscreen":"")} aria-hidden={!!delta}
              style={{transform:`translateX(calc(${delta*105}% + var(--drag, 0px)))`,visibility:Math.abs(delta)>1?"hidden":"visible"}}
              onClick={()=>delta?pick(id):flip(!back)}>
              <Tilt>{card(!delta?preview:id,!!delta||!back)}</Tilt>
            </div>;
          })}
        </div>
        <div className="finance-body" ref={sheet}>
          {picker&&<div className="metal-choice">{styles.map(id=><button key={id} aria-label={CARD_SKINS[id].name} disabled={saving} aria-pressed={id===preview} onClick={()=>pick(id)}>{CARD_SKINS[id].name}</button>)}</div>}
          {picker&&!asked&&orientation?.requestPermission&&!reduced()&&
            <button className="btn text sm" onClick={async()=>{
              setAsked(true);
              try{if(await orientation.requestPermission?.()!=="granted")toast("Датчик наклона недоступен")}
              catch{toast("Датчик наклона недоступен")}
            }}>Включить наклон карты</button>}
          {left>0&&<div className="mut"><Icon n="lock" s={13}/> {CARD_SKINS[preview].name} · осталось заработать {money(left)}</div>}
          <div className="metal-actions">{action}
            <button onClick={()=>flip(!back)}><Icon n="rotate"/>{back?"Лицевая":"Оборот"}</button>
            <button aria-expanded={picker} onClick={()=>customize(!picker)}><Icon n="grid"/>{picker?"Готово":"Изменить"}</button>
          </div>
          {children}
        </div>
      </div>
    </div>,document.body)}
  </Privacy.Provider>;
}
