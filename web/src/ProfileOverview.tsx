import {badges} from "../../shared/reviews";
import {call} from "./api";
import {useSlidingBubble} from "./discovery";
import {toast} from "./ui";
import React, { useEffect, useId, useRef, useState } from "react";
import type { Reputation } from "../../shared/reviews";
import { renderMark } from "./Sculpture";
import { History } from "./reputation";
import { Icon, Sheet, XEmblem, rub } from "./ui";

export function WalletCard({balance,held,children}:{balance?:number; held?:number; children:React.ReactNode}){
  const card=useRef<HTMLElement>(null);
  const mark=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const box=card.current!, canvas=mark.current!;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const model=renderMark(canvas);
    let frame=0,px=0,py=0;
    function draw(){
      frame=0;
      box.style.setProperty("--tilt-x",(-py*2.7)+"deg");
      box.style.setProperty("--tilt-y",px*3.2+"deg");
      box.style.setProperty("--glint",50-px*42+"%");
      model?.draw(-.32+py*.14,-.38+px*.26,.10);
    }
    function move(e:PointerEvent){
      if(reduced.matches || e.pointerType!=="mouse") return;
      const r=box.getBoundingClientRect();
      px=(e.clientX-r.left)*2/r.width-1;
      py=(e.clientY-r.top)*2/r.height-1;
      if(!frame) frame=requestAnimationFrame(draw);
    }
    function reset(){px=py=0;draw();}
    function lost(){canvas.hidden=true;}
    canvas.hidden=!model;
    canvas.addEventListener("webglcontextlost",lost);
    box.addEventListener("pointermove",move); box.addEventListener("pointerleave",reset);
    reduced.addEventListener("change",reset);
    draw();
    return ()=>{
      cancelAnimationFrame(frame);model?.dispose();
      canvas.removeEventListener("webglcontextlost",lost);
      box.removeEventListener("pointermove",move); box.removeEventListener("pointerleave",reset);
      reduced.removeEventListener("change",reset);
    };
  },[]);
  return <section className="wallet-stage" aria-label="Кошелёк XORUS" ref={card}>
    <div className="wallet-body">
      <div className="wallet-ridges" aria-hidden="true"/>
      <div className="wallet-emblem" aria-hidden="true">
        <canvas width={480} height={394} hidden ref={mark}/>
        <XEmblem h={110}/>
      </div>
      <div className="wallet-top"><b><XEmblem h={13}/>ORUS</b><span>Тестовые деньги</span></div>
      <div className="wallet-funds">
        <span>Баланс</span>
        <strong className="num" data-long={(balance??0)>=1000000} aria-live="polite">{balance==null ? "—" : rub(balance)}</strong>
        <span>На удержании <b className="num">{held==null ? "—" : rub(held)}</b></span>
      </div>
      <div className="wallet-action">{children}</div>
    </div>
  </section>;
}

function Medal({label,unlocked}:{label:string;unlocked:boolean}){
  const id=useId();
  return <svg className={"medal"+(unlocked?" earned":"")} aria-hidden="true" viewBox="0 0 64 68">
    <defs>
      <linearGradient id={id} x1="0%" y1="0%" x2="95%" y2="100%">
        <stop stopColor="#747983"/><stop offset=".22" stopColor="#fff"/><stop offset=".42" stopColor="#a1a5ac"/>
        <stop offset=".56" stopColor="#565b64"/><stop offset=".79" stopColor="#fafbff"/><stop offset="1" stopColor="#727986"/>
      </linearGradient>
      <linearGradient id={id+"face"} x1="0%" y1="0%" x2="60%" y2="100%">
        <stop stopColor="#5c616b"/><stop offset=".52" stopColor="#191c22"/><stop offset="1" stopColor="#333841"/>
      </linearGradient>
    </defs>
    <path d="M32 5 54 14 63 36 54 58 32 67 10 58 1 36 10 14Z" fill="#5b6069"/>
    <path d="M32 1 54 10 63 32 54 54 32 63 10 54 1 32 10 10Z" fill={"url(#"+id+")"}/>
    <circle cx="32" cy="32" r="25" fill={"url(#"+id+"face)"} stroke="white" strokeWidth=".9"/>
    <circle cx="32" cy="32" r="21.5" stroke="#f4f4f5" strokeOpacity=".64" fill="none" strokeDasharray="1 3.2" strokeWidth="2"/>
    {label==="★" ? <path d="M32 16 37 26 49 28 40 36 42 48 32 42 22 48 24 36 15 28 27 26Z" fill={"url(#"+id+")"}/> :
      <text x="32" y="40" fontSize="23" textAnchor="middle" fontWeight="850" fill="#fff">{label}</text>}
  </svg>;
}

