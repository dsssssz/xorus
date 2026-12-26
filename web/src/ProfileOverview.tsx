import { SilverBubble } from "./SilverBubble";
import { MedalVault, MedalTile } from "./MedalVault";
import {badges} from "../../shared/reviews";
import {call} from "./api";
import {plural, toast} from "./ui";
import React, { useEffect, useRef, useState } from "react";
import type { Reputation } from "../../shared/reviews";
import { renderMark } from "./Sculpture";
import { History } from "./reputation";
import { Icon, XEmblem, rub } from "./ui";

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

export function ProfileHeroMetrics({ info, openAwards }: { info: Reputation; openAwards?: () => void }) {
  const awards = badges(info);
  const unlocked = awards.filter((a) => a.unlocked).length;
  if (openAwards) {
    const { rating, count } = info;
    return <div className="profile-reputation" aria-label="Показатели профиля">
      <div className="reputation-card">
        <span>Репутация</span>
        <b>{rating == null ? "—" : rating.toFixed(1).replace(".", ",")}</b>
        <div aria-hidden="true">
          {[1,2,3,4,5].map(n => <svg key={n} width="15" height="15" viewBox="0 0 24 24"
            stroke={rating == null ? "#7F868F" : "#DCE0E6"} strokeWidth="1.7" strokeLinejoin="round"
            fill={rating != null && n <= Math.round(rating) ? "#DCE0E6" : "none"}>
            <path d="M12 2l3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z"/>
          </svg>)}
        </div>
        <small>{rating == null ? "Рейтинг появится после первого отзыва"
          : `Средняя оценка по ${count} ${plural(count, "отзыву", "отзывам", "отзывам")}`}</small>
      </div>
      <div className="reputation-row"><Icon n="check" s={16}/><span>Завершено<b>{info.completed}</b></span></div>
      <div className="reputation-row"><Icon n="chat" s={16}/><span>Отзывы<b>{count}</b></span></div>
      <button type="button" className="reputation-row" aria-haspopup="dialog" onClick={openAwards}>
        <Icon n="shield" s={16}/><span>Награды<b>{unlocked}<small>/{awards.length}</small></b></span><Icon n="chev" s={15}/>
      </button>
    </div>;
  }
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
  const works = info.portfolio ?? [];
  const hasPortfolio = Array.isArray(info.portfolio);
  const recentReviews = info.recent ?? [];

  return (
    <section className="card bento-card profile-portfolio-card">
      <div className="bento-head">
        <h2 className="h2">{hasPortfolio ? "Портфолио и отзывы" : "Отзывы"}</h2>
        {hasPortfolio && (
          <div className="market-tabs has-bubble">
            <SilverBubble />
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
            <p>Здесь будут оценки из завершённых сделок.</p>
          </div>
        </div>
      )}

      <div className="bento-foot">
        <History own info={{ ...info, layout, badge }} compact />
      </div>
    </section>
  );
}

export function ProfileAwardsCard({ info, uid, market, refresh, vault }: { vault?: [number | null, (index: number | null) => void]; info: Reputation; uid: number; market?: boolean; refresh: () => void }) {
  const localVault = useState<number | null>(null);
  const [selected, select] = vault ?? localVault;
  const { badge, busy, save } = useProfileStyle(info, uid, market, refresh);
  const awards = badges(info);
  const unlockedCount = awards.filter((a) => a.unlocked).length;
  const pct = awards.length ? Math.round((unlockedCount / awards.length) * 100) : 0;
  const pinned = awards.find((a) => a.label === badge && a.unlocked);


  return (
    <>
      <section className="card bento-card profile-awards-card">
        <div className="awards-stage-btn">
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
            {awards.map((a,i) => <MedalTile key={a.label} award={a} info={info}
              inspect={() => select(i)} />)}
          </div>
        </div>
      </section>
      {selected !== null && <MedalVault awards={awards} info={info} selected={selected} select={select}
        close={() => select(null)} badge={badge} busy={busy} pin={value => save({badge:value})} />}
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