function useProfileStyle(info: Reputation, uid: number, market: boolean | undefined, refresh: () => void) {
  const [busy, wait] = useState(false);
  const key = "xorus-style:" + uid;
  const [local, set] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { return {}; }
  });
  const badge = market ? info.badge : local.badge;
  const layout = market ? info.layout : local.layout;
  async function save(next: { layout?: string; badge?: string }) {
    const value = { layout: layout || "list", badge: badge || "", ...next };
    wait(true);
    try {
      if (market) { await call("/profile/style", value); refresh(); }
      else { localStorage.setItem(key, JSON.stringify(value)); set(value); }
      toast(market ? "Профиль обновлён" : "Сохранено в этом браузере");
    } catch (e) { toast((e as Error).message); } finally { wait(false); }
  }
  return { badge, layout, busy, save };
}

export function ProfileHeroMetrics({ info }: { info: Reputation }) {
  const awards = badges(info);
  const unlocked = awards.filter((a) => a.unlocked).length;
  return (
    <div className="profile-hero-metrics" aria-label="Показатели профиля">
      <div className="profile-metric-cell">
        <b className="num">{info.completed}</b>
        <span>Завершено</span>
      </div>
      <div className="profile-metric-cell">
        <b className="num">{info.rating == null ? "—" : info.rating.toFixed(1).replace(".", ",")}</b>
        <span>Рейтинг</span>
      </div>
      <div className="profile-metric-cell">
        <b className="num">{info.count}</b>
        <span>Отзывы</span>
      </div>
      <div className="profile-metric-cell">
        <b className="num">{unlocked}/{awards.length}</b>
        <span>Награды</span>
      </div>
    </div>
  );
}

export function ProfilePortfolioCard({ info, uid, market, refresh }: { info: Reputation; uid: number; market?: boolean; refresh: () => void }) {
  const { badge, layout, busy, save } = useProfileStyle(info, uid, market, refresh);
  const layoutBubble = useSlidingBubble<HTMLDivElement>('[aria-pressed="true"]', [layout]);
  const works = info.portfolio ?? [];
  const hasPortfolio = Array.isArray(info.portfolio);
  const recentReviews = info.recent ?? [];

  return (
    <section className="card bento-card profile-portfolio-card">
      <div className="bento-head">
        <h2 className="h2">{hasPortfolio ? "Портфолио и отзывы" : "Отзывы"}</h2>
        {hasPortfolio && (
          <div className="market-tabs has-bubble" ref={layoutBubble.ref}>
            <span className="sliding-bubble" aria-hidden="true" />
            <button disabled={busy} aria-pressed={layout !== "tiles"} onClick={() => save({ layout: "list" })}>Список</button>
            <button disabled={busy} aria-pressed={layout === "tiles"} onClick={() => save({ layout: "tiles" })}>Плитки</button>
          </div>
        )}
      </div>

      {hasPortfolio ? (
        works.length > 0 ? (
          <div className={"portfolio-preview" + (layout === "tiles" ? " is-tiles" : "")}>
            {works.slice(0, 3).map((item, i) => (
              <div key={i} className="portfolio-preview-item">
                <b>{item.title}</b>
                <span>{item.cat}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="portfolio-empty">
            <span className="portfolio-empty-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="4" />
                <path d="M8 14l2.5-2.5L14 15l2-2 2.5 2.5" />
                <circle cx="9" cy="8.5" r="1.25" />
              </svg>
            </span>
            <div className="portfolio-empty-copy">
              <b>Пока без работ на витрине</b>
              <p>В завершённой сделке нажми «В портфолио» — заказчики увидят лучшие работы прямо в чатах.</p>
            </div>
          </div>
        )
      ) : recentReviews.length > 0 ? (
        <div className="portfolio-preview">
          {recentReviews.slice(0, 2).map((r, i) => (
            <div key={i} className="portfolio-preview-item">
              <b>★ {r.score}</b>
              <span>{r.note}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="portfolio-empty">
          <span className="portfolio-empty-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l2.6 5.3 5.9.8-4.3 4.2 1 5.8L12 16.3 6.8 19.1l1-5.8L3.5 9.1l5.9-.8z" />
            </svg>
          </span>
          <div className="portfolio-empty-copy">
            <b>Оценки появятся после сделок</b>
            <p>Завершённые заказы формируют твой рейтинг и доверие на платформе.</p>
          </div>
        </div>
      )}

      <div className="bento-foot">
        <History own info={{ ...info, layout, badge }} compact />
      </div>
    </section>
  );
}

export function ProfileAwardsCard({ info, uid, market, refresh }: { info: Reputation; uid: number; market?: boolean; refresh: () => void }) {
  const [open, show] = useState(false);
  const [selected, select] = useState(0);
  const { badge, busy, save } = useProfileStyle(info, uid, market, refresh);
  const awards = badges(info);
  const unlockedCount = awards.filter((a) => a.unlocked).length;
  const pct = awards.length ? Math.round((unlockedCount / awards.length) * 100) : 0;
  const pinned = awards.find((a) => a.label === badge && a.unlocked);
  const selectedAward = awards[selected];

  return (
    <>
      <section className="card bento-card profile-awards-card">
        <button type="button" className="awards-stage-btn" onClick={() => show(true)} aria-haspopup="dialog">
          <div className="awards-stage-top">
            <div className="awards-stage-title">
              <h2 className="h2">{pinned ? "★ " + pinned.name : "Награды"}</h2>
              <span className="awards-stage-count num">{unlockedCount} из {awards.length}</span>
            </div>
            <Icon n="chev" s={16} />
          </div>
          <div className="awards-progress" aria-hidden="true">
            <span style={{ width: Math.max(pct, unlockedCount > 0 ? 12 : 0) + "%" }} />
          </div>
          <div className="awards-medals-row">
            {awards.map((a) => (
              <div key={a.name} className={"awards-medal-tile" + (a.unlocked ? " is-earned" : "")}>
                <Medal {...a} />
                <span>{a.name}</span>
              </div>
            ))}
          </div>
        </button>
      </section>

      <Sheet open={open} onClose={() => show(false)} label="Награды">
        <div className="sect"><h2 className="h2">Награды</h2><button className="btn ghost sm" onClick={() => show(false)}>Закрыть</button></div>
        <Coin {...selectedAward} />
        <center>
          <b>{selectedAward.name}</b>
          <p className="mut">Вращай пальцем, мышью или стрелками</p>
          {selectedAward.unlocked && (
            <button className="btn black sm" disabled={busy} onClick={() => save({ badge: badge === selectedAward.label ? "" : selectedAward.label })}>
              {badge === selectedAward.label ? "Убрать с витрины" : "На витрину"}
            </button>
          )}
          <p className="mut">{market ? "Выбранная награда появится в отзывах о тебе." : "Витрина в этом браузере"}</p>
        </center>
        {awards.map((a, i) => (
          <button aria-pressed={selected === i} onClick={() => select(i)} key={a.name} className="award-detail">
            <Medal {...a} />
            <div><b>{a.name}</b><p>{a.desc}</p><small>{a.unlocked ? "Получено" : "Пока не получено"}</small></div>
          </button>
        ))}
      </Sheet>
    </>
  );
}

export function ProfileStats({info,uid,market,refresh}:{info:Reputation;uid:number;market?:boolean;refresh:()=>void}){
  return (
    <>
      <ProfilePortfolioCard info={info} uid={uid} market={market} refresh={refresh} />
      <ProfileAwardsCard info={info} uid={uid} market={market} refresh={refresh} />
    </>
  );
}

function Coin({label,unlocked}:{label:string;unlocked:boolean}){
  const [spin,turn]=useState({x:-10,y:-22});
  const drag=useRef<{x:number;y:number;rx:number;ry:number}|undefined>(undefined);
  return <div className="spin-zone" role="slider" aria-label="Повернуть награду" aria-valuenow={Math.round((spin.y%360+360)%360)} aria-valuemin={0} aria-valuemax={360} tabIndex={0}
    onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();turn({...spin,y:spin.y+(e.key==="ArrowLeft"?-20:20)});}}}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,rx:spin.x,ry:spin.y};}}
    onPointerMove={e=>{const d=drag.current;if(d)turn({x:Math.min(70,Math.max(-70,d.rx+(d.y-e.clientY)*.6)),y:d.ry+(e.clientX-d.x)*1.5});}}
    onLostPointerCapture={()=>drag.current=undefined}>
    <div className="coin" style={{...{"--shine":50+46*Math.sin(spin.y*Math.PI/180)+"%"},transform:"rotateX("+spin.x+"deg) rotateY("+spin.y+"deg)"}}>
      {Array.from({length:15},(_,i)=><i key={i} style={{transform:"translateZ("+(i-7)+"px)"}}/>)}
      <div><Medal label={label} unlocked={unlocked}/></div>
      <div><Medal label="X" unlocked={unlocked}/></div>
    </div>
  </div>;
}
