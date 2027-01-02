import {GoalPath} from "./GoalPath";
import {prepareComposer,goalKey,type Goal,type GoalFields} from "./goal";
import "./approved-feed.css";
import {ApprovedListing} from "./ApprovedListing";
import {useMixedPage} from "./mixedFeed";
import { OperationPill, type OperationPhase } from "./OperationPill";
import {OwnerDashboard} from "./OwnerDashboard";
import { ParentConsent, useParentConsent } from "./parentConsent";
import { initTelegramWebApp, syncTelegramBackButton } from "./telegramWebApp";
import { LoadError } from "./LoadError";
import type { Chat, Task } from "./api";
import {TASK_MIN,chatFileExtensions} from "../../shared/delivery";
import { withChunkCss } from "./lazyCss";
import {useReconnect, NetworkStatus} from "./useReconnect";
import type { Eligibility } from "./PilotReadiness";
import type { CodeResult, EmailChallenge } from "./EmailCode";
import {productEvent} from "./productMetrics";
import { type CardProgress, type CardSkinId } from "../../shared/card-tiers";
import { MobileSegmentBubble, SilverBubble, type SilverMemory } from "./SilverBubble";
import "./theme";
import "./stage3.css";
import "./stage4.css";
import type { AiSearchResult } from "./Stage4AI";


import { ChatDealBar, ChatDeliveryCard, ChatDeliverSheet } from "./ChatDealBar";
import "./chat-deal.css";
import {TaskContract, ContractSwipeAction} from "./TaskContract";
import "./task-contract.css";



import { MobileTopShowcase } from "./MobileTopShowcase";
import { CommandPalette, SearchButton, openPalette, type SortKey } from "./CommandPalette";
import {useLive,useDraft,PushControl,BlockList,FamilySafety,Cover,Quarantine,Dashboard,type Platform} from "./Platform";
import "./platform.css";
import { skillPatterns } from "./discovery";
import { initTactileSurface } from "./tactile";
initTactileSurface();
import {contextRisk} from "../../shared/safety";
import {Finder,recordView,ShareTask,LoadingCards} from "./Finder";
import {searchItems} from "./taskSearch";
import {Activity} from "./Activity";

import {Services, Candidates, Terms, ChatTools, Bubble, MessageStamp} from "./Market";
import {listingWarning} from "../../shared/listing";


import { CardSelectionContext, useCardSkin } from "./cardSkins";
import {DealSignal, XorusVerified, confirmedPayout} from "./SilverSeal";
import { Kupol, KupolAlert, Warning, SafetyHelp, rememberReport, ScanStatus, DealSafety, browserKey } from "./Kupol";
import { CardGrid, MagneticButton, rememberCard, useFeedReturn, useTaskOpening } from "./motion";
import { Sculpture } from "./Sculpture";
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {pullUserSync,pushUserSync} from "./userSync";
import { exportMyData, call, auth, ApiError, uploadPhoto, uploadChatAttachment, readPublicFeed, API } from "./api";
import { CategoryIcon, Wordmark, XLoader, XWatermark, Icon, Avatar, AuthImg, PhotoViewer, PhotoButton, Nick, Sheet, useSheetLock, Toaster, toast, useWide, usePoll, rub, num, ago, time, dateTime, dateShort, plural, PlatinumX } from "./ui";
import { dealCaption, OfferCard, OfferComposer, Tracker, ResultDownloads, Lock, type Offer, type Deal } from "./offer";
import "./app.css";
import "./discovery.css";
import "./profile.css";
import "./market.css";
import "./finder.css";
import "./titanium.css";
import "./audit.css";
import "./feed-refine.css";
import "./silverBubble.css";
import "./safety-pack.css";
import "./product-pilot.css";
import "./native.css";
import "./wallet-cards.css";
import "./platinum.css";
import {AmountPreview} from "./Money";
import {useTaskPage} from "./useTaskPage";



import { deliveryHelp,unsupportedResult } from "../../shared/delivery";
import { History, DealFeedback } from "./reputation";
import type { Reputation } from "../../shared/reviews";
import { getReplyTemplates, getChatQuickPhrases } from "./quickTemplates";
import { FeedNumber, Bookmark, beginner, recommendations, useSearchInterests, useFavorites, useList, GuestBookmarks } from "./discovery";
import { NotFound, TermsCheck, LegalPage, HelpPage, ResetPassword, AccountBlock, ProfileEdit, GuardedImg, installErrorReporter } from "./account";
import "./art-direction.css";
import "./motion.css";
import "./buttons.css";
import "./mobile-avito.css";
import "./mobile-compact.css";
import "./mobile-controls.css";
import "./mobile-floating.css";
import "./consult.css";
import {CompanionSwitch,Consultant,consult,consumeService,usePress} from "./Consultant";
import "./auth.css";
import "./feed-pills.css";
import "./studio.css";
import "./unified-pills.css";
import "./handoff.css";
import {SearchDock} from "./SearchDock";
import { useCompactLayout } from "./useCompactLayout";
import { HowItWorks, PublicProfile, ShareProfile, ProfileQr } from "./Trust";

declare const BUILD: string;

/* Ленивые чанки вторичных разделов (не тормозят первый экран Ленты) */
function cachedChunk<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () => pending ??= load().catch(error => {
    pending = undefined;
    throw error;
  });
}

const loadRadarView = cachedChunk(() => withChunkCss("RadarView", import("./RadarView")));
const loadSitesView = cachedChunk(() => withChunkCss("SitesView", import("./SitesView")));
const loadProfileOverview = cachedChunk(() => withChunkCss("ProfileOverview", import("./ProfileOverview")));
const loadIncomeChart = cachedChunk(() => withChunkCss("IncomeChart", import("./IncomeChart")));
const loadStage3 = cachedChunk(() => withChunkCss("Stage3", import("./Stage3")));
const loadDealStage2 = cachedChunk(() => withChunkCss("DealStage2", import("./DealStage2")));

type ChunkLoader = () => Promise<unknown>;
const navigationChunks: Record<string, ChunkLoader[]> = {
  "/radar": [loadRadarView],
  "/sites": [loadSitesView],
  "/profile": [loadProfileOverview, loadIncomeChart, loadStage3, loadDealStage2],
  "/chats": [loadDealStage2],
  "/deals": [loadDealStage2],
};

function warmNavigation(path: string) {
  const chunks = navigationChunks[path];
  if (!chunks) return {};
  const warm = () => {
    for (const load of chunks) void load().catch(() => {});
  };
  return { onPointerEnter: warm, onTouchStart: warm, onFocus: warm };
}

function scheduleNavigation() {
  const queue = [...new Set(Object.values(navigationChunks).flat())];
  let cancel: () => void;
  function schedule() {
    const load = queue.shift();
    if (!load) return;
    const run = () => {
      void load().catch(() => {});
      schedule();
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 2000 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(run, 350);
      cancel = () => window.clearTimeout(id);
    }
  }
  schedule();
  return () => cancel?.();
}

const HeroPassCarousel = lazy(() => withChunkCss("HeroPassCarousel", import("./HeroPassCarousel")).then(m => ({ default: m.HeroPassCarousel })));
const RadarView = lazy(() => loadRadarView().then(m => ({ default: m.RadarView })));
const SitesView = lazy(() => loadSitesView().then(m => ({ default: m.SitesView })));
const LiveContractComposer = lazy(() => withChunkCss("LiveContractComposer", import("./LiveContractComposer")).then(m => ({ default: m.LiveContractComposer })));
const XorusWalletCard = lazy(() => withChunkCss("XorusWalletCard", import("./XorusWalletCard")).then(m => ({ default: m.XorusWalletCard })));
const ProfileAwardsVault = lazy(() => loadProfileOverview().then(m => ({ default: m.ProfileAwardsVault })));
const ProfileHeroMetrics = lazy(() => loadProfileOverview().then(m => ({ default: m.ProfileHeroMetrics })));
const ProfilePortfolioCard = lazy(() => loadProfileOverview().then(m => ({ default: m.ProfilePortfolioCard })));
const IncomeChart = lazy(() => loadIncomeChart().then(m => ({ default: m.IncomeChart })));
const SecurityCenter = lazy(() => withChunkCss("SecurityCenter", import("./SecurityCenter")).then(m => ({ default: m.SecurityCenter })));
const PilotReadiness = lazy(() => withChunkCss("PilotReadiness", import("./PilotReadiness")).then(m => ({ default: m.PilotReadiness })));
const EmailCode = lazy(() => withChunkCss("EmailCode", import("./EmailCode")).then(m => ({ default: m.EmailCode })));
const AiSearchResultsPanel = lazy(() => withChunkCss("Stage4AI", import("./Stage4AI")).then(m => ({ default: m.AiSearchResultsPanel })));
const AiArbitrationPanel = lazy(() => withChunkCss("Stage4AI", import("./Stage4AI")).then(m => ({ default: m.AiArbitrationPanel })));
const TaskManagePanel = lazy(() => loadStage3().then(m => ({ default: m.TaskManagePanel })));
const MyTasksSection = lazy(() => loadStage3().then(m => ({ default: m.MyTasksSection })));
const PortfolioShowcase3D = lazy(() => loadStage3().then(m => ({ default: m.PortfolioShowcase3D })));
const RepeatOrderSheet = lazy(() => loadStage3().then(m => ({ default: m.RepeatOrderSheet })));
const DealEscrowTracker = lazy(() => withChunkCss("DealEscrowScene", import("./DealEscrowScene")).then(m => ({ default: m.DealEscrowTracker })));
const DealPayoutOverlay = lazy(() => withChunkCss("DealEscrowScene", import("./DealEscrowScene")).then(m => ({ default: m.DealPayoutOverlay })));
const DealVaultLockOverlay = lazy(() => withChunkCss("DealEscrowScene", import("./DealEscrowScene")).then(m => ({ default: m.DealVaultLockOverlay })));
const DealStatusStrip = lazy(() => loadDealStage2().then(m => ({ default: m.DealStatusStrip })));
const DealFilesVault = lazy(() => loadDealStage2().then(m => ({ default: m.DealFilesVault })));
const DealRevisionPanel = lazy(() => loadDealStage2().then(m => ({ default: m.DealRevisionPanel })));
const DealMutualCancelPanel = lazy(() => loadDealStage2().then(m => ({ default: m.DealMutualCancelPanel })));
const WalletHistorySection = lazy(() => loadDealStage2().then(m => ({ default: m.WalletHistorySection })));
const ModSplitControl = lazy(() => loadDealStage2().then(m => ({ default: m.ModSplitControl })));

function RouteFallback() {
  return <div className="page view" style={{ minHeight: "42vh", display: "flex", alignItems: "center", justifyContent: "center" }}><XLoader /></div>;
}
function InlineFallback() {
  return <div style={{ padding: "14px 0", display: "flex", justifyContent: "center" }}><XLoader h={18} /></div>;
}

type Me = { telegramOnly?:boolean; hasActivity:boolean; hasBio:boolean; eligibility?:Eligibility; canSwitchMode?: boolean; dualReputation?: { teen?: Reputation; customer?: Reputation }; securityCenter?:boolean; card?: CardProgress; live?:boolean;platform?:Platform;cover?:string;until?:number;limits?:{no_orders:number;no_photos:number}; market?:boolean; reputation?: Reputation; user: { id: number; login: string; name: string; role: "teen" | "customer" | "moderator" | "parent"; ageBand: string | null; consent: boolean; status: string; avatar?: number | null }; balance: number; unread: number; unreadChats?: number; unreadMessages?: number; questions: number; openCases: number; testMoney: boolean; parent?: { linked: boolean; consent: boolean; blockedUntil: number | null } | null; mfa?: { totp_enabled?:boolean; required: boolean; tgLinked: boolean; canLink: boolean; bot: string | null } | null };

const go = (p: string) => { if (location.hash !== "#" + p) location.hash = p; };
function useRoute() {
  const [h, setH] = useState(location.hash.slice(1) || "/");
  useEffect(() => { const f = () => { setH(location.hash.slice(1) || "/"); }; window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  return h;
}
const err = (e: unknown) => (e instanceof ApiError ? e.message : "Что-то пошло не так");
const ROLE: Record<string, string> = { teen: "Исполнитель", customer: "Заказчик", moderator: "Модератор", parent: "Родитель" };
const UST: Record<string, string> = { active: "активен", review: "на проверке", hidden: "профиль скрыт", banned: "заблокирован" };
const AGE: Record<string, string> = { under18: "14–17 лет", "18+": "18 и старше", "14-15": "14–17 лет", "16-17": "14–17 лет" };
const STAGE: Record<string, string> = { accepted: "Ждёт оплаты", held: "На удержании", delivered: "Сдано, на проверке", dispute: "Спор", paid: "Выплачено", split: "Решено 50/50", refunded: "Возврат", cancelled: "Отменена" };
const REPORT_REASONS = ["Просят фото или встречу", "Просят личные данные", "Зовут в другой мессенджер", "Просят платить вне XORUS", "Угрозы или шантаж", "Оскорбления или давление", "Неподходящий контент (18+)", "Обман или подозрительная задача", "Другое"];

type Intent = { goal?:Goal; site?: "asset" | "order" | number; kind: "respond" | "write" | "chats" | "deals" | "profile" | "post" | "publishService" | "report" | "generic"; route?: string; taskId?: number; text?: string };
let pendingIntent: Intent | null = null; // что человек хотел сделать до входа (в памяти: страница при входе не перезагружается)
const askAuth = (i: Intent) => {
  productEvent("auth_started",i.kind);
  window.dispatchEvent(new CustomEvent("xorus-auth", { detail: i }));
};
// Only use Back when this document actually navigated to a task.
let enteredTask=false;
window.addEventListener("hashchange",event=>{
  enteredTask=/^#\/task\//.test(new URL(event.newURL).hash);
});
function closeTask(){
  if(enteredTask && history.length>1)history.back();
  else go("/");
}
function TaskSheet({open, children, drawer=false}: {open:boolean; children:React.ReactNode; drawer?:boolean}) {
  const ref = useSheetLock(open,closeTask);
  return <div ref={ref} role="dialog" aria-modal={open} tabIndex={-1} aria-label="Задача"
    className={(drawer?"drawer":"sheet task-sheet") + (open ? " on" : "")} aria-hidden={!open}>
    {!drawer && <div className="sheet-grab" aria-hidden="true" />}
    {children}
  </div>;
}

function AuthForm(p: { customer?: boolean; onIn: (role?: string) => void }) {
  const [register,setRegister]=useState(false);
  const alive=useRef(false);
  const [telegram,setTelegram]=useState<"loading"|"ready"|"off"|"error">("loading");
  const [registrationOpen,allowRegistration]=useState<boolean>();
  const [step, setStep] = useState<"start"|"code"|"cloud"|"join"|"login">("start");
  const [challenge, setChallenge] = useState<any>({});
  const [code,setCode]=useState("");
  const [support,setSupport]=useState("");
  const [forgot,setForgot]=useState(false);
  const [inMethod, setInMethod] = useState<"password" | "email">("password");
  const [emailInput, setEmailInput] = useState("");
  const [emailChallenge, setEmailChallenge] = useState<EmailChallenge | null>(null);
  const [pendingLogin, setPendingLogin] = useState<{ token: string; role?: string } | null>(null);
  const [emailLoginEnabled, setEmailLoginEnabled] = useState(false);
  const [f, setF] = useState<any>({ login: "", password: "", name: "", role: p.customer ? "customer" : "teen", ageBand: "", terms: false });
  const [e, setE] = useState(""); const [busy, setBusy] = useState(false); const [resetMode, setResetMode] = useState(false);
  const [browserCheck,enableBrowserCheck]=useState(false);
  const methods = () => {
    setTelegram("loading");
    call("/health").then(h => {
      if(!alive.current)return;
      setTelegram(h.tg===true?"ready":"off");
      setSupport(h.supportEmail||"");
      allowRegistration(h.registrationOpen===true);
      setEmailLoginEnabled(!!h.emailLoginEnabled);
      enableBrowserCheck(h.kupolVersion>=3);
    }).catch(() => {if(alive.current)setTelegram("error")});
  };
  useEffect(() => {
    alive.current=true;
    methods();
    return ()=>{alive.current=false};
  }, []);
  const startEmailLogin = async () => {
    if (busy || !emailInput.trim()) return;
    setBusy(true); setE("");
    try {
      const ch = await call<EmailChallenge>("/auth/email/start", { email: emailInput.trim() });
      setEmailChallenge(ch);
      setPendingLogin(null);
    } catch (x) { setE(err(x)); } finally { setBusy(false); }
  };
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const submit = async (action: typeof step) => {
    if (busy || (action==="login" && (!f.login.trim() || !f.password)) || (action==="start" && telegram!=="ready")) return;
    setBusy(true); setE("");
    let popup:Window|null=null;
    try {
      if (action==="start") {
        try {
          popup=window.open("about:blank","_blank");
          if (popup) popup.opener=null;
        } catch { popup=null; }
        const ch=await call("/auth/tg/start",{});
        if(!alive.current){popup?.close();return}
        setChallenge(ch); setStep("code"); setCode("");
        if (popup) popup.location.replace(ch.url);
        else window.location.assign(ch.url);
        return;
      }
      const device=browserCheck && (action==="login" || action==="join") ? browserKey() : undefined;
      const result=action==="login" ? await call("/auth/login",{login:f.login,password:f.password,browserKey:device})
        : action==="code" ? await call("/auth/tg/verify",{token:challenge.token,code})
        : action==="cloud" ? await call("/auth/tg/cloud-password",{challengeId:challenge.challengeId,password:f.password})
        : await call("/auth/tg/complete",{onboardingToken:challenge.onboardingToken,name:f.name,role:f.role,ageBand:f.ageBand,terms:f.terms,browserKey:device});
      if(!alive.current)return;
      if(result.needOnboarding && !registrationOpen){setStep("start");setE("Регистрация закрыта");return}
      if (result.needOnboarding || result.needCloudPassword) {
        setChallenge(result); setStep(result.needOnboarding?"join":"cloud");
        set("name",result.suggestedName||""); set("password","");
      } else {
        auth.set(result.token); p.onIn(result.user?.role);
      }
    } catch (x) { popup?.close(); setE(err(x)); } finally { setBusy(false); }
  };
  if (resetMode) return <div className="tg-auth" data-step="reset">
    <div className="auth-mark"><PlatinumX animated h={34} /></div>
    <ResetPassword initialLogin={f.login} onBack={() => setResetMode(false)} />
  </div>;
  return <div className="tg-auth" data-step={step}>
    <div className="auth-mark"><PlatinumX animated h={step==="start" ? 54 : 34} /></div>
    <h1 className="h1">{step==="join"?"Имя":step==="cloud"?"Облачный пароль":step==="code"?"Код из Telegram":step==="start" && register?"Регистрация в XORUS":"Вход в XORUS"}</h1>
    {step==="start" && <>
      {telegram==="ready" ? <button className="btn black wide" disabled={busy} aria-busy={busy} onClick={()=>submit("start")}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M21.8 2.4 2.3 10c-1.3.5-1.3 1.3-.2 1.7l5 1.6 1.9 6c.2.6.6.7 1.1.2l2.8-2.7 5.2 3.8c.9.5 1.5.2 1.7-.8L23 3.5c.2-1-.3-1.5-1.2-1.1ZM9.7 17.6l-1.1-4.7 10.6-6.6-8.8 8.1Z"/>
        </svg>
        {busy?"Запрашиваем код…":register?"Создать аккаунт через Telegram":"Получить код в Telegram"}
      </button> : telegram==="error" ? <div role="alert">Не удалось проверить способы входа.
        <button className="btn line wide" onClick={methods}>Повторить</button>
      </div> : <p role="status" className="sub">{telegram==="loading"?"Проверяем способы входа…":"Вход через Telegram недоступен."}</p>}
      {register
        ? <button type="button" className="btn text wide sm auth-switch" disabled={busy} onClick={()=>setRegister(false)}><span>Уже есть аккаунт? <b>Войти</b></span></button>
        : <>
            {registrationOpen && telegram==="ready"?<button type="button" className="btn text wide sm auth-switch" disabled={busy} onClick={()=>setRegister(true)}><span>Нет аккаунта? <b>Зарегистрироваться</b></span></button>:registrationOpen===false&&<p className="sub">Регистрация закрыта. Лента открыта для просмотра.</p>}
            <button className={telegram==="ready"?"btn text wide sm auth-login-link":"btn black wide"} disabled={busy} onClick={()=>{setE("");setStep("login");}}>Войти по логину</button>
          </>}
    </>}
    {step==="code" && <>
      <p className="sub">Код появится после запуска бота. Ссылка действует 10 минут.</p>
      <a className="btn black wide auth-open" target="_blank" rel="noopener noreferrer" href={challenge.url}>Открыть Telegram</a>
      <input className="input tg-code" aria-label="Код из Telegram" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} placeholder="000000" value={code}
        onChange={x=>setCode(x.target.value.replace(/\D/g,""))} onKeyDown={x=>{if(x.key==="Enter" && code.length===6) submit("code");}}/>
      <button className="btn black wide" disabled={busy||code.length!==6} onClick={()=>submit("code")}>Войти</button>
      <button className="btn text wide sm" disabled={busy} onClick={()=>submit("start")}>Получить новый код</button>
    </>}
    {step==="cloud" && <>
      <p className="sub">{challenge.hint ? "Подсказка: " + challenge.hint : "Введи облачный пароль XORUS."}</p>
      <label className="field"><span>Пароль</span><input type="password" className="input" autoComplete="current-password" maxLength={128} value={f.password} onChange={x=>set("password",x.target.value)} onKeyDown={x=>{if(x.key==="Enter") submit("cloud");}}/></label>
      <button className="btn black wide" disabled={busy||!f.password} onClick={()=>submit("cloud")}>Продолжить</button>
      <button className="btn text wide sm" onClick={()=>setForgot(true)}>Не помнишь пароль?</button>
      {forgot && <p className="note">Обратись в поддержку XORUS{support && <> · <a href={"mailto:"+support}>{support}</a></>}</p>}
    </>}
    {step==="join" && <>
      <p className="sub">Данные профиля</p>
      <label className="field"><span>Имя или псевдоним</span><input className="input" value={f.name} onChange={(x) => set("name", x.target.value)} maxLength={40} /></label>
      <div className="field"><span>Роль</span><div className="seg"><SilverBubble />
        <button type="button" className={f.role === "teen" ? "on" : ""} onClick={() => {set("role", "teen"); setE("");}}>Исполнитель</button>
        <button type="button" className={f.role === "customer" ? "on" : ""} onClick={() => {set("role", "customer"); setE("");}}>Заказчик</button>
      </div></div>
      <div className="field"><span>Возраст</span><div className="seg"><SilverBubble />
        <button type="button" className={f.ageBand === "under18" ? "on" : ""} onClick={() => set("ageBand", "under18")}>14–17 лет</button>
        <button type="button" className={f.ageBand === "18+" ? "on" : ""} onClick={() => set("ageBand", "18+")}>18+</button>
      </div></div>
      <TermsCheck checked={f.terms} onChange={v=>set("terms",v)}/>
      <button className="btn black wide" disabled={busy||!f.terms||!f.ageBand||f.name.trim().length<2} onClick={()=>submit("join")}>Создать аккаунт</button>
    </>}
    {step==="login" && <>
        {!emailChallenge && <p className="sub">{inMethod==="email" ? "Почта аккаунта" : "Введи логин и пароль."}</p>}
        {emailLoginEnabled && (
          <div className="seg" style={{ marginTop: 10 }}><SilverBubble />
            <button type="button" disabled={busy} className={inMethod === "password" ? "on" : ""} onClick={() => { setInMethod("password"); setEmailChallenge(null); setE(""); }}>По паролю</button>
            <button type="button" disabled={busy} className={inMethod === "email" ? "on" : ""} onClick={() => { setInMethod("email"); setE(""); }}>По коду из почты</button>
          </div>
        )}
        {inMethod === "email" ? (
          emailChallenge ? (
            <>
              <EmailCode
                key={emailChallenge.id}
                challenge={emailChallenge}
                titleText="Введи код из письма"
                leadPrefix="Отправили шестизначный код для входа на"
                actionText="Войти по коду"
                verifiedTitle="Вход подтверждён"
                verifiedLead="Сервер подтвердил код из письма."
                doneText="Открыть аккаунт"
                changeEmail={() => { setEmailChallenge(null); setPendingLogin(null); }}
                resend={async () => { await startEmailLogin(); }}
                verify={async (id, code) => {
                  const res = await call<{ result: CodeResult; token?: string; user?: { role?: string } }>("/auth/email/verify", { id, code });
                  if (res.result === "verified" && res.token) {
                    setPendingLogin({ token: res.token, role: res.user?.role });
                  }
                  return res.result;
                }}
                complete={() => {
                  if (pendingLogin?.token) {
                    auth.set(pendingLogin.token);
                    p.onIn(pendingLogin.role);
                  }
                }}
              />
            </>
          ) : (
            <>
              <label className="field"><span>Подтверждённая почта</span><input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={emailInput} onChange={(x) => setEmailInput(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") startEmailLogin(); }} /></label>

              <button type="button" className="btn black wide" disabled={busy || !emailInput.includes("@")} onClick={startEmailLogin}>Получить 6-значный код</button>
            </>
          )
        ) : (<>
          <label className="field"><span>Логин</span><input className="input" autoComplete="username" value={f.login} autoCapitalize="none" autoCorrect="off" onChange={(x) => set("login", x.target.value)} /></label>
          <label className="field"><span>Пароль</span><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={(x) => set("password", x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") submit("login"); }} /></label>
          <button className="btn black wide" disabled={busy||!f.login.trim()||!f.password} aria-busy={busy} onClick={()=>submit("login")}>{busy?"Входим…":"Войти"}</button>
          {telegram==="ready" || emailLoginEnabled
            ? <button className="btn text wide" disabled={busy} onClick={()=>setResetMode(true)}>Не помнишь пароль?</button>
            : <p className="sub">Восстановление по коду недоступно. Обратись в поддержку.</p>}
        </>)}
    </>}
    {e && <div role="alert" className="err">{e}</div>}
    {step!=="start" && <button className="btn text wide sm" disabled={busy} onClick={()=>{setStep("start");setForgot(false);setE("");set("password","");setEmailChallenge(null);setInMethod("password");}}>Назад</button>}
    {step==="start" && <div className="auth-legal">
      Продолжая, ты соглашаешься с <a href="#/terms" target="_blank" rel="noopener">Правилами</a> и <a href="#/privacy" target="_blank" rel="noopener">Конфиденциальностью</a>
    </div>}
  </div>;
}

function AuthSheet(p: { intent: Intent | null; onClose: () => void; onIn: (role?: string) => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const open = !!p.intent;
  useEffect(() => {
    if (!open) return;
    const dialog = panel.current!;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return (
    <dialog ref={panel} className="auth-dialog" aria-label="Вход в XORUS" onCancel={p.onClose}>
      <button className="auth-close" aria-label="Закрыть" onClick={p.onClose}><Icon n="x" /></button>
      {p.intent && <AuthForm key={p.intent.kind} customer={p.intent.kind === "post"} onIn={p.onIn} />}
    </dialog>
  );
}
function DownNote(p: { message: string; onRetry: () => void; big?: boolean; network?: boolean; loading?: boolean }) {
  return (
    <div className={p.big ? "empty" : "note"} role="status" style={p.big ? { padding: "32px 16px", gridColumn:"1 / -1" } : { margin: "0 0 12px" }}>
      <b style={{ display:"block", color: "var(--text)", fontSize: p.big ? 18 : 15 }}>{p.message}</b>
      {!p.big && <div style={{ marginTop: 6 }}>Показаны ранее загруженные задачи.</div>}
      {p.network && <div style={{ maxWidth:480, margin:"8px auto",fontSize:14 }}>Проверь, открывается ли <a style={{textDecoration:"underline"}} href={API+"/health"} target="_blank" rel="noopener noreferrer">сервер XORUS</a>. Если страница не загружается, попробуй другую сеть.</div>}
      <button disabled={p.loading} className="btn ghost sm" style={{ marginTop: 12 }} onClick={p.onRetry}>{p.loading ? "Подключаемся…" : "Попробовать снова"}</button>
    </div>
  );
}
function GuestActions() {
  return <div className="guest-actions">
    <MagneticButton className="btn black sm" onClick={() => askAuth({ kind: "generic" })}>Войти</MagneticButton>
  </div>;
}
function GuestHead() {
  return (
    <header className="mhead">
      <Wordmark size={24} /><div style={{flex:1}}/>
      <GuestActions />
    <span id="x-assistant-slot"/>
    </header>
  );
}
function GuestNav(p: { route: string }) {
  const r = p.route;
  const B = (kind: Intent["kind"], label: string) => <button className="navlink" {...warmNavigation("/" + kind)} onClick={() => askAuth({ kind, route: kind === "chats" ? "/chats" : kind === "deals" ? "/deals" : "/profile" })}>{label}</button>;
  return (
    <header className="topnav">
      <Wordmark size={22} />
      <nav style={{ display: "flex", gap: 18, marginLeft: 12 }}>
        <SilverBubble />
        <a className={"navlink" + (r === "/" || r === "/services" || r.startsWith("/task") ? " on" : "")} href="#/">Лента</a><a className={"navlink" + (r === "/radar" ? " on" : "")} href="#/radar" {...warmNavigation("/radar")}>Радар</a><a className={"navlink" + (r === "/sites" ? " on" : "")} href="#/sites" {...warmNavigation("/sites")}>Сайты</a>{B("deals", "Сделки")}{B("chats", "Чаты")}{B("profile", "Профиль")}
      </nav>
      <div style={{flex:1}}/>
      {r.startsWith("/task/") && <button className="btn black sm nav-post-btn" onClick={() => askAuth({ kind: "post", route: "/new" })}><Icon n="plus" s={15} /> Разместить задачу</button>}
      <GuestActions />
    <span id="x-assistant-slot"/>
    </header>
  );
}
function useCreatePress(task:()=>void,service:()=>void){
  return usePress([["Новая задача",task],["Новая услуга",service],["ИИ-подбор",()=>consult()]]);
}
function MobileMore({ route, guest = false }: { route: string; guest?: boolean }) {
  const [open, setOpen] = useState(false);
  const onSites = route === "/sites";
  const onDeals = route === "/deals" || route.startsWith("/deal/");
  return <>
    <button type="button" className={"tab" + (onSites || onDeals ? " on" : "")}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span className="ti"><Icon n="more" s={21} /></span>Ещё
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} label="Ещё разделы">
      <div className="mobile-actions">
        <button type="button" {...warmNavigation("/sites")} aria-current={onSites ? "page" : undefined}
          onClick={() => { setOpen(false); go("/sites"); }}>
          <Icon n="browser" s={19} /> Сайты
        </button>
        <button type="button" {...warmNavigation("/deals")} aria-current={onDeals ? "page" : undefined}
          onClick={() => {
            setOpen(false);
            if (guest) askAuth({ kind: "deals", route: "/deals" });
            else go("/deals");
          }}>
          <Icon n="case" s={19} /> Сделки
        </button>
      </div>
    </Sheet>
  </>;
}
function GuestTabBar(p: { route: string }) {
  const [createChoice,setCreateChoice]=useState(false);
  const r = p.route;
  const B = (kind: Intent["kind"], ic: string, label: string, route: string) => <button className="tab" {...warmNavigation(route)} aria-label={label} onClick={() => askAuth({ kind, route })}><span className="ti"><Icon n={ic} s={21} /></span>{label}</button>;
  return (
    <nav className="tabbar">
      <div className="tabbar-capsule">
        <a className={"tab" + (r === "/" || r === "/services" || r.startsWith("/task") ? " on" : "")} href="#/" aria-label="Лента"><span className="ti"><Icon n="grid" s={21} /></span>Лента</a>
        <a className={"tab" + (r === "/radar" ? " on" : "")} href="#/radar" {...warmNavigation("/radar")}><span className="ti"><Icon n="radar" s={21} /></span>Радар</a>
        {B("chats", "chat", "Чаты", "/chats")}
        {B("profile", "user", "Профиль", "/profile")}

      </div>
      <span id="x-assistant-bottom-slot"/><button className="plus" aria-label="Создать объявление" onClick={()=>setCreateChoice(true)}><Icon n="plus" s={24} sw={2.4}/></button>
      <Sheet open={createChoice} onClose={()=>setCreateChoice(false)} label="Создать объявление"><div className="mobile-actions"><button onClick={()=>{setCreateChoice(false);askAuth({kind:"post",route:"/new"})}}><Icon n="case" s={20}/> Разместить задачу</button><button onClick={()=>{setCreateChoice(false);askAuth({kind:"publishService",route:"/services"})}}><Icon n="grid" s={20}/> Предложить услугу</button></div></Sheet>
    </nav>
  );
}

function TopNav(p: { me: Me; route: string; chats: number; onBell: () => void }) {
  const role = p.me.user.role; const r = p.route;
  const L = (path: string, label: string, on: boolean, count?: number) => <a className={"navlink" + (on ? " on" : "")} href={"#" + path} {...warmNavigation(path)}>{label}{count ? <span className="navcount">{count}</span> : null}</a>;
  return (
    <header className="topnav">
      <Wordmark size={22} />
      <nav style={{ display: "flex", gap: 18, marginLeft: 12 }}>
        <SilverBubble />
        {role === "parent" ? (<>{L("/", "Ребёнок", r === "/")}{L("/profile", "Профиль", r === "/profile")}</>) : role === "moderator" ? (<>
          {L("/mod", "Дела", r === "/" || r.startsWith("/mod/case") || r === "/mod", p.me.openCases)}
          {L("/mod/appeals", "Апелляции", r.startsWith("/mod/appeals"))}
          {L("/mod/log", "Журнал", r === "/mod/log")}
          {L("/mod/users", "Аккаунты", r === "/mod/users")}
        </>) : (<>
          {L("/", "Лента", r === "/" || r === "/services" || r.startsWith("/task"))}
          {L("/radar", "Радар", r === "/radar")}
          {L("/sites", "Сайты", r === "/sites")}
          {L("/deals", "Сделки", r.startsWith("/deal"))}
          {L("/chats", "Чаты", r.startsWith("/chats"), p.chats)}
          {L("/profile", "Профиль", r === "/profile")}
        </>)}
      </nav>
      <div style={{ flex: 1 }} />
      <button className="iconbtn" style={{ width: 40, height: 40 }} aria-label="Уведомления" onClick={p.onBell}><Icon n="bell" s={19} />{p.me.unread ? <span className="badge">{p.me.unread}</span> : null}</button>
      {role === "customer" && r !== "/services" && <MagneticButton className="btn black sm create-task" onClick={() => go("/new")}><Icon n="plus" s={17} /> Разместить задачу</MagneticButton>}
      <a href="#/profile" {...warmNavigation("/profile")} aria-label="Профиль"><Avatar name={p.me.user.name} size={38} img={p.me.user.avatar} /></a>
    <span id="x-assistant-slot"/>
    </header>
  );
}
function MobileHead(p: { me: Me; onBell: () => void }) {
  return (
    <header className="mhead">
      <Wordmark size={24} /><div style={{flex:1}}/>
      <div style={{ display: "flex", gap: 10 }}>
        <button className="iconbtn" aria-label="Уведомления" onClick={p.onBell}><Icon n="bell" s={20} />{p.me.unread ? <span className="badge">{p.me.unread}</span> : null}</button>
      </div>
    <span id="x-assistant-slot"/>
    </header>
  );
}
function TabBar(p: { createTask:()=>void; me: Me; route: string; chats: number; createService: () => void }) {
  const r = p.route; const role = p.me.user.role;
  const [createChoice,setCreateChoice]=useState(false);
  const T = (path: string, ic: string, label: string, on: boolean, count?: number) => <a className={"tab" + (on ? " on" : "")} href={"#" + path} {...warmNavigation(path)} aria-label={label}><span className="ti"><Icon n={ic} s={21} /></span>{label}{count ? <span className="badge">{count}</span> : null}</a>;
  if (role === "parent") return <nav className="tabbar">
      <div className="tabbar-capsule">
        {T("/", "people", "Ребёнок", r === "/")}{T("/profile", "user", "Профиль", r === "/profile")}
      </div>
    </nav>;
  if (role === "moderator") return <nav className="tabbar">
      <div className="tabbar-capsule">
        {T("/mod", "case", "Дела", r === "/" || r.startsWith("/mod/case") || r === "/mod", p.me.openCases)}{T("/mod/appeals", "shield", "Апелляции", r.startsWith("/mod/appeals"))}{T("/mod/log", "log", "Журнал", r === "/mod/log")}{T("/mod/users", "people", "Аккаунты", r === "/mod/users")}{T("/profile", "user", "Профиль", r === "/profile")}
      </div>
    </nav>;
  return (
    <nav className="tabbar">
      <div className="tabbar-capsule">
        {T("/", "grid", "Лента", r === "/" || r === "/services" || r.startsWith("/task"))}
        {T("/radar", "radar", "Радар", r === "/radar")}
        {T("/chats", "chat", "Чаты", r.startsWith("/chats"), p.chats)}
        {T("/profile", "user", "Профиль", r === "/profile")}

      </div>
      <span id="x-assistant-bottom-slot"/>
      <button className="plus" aria-label="Создать объявление" onClick={()=>setCreateChoice(true)}><Icon n="plus" s={24} sw={2.4}/></button>
      <Sheet open={createChoice} onClose={()=>setCreateChoice(false)} label="Создать объявление"><div className="mobile-actions"><button onClick={()=>{setCreateChoice(false);p.createTask()}}><Icon n="case" s={20}/> Разместить задачу</button><button onClick={()=>{setCreateChoice(false);p.createService()}}><Icon n="grid" s={20}/> Предложить услугу</button></div></Sheet>
    </nav>
  );
}

type Presence = { online: boolean; minutes?: number | null };
function CustomerPresence({ value }: { value?: Presence | null }) {
  if (!value) return null;
  const m = value.minutes;
  const label = value.online ? "Онлайн" : m == null ? "Не в сети" : m < 5 ? "В сети недавно"
    : "В сети " + (m >= 60 ? Math.floor(m / 60) + " ч" : m + " мин") + " назад";
  return <span className={"presence" + (value.online ? " online" : "")}>{label}</span>;
}

let quickReplyId=0;
function fmtReplyMin(m: number) {
  if (m < 60) return "~" + Math.max(1, m) + " мин";
  if (m < 1440) return "~" + Math.round(m / 60) + " ч";
  return "~" + Math.round(m / 1440) + " дн.";
}
function TaskSignals({task:t, compact}:{task:Task; compact?:boolean}) {
  if (compact) return <div className="task-signals" aria-label={"Отклики: " + t.responsesCount + " из " + (t.responsesLimit ?? 15) + ". Оплачено сделок: " + (t.customerPaidDeals ?? 0)}>
    <span aria-hidden="true">{t.responsesCount}/{t.responsesLimit ?? 15}</span>
    <span aria-hidden="true">Сделок: {t.customerPaidDeals ?? 0}</span>
    {t.responsesFull && <span className="trust-pill">Набраны</span>}
  </div>;
  return <div className="task-signals">
    <span>Отклики: {t.responsesCount} из {t.responsesLimit}</span>
    {t.responsesFull && <span className="trust-pill">Отклики набраны</span>}
    <span>{t.customerPaidDeals > 0 ? "Оплачено сделок: "+t.customerPaidDeals : "Новый заказчик"}
      {t.customerAvgReplyMin != null && " · ответ "+fmtReplyMin(t.customerAvgReplyMin)}</span>
  </div>;
}

function TaskCard({ mobile, t, saved, toggle, skill, fresh, canReply, reasons, interestMatch  }: {mobile?:boolean;interestMatch:boolean;reasons?:string[];fresh:boolean;canReply:boolean; skill?: string; t: any; saved: boolean; toggle: () => void  }) {

  const requestConsent=useParentConsent();
  const gesture=useRef({x:0,y:0,time:0,skip:0});
  const press=usePress([
    [saved?"Убрать из избранного":"В избранное",toggle],
    ["Подобрать похожее через ИИ",()=>consult(t.cat+" · "+t.title)],
    ["Поделиться",async()=>{
      const url=location.origin+location.pathname+"#/task/"+t.id;
      try{
        if(navigator.share)await navigator.share({title:t.title,url});
        else {await navigator.clipboard.writeText(url);toast("Ссылка скопирована")}
      }catch(e){if((e as Error).name!=="AbortError")toast("Не удалось поделиться")}
    }]
  ]);
  const open=(quick=false)=>{
    if(quick && requestConsent)return requestConsent();
    if(quick)quickReplyId=t.id;
    const card=document.querySelector<HTMLElement>('[data-task="'+t.id+'"]');
    if(card)rememberCard(t.id,card);
    go("/task/"+t.id);
  };
  return <ApprovedListing t={t} saved={saved} toggle={toggle} open={()=>open()} action={()=>open(canReply&&!t.responsesFull&&!t.responded)}
    actionLabel={t.responded?"Отклик отправлен":canReply&&!t.responsesFull?"Откликнуться":"Подробнее"}
    warning={unsupportedResult(t.desc)?"Нужно уточнить формат сдачи":undefined}
    onCard={{...press,onTouchStart:e=>{
      const point=e.touches[0]; gesture.current={x:point.clientX,y:point.clientY,time:performance.now(),skip:0};
    },onTouchEnd:e=>{
      const g=gesture.current,point=e.changedTouches[0];const dx=point.clientX-g.x,dy=point.clientY-g.y;
      if(Math.abs(dx)<55||Math.abs(dx)<2*Math.abs(dy)||performance.now()-g.time>650)return;
      g.skip=performance.now()+400;toggle();toast(saved?"Убрано из избранного":"Добавлено в избранное");
    },onClickCapture:e=>{press.onClickCapture(e);if(gesture.current.skip>performance.now()){e.stopPropagation();e.preventDefault()}}}}/>;
}
let pendingFeedService:any=null;
function openFeedService(t:any){pendingFeedService={...t,id:t.serviceId};go("/services");}

const BUDGETS = [{ k: "", l: "Любой бюджет", compact: "Любой" }, { k: "lt1", l: "Меньше 1 000 ₽", compact: "< 1 000 ₽" }, { k: "1-3", l: "1 000 – 2 999 ₽", compact: "1 000–2 999 ₽" }, { k: "gt3", l: "от 3 000 ₽" }];
const initialFilters = { minBudget: null as number|null, maxBudget: null as number|null, q:"",cat:"",budget:"",sort:"new" as SortKey,mode:"Все",days:0,easy:false };
type Filters = typeof initialFilters;
function readFilters(key:string):Filters {

  try {
    const f = JSON.parse(sessionStorage.getItem(key) || "null");
    if (f && typeof f.q==="string" && typeof f.cat==="string" && BUDGETS.some(b=>b.k===f.budget)
      && ["new","price","cheap","fast"].includes(f.sort) && ["Все","Для тебя","Избранное"].includes(f.mode)
      && Number.isInteger(f.days) && f.days>=0 && f.days<=365 && typeof f.easy==="boolean") return f;
  } catch {}
  return initialFilters;
}
function useFeedFilters(uid:number,services:boolean) {
  const key="xorus-filters:"+uid+(services?":services":":tasks");
  const [last,set]=useState(()=>{
    const category=new URLSearchParams(location.search).get("category");
    return {key,value:!services && category && CATS.includes(category) ? {...initialFilters,cat:category} : readFilters(key)};
  });
  const value=last.key===key ? last.value : readFilters(key);
  function patch(changes:Partial<Filters>, target=key) {
    const next={...value,...changes};
    set({key:target,value:next});
    try {sessionStorage.setItem(target,JSON.stringify(next))} catch {}
  }
  return {...value,applyAi:(f:AiSearchResult["filters"])=>patch({
      q:f.query || "",cat:f.category || "",days:f.maxDays ?? 0,budget:"",
      minBudget:f.minBudget ?? null,maxBudget:f.maxBudget ?? null
    }),setQ:(q:string)=>patch({q}),setCat:(cat:string)=>patch({cat}),
    setBudget:(budget:string)=>patch({budget,minBudget:null,maxBudget:null}),setSort:(sort:SortKey)=>patch({sort}),
    change:(mode:string)=>patch({mode}),setDays:(days:number)=>patch({days}),setEasy:(easy:boolean)=>patch({easy}),
    selectTaskCategory:(cat:string)=>patch({...initialFilters,cat},"xorus-filters:"+uid+":tasks"),
    reset:()=>patch(initialFilters)};
}
const deadlineName = (n: number) => !n ? "Любой срок" : n === 1 ? "За день" : "До " + n + " дней";
const focusLabels = { customer: "Ищу исполнителей", executor: "Беру задачи", both: "И то, и другое" };
type InterestFocus = keyof typeof focusLabels;
function readInterestMeta(key: string): { saved: boolean; focus: InterestFocus } {
  try {
    const meta = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof meta?.focus === "string" && Object.prototype.hasOwnProperty.call(focusLabels, meta.focus)) {
      return { saved: meta.saved === true, focus: meta.focus };
    }
  } catch { /* Storage may be unavailable. */ }
  return { saved: false, focus: "both" };
}

function Feed(p: { proceed:(goal:Goal)=>void; createService?: boolean|GoalFields; serviceOpened?: () => void; marketMotion: React.RefObject<SilverMemory>; filters: ReturnType<typeof useFeedFilters>; me: Me | null; wide: boolean; onQuestions: () => void }) {
  const [data, setData] = useState<any>(null);
  const {q,setQ}=p.filters;
  const {cat, setCat, budget, setBudget, sort, setSort, mode, change, days, setDays, easy, setEasy} = p.filters;
  const [options, showOptions] = useState(false);
  const [sortSheet, setSortSheet] = useState(false);
  const [down, setDown] = useState("");
  const guest = !p.me;
  useEffect(()=>{productEvent("feed_opened");},[]);
  const market=!!(p.me?.market || data?.market);
  const [catalog,setCatalog]=useState<any[]>([]);
  const [pickServiceId,setPickServiceId]=useState<number|null>(null);
  const [pickedListing,setPickedListing]=useState<any>(()=>{const item=pendingFeedService;pendingFeedService=null;return item;});
  useEffect(()=>{
    const select=()=>{const id=consumeService();if(id)setPickServiceId(id)};
    select();
    window.addEventListener("consultSelection",select);
    return ()=>window.removeEventListener("consultSelection",select);
  },[]);
  const services=useRoute()==="/services" && market;
  useFeedReturn(!!data);
  const [network, setNetwork] = useState(false);
  const [loading,setLoading] = useState(false);
  const [retrying,setRetrying] = useState(false);
  const current = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    if (current.current) return;
    const request = new AbortController();
    current.current = request;
    setLoading(true);
    const result = guest ? readPublicFeed(request.signal, () => setRetrying(true)) : call("/tasks");
    result.then(d => {
      if (request.signal.aborted) return;
      if (!Array.isArray(d.tasks) || !d.stats) throw new ApiError(502, "Не удалось загрузить список задач.");
      setData(d); setDown(""); setNetwork(false);
    }).catch(x => {
      if (request.signal.aborted) return;
      setDown(err(x)); setNetwork(x instanceof ApiError && x.status===0 && navigator.onLine);
    }).finally(() => {
      if (request.signal.aborted) return;
      current.current=null; setLoading(false); setRetrying(false);
    });
  }, [guest]);
  const cancelFeed=useCallback(()=>{
    current.current?.abort();
    current.current=null;
  },[]);
  useEffect(()=>cancelFeed,[load,cancelFeed]);
  usePoll(load, 30000, [guest],false,()=>{
    cancelFeed();
    setRetrying(false);
    load();
  });
  const uid = p.me?.user.id || 0;
  const [saved, toggle] = useFavorites(uid);
  const [serviceSaved,toggleService]=useList<number>("xorus-saved-services:"+uid,"number");
  const [skills,pick]=useList<string>("xorus-skills:"+uid,"string");
  const interestsKey = "xorus-interests:" + uid;
  const metaKey = "xorus-interests-meta:" + uid;
  const [interests] = useList<string>(interestsKey, "string");
  const [interestsMeta, setInterestsMeta] = useState(() => readInterestMeta(metaKey));
  const [editingInterests, setEditingInterests] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [draftCats, setDraftCats] = useState<string[] | null>(null);
  const [draftFocus, setDraftFocus] = useState<InterestFocus | null>(null);
  const selected = draftCats ?? interests;
  const focus = draftFocus ?? interestsMeta.focus;
  const setup = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive=true;
    if(uid)pullUserSync(uid).then(sync=>{
      if(!alive || !sync?.updatedAt || !sync.settings.interestMeta && !sync.interests.length)return;
      try{
        localStorage.setItem(interestsKey,JSON.stringify(sync.interests));
        localStorage.setItem(metaKey,JSON.stringify(sync.settings.interestMeta??{saved:true}));
        setInterestsMeta(readInterestMeta(metaKey));
        window.dispatchEvent(new Event("xorus-list"));
      }catch{}
    });
    setInterestsMeta(readInterestMeta(metaKey));
    setEditingInterests(false);
    setDraftCats(null);
    setDraftFocus(null);
    return ()=>{alive=false};
  }, [metaKey]);

  function saveInterests() {
    const meta = { saved: true, focus };
    try {
      localStorage.setItem(interestsKey, JSON.stringify(selected));
      localStorage.setItem(metaKey, JSON.stringify(meta));
      window.dispatchEvent(new Event("xorus-list"));
      pushUserSync(uid,{interests:selected,settings:{interestMeta:meta}});
      setInterestsMeta(meta);
      setEditingInterests(false);
      setSetupOpen(false);
      setDraftCats(null);
      setDraftFocus(null);
    } catch { toast("Не удалось сохранить интересы в браузере"); }
  }
  const all: any[] = data?.tasks || [];
  const [aiDraft,setAiDraft]=useState<string|null>(null);
  const aiMode=aiDraft!==null;
  const [aiBusy,setAiBusy]=useState(false);
  const [aiError,setAiError]=useState("");
  const [aiRes,setAiRes]=useState<AiSearchResult|null>(null);
  const aiRequest=useRef(0);
  const finderQuery=services ? q : aiDraft ?? q;
  function editAi(text:string|null){
    ++aiRequest.current;
    setAiBusy(false);
    setAiRes(null);
    setAiError("");
    setAiDraft(text);
  }
  function clearAi(){editAi(null);}
  useEffect(()=>{
    clearAi();
    return ()=>{++aiRequest.current;};
  },[uid,services]);
  async function runAiSearch(text=finderQuery){
    const query=text.trim();
    if(query.length<2 || aiBusy)return;
    const request=++aiRequest.current;
    setAiDraft(text);
    setAiBusy(true);
    setAiRes(null);
    setAiError("");
    try {
      const result=await call<AiSearchResult>("/ai/search",{query});
      if(request===aiRequest.current)setAiRes(result);
    } catch(x){
      if(request===aiRequest.current)setAiError(err(x));
    } finally {
      if(request===aiRequest.current)setAiBusy(false);
    }
  }
  const [searches,rememberSearch]=useSearchInterests(uid);
  const searchTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(searchTimer.current),[uid,services]);
  function search(query:string){
    setQ(query);
    clearTimeout(searchTimer.current);
    if(services || query.trim().length<3)return;
    const hits=searchItems(all,query).slice(0,3);
    if(hits.length)searchTimer.current=setTimeout(()=>rememberSearch([hits[0].cat]),650);
  }
  const matches = useMemo(() => recommendations(all, interests, saved, data?.experience ?? p.me?.reputation?.portfolio?.map(x=>({cat:x.cat,n:1})), p.me?.user.role==="teen" && !p.me.reputation?.completed,skills,searches), [all, interests, saved,data,p.me,skills,searches]);
  const reset = p.filters.reset;
  const [svcMode,setSvcMode]=useState("Каталог");
  const browsing=!services || svcMode==="Каталог" || svcMode==="Мои услуги";
  const starters=all.filter(beginner).length;
  const seenKey="xorus-seen:"+uid;
  const previous=useMemo(()=>{try{return Number(localStorage.getItem(seenKey))}catch{return 0}},[seenKey]);
  useEffect(()=>{
    if(services||!all.length)return;
    try{localStorage.setItem(seenKey,String(Math.max(previous,...all.map(t=>t.createdAt))))}catch{}
  },[services,data,seenKey,previous]);
  const {minBudget,maxBudget}=p.filters;
  const customBudget=minBudget!=null || maxBudget!=null;
  const localList = useMemo(() => {
    let l = searchItems(cat ? all.filter(t=>t.cat===cat) : all,q);
    if (mode === "Избранное") l = l.filter(t => saved.includes(t.id));
    if (mode === "Для тебя") {
      l=l.filter(t=>matches.has(t.id));
      if(!q.trim() && sort!=="price"){
        const rank=new Map([...matches.keys()].map((id,i)=>[id,i]));
        l.sort((a,b)=>rank.get(a.id)!-rank.get(b.id)!);
      }
    }
    if (minBudget!=null) l=l.filter(t=>t.price>=minBudget);
    if (maxBudget!=null) l=l.filter(t=>t.price<=maxBudget);
    if (days) l = l.filter(t => t.days <= days);
    if (easy) l = l.filter(beginner);
    if (budget === "lt1") l = l.filter((t) => t.price < 1000); if (budget === "1-3") l = l.filter((t) => t.price >= 1000 && t.price < 3000); if (budget === "gt3") l = l.filter((t) => t.price >= 3000);
    if (sort === "price") l = [...l].sort((a, b) => b.price - a.price);
    if (sort === "cheap") l = [...l].sort((a, b) => a.price - b.price);
    if (sort === "fast") l = [...l].sort((a, b) => a.days - b.days);
    return l;
  }, [all, cat, q, budget, minBudget, maxBudget, sort, days, easy, mode, saved, matches]);
  const taskPage=useMixedPage(uid,!services && mode!=="Для тебя",{q,cat,budget,sort,days,easy,minBudget,maxBudget,ids:mode==="Избранное"?[...saved]:undefined,serviceIds:mode==="Избранное"?[...serviceSaved]:undefined,includeServices:market},data?.stats?.open);
  const list=taskPage.data?.tasks ?? (taskPage.loading || taskPage.error ? [] : localList);
  const pageInfo=taskPage.data;
  const entries=services ? catalog:all;
  const u = p.me?.user;
  const banner = (<>
    {down && data && <DownNote message={down} onRetry={load} loading={loading} network={network} />}
    {p.me && p.me.questions > 0 && <button className="qbanner" onClick={p.onQuestions}><Icon n="shield" s={22} /><span style={{ flex: 1 }}><b>Есть вопросы по проверке</b><br /><span style={{ fontSize: 13, opacity: .8 }}>Ответь, когда будет удобно. Можно отказаться.</span></span><Icon n="chev" s={18} /></button>}
  </>);
  const chips=[
    {label:cat,remove:()=>setCat(""),category:true},
    {label:q.trim()?"«"+q.trim()+"»":"",remove:()=>setQ("")},
    {label:!services && easy?"Без опыта":"",remove:()=>setEasy(false)},
    {label:days?deadlineName(days):"",remove:()=>setDays(0)},
    {label:customBudget?[minBudget!=null?"От "+rub(minBudget):"",maxBudget!=null?"До "+rub(maxBudget):""].filter(Boolean).join(" · "):"",remove:()=>setBudget("")},
    {label:budget?BUDGETS.find(b=>b.k===budget)?.l:"",remove:()=>setBudget("")},
    {label:mode!=="Все"?mode:"",remove:()=>change("Все")},
    {label:sort==="price"?"Дороже":sort==="cheap"?"Дешевле":sort==="fast"?"Сначала короткие":"",remove:()=>setSort("new")}
  ].filter(x=>x.label);
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = panel.current!;
    if (options) dialog.showModal();
    else dialog.close();
    return () => dialog.close();
  }, [options]);
  const [serviceCount,setServiceCount]=useState(-1);
  const total=services ? serviceCount : pageInfo?.total ?? list.length;
  const beginnerCount = useMemo(() => all.filter(beginner).length, [all]);
  const filterActions = <>
    <button className="btn ghost sm" onClick={reset}>{p.wide ? "Сбросить фильтры" : "Сбросить"}</button>
    <button className="btn black sm" onClick={()=>showOptions(false)}>Показать {total} {services ? plural(total,"услугу","услуги","услуг") : plural(total,"объявление","объявления","объявлений")}</button>
  </>;
  const refinements = <dialog ref={panel} className="filter-panel" aria-label="Фильтры"
    onCancel={()=>showOptions(false)} onClick={e=>{if(e.target===panel.current)showOptions(false)}}>
    <div className="refine">
    <header>Фильтры<button aria-label="Закрыть" onClick={()=>showOptions(false)}><Icon n="x"/></button></header>
    {!services && <fieldset className="filter-modes">
      <legend>Подборка</legend>
      <div className="seg has-bubble">
        <SilverBubble />
        {(["Все","Для тебя","Избранное"] as const).map(v => <button key={v} type="button" className={mode===v?"on":""} aria-pressed={mode===v} onClick={()=>change(v)}>{v}</button>)}
      </div>
    </fieldset>}
    <fieldset className="deadline">
      <legend>Срок <span>{deadlineName(days)}</span></legend>
      <div className="has-bubble">
        <SilverBubble />
        {[0, 1, 3, 7, 14].map(n => <label key={n} className={days === n ? "on" : ""}>
          <input type="radio" name="deadline" aria-label={deadlineName(n)} checked={days === n} onChange={() => setDays(n)} />
          <span>{n || "Все"}</span>
        </label>)}
      </div>
    </fieldset>
      <fieldset className="dock-budget">
        <legend>Бюджет</legend>
        <div className="has-bubble">
          <SilverBubble />
          {BUDGETS.map((b) => <button key={b.k} type="button" title={b.l} aria-pressed={budget === b.k} onClick={() => setBudget(b.k)}>
            {b.compact ?? b.l}
          </button>)}
        </div>
      </fieldset>
      {!services && <fieldset className="dock-budget"><legend>Опыт</legend>
        <label className="simple-check filter-toggle">
          <span className="filter-toggle-label">Без опыта{beginnerCount > 0 && <small className="num"> · {beginnerCount}</small>}</span>
          <input type="checkbox" disabled={!beginnerCount && !easy} role="switch" checked={easy} onChange={e=>setEasy(e.target.checked)}/>
        </label>
      </fieldset>}
      <fieldset className="dock-budget"><legend>Сортировка</legend>
      <div className="seg has-bubble" role="group" aria-label="Сортировка">
        <SilverBubble />
        {(["new","price","cheap","fast"] as const).map(k => <button key={k} type="button" className={sort===k?"on":""} aria-pressed={sort===k} onClick={()=>setSort(k)}>{k==="new"?"Новые":k==="price"?"Дороже":k==="cheap"?"Дешевле":"Сначала короткие"}</button>)}

      </div>
      </fieldset>
    {p.wide ? filterActions : <div className="filter-actions">{filterActions}</div>}
    </div>
  </dialog>;
  const grid = <>
    {data?.platform?.notice&&<p className="note ops-notice">{data.platform.notice}</p>}
    {mode === "Для тебя" && (!interestsMeta.saved || editingInterests ? (
      <section ref={setup} className={"for-you-setup" + (!p.wide && !setupOpen ? " is-collapsed" : "")} aria-labelledby="interest-title">
        {!p.wide && <button type="button" className="xm-foryou-toggle" aria-expanded={setupOpen} onClick={() => setSetupOpen(v => !v)}>
          <span>Настроить ленту под себя</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={setupOpen ? "M6 15l6-6 6 6" : "M9 6l6 6-6 6"} /></svg>
        </button>}
        <h2 id="interest-title">Настрой вкладку „Для тебя“</h2>
        <p className="mut">Фокус и 2–3 категории влияют на порядок задач</p>
        <div className="interest-options" role="group" aria-label="Фокус">
          {(Object.keys(focusLabels) as InterestFocus[]).map(key =>
            <button type="button" key={key} className={focus === key ? "btn black sm" : "btn line sm"}
              aria-pressed={focus === key} onClick={() => setDraftFocus(key)}>{focusLabels[key]}</button>)}
        </div>
        <div className="interest-options" role="group" aria-label="Категории">
          {(data?.platform?.cats || CATS).map((cat: string) => {
            const active = selected.includes(cat);
            return <button type="button" key={cat} className={active ? "btn black sm" : "btn line sm"}
              aria-pressed={active} onClick={() => setDraftCats(active ? selected.filter(c => c !== cat) : [...selected, cat])}>{cat}</button>;
          })}
        </div>
        <details>
          <summary>Навыки и история поиска</summary>
          <div className="interest-options">{Object.keys(skillPatterns).map(k =>
            <button type="button" key={k} aria-pressed={skills.includes(k)} className={skills.includes(k) ? "btn black sm" : "btn line sm"} onClick={() => pick(k)}>{k}</button>)}</div>
          {searches.length > 0 && <button className="btn text sm" onClick={() => { clearTimeout(searchTimer.current); rememberSearch([]); }}>Сбросить влияние поиска</button>}
        </details>
        <div className="interest-options">
          <button type="button" className="btn black sm" onClick={saveInterests}>Сохранить</button>
          {!!selected.length && <button type="button" className="btn text sm" onClick={() => setDraftCats([])}>Сбросить</button>}
        </div>
      </section>
    ) : (
      <div className="for-you-bar">
        <div className="interest-summary">
          <strong>{focusLabels[interestsMeta.focus]}</strong>
          {interests.length ? interests.map(cat => <span key={cat}>{cat}</span>) : "Все категории"}
        </div>
        <button type="button" className="btn line sm" onClick={() => setEditingInterests(true)}>Настроить интересы</button>
      </div>
    ))}
    {mode === "Избранное" && <p className="mut">{uid?"Сохранённые задачи и услуги":"Объявления, сохранённые в этом браузере"}{!uid && " без входа"}.</p>}
    {retrying && !data && !down && <div role="status" className="note" style={{marginBottom:12}}>Повторная загрузка ленты…</div>}
    {taskPage.error && <div className="note" role="status">{taskPage.error} <button type="button" className="btn line sm" onClick={taskPage.retry}>Повторить</button></div>}
    <CardGrid className="grid tgrid uw-feed" desktopKey={[cat,sort,mode,q.trim()].join("|")}>
      {taskPage.error ? null : taskPage.loading && data ? <LoadingCards/> : data === null ? (down ? <DownNote big message={down} onRetry={load} loading={loading} network={network} /> : <LoadingCards/>) : list.length ? list.map((t) =>
        <React.Fragment key={t.id}>{t.kind==="service"?<ApprovedListing t={t} saved={serviceSaved.includes(t.serviceId)} toggle={()=>toggleService(t.serviceId)} open={()=>openFeedService(t)} action={()=>openFeedService(t)} actionLabel={t.mine?"Мои услуги":u?.role==="teen"?"Подробнее":"Заказать"} warning={t.paused?"На паузе":undefined}/>:<TaskCard mobile={!p.wide} key={t.id} interestMatch={mode === "Для тебя" && interests.includes(t.cat)} reasons={mode==="Для тебя"?matches.get(t.id):undefined} fresh={!!previous && t.createdAt>previous} canReply={(!u||u.role==="teen") && !unsupportedResult(t.desc)} skill={mode==="Для тебя"?skills.find(k=>skillPatterns[k]?.test(t.title+" "+t.desc+" "+t.cat)):undefined} t={down ? {...t, customerPresence:null} : t} saved={saved.includes(t.id)} toggle={() => toggle(t.id)} />}</React.Fragment>
      ) : mode === "Для тебя" ? <div className="empty" style={{gridColumn:"1 / -1"}}>
        <p>Нет открытых задач по интересам</p>
        <div className="feed-empty-actions">

          <button className="btn line sm" onClick={() => { reset(); change("Все"); }}>Показать все объявления</button>
        </div>
      </div> : <div className="empty" style={{gridColumn:"1 / -1"}}>
        <h3>{mode === "Избранное" ? "Нет сохранённых объявлений" : q.trim() || chips.length ? "Объявления не найдены" : "Нет открытых задач"}</h3>
        
        {mode !== "Все" || q.trim() || chips.length ?
          <button className="btn black sm" onClick={()=>{reset();setQ("");change("Все")}}>Все задачи</button> :
          u && u.role !== "customer" ? <a className="btn black sm" href="#/services">К услугам</a> :
          <button className="btn black sm" onClick={()=>u ? go("/new") : askAuth({kind:"post",route:"/new"})}>Разместить задачу</button>}
      </div>}
    </CardGrid>
    {pageInfo && pageInfo.total > pageInfo.size && <nav className="task-pagination" aria-label="Страницы задач">
      <button className="btn line sm" disabled={pageInfo.page<=1} onClick={()=>{taskPage.go(pageInfo.page-1);document.querySelector(".results-bar")?.scrollIntoView({block:"start"});}}>Назад</button>
      <span>{pageInfo.page} из {Math.ceil(pageInfo.total/pageInfo.size)}</span>
      <button className="btn line sm" disabled={pageInfo.page*pageInfo.size>=pageInfo.total} onClick={()=>{
        taskPage.go(pageInfo.page+1);
        document.querySelector(".results-bar")?.scrollIntoView({block:"start"});
      }}>Далее</button>
    </nav>}
  </>;
  const count=!services && !cat && !q.trim() && !days && !budget && !customBudget && !easy ? pageInfo?.total ?? entries?.length ?? 0 : entries?.length ?? 0;
  const categories = data?.cats || data?.platform?.cats || CATS;
  const showCategories = browsing;
  const visibleChips = !p.wide && showCategories && categories.includes(cat)
    ? chips.filter(chip => !chip.category)
    : chips;
  const [passHover, setPassHover] = useState<any>(null);
  const passAll = useMemo(() => [...(entries ?? [])].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)), [entries]);
  const passMax = passAll.reduce((max, task) => Math.max(max, task.price), 0);
  const passTickerTasks = useMemo(() => passAll.slice(0, 8), [passAll]);
  const vx5Tone = (c: string) => ({
    "ТГ-боты": "#111318",
    "Превью и дизайн": "#505763",
    "Монтаж": "#737b86",
    "Игры и Discord": "#2c313c",
    "Оформление": "#3f4652",
    "Тексты": "#616975",
  }[c] || "#646974");
  const onVx5Move = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
    e.currentTarget.style.setProperty("--rx", nx.toFixed(3));
    e.currentTarget.style.setProperty("--ry", ny.toFixed(3));
    e.currentTarget.style.setProperty("--gx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
    e.currentTarget.style.setProperty("--gy", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
  };
  const onVx5Leave = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty("--rx", "0");
    e.currentTarget.style.setProperty("--ry", "0");
    e.currentTarget.style.setProperty("--gx", "26%");
    e.currentTarget.style.setProperty("--gy", "20%");
    setPassHover(null);
  };
  const testMoney = p.me?.testMoney ?? data?.testMoney ?? true;
  const paymentLabel = testMoney ? "Тестовый режим · без выплат" : "Защищённая сделка";
  const featuredAboveFilters = p.wide && !services;
  const showFeaturedTasks = p.wide && browsing && (!services || svcMode === "Каталог") && passAll.length >= 3;
  const feedStats = data?.stats;
  const featured = ((featuredAboveFilters || showFeaturedTasks) && <div className={featuredAboveFilters ? "feed-featured feed-featured--top" : "feed-featured"}>
    <section className="feed-hero feed-hero--vx5" onPointerMove={onVx5Move} onPointerLeave={onVx5Leave} style={passHover ? ({ "--sync-tone": vx5Tone(passHover.cat) } as React.CSSProperties) : undefined}>

      <div className="vx5-stage">
        <div className="feed-hero-copy">
          {featuredAboveFilters ? <>
            <h1>Лента задач</h1>
            <p className="test-status">{paymentLabel}</p>
            {!u && list.length > 0 && <button className="btn black sm" onClick={()=>askAuth({kind:"post",route:"/new"})}>Разместить задачу</button>}
            {feedStats && <div className="feed-stats num">
              <span><FeedNumber value={feedStats.open} /> {plural(feedStats.open, "задача", "задачи", "задач")}</span>
              {feedStats.paid > 0 && <span>{testMoney ? "В тесте" : "Выплачено"} <FeedNumber money value={feedStats.paid} /></span>}
              {feedStats.open > 0 && <span>Средний бюджет <FeedNumber money value={feedStats.avg} /></span>}
            </div>}
          </> : <h2>{services ? "Подборка услуг" : "Подборка задач"}</h2>}
        </div>
        {p.wide && showFeaturedTasks && (
          <Suspense fallback={null}><HeroPassCarousel
            key={services ? "svc" : "tasks"}
            services={services}
            tasks={passAll}
            count={count}
            maxPrice={passMax}
            tone={vx5Tone}
            onOpenTask={(id) => (services ? setPickServiceId(id) : go("/task/" + id))}
            onHoverTask={setPassHover}
          /></Suspense>
        )}
        {p.wide && <div className={"vx5-sculp" + (passHover ? " glowing" : "")}><Sculpture /></div>}
      </div>
      {p.wide && showFeaturedTasks && passTickerTasks.length >= 6 && <div className="vx5-hairline" aria-label="Живая лента предложений и условий">
        <div className="vx5-hairline-track">
          {[0, 1].map(copy => <React.Fragment key={copy}>
            {passTickerTasks.map(t => <React.Fragment key={copy + "-" + t.id}>
              <button type="button" className="vx5-hl-task" onClick={() => (services ? setPickServiceId(t.id) : go("/task/" + t.id))}>
                <i className="vx5-hl-dot" style={{ background: vx5Tone(t.cat) }} aria-hidden="true" />
                <span className="vx5-hl-title">{t.title}</span>
                <span className="vx5-hl-dash">—</span>
                <strong className="num">{t.price.toLocaleString("ru-RU")} ₽</strong>
              </button>
              <span className="vx5-hl-sep" aria-hidden="true">·</span>
            </React.Fragment>)}
          </React.Fragment>)}
        </div>
      </div>}
    </section>
    {!p.wide && showFeaturedTasks && (
      <MobileTopShowcase
        items={passAll}
        services={services}
        onOpen={(id) => {
          if (!services) {const top=document.querySelector<HTMLElement>(".mobile-top-deck");if(top)rememberCard(id,top);go("/task/" + id);}
          else setPickServiceId(id);
        }}
      />
    )}
  </div>);
  const tools = browsing && (
      <div className="feed-tools">
        <Finder category={p.wide ? undefined : cat} query={finderQuery} change={!services && aiMode ? editAi : search} ai={services?undefined:{
          active:aiMode || !!aiRes,busy:aiBusy,
          onToggle:()=>{
            if(finderQuery.trim().length>=2)void runAiSearch();
            else if(aiMode)clearAi();
            else setAiDraft(q);
          },
          onClear:()=>{clearAi();search("");},
          onSubmit:()=>void runAiSearch()
        }} onSearch={cat=>{
          if(!services){clearTimeout(searchTimer.current);rememberSearch([cat]);}
        }} uid={uid} route={services ? "/services" : "/"} mobile={!p.wide} hits={data ? list : undefined} onService={openFeedService} onCommand={openPalette} />
        <button className="filters-button" aria-label="Фильтры" aria-expanded={options} onClick={() => showOptions(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 7h5m5 0h10M2 17h11m5 0h4" /><circle cx="9.5" cy="7" r="2.5" /><circle cx="15.5" cy="17" r="2.5" /></svg>
          {!p.wide && chips.length > 0 && <span className="filter-count">{chips.length}</span>}
          <span className="filters-label">Фильтры{chips.length > 0 && " · " + chips.length}</span>
        </button>
      </div>
  );
  return <main className="page feed">
    {banner}
    {!!uid && !services && <GuestBookmarks key={uid} uid={uid}/>}
    {p.wide ? <>
    {services && <header className="feed-entry"><div><h1>Услуги</h1><p>{paymentLabel}</p></div></header>}
    {featuredAboveFilters && featured}
    <div className="feed-controls">
      <div className="feed-modes">
        {services && market && p.wide && <nav className="market-switch has-bubble" aria-label="Раздел ленты">
          <SilverBubble memory={p.marketMotion} />
          <a href="#/" aria-current={!services ? "page" : undefined}><Icon n="case" s={16} />Задачи</a>
          <a href="#/services" aria-current={services ? "page" : undefined}><Icon n="grid" s={16} />Услуги</a>
        </nav>}
        {!services && <div className="discovery-tabs has-bubble">
          <SilverBubble />
          {["Все", "Для тебя", "Избранное"].map(v => <button key={v} type="button" aria-pressed={mode === v} onClick={() => change(v)}>{v}</button>)}
        </div>}
      </div>
      {tools}
    </div>
    </> : <>
    {featured}
    <div className="x-title">
      <div><h1>{services?"Услуги":"Лента"}</h1><small>{paymentLabel}</small></div>
      {services && market && <nav className="market-switch has-bubble" aria-label="Раздел ленты">
        <SilverBubble memory={p.marketMotion}/>
        <a href="#/" aria-current={!services?"page":undefined}>Задачи</a>
        <a href="#/services" aria-current={services?"page":undefined}>Услуги</a>
      </nav>}
    </div>
    {showCategories && <SearchDock cat={cat} cats={categories} select={setCat}>
      {tools}
    </SearchDock>}
    </>}
    {!services && (aiMode || aiBusy || aiRes) && (
      <>
      <OperationPill phase={aiBusy?"processing":aiError?"error":aiRes?"success":"idle"}
        label={aiBusy?"Подбираем задачи…":aiError?"Не удалось подобрать":aiRes?"Подбор готов":"Ждём запрос"}
        onRetry={()=>void runAiSearch()}/>
      {aiError&&<p className="mut">{aiError}</p>}
      {!aiBusy && (aiRes ? <Suspense fallback={<InlineFallback />}><AiSearchResultsPanel res={aiRes} onReset={clearAi} onApply={filters=>{
        p.filters.applyAi(filters);
        clearAi();
        toast("Фильтры ИИ-поиска применены");
      }}/></Suspense> :
      <div className="ai-hint">
        <div className="ai-examples">
          {["Монтаж шортсов до 2000 ₽","ТГ-бот за 3 дня","Превью для YouTube"].map(example=>
            <button type="button" className="ai-chip" key={example} onClick={()=>runAiSearch(example)}>{example}</button>
          )}
        </div>
        <button type="button" className="ai-reset" aria-label="Сбросить ИИ" onClick={clearAi}><Icon n="x" s={16}/></button>
      </div>
      )}
      </>
    )}
    {p.wide && showCategories && <div className="category-scroll">
      <div className="category-track">
        <SilverBubble />
        {["", ...categories].map(c =>
          <button key={c} data-cat={c || undefined} className={"chip" + (cat === c ? " on" : "")} aria-pressed={cat === c} onClick={() => setCat(cat === c ? "" : c)}>
            <CategoryIcon name={c || undefined} />{c || "Все"}
          </button>)}
      </div>
    </div>}
    {!services && !aiMode && !aiRes && <GoalPath key={uid} uid={uid} cats={data?.platform?.cats || CATS}
      {...{cat,days,minBudget,maxBudget}} proceed={p.proceed}
      openService={row=>openFeedService({...row,serviceId:row.id})}/>}
    {refinements}
    {(browsing || (services && p.wide)) && <>
    <div className="results-bar xref-bar">
      {services && p.wide && <div id="svc-tabs-slot" className="svc-tabs-slot" />}
      <b className="xref-count num" role="status">
        {down && !data || taskPage.error ? "Нет данных" : data === null || (!services && taskPage.loading) || (services&&serviceCount<0) ? <><XLoader h={14} />Загружаем…</> : total + " " + (services ? plural(total, "услуга", "услуги", "услуг") : plural(total, "объявление", "объявления", "объявлений"))}{cat ? " · " + cat : ""}
      </b>
      <div className="xref-sort" role="group" aria-label="Быстрая сортировка">
        <SilverBubble />
        {(["new", "price", "cheap"] as const).map(k => (
          <button key={k} type="button" className={"xref-sort-btn" + (sort === k ? " on" : "")} aria-pressed={sort === k} onClick={() => setSort(k)}>
            {k === "new" ? "Новые" : k === "price" ? "Дороже" : "Дешевле"}
          </button>
        ))}
        {chips.length > 0 && <button type="button" className="xref-sort-reset" onClick={reset}>Сбросить</button>}
      </div>
    </div>
    {visibleChips.length > 0 && <div className="applied-filters">
      {visibleChips.map(({ label, remove }, i) => <button key={i} className={!services && mode !== "Все" && label === mode ? "applied-mode" : ["Дороже","Дешевле","Сначала короткие"].includes(label || "") ? "applied-sort" : undefined} onClick={remove} aria-label={"Убрать фильтр " + label}>
        <span>{label}</span><Icon n="x" s={13} />
      </button>)}
    </div>}
    </>}
    {!p.wide && (browsing || services) && <div className="xm-feed-tops" role="toolbar" aria-label="Подборка и сортировка">
      {services && <div id="svc-tabs-slot" className="svc-tabs-slot" />}
      {!services && <div className="xm-feed-modes" role="group" aria-label="Подборка">
        {(["Все", "Для тебя", "Избранное"] as const).map(v => <button key={v} type="button" className={mode === v ? "on" : ""} aria-pressed={mode === v} onClick={() => change(v)}>{v}</button>)}
      </div>}
      <button type="button" className="xm-sort-btn" aria-haspopup="dialog" aria-expanded={sortSheet} onClick={() => setSortSheet(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 4v16M8 4 5 7M8 4l3 3M16 20V4M16 20l-3-3M16 20l3-3"/></svg>
        <span>{sort === "price" ? "Дороже" : sort === "cheap" ? "Дешевле" : sort === "fast" ? "Короткие" : "Новые"}</span>
      </button>
    </div>}
    {!p.wide && <Sheet open={sortSheet} onClose={() => setSortSheet(false)} label="Сортировка">
      <div className="xm-sort-sheet">
        <h2>Сортировка</h2>
        {([["new", "Новые"], ["price", "Дороже"], ["cheap", "Дешевле"], ["fast", "Сначала короткие"]] as const).map(([k, label]) =>
          <button key={k} type="button" className={sort === k ? "on" : ""} aria-pressed={sort === k} onClick={() => { setSort(k); setSortSheet(false); }}>
            <span>{label}</span>
            {sort === k && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7"/></svg>}
          </button>)}
      </div>
    </Sheet>}
    {services ?
      <div className="feed-swap" key={"svc|"+uid}><Services publish={()=>askAuth({kind:"publishService",route:"/services"})} resetFilters={()=>{reset();setQ("")}} createService={p.createService} serviceOpened={p.serviceOpened} pickId={pickServiceId} pickedListing={pickedListing} onPickHandled={() => {setPickServiceId(null);setPickedListing(null)}} onMode={setSvcMode} onCount={setServiceCount} onCatalog={setCatalog} role={u?.role} consent={u?.consent && (p.me?.eligibility?.orderAllowed ?? true)} cats={data?.platform?.cats || CATS} {...{ q, cat, budget, days, sort }} login={() => askAuth({ kind: "post", route: "/services" })} /></div>
      : grid}
    {!featuredAboveFilters && p.wide && featured}
    <footer className="feed-footer"><a href="#/how-it-works">Как это работает</a></footer>
  </main>;
}

const defaultReply = "";
const replyDraftKey=(uid:number,taskId:number)=>"xorus-draft:"+uid+":reply:"+taskId;
const emptyReply={reply:"",inquiry:"",sample:"",clarification:"",amount:"",days:"",updatedAt:0};
type ReplyDraft=typeof emptyReply;
function parseReplyDraft(value:unknown):ReplyDraft {
  if(!value || typeof value!=="object")return emptyReply;
  const draft={...emptyReply,...value};
  return Object.keys(emptyReply).every(k=>typeof draft[k as keyof ReplyDraft]===typeof emptyReply[k as keyof ReplyDraft]) ? draft : emptyReply;
}
function readReplyDraft(uid:number,taskId:number) {
  try {return parseReplyDraft(JSON.parse(sessionStorage.getItem(replyDraftKey(uid,taskId))||"null"));}
  catch{return emptyReply;}
}
function TaskDetail(p: { id: number; me: Me | null; onReport: (t: { taskId: number }) => void; asDrawer: boolean }) {
  const requestConsent=useParentConsent();
  useTaskOpening(p.id,p.asDrawer);
  useEffect(() => {
    if (!p.asDrawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") go("/"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.asDrawer]);
  const [d, setD] = useState<any>(null); const [reply, setReply] = useState(defaultReply); const [busy, setBusy] = useState(false); const [e, setE] = useState("");
  const uid = p.me?.user.id ?? 0; const isTeen = p.me?.user.role === "teen";
  const [question, setQuestion] = useState(false);
  const [replyStarted,beginReply]=useState(false);
  const restoreReply=useRef(false);
  const [bid,setBid]=useState<{amount:string;days:string}|null>(null);
  const [sample,setSample]=useState("");
  const [clarification,setClarification]=useState("");
  const [titles,setTitles]=useState<string[]>([]);
  useEffect(()=>{
    let current=true;
    setTitles([]);
    if(isTeen) call<{items:{title:string}[]}>("/users/"+uid+"/portfolio")
      .then(({items})=>{if(current)setTitles(items.map(item=>item.title));}).catch(()=>{});
    return ()=>{current=false};
  },[uid,isTeen]);
  const portfolio=[...new Set([...titles,...(p.me?.reputation?.portfolio ?? []).map(item=>item.title)])];
  const [inquiryText, setInquiryText] = useState("");
  const text = question ? inquiryText : reply;
  const latestDraft=useRef(emptyReply);
  const draftName="reply:"+p.id;
  const storeDraft=(draft:ReplyDraft)=>{
    latestDraft.current=draft;
    try {sessionStorage.setItem(replyDraftKey(uid,p.id),JSON.stringify(draft));} catch {}
  };
  const saveReply=(patch:Partial<ReplyDraft>)=>{
    const draft={...latestDraft.current,...patch,updatedAt:Math.max(Date.now(),latestDraft.current.updatedAt+1)};
    storeDraft(draft);
    if(isTeen)pushUserSync(uid,{drafts:{[draftName]:draft}});
  };
  const setText = (value:string) => {
    (question ? setInquiryText : setReply)(value);
    saveReply(question?{inquiry:value}:{reply:value});
  };
  const changeBid=(value:typeof bid)=>{
    setBid(value);
    saveReply(value??{amount:"",days:""});
  };
  const changeSample=(value:string)=>{setSample(value);saveReply({sample:value});};
  const [saved, toggle] = useFavorites(uid);
  useEffect(() => {
    let active=true;
    setD(null); setE(""); beginReply(false); setQuestion(false);
    const apply=(draft:ReplyDraft)=>{
      storeDraft(draft);
      setReply(draft.reply); setInquiryText(draft.inquiry);
      setSample(draft.sample); setClarification(draft.clarification);
      setBid(draft.amount||draft.days?{amount:draft.amount,days:draft.days}:null);
    };
    apply(readReplyDraft(uid,p.id));
    if(isTeen)pullUserSync(uid).then(sync=>{
      if(!active || !sync)return;
      const remote=parseReplyDraft(sync.drafts[draftName]);
      const local=latestDraft.current;
      if(remote.updatedAt>local.updatedAt)apply(remote);
      else if(local.updatedAt>remote.updatedAt)pushUserSync(uid,{drafts:{[draftName]:local}});
    });
    return ()=>{active=false;};
  }, [p.id, uid]);
  const [detailError,setDetailError]=useState("");
  const [attempt,retryDetail]=useState(0);
  useReconnect(()=>retryDetail(n=>n+1),!!detailError);
  useEffect(()=>{
    let current=true;
    setDetailError("");
    call((uid ? "/tasks/" : "/public/tasks/") + p.id)
      .then(result=>{if(current)setD(result);})
      .catch(x=>{if(current)setDetailError(err(x));});
    return ()=>{current=false;};
  },[p.id,uid,attempt]);
  // Keep the draft and the rest of the form intact when presence refreshes.
  const canRefresh = !!d?.task && "customerPresence" in d.task;
  useEffect(() => {
    if (!canRefresh) return;
    let active = true;
    const update = () => {
      if (document.visibilityState !== "visible") return;
      call((uid ? "/tasks/" : "/public/tasks/") + p.id).then(result => {
        if (active) setD((current: any) => current && ({ ...current, task: { ...current.task, customerPresence: result.task.customerPresence } }));
      }).catch(() => {
        if (active) setD((current: any) => current && ({ ...current, task: { ...current.task, customerPresence: null } }));
      });
    };
    const timer = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [canRefresh, uid, p.id]);
  // после входа из окна «Войди, чтобы откликнуться» возвращаемся сюда и подставляем то, что человек уже написал
  useEffect(() => {
    const i = pendingIntent;
    if (isTeen && i && (i.kind === "respond" || i.kind === "write") && i.taskId === p.id) { if (i.kind === "write") setInquiryText(i.text ?? "");
      else setReply(i.text ?? defaultReply);
      setQuestion(i.kind === "write"); beginReply(true); restoreReply.current=true;
      saveReply(i.kind==="respond"?{reply:i.text??""}:{inquiry:i.text??""});
      pendingIntent = null; toast("Проверь сообщение перед отправкой"); }
  }, [uid, p.id]);
  const warning=listingWarning(text);
  const [help,showHelp]=useState<any>();
  const [submitted,setSubmitted]=useState<{id:number;uid:number;chatId:number}|null>(null);
  useEffect(()=>{
    if(!submitted)return;
    if(submitted.id!==p.id || submitted.uid!==uid){setSubmitted(null);return;}
    const timer=setTimeout(()=>{
      setD((current:any)=>current && {...current,chatId:submitted.chatId,inquiry:false});
      call("/tasks/"+p.id).then(result=>setD((current:any)=>current?.task.id===result.task.id ? result : current)).catch(()=>{});
      setSubmitted(null);
    },700);
    return ()=>clearTimeout(timer);
  },[submitted,p.id,uid]);
  const respond = async () => {
    if(requestConsent){requestConsent();return false}
    if(warning || busy || submitted || p.me?.eligibility?.orderAllowed===false)return false;
    setBusy(true); setE("");
    try {
      const message=text.trim() || (question ? "" : "Могу выполнить задачу в срок. Обсудим детали в чате.");
      const r:any=await call("/tasks/"+p.id+"/respond",{text:message,...(question ? {question:true} : {...bid,sample:sample.trim() || undefined,question:clarification.trim() || undefined})});
      if(r.kupol==="help"){showHelp(r);setText("");return false;}
      saveReply(emptyReply);
      if(question)go("/chats/"+r.chatId);
      else setSubmitted({id:p.id,uid,chatId:r.chatId});
      return true;
    } catch(x){setE(err(x));return false;}
    finally {setBusy(false);}
  };
  const t = d?.task;
  const field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    if (t?.id===p.id && restoreReply.current) {
      restoreReply.current=false;
      field.current?.scrollIntoView({block:"center"});
    }
    if(t?.id===p.id && quickReplyId===p.id){
      quickReplyId=0;
      field.current?.focus();
      field.current?.scrollIntoView({block:"center"});
    }
  },[t?.id,p.id]);
  const compact = useCompactLayout();
  const shareable=!!t && t.id===p.id && !t.privateOrder && (!p.me||t.status==="open");
  useEffect(()=>{if(shareable){recordView(uid,p.id);productEvent("task_opened",String(p.id));}},[shareable,uid,p.id]);
  function startReply() {
    if(requestConsent)return requestConsent();
    setQuestion(false); beginReply(true);
    field.current?.focus({preventScroll:true});
    field.current?.scrollIntoView({block:"center"});
  }
  const { wide } = useWide();
  const eligible = !!t && !t.responsesFull && (!p.me || isTeen) && !d.chatId && (!t.status || t.status === "open");
  const previewReply = compact && eligible && !question && !replyStarted;
  const questionButton = !p.me
    ? <button className="btn ghost wide task-question" style={{ marginTop: 8 }} onClick={() => askAuth({ kind: "write", route: "/task/" + p.id, taskId: p.id, text: text === defaultReply ? "" : text })}>Задать вопрос</button>
    : !d?.chatId && <button className="btn ghost wide task-question" style={{marginTop:8}} disabled={busy || !!submitted} onClick={() => setQuestion(!question)}>{question ? "Перейти к отклику" : "Задать вопрос"}</button>;
  const replyAction = (action: React.ReactNode) =>
    previewReply ? null : !wide && (replyStarted || question || !eligible)
      ? <div className="task-sticky-action">{action}</div>
      : action;
  const body = !t ? <div className="empty">{detailError ? <><p role="status">{detailError}</p><a className="btn line sm" href="#/">К ленте задач</a></> : <><XLoader />Загружаем…</>}</div> : (
    <div className="view brief-contract">
      <div className="task-tools">
        <button className="iconbtn" aria-label="Назад" onClick={closeTask}><Icon n={p.asDrawer ? "x" : "back"} /></button>
        {compact && <div className="brief-meta"><span>{t.cat}</span>{ago(t.createdAt)}</div>}
        <Bookmark active={saved.includes(t.id)} toggle={() => toggle(t.id)} />
        {shareable && <ShareTask task={t}/>}
        {!p.me || p.me.user.role !== "customer" || t.customerId !== p.me.user.id ? <button className={compact ? "iconbtn" : "btn text sm"} aria-label="Пожаловаться" onClick={() => p.me ? p.onReport({ taskId: t.id }) : askAuth({ kind: "report", route: "/task/" + t.id })}><Icon n="flag" s={16} />{!compact && " Пожаловаться"}</button> : t.status === "open" ? <button className="btn text sm" onClick={async () => { if (!confirm("Снять задачу с публикации? Исполнители больше не смогут откликнуться.")) return; try { await call("/tasks/" + t.id + "/close", {}); toast("Задача снята"); go("/profile"); } catch (x) { toast(err(x)); } }}>Снять задачу</button> : null}
      </div>
      <TaskContract compact={compact} t={t} rates={d.rates} beginner={beginner(t)}/>
      <div className="card fill task-author" style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0" }}><Avatar name={t.customer} size={compact ? 36 : 44} img={t.customerAvatar}/><div><b>{t.customer}{t.verified ? " ✓" : ""}</b><CustomerPresence value={t.customerPresence}/><History info={t.reputation} compact={!wide}/>{compact ? <small>Сделок: {t.customerPaidDeals ?? 0} · Отклики: {t.responsesCount}/{t.responsesLimit ?? 15}{t.customerAvgReplyMin != null && " · Ответ " + fmtReplyMin(t.customerAvgReplyMin)}</small> : <TaskSignals task={t}/>}</div></div>

      {p.me && t.customerId === uid && !t.privateOrder && (
        <TaskManagePanel
          task={t}
          revisions={d.revisions || []}
          onUpdated={() => {
            call("/tasks/" + p.id).then(res => setD(res)).catch(() => {});
          }}
        />
      )}
      {p.me?.market && p.me.user.role==="customer" && t.customerId===uid && !t.privateOrder && <Candidates id={p.id}/>}
      {(!p.me || isTeen) && (!t.status || t.status === "open" || d.chatId) && <>
        {d.chatId && !d.inquiry && <div className="brief-confirmed">Отклик отправлен · ждём ответа заказчика</div>}
        {d.chatId && <button className="btn line wide" style={{marginTop:16}} onClick={() => go("/chats/" + d.chatId)}>Открыть чат</button>}
        {unsupportedResult(t.desc) && <p className="note">Уточни формат у заказчика. {deliveryHelp}</p>}
        {!t.responsesFull && (!d.chatId || d.inquiry) && <>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="task-reply">{question ? "Вопрос заказчику" : "Сообщение заказчику"}</label>
            {!compact && !question && <div className="quick-reply-templates">
              <span className="mut">Быстрый шаблон отклика</span>
              <div className="quick-reply-row">
                {getReplyTemplates(t.cat).map(tpl => <button type="button" className="btn line sm" key={tpl.label}
                  onClick={() => { setText(tpl.text); beginReply(true); field.current?.focus(); }}>{tpl.label}</button>)}
              </div>
            </div>}
            <textarea id="task-reply" ref={field} onFocus={()=>beginReply(true)} className="input" rows={3} value={text} maxLength={500}
              placeholder={question ? "Вопрос по задаче" : "План работы и срок сдачи"}
              onChange={x => setText(x.target.value)}/>
          </div>
          <Warning text={warning}/>
          <SafetyHelp result={help} close={()=>showHelp(undefined)}/>
          {e && <div className="err">{e}</div>}
          {requestConsent ? replyAction(<button className="btn black wide" onClick={requestConsent}>{question?"Отправить вопрос":"Откликнуться"}</button>) : p.me?.eligibility?.orderAllowed===false ? <p className="note">
            Для новых сделок заверши проверки в <a href="#/profile">профиле</a>.
          </p> : !p.me ? <>
            {replyAction(<button className="btn black wide" disabled={unsupportedResult(t.desc)} onClick={() => askAuth({ kind: "respond", route: "/task/" + p.id, taskId: p.id, text })}>Продолжить отклик</button>)}
            {!previewReply && questionButton}
            <p className="mut">Войди, чтобы отправить сообщение. Текст сохранится.</p>
          </> : <>
            {!previewReply && !question && <>
              <label className="field"><span>Пример похожей работы (по желанию)</span>
                <textarea className="input" rows={2} maxLength={300} value={sample} onChange={e=>changeSample(e.target.value)}/>
              </label>
              {!!portfolio.length && <div className="trust-actions-row">{portfolio.map(title=>
                <button key={title} type="button" aria-pressed={sample===title} onClick={()=>changeSample(title.slice(0,300))}>{title}</button>)}</div>}
              <label className="field"><span>Уточняющий вопрос заказчику (по желанию)</span>
                <textarea className="input" rows={2} maxLength={300} value={clarification} onChange={e=>{setClarification(e.target.value);saveReply({clarification:e.target.value});}}/>
              </label>
            </>}
            {!previewReply && p.me.market && !question && <>
              <label className="simple-check"><input type="checkbox" checked={!!bid} onChange={()=>changeBid(bid?null:{amount:String(t.price),days:String(t.days)})}/>Предложить свою цену и срок</label>
              {bid && <Terms price={bid.amount} days={bid.days} change={(amount,days)=>changeBid({amount,days})}/>}
            </>}
            {question && <p className="mut">{d.questionsEnabled ? "Вопрос не считается откликом. Отклик доступен позже." : "Вопрос откроет чат и засчитается как отклик."}</p>}
            {replyAction(p.me.user.consent && !question && !warning && !unsupportedResult(t.desc)
              ? <ContractSwipeAction key={t.id} onConfirm={respond}/>
              : <button className="btn black wide" disabled={busy || !!warning || !p.me.user.consent || !question || !text.trim()} onClick={respond}>
                {!p.me.user.consent ? "Нужно согласие родителя" : question ? "Отправить вопрос" : "Отклик недоступен"}
              </button>)}
            {!previewReply && questionButton}
          </>}
        </>}
      </>}
      {!wide && t.responsesFull && !d.chatId && <div className="task-sticky-action">
        <button className="btn black wide" disabled>Отклики набраны</button>
      </div>}
      {eligible && !question && !replyStarted && <div className="task-sticky-action task-preview-actions">
        {previewReply && p.me?.eligibility?.orderAllowed !== false && questionButton}
        <button className="btn black wide" type="button" disabled={unsupportedResult(t.desc)} onClick={startReply}>Откликнуться</button>
      </div>}
    </div>
  );
  return body;
}

const CATS = ["ТГ-боты", "Превью и дизайн", "Монтаж", "Игры и Discord", "Оформление", "Тексты"];
function HelpScreen(p: { help: any; onQuestions?: () => void; hasQuestions?: boolean }) {
  return (
    <div className="help" role="region" aria-label="Помощь">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><span className="iconbtn" style={{ background: "#111", color: "#fff" }}><Icon n="shield" /></span><div><div className="eyebrow">Купол</div><b style={{ fontSize: 19 }}>{p.help.title}</b></div></div>
      <p style={{ margin: "12px 0 4px", fontSize: 15.5, lineHeight: 1.5 }}>{p.help.text}</p>
      <div className="mut">Экстренные номера и линии поддержки:</div>
      {p.help.phones.map((x: any) => <a key={x.n} className="phone" href={"tel:" + x.n.replace(/-/g, "")}><b className="num">{x.n}</b><span>{x.d}</span></a>)}
      {p.hasQuestions && <button className="btn line wide" style={{ marginTop: 12 }} onClick={p.onQuestions}>Ответить на вопросы</button>}
    </div>
  );
}
function ResponsePill({status}:{status:Chat["responseStatus"]}) {
  const labels={new:"Новый отклик",viewed:"Просмотрен",shortlisted:"В шорт-листе",declined:"Отклонён",closed:"Задача закрыта"};
  return status ? <span className="trust-pill">{labels[status]}</span> : null;
}

function ChatAgreement({chat:c,uid,active,busy,act}:{chat:Chat & {
  role:string; negotiable:boolean; task:{price:number;days:number}; bid?:{amount:number;days:number}
};uid:number;active:boolean;busy:boolean;act:(path:string,body?:object)=>Promise<unknown>}) {
  const [editing,edit]=useState(false);
  const t=c.terms;
  const accepted=c.deal?.stage==="accepted" ? c.deal : null;
  const available=active && !c.withdrawn && (c.negotiable || !!accepted);
  const path="/chats/"+c.id;
  if(!available && (!t || c.deal?.terms)) return null;
  return <section className="agreement">
    {t && !c.deal?.terms && <div className="agreement-card">
      <strong>{t.confirmedBy ? "Условия зафиксированы · база для Купола" : "Предложены условия сделки"}</strong>
      <p>{t.scope}</p>
      <b>{t.price} ₽ · {t.days} дн. · Правок: {t.revisions}</b>
      {available && !t.confirmedBy && t.proposedBy===uid && <div className="mut">Ждём подтверждения собеседника</div>}
    </div>}
    <div className="trust-actions-row">
      {available && c.negotiable && c.role==="customer" && c.responseStatus && c.responseStatus!=="closed" &&
        (["shortlisted","declined"] as const).map(status=><button key={status} disabled={busy} aria-pressed={c.responseStatus===status}
          onClick={()=>act(path+"/response-status",{status})}>{status==="shortlisted"?"В шорт-лист":"Отклонить"}</button>)}
      {available && !t?.confirmedBy && <>
        {t && t.proposedBy!==uid && !editing && <button disabled={busy} onClick={()=>act(path+"/terms/confirm",{proposedAt:t.proposedAt})}>Подтвердить условия</button>}
        <button aria-expanded={editing} onClick={()=>edit(!editing)}>{editing?"Свернуть":t?"Изменить":"Зафиксировать условия"}</button>
      </>}
    </div>
    {available && editing && !t?.confirmedBy && <form className="agreement-card" onSubmit={async e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      if(await act(path+"/terms",{scope:f.get("scope"),price:Number(f.get("price")),days:Number(f.get("days")),revisions:Number(f.get("revisions"))})) edit(false);
    }}>
      <label>Что входит в результат<textarea name="scope" rows={3} required minLength={5} maxLength={600} defaultValue={t?.scope}/></label>
      <div className="agreement-numbers">
        <label>Цена, ₽<input name="price" type="number" required min={TASK_MIN} max={50000} readOnly={!!accepted} defaultValue={accepted?.amount ?? t?.price ?? c.bid?.amount ?? c.task.price}/></label>
        <label>Срок, дн.<input name="days" type="number" required min={1} max={90} readOnly={!!accepted} defaultValue={accepted?.days ?? t?.days ?? c.bid?.days ?? c.task.days}/></label>
        <label>Правок включено<input name="revisions" type="number" required min={0} max={20} defaultValue={t?.revisions ?? 2}/></label>
      </div>
      <button className="btn black" disabled={busy}>Предложить условия</button>
    </form>}
  </section>;
}

function ChatList(p: { chats: any[]; active?: number }) {
  const compact = useCompactLayout();
  if (!p.chats.length) return <div className="empty"><XWatermark />Нет чатов.</div>;
  return (
    <div className="chatlist">
      {p.chats.map((c) => (
        <a key={c.id} className={"ci" + (p.active === c.id ? " on" : "")} href={"#/chats/" + c.id}>
          <Avatar name={c.other} size={40} img={c.otherAvatar} />
          {compact ? <div className="conversation">
            <div><b>{c.other || c.title}</b><time>{ago(c.lastAt)}</time></div>
            <div><span className="preview">{c.blocked ? "Общение ограничено" : c.frozen ? "На проверке" : c.last || c.title}</span>
              {c.unreadCount > 0 ? <span className="xunread-badge" aria-label={"Непрочитанных: " + c.unreadCount}>{c.unreadCount}</span> : <ResponsePill status={c.responseStatus}/>}
            </div>
          </div> : <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><span className="t"><Nick name={c.other} role={c.otherRole} /></span><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{c.unreadCount > 0 && <span className="xunread-badge" aria-label={"Непрочитанных: " + c.unreadCount}>{c.unreadCount}</span>}<span className="mut" style={{ fontSize: 12 }}>{ago(c.lastAt)}</span></span></div>
            <div className="l" style={{ fontWeight: 600, color: "var(--text)", fontSize: 12.5 }}>{c.title}</div>
            <ResponsePill status={c.responseStatus}/>
            <div className="l">{c.blocked ? "Общение ограничено" : c.frozen ? <><Lock s={12} /> На проверке</> : c.last}</div>
          </div>}
        </a>
      ))}
    </div>
  );
}
function repeatDescription(d:Deal) {
  return d.terms ? d.terms.scope+"\nПравок включено: "+d.terms.revisions : d.doneText;
}

function ChatView(p: { id: number; me: Me; wide: boolean; desk: boolean; onReport: (x: { chatId: number; messageId?:number }) => void; onQuestions: () => void; refreshMe: () => void }) {
  const requestConsent=useParentConsent();
  const [c, setC] = useState<any>(null); const [text, setText] = useDraft<string>(p.me.user.id,"chat:"+p.id,""); const [busy, setBusy] = useState(false); const [compose, setCompose] = useState(false); const [e, setE] = useState("");
  const [repeatOpen,setRepeatOpen]=useState(false);
  const [deliveryId, setDeliveryId] = useState<number>();
  const attachmentRequest = useRef(false);
  const [attachmentStatus,setAttachmentStatus] = useState<{phase:OperationPhase;file?:File;error?:string}>({phase:"idle"});
  const [vault, setVault] = useState<{ deal: Deal; feePct: number }>();
  const [payout, setPayout] = useState<Deal>();
  const [replyId,reply]=useState<number>();
  const ping=useRef(0);
  const quoted=replyId && c?.messages?.find((x:any)=>x.id===replyId && x.interactive && x.kind==="text");
  function typing(value:string){
    setText(value);
    if(c.market && !c.restricted && c.view==="open" && (Date.now()-ping.current>3000 || (!value && ping.current))){
      ping.current=value ? Date.now():0;
      call("/chats/"+p.id+"/typing",{active:!!value}).catch(()=>{});
    }
  }
  const box = useRef<HTMLDivElement>(null); const input = useRef<HTMLInputElement>(null); const lastN = useRef(0);
  const atBottomRef = useRef(true);
  const container = useRef<HTMLDivElement>(null);
  const loaded = !!c;
  useEffect(() => {
    const el = container.current;
    const viewport = window.visualViewport;
    if (!el || !viewport || p.wide) return;
    function sync() {
      if (!el || !viewport) return;
      el.style.setProperty("--vv-height", viewport.height + "px");
      el.style.setProperty("--vv-top", viewport.offsetTop + "px");
      el.classList.toggle("keyboard-open", window.innerHeight - viewport.height > 120);
      if (atBottomRef.current && box.current) box.current.scrollTop = box.current.scrollHeight;
    }
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      el.style.removeProperty("--vv-height");
      el.style.removeProperty("--vv-top");
      el.classList.remove("keyboard-open");
    };
  }, [loaded, p.wide]);
  const [newCount, setNewCount] = useState(0);
  const pendingClientId = useRef<string>("");
  const [sendErr, setSendErr] = useState("");
  const lastReadSent = useRef(0);
  const markRead = useCallback((lastId?: number) => {
    if (!lastId || lastId <= lastReadSent.current) return;
    lastReadSent.current = lastId;
    call("/chats/" + p.id + "/read", { lastMessageId: lastId }).then(() => p.refreshMe()).catch(() => {});
  }, [p.id, p.refreshMe]);
  const scrollToBottom = useCallback(() => {
    if (!box.current) return;
    box.current.scrollTop = box.current.scrollHeight;
    atBottomRef.current = true;
    setNewCount(0);
    const msgs = c?.messages;
    if (msgs?.length) markRead(msgs[msgs.length - 1].id);
  }, [c, markRead]);
  const [help,showHelp]=useState<any>();
  const previous=c?.messages.filter((m:any)=>m.mine&&m.kind==="text"&&Date.now()-m.at<900000).slice(-5).map((m:any)=>m.text)||[];
  const warning=listingWarning(text) || (c?.role==="customer" && !(c.kupolVersion>=3) && contextRisk(previous,text) ?
    "Возможное давление или запрос личных данных." : "");
  const revision=useRef(0);
  const load=useCallback(()=>{
    const seq=++revision.current;
    call("/chats/"+p.id).then(x=>{
      if(seq===revision.current){setC(x);setE("");if(x.view!=="open")setCompose(false);}
    }).catch(x=>{if(seq===revision.current)setE(err(x));});
  },[p.id]);
  useEffect(()=>{
    function pause(event:Event){
      if((event as CustomEvent).detail!==p.id)return;
      ++revision.current;
      setC((old:any)=>old&&({...old,frozen:true,view:"paused",typing:false,
        paused:{title:"Жалоба принята",text:"Модератор проверит переписку."}}));
      setCompose(false);reply(undefined);load();
    }
    window.addEventListener("xorus-chat-paused",pause);
    return ()=>window.removeEventListener("xorus-chat-paused",pause);
  },[load,p.id]);
  usePoll(load, 3000, [p.id],true);
  useEffect(()=>{
    if(!c?.typing)return;
    const timer=setTimeout(()=>setC((prev:any)=>prev===c?{...prev,typing:false}:prev),5500);
    return ()=>clearTimeout(timer);
  },[c]);
  useEffect(() => {
    const msgs = c?.messages || [];
    const n = msgs.length;
    if (!n) return;
    const prev = lastN.current;
    if (prev === 0) {
      lastN.current = n;
      atBottomRef.current = true;
      setNewCount(0);
      requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; });
      markRead(msgs[n - 1].id);
      return;
    }
    if (n > prev) {
      const added = msgs.slice(prev);
      lastN.current = n;
      const lastMine = added[added.length - 1]?.mine;
      if (atBottomRef.current || lastMine) {
        setNewCount(0);
        requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; });
        markRead(msgs[n - 1].id);
      } else {
        const incoming = added.filter((m: any) => !m.mine && m.kind !== "system").length;
        if (incoming > 0) setNewCount((x) => x + incoming);
      }
    }
  }, [c, markRead]);
  const act = async (path: string, body: any = {}, ok?: string) => {
    if(requestConsent && /^\/(offers\/\d+\/accept|chats\/\d+\/(offers|terms|terms\/confirm))$/.test(path)){
      requestConsent();
      return false;
    }
    setBusy(true); try {
    const result = await call(path, body);
    if (result.deal) setC((old: any) => old?.deal?.id === result.deal.id ? { ...old, deal: result.deal } : old);
    if (ok) toast(ok);
    load();
    p.refreshMe();
    return result;
  } catch (x) { toast(err(x)); load(); } finally { setBusy(false); } };
  const send = async () => {
    const t = text.trim(); if (!t || busy || warning || c.view!=="open") return; setBusy(true);
    if (!pendingClientId.current) {
      pendingClientId.current = "m_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
    }
    setSendErr("");
    try {
      const r: any = await call("/chats/" + p.id + "/messages", { text: t, replyId: quoted?.id, clientMsgId: pendingClientId.current });
      ++revision.current;
      pendingClientId.current = "";
      setC((old:any)=>old?.frozen?old:r.chat);
      setText(""); reply(undefined); ping.current=0;
      if (r.kupol === "masked") toast("Контакты и ссылки скрыты: общайся в XORUS");
      if (r.kupol === "help") showHelp(r);
      if (r.kupol === "held") toast("Купол остановил сообщение. Собеседник его не видит.");
      const latestId = r.chat?.messages?.[r.chat.messages.length - 1]?.id;
      if (latestId) markRead(latestId);
    } catch (x) {
      const msg = err(x);
      setSendErr(msg);
      toast(msg);
    } finally { setBusy(false); }
  };
  const sendAttachment = async (file: File) => {
    if (busy || attachmentRequest.current || c?.view !== "open") return;
    attachmentRequest.current = true;
    setBusy(true);
    setAttachmentStatus({ phase: "processing" });
    try {
      await uploadChatAttachment(file, p.id);
      setAttachmentStatus({ phase: "success" });
      load();
    } catch (x) {
      setAttachmentStatus({ phase: "error", file, error: err(x) });
    } finally {
      attachmentRequest.current = false;
      setBusy(false);
    }
  };
  if (!c) return e ? <LoadError message={e} retry={load} /> : <div className="empty"><XLoader />Загружаем чат…</div>;
  const isTeen = c.role === "teen";
  const names = { customer: isTeen ? c.other.name : p.me.user.name, teen: isTeen ? p.me.user.name : c.other.name };
  const deal: Deal | null = c.deal;
  const active = c.view === "open" && !c.frozen && !c.blocked && !deal?.frozen;
  const acceptWork = async (id: number) => {
    const result = await act("/deals/" + id + "/accept");
    if (result?.deal && confirmedPayout(result.deal)!==null) setPayout(result.deal);
  };
  const lastDelivery = deal && [...c.messages].reverse().find(m =>
    m.kind === "system" && typeof m.text === "string" && m.text.startsWith("Работа сдана") &&
    !(m.at < deal.createdAt));
  const deliveryCard = deal && (lastDelivery || deal.deliveryNote || ["delivered", "paid", "dispute"].includes(deal.stage)) &&
    <ChatDeliveryCard key={"delivery-" + deal.id} deal={deal} at={lastDelivery?.at} active={active} busy={busy}
      onAccept={() => acceptWork(deal.id)}
      onDispute={reason => act("/deals/" + deal.id + "/dispute", { reason }, "Спор открыт")} />;
  const offersById: Record<number, Offer> = {}; for (const o of c.offers) offersById[o.id] = o;
  const latest: Offer | undefined = c.offers[c.offers.length - 1];
  const canOffer = !isTeen && c.view === "open" && !c.offers.some((o: Offer) => o.status === "sent") && !(c.deal && !["paid", "refunded", "split", "cancelled"].includes(c.deal.stage));
  const card = (o: Offer, perfBg?: string) => (
    <OfferCard key={"o" + o.id} offer={o} deal={c.deal && c.deal.offerId === o.id ? c.deal : null} role={c.role} title={c.task.title} customer={names.customer} teen={names.teen} frozen={c.frozen || c.view !== "open"} busy={busy} perfBg={perfBg}
      onAccept={() => act("/offers/" + o.id + "/accept", {})} onDecline={() => act("/offers/" + o.id + "/decline", {}, "Предложение отклонено")}
      onDiscuss={() => { setText("По предложению: "); input.current?.focus(); }} onWithdraw={() => act("/offers/" + o.id + "/withdraw", {}, "Предложение отозвано")}
      onPay={async () => {
        const result = await act("/deals/" + o.dealId + "/pay");
        if (result?.deal?.stage==="held") setVault({ deal: result.deal, feePct: o.feePercent ?? 5 });
      }} onCancel={() => act("/deals/" + o.dealId + "/cancel", {}, "Сделка отменена")} onDeliver={(note,files) => act("/deals/" + o.dealId + "/deliver", { note,files }, "Работа сдана")}
      onAcceptWork={() => o.dealId && acceptWork(o.dealId)} onDispute={(reason) => act("/deals/" + o.dealId + "/dispute", { reason }, "Спор открыт")} onNoResponse={() => act("/deals/" + o.dealId + "/no-response", {}, "Передано модератору. Уведомление отправлено заказчику")} />
  );
  const convo = (
    <div ref={container} className="convo" style={p.wide ? undefined : { position:"fixed", insetInline:0, top:"var(--vv-top, 0px)", height:"var(--vv-height, 100dvh)" }}>
      <div className="chead" style={p.wide ? undefined : { padding: "calc(8px + var(--safe-t)) 14px 8px" }}>
        {!p.wide && <button className="iconbtn" aria-label="Назад" onClick={() => go("/chats")}><Icon n="back" /></button>}
        <Avatar name={c.other.name} size={42} img={c.other.avatar} />
        <a className="chat-task" href={"#/task/" + c.task.id}>
          <b><Nick name={c.other.name} role={c.other.role} /></b>
          <span className="mut">{c.typing ? "Печатает…" : c.task.title + (deal ? "" : " · " + rub(c.task.price))}</span>
        </a>
        {canOffer && <button className="btn black sm" onClick={() => setCompose(true)}>Оффер</button>}
        {c.view === "open" && <button className="iconbtn" aria-label="Пожаловаться" onClick={() => p.onReport({ chatId: c.id })}><Icon n="flag" s={19} /></button>}
      </div>
      <div className="chat-agreements">
        <div className="trust-actions-row">
          <ResponsePill status={c.responseStatus}/>
          {isTeen && c.view === "open" && !c.deal && !c.offers.some((o: Offer) => o.dealId) && <button className="btn line sm chat-withdraw-btn" disabled={busy} onClick={() => { if (confirm("Отозвать отклик на эту задачу?")) act("/tasks/" + c.task.id + "/respond/withdraw", {}, "Отклик отозван"); }}>Отозвать отклик</button>}
          {c.isRepeatPair && <span className="trust-pill">Постоянный клиент · сделок: {c.pairCompletedDeals}</span>}
          {active && !isTeen && c.isRepeatPair && deal && ["paid","split"].includes(deal.stage) &&
            <button onClick={()=>setRepeatOpen(true)}>Повторить заказ</button>}
        </div>
        <ChatAgreement chat={c} uid={p.me.user.id} active={active} busy={busy} act={act}/>
      </div>
      {repeatOpen && deal && <Suspense fallback={<InlineFallback/>}><RepeatOrderSheet open onClose={()=>setRepeatOpen(false)}
        initial={{dealId:deal.id,title:deal.title,desc:repeatDescription(deal),price:deal.amount,days:deal.days,pairCompletedDeals:c.pairCompletedDeals}}/></Suspense>}
      <DealSignal deal={deal}/>
      {deal && <ChatDealBar deal={deal} active={active} busy={busy} onDeliver={() => setDeliveryId(deal.id)} />}
      <div className="chat-safety">
        {c.view==="open" && <History info={c.other.reputation}/>}
        <Kupol compact chat={c} onChange={load} onPause={p.refreshMe} market={p.me.market} uid={p.me.user.id} onReport={c.view==="open"||c.blocked?()=>p.onReport({chatId:c.id}):undefined}/>
        {deal && !isTeen && !c.blocked && <ChatTools c={c} refresh={load}/>}
      </div>
      <SafetyHelp result={help} close={()=>showHelp(undefined)}/>
      {(!deal || isTeen) && !c.blocked && <ChatTools c={c} refresh={load}/>}
      {c.blocked&&c.deal&&<a className="btn line wide" href={"#/deal/"+c.deal.id}>Открыть сделку</a>}
      <div className="msgs" ref={box} style={p.wide ? undefined : { padding: "14px 14px" }} onScroll={(ev) => {
        const el = ev.currentTarget;
        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        atBottomRef.current = nearBottom;
        if (nearBottom && newCount > 0) {
          setNewCount(0);
          const msgs = c?.messages;
          if (msgs?.length) markRead(msgs[msgs.length - 1].id);
        }
      }}>
        {c.messages.map((m: any) => m === lastDelivery ? deliveryCard : m.kind === "system" ? <div key={m.id} className="sysmsg">{m.text}</div>
          : m.kind === "offer" ? (offersById[m.offerId] ? card(offersById[m.offerId], "#fff") : null)
          : (<React.Fragment key={m.id}>
              {m.kind === "image" && m.fileId ? <div className={"bub pic " + (m.mine ? "me" : "them")}><GuardedImg id={m.fileId} pre={!!m.pre} /><MessageStamp c={c} m={m} stamp={time(m.at)}/></div>
                : <Bubble c={c} m={m} report={()=>p.onReport({chatId:c.id,messageId:m.id})} stamp={time(m.at)} refresh={load} reply={()=>{reply(m.id);requestAnimationFrame(()=>input.current?.focus());}}/>}
              {(m.hint || (!m.mine && m.kind==="text" && listingWarning(m.text||""))) &&
                <div className="hint"><Icon n="shield" s={14}/> Не отправляй контакты, коды и деньги в чате.
                  </div>}
            </React.Fragment>))}
        {!lastDelivery && deliveryCard}
        {c.view==="open" && <XorusVerified deal={deal} testMode={p.me.testMoney}/>}
        {c.view === "help" && c.help && <HelpScreen help={c.help} hasQuestions={p.me.questions > 0} onQuestions={p.onQuestions} />}
        {c.view === "help" && c.deal && ["held", "delivered", "dispute"].includes(c.deal.stage) && <a className="btn line wide" style={{ marginTop: 10 }} href={"#/deal/" + c.deal.id}>Что с деньгами по сделке</a>}
        {c.view === "paused" && c.paused && <div className="paused"><Lock s={22} /><div style={{ fontWeight: 800, fontSize: 18, marginTop: 6 }}>{c.paused.title}</div><div className="mut" style={{ marginTop: 4 }}>{c.paused.text}</div></div>}
        {c.view === "review" && <div className="review"><Lock s={22} /><div style={{ fontWeight: 800, fontSize: 18, marginTop: 6 }}>Аккаунт на проверке</div><div className="mut" style={{ marginTop: 4 }}>На время проверки отправка сообщений отключена.</div></div>}
      </div>
      {newCount > 0 && (
        <button type="button" className="xchat-new-pill" onClick={scrollToBottom}>
          Новые сообщения ({newCount}) ↓
        </button>
      )}
      {sendErr && text.trim() && (
        <div className="xchat-retry-bar" role="alert">
          <span>Не отправилось: {sendErr}. Текст сохранён.</span>
          <button type="button" className="xbtn xbtn-silver sm" disabled={busy} onClick={send}>Повторить</button>
        </div>
      )}
      <KupolAlert chat={c}/>
      {c.view==="open" && <Warning text={warning}/> }
      {c.view==="open" && quoted && <div className="quote-bar"><span>Ответ · {quoted.text}</span><button aria-label="Отменить ответ" onClick={()=>reply(undefined)}>✕</button></div>}
      {c.view === "open" && <div className="xchat-quick-bar">
        {getChatQuickPhrases({ isExecutor: isTeen, dealStage: deal?.stage ?? null }).map(phrase =>
          <button type="button" className="btn line sm" key={phrase} disabled={busy}
            onClick={() => { typing(phrase); input.current?.focus(); }}>{phrase}</button>)}
      </div>}
      {c.view==="open" && attachmentStatus.phase!=="idle" && <div className="chat-upload-status">
        <OperationPill phase={attachmentStatus.phase}
          label={attachmentStatus.phase==="processing"?"Отправляем файл…":attachmentStatus.phase==="error"?"Файл не отправлен":"Файл отправлен"}
          onRetry={!busy&&attachmentStatus.file?()=>void sendAttachment(attachmentStatus.file!):undefined}/>
        {attachmentStatus.error && <small>{attachmentStatus.error}</small>}
      </div>}
      {c.view === "open" ? (
        <div className="composer" style={p.wide ? undefined : { padding: "10px 14px calc(10px + var(--safe-b))" }}>
          <PhotoButton className="iconbtn attach" label="Прикрепить фото или файл" disabled={busy} onPick={sendAttachment}
            accept={[".jpg",".jpeg",".png",".webp",".heic",".heif",...chatFileExtensions.map(ext=>"."+ext)].join(",")}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M21 11 11 21a6 6 0 0 1-8-9L14 2a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l10-9"/></svg>
          </PhotoButton>
          <input ref={input} className="input" value={text} placeholder="Сообщение" disabled={busy} maxLength={2000} onChange={(x) => typing(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") send(); }} />
          <button className="send" aria-label="Отправить" disabled={!text.trim() || busy || !!warning} onClick={send}><Icon n="send" s={20} sw={2.2} /></button>
        </div>
      ) : <div className="composer mut" style={{ justifyContent: "center", padding: "14px" }}><Lock s={14} /> {c.blocked?"Общение ограничено":"Чат на проверке · писать нельзя"}</div>}
      <Sheet open={compose} onClose={() => setCompose(false)} label="Новый оффер"><OfferComposer terms={c.terms?.confirmedBy ? c.terms : undefined} feePercent={c.feePercent} price={c.negotiable && c.bid ? c.bid.amount:c.task.price} days={c.negotiable && c.bid ? c.bid.days:c.task.days} title={c.task.title} busy={busy} onClose={() => setCompose(false)} onSend={async (a) => { setCompose(false); await act("/chats/" + c.id + "/offers", {...a,feePercent:c.feePercent}, "Оффер отправлен"); }} /></Sheet>
    </div>
  );
  return (<>
    {convo}
    {active && deal?.role === "teen" && deal.stage === "held" && deliveryId === deal.id &&
      <ChatDeliverSheet busy={busy} close={() => setDeliveryId(undefined)} submit={async (note, files) => {
        if (await act("/deals/" + deal.id + "/deliver", { note, files }, "Работа сдана")) setDeliveryId(undefined);
      }} />}
    {vault && <DealVaultLockOverlay open onClose={() => setVault(undefined)}
      lockedAmount={vault.deal.total} dealAmount={vault.deal.amount} feeAmount={vault.deal.fee}
      feePct={vault.feePct} dealId={vault.deal.id}
      dealTitle={vault.deal.title} testMode={p.me.testMoney} />}
    {payout && <DealPayoutOverlay open onClose={() => setPayout(undefined)}
      deal={payout} holderName={names.teen} testMode={p.me.testMoney} />}
    {p.desk && (
      <aside className="dealside">
        <div className="eyebrow" style={{ marginBottom: 10 }}>Сделка по задаче</div>
        {latest ? card(latest) : <div className="note">{isTeen ? "Нет оффера от заказчика." : "В оффере укажи сумму, срок и критерии приёмки."}</div>}
        {canOffer && <button className="btn black wide" style={{ marginTop: 12 }} onClick={() => setCompose(true)}>Предложить сделку</button>}
      </aside>
    )}
  </>);
}
function Chats(p: { id?: number; me: Me; wide: boolean; desk: boolean; onReport: (x: any) => void; onQuestions: () => void; refreshMe: () => void; setChatBadge: (n: number) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [totalUnread, setTotalUnread] = useState(0);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);
  const load = () => {
    const request = ++revision.current;
    call(unreadOnly ? "/chats?unread=1" : "/chats").then((r: any) => {
      if (request !== revision.current) return;
      setFailed(false);
      setList(r.chats);
      setTotalUnread(r.totalUnread || 0);
      p.setChatBadge(r.totalUnread || 0);
    }).catch(() => { if (request === revision.current) setFailed(true); });
  };
  usePoll(load, 10000, [p.id, unreadOnly], true);
  const content = failed ? <LoadError message="Не удалось загрузить чаты" retry={load} />
    : list ? <ChatList chats={list} active={p.id} /> : <div className="empty"><XLoader />Загружаем…</div>;
  const filterBar = (
    <div className="chat-filter" style={{ margin: "0 12px 12px" }}>
      <div className="xsilver-seg" role="tablist" aria-label="Фильтр чатов">
        <MobileSegmentBubble />
        <button type="button" role="tab" aria-selected={!unreadOnly} className={!unreadOnly ? "on" : ""} onClick={() => setUnreadOnly(false)}>Все</button>
        <button type="button" role="tab" aria-selected={unreadOnly} className={unreadOnly ? "on" : ""} onClick={() => setUnreadOnly(true)}>
          Непрочитанные {totalUnread > 0 && <span className="xunread-badge">{totalUnread}</span>}
        </button>
      </div>
    </div>
  );
  if (!p.wide) {
    if (p.id) return <ChatView key={p.id} id={p.id} me={p.me} wide={false} desk={false} onReport={p.onReport} onQuestions={p.onQuestions} refreshMe={p.refreshMe} />;
    return <div className="page view inbox-page"><h1 className="h1" style={{ margin: "6px 0 10px" }}>Чаты</h1>{filterBar}{p.me.questions > 0 && <button className="qbanner" onClick={p.onQuestions}><Icon n="shield" s={22} /><span style={{ flex: 1 }}><b>Есть вопросы по проверке</b></span><Icon n="chev" s={18} /></button>}{content}</div>;
  }
  return (
    <div className={"chatpane view" + (p.id ? "" : " chat-idle")}>
      <div className="chatlist"><h2 className="h2" style={{ margin: "8px 12px 10px" }}>Чаты</h2>{filterBar}{content}</div>
      {p.id ? <ChatView key={p.id} id={p.id} me={p.me} wide desk={p.desk} onReport={p.onReport} onQuestions={p.onQuestions} refreshMe={p.refreshMe} /> : <div className="empty" style={{ alignSelf: "center" }}><XWatermark />Чат не выбран</div>}
    </div>
  );
}

function Deals(p: { me: Me }) {
  const compact = useCompactLayout();
  const [list, setList] = useState<Deal[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    call("/deals").then(r => {
      setList(r.deals);
      setFailed(false);
    }).catch(() => setFailed(true));
  };
  usePoll(load, 15000, []);
  return (
    <div className="page view deals-index" style={{ maxWidth: 980 }}>
      <h1 className="h1" style={{ margin: "14px 0" }}>Сделки</h1>
      {failed ? <LoadError message="Не удалось загрузить сделки" retry={load} /> : !list ? <div className="empty"><XLoader />Загружаем…</div> : !list.length ? <div className="empty"><XWatermark />Нет сделок. Сделка создаётся после принятия оффера.</div> : (
        <div className="grid tgrid">
          {list.map((d) => compact ? (
            <a key={d.id} className="deal-summary-row" href={"#/deal/" + d.id}>
              <div><b>{d.title}</b><strong className="num">{rub(d.amount)}</strong></div>
              <div>
                <span>{STAGE[d.stage] || d.stage}</span>
                {d.frozen && <span><Lock s={11}/> На проверке</span>}
                <Nick name={d.other} role={d.otherRole}/>
              </div>
            </a>
          ) : (
            <a key={d.id} className="card tcard" href={"#/deal/" + d.id} style={{ textDecoration: "none" }}>
              <div className="trow"><div className="ttitle">{d.title}</div><div className="tprice num">{rub(d.amount)}<small>{dealCaption(d)}</small></div></div>
              <div className="tmeta"><span className={"tag" + (["held", "delivered", "dispute"].includes(d.stage) ? " ink" : "")}>{STAGE[d.stage] || d.stage}</span>{d.frozen && <span className="tag out"><Lock s={11} /> на проверке</span>}</div>
              <Tracker stage={d.stage} />
              <div className="tfoot" style={{ marginTop: 12 }}><div className="who"><Avatar name={d.other} size={30} /><div><b><Nick name={d.other} role={d.otherRole} /></b><span>{d.role === "teen" ? "заказчик" : "исполнитель"}</span></div></div><span className="mut">до {dateShort(d.dueAt)}</span></div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
const DEAL_STEPS = [
  { key: "accepted", label: "Договорённость" },
  { key: "held", label: "На удержании" },
  { key: "delivered", label: "Работа сдана" },
  { key: "paid", label: "Выплата" },
] as const;

function dealStepIndex(stage: string) {
  switch (stage) {
    case "accepted": return 0;
    case "held": return 1;
    case "delivered":
    case "dispute": return 2;
    case "paid":
    case "split":
    case "refunded": return 3;
    default: return 0;
  }
}

function dealStageBadge(stage: string): { label: string; tone: "neutral" | "warn" | "ok" } {
  switch (stage) {
    case "accepted": return { label: "Ожидает оплаты", tone: "neutral" };
    case "held": return { label: "На удержании", tone: "neutral" };
    case "delivered": return { label: "Проверка 72 ч", tone: "neutral" };
    case "paid": return { label: "Выплачено", tone: "ok" };
    case "dispute": return { label: "Спор на проверке", tone: "warn" };
    case "cancelled": return { label: "Сделка отменена", tone: "warn" };
    case "refunded": return { label: "Возврат средств", tone: "warn" };
    case "split": return { label: "Разделено", tone: "neutral" };
    default: return { label: stage, tone: "neutral" };
  }
}

function formatAutoAccept(deliveredAt: number | null | undefined, nowMs: number) {
  if (!deliveredAt) return null;
  const totalMs = 72 * 3600 * 1000;
  const elapsed = Math.max(0, nowMs - deliveredAt);
  const left = Math.max(0, totalMs - elapsed);
  const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
  if (left <= 0) return { text: "Срок 72 ч истёк — готова к автоприёмке", pct: 100 };
  const h = Math.floor(left / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  return { text: `Автоприёмка через ${h} ч ${m} мин`, pct };
}

function MoreButton(p: { label: string; onClick: () => void }) {
  return <button type="button" className="mobile-more" aria-label={p.label} aria-haspopup="dialog" onClick={p.onClick}>
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
      {[5, 12, 19].map(x => <circle key={x} cx={x} cy="12" r="2" />)}
    </svg>
  </button>;
}

function DealPage(p: { id: number; me: Me; refreshMe: () => void }) {
  const [d, setD] = useState<Deal | null>(null); const [chat, setChat] = useState<any>(null); const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const compact = useCompactLayout();
  const [menu, setMenu] = useState(false);
  useEffect(() => { if (!compact) setMenu(false); }, [compact]);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const revision=useRef(0);
  const load = useCallback(async () => {
    const request=++revision.current;
    try {
      const {deal}=await call("/deals/"+p.id);
      if(request!==revision.current)return;
      const chat=await call("/chats/"+deal.chatId);
      if(request!==revision.current)return;
      if (deal.id !== p.id || !chat.offers?.some((o: Offer) => o.id === deal.offerId)) {
        setFailed(true);
        return;
      }
      setD(deal);
      setChat(chat);
      setFailed(false);
    } catch {
      if(request===revision.current)setFailed(true);
    }
  }, [p.id]);
  usePoll(load, 5000, [p.id],true);
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const act = async (path: string, body: any, ok?: string) => { setBusy(true); toast("Выполняется…"); try { await call(path, body); toast(ok||"Готово"); await load(); setMenu(false); p.refreshMe(); return true; } catch (x) { toast(err(x)); return false; } finally { setBusy(false); } };
  if (failed) return <LoadError message="Не удалось загрузить сделку" retry={load} />;
  if (!d || !chat || d.id!==p.id) return <div className="empty"><XLoader />Загружаем сделку…</div>;
  const copyNumber=async()=>{
    try{await navigator.clipboard.writeText(String(d.id));toast("Номер сделки скопирован")}
    catch{toast("Не удалось скопировать номер")}
  };
  const o: Offer = chat.offers.find((x: Offer) => x.id === d.offerId);
  const isTeen = d.role === "teen";
  const activeStep = dealStepIndex(d.stage);
  const isCompleted = d.stage === "paid" || d.stage === "split";
  const isInterrupted = d.stage === "dispute" || d.stage === "cancelled" || d.stage === "refunded";
  const badge = dealStageBadge(d.stage);
  const deliveredAt = d.deliveredAt || [...d.events].reverse().find((e) => e.type === "delivered")?.at || null;
  const countdown = d.stage === "delivered" ? formatAutoAccept(deliveredAt, nowMs) : null;
  const dealTotal = o?.total ?? d.total;
  const dealPayout = o?.payout ?? d.payout;
  const dealFee = o?.fee ?? d.fee;
  const feePct = o?.feePercent ?? 5;
  const files = <DealFilesVault deal={d} isTeen={isTeen} onReload={load} />;
  const pending = d.mutualCancel?.status === "pending";
  const moveRevision = compact && !isTeen && d.stage === "delivered";
  const actions = (
    <div className="deal-actions" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <a className="xbtn xbtn-silver wide" href={"#/chats/" + d.chatId}><Icon n="chat" s={18} /> Открыть чат сделки</a>
      <a className="xbtn xbtn-silver wide" href={d.supportTicketId ? "#/support/" + d.supportTicketId : "#/help?deal=" + d.id}>
        <Icon n="shield" s={18} /> {d.supportTicketId ? "Открыть обращение в поддержку №" + d.supportTicketId : "Поддержка по сделке"}
      </a>
      {!isTeen && ["paid", "split"].includes(d.stage) && (
        <>
          <button type="button" className="xbtn xbtn-ok wide" onClick={() => { setMenu(false); setRepeatOpen(true); }}>
            Повторить заказ с новым ТЗ
          </button>
          <button
            type="button"
            className={"xbtn wide " + (d.portfolioConsent ? "xbtn-danger" : "xbtn-silver")}
            disabled={busy}
            onClick={() => act("/deals/" + d.id + "/portfolio-consent", { consent: !d.portfolioConsent }, d.portfolioConsent ? "Разрешение на публикацию отозвано" : "Исполнитель может добавить работу в портфолио")}
          >
            {d.portfolioConsent ? "Отозвать разрешение на портфолио" : "Разрешить публикацию в портфолио исполнителя"}
          </button>
        </>
      )}
    </div>
  );
  const mutual = (
    <DealMutualCancelPanel
      deal={d}
      busy={busy}
      onAction={(body, okMsg) => act("/deals/" + d.id + "/mutual-cancel", body, okMsg)}
      onEarlyDispute={(reason) => act("/deals/" + d.id + "/dispute", { reason, urgent: true }, "Досрочное обращение в арбитраж открыто")}
    />
  );
  const revisionPanel = (
    <DealRevisionPanel deal={d} isTeen={isTeen} busy={busy} onRevision={(note) => act("/deals/" + d.id + "/revision", { note }, "Работа отправлена на доработку")} />
  );
  const blocked = (
    chat.blocked&&["held","delivered","accepted"].includes(d.stage)&&<div className="card ops-hold">Общение ограничено. {d.stage==="accepted"?<button className="btn line deal-negative" disabled={busy} onClick={()=>act("/deals/"+d.id+"/cancel",{},"Сделка отменена")}>Отменить сделку</button>:<button className="btn line deal-negative" disabled={busy} onClick={()=>{if(confirm("Передать сделку модератору? Деньги останутся на удержании."))act("/deals/"+d.id+"/dispute",{reason:"Общение между участниками сделки ограничено"},"Спор открыт");}}>Открыть спор</button>}</div>
  );
  return (
    <div className="page view deal-page" style={{ maxWidth: 980 }}>
      <div className="deal-head">
        <button className="iconbtn" aria-label="Назад" onClick={() => go("/deals")}><Icon n="back" /></button>
        <div className="deal-head-main">
          <button className="eyebrow deal-number" aria-label="Скопировать номер сделки" onClick={copyNumber}>Сделка № {String(d.id).padStart(4, "0")}</button>
          <h1 className="h2">{d.title}</h1>
        </div>
        {compact && <MoreButton label="Действия по сделке" onClick={() => setMenu(true)} />}
        <span className={"deal-status-pill " + badge.tone}>{badge.label}</span>
      </div>

      <DealStatusStrip
        deal={d}
        nowMs={nowMs}
        busy={busy}
        onPrimary={compact ? undefined : async (actId) => {
          if (actId === "pay") { if (await act("/deals/" + d.id + "/pay", {})) setVaultOpen(true); }
          else if (actId === "accept") { if (await act("/deals/" + d.id + "/accept", {}, "Работа принята")) setPayoutOpen(true); }
        }}
      />

      <DealEscrowTracker
        deal={d}
        total={dealTotal}
        payout={dealPayout}
        fee={dealFee}
        feePct={feePct}
        deliveredAt={deliveredAt}
        nowMs={nowMs}
        onReplayVault={compact ? undefined : () => setVaultOpen(true)}
        onReplayPayout={compact ? undefined : () => setPayoutOpen(true)}
      />

      <DealSafety chat={chat}/>
      {!compact && blocked}
      <XorusVerified deal={d} testMode={p.me.testMoney}/>
      <DealFeedback key={d.id} deal={d} reload={async () => { await load(); p.refreshMe(); }}/>
      {d.hold && d.hold.status === "open" && <HoldPanel d={d} onChanged={load} />}
      <div className="deal-layout">
        <div className="deal-col-main">
          <OfferCard compact renderMenu={compact ? (secondary, closeDispute) => (
            <Sheet open={menu} onClose={() => { closeDispute(); setMenu(false); }} label="Действия по сделке">
              <div className="mobile-actions">
                <h2 className="h2">Сделка № {d.id}</h2>
                <button onClick={copyNumber}>Скопировать номер</button>
                {secondary}
                {blocked}
                {actions}
                {d.stage === "held" && <button onClick={() => { setMenu(false); setVaultOpen(true); }}>Показать сейф</button>}
                {confirmedPayout(d)!==null && <button onClick={() => { setMenu(false); setPayoutOpen(true); }}>Показать на карте</button>}
                {moveRevision && revisionPanel}
                {!pending && mutual}
              </div>
            </Sheet>
          ) : undefined} key={d.id} offer={o} deal={d} role={d.role} title={d.title} customer={isTeen ? d.other : p.me.user.name} teen={isTeen ? p.me.user.name : d.other} frozen={d.frozen||chat.blocked} busy={busy}
            onPay={async () => { if (await act("/deals/" + d.id + "/pay", {})) setVaultOpen(true); }} onCancel={() => act("/deals/" + d.id + "/cancel", {}, "Сделка отменена")} onDeliver={(note,files) => act("/deals/" + d.id + "/deliver", { note,files }, "Работа сдана")}
            onAcceptWork={async () => { if (await act("/deals/" + d.id + "/accept", {}, "Работа принята")) setPayoutOpen(true); }} onDispute={(reason) => act("/deals/" + d.id + "/dispute", { reason }, "Спор открыт")} onNoResponse={() => act("/deals/" + d.id + "/no-response", {}, "Передано модератору. Уведомление отправлено заказчику")} />
          {compact ? <details className="deal-attachments">
            <summary>Файлы сделки</summary>
            {files}
          </details> : files}
          {!moveRevision && revisionPanel}
          {!compact || pending && mutual}
        </div>
        <div className="deal-col-side">
          {d.hold && d.hold.status !== "open" && <HoldPanel d={d} onChanged={load} />}
          {(d.photos?.length || (isTeen && ["held", "delivered", "dispute"].includes(d.stage))) ? (
            <div className="card">
              <div className="eyebrow" style={{ marginBottom: 8 }}>Фото результата</div>
              {d.photos?.length ? <div className="pgrid">{d.photos.map((ph) => <AuthImg key={ph.id} id={ph.id} alt="Фото результата" className="pimg" zoom />)}</div> : <div className="mut" style={{ fontSize: 14 }}>Нет фото.</div>}
              {!chat.blocked && isTeen && ["held", "delivered", "dispute"].includes(d.stage) && <PhotoButton className="btn line wide" style={{ marginTop: 10 }} label="Добавить фото результата" disabled={busy} onPick={async (f) => { setBusy(true); try { await uploadPhoto(f, "deal", d.id); toast("Фото добавлено"); load(); } catch (x) { toast(err(x)); } finally { setBusy(false); } }}><Icon n="camera" s={18} /> Добавить фото</PhotoButton>}
              <div className="mut" style={{ marginTop: 8, fontSize: 12.5 }}>Видят только участники сделки и модератор. Геометка и данные камеры удаляются.</div>
            </div>
          ) : null}
          <section className="card deal-timeline-card" aria-label="История сделки">
            <div className="eyebrow" style={{ marginBottom: 12 }}>История сделки</div>
            {d.events.length ? <ol className="deal-timeline">
              {d.events.map((e, i) => {
                const isLatest = i === d.events.length - 1;
                return (
                  <li key={i} className={"deal-tl-item" + (isLatest ? " latest" : "")}>
                    <span className="deal-tl-dot" aria-hidden="true" />
                    <div className="deal-tl-body">
                      <time className="deal-tl-time num">{dateTime(e.at)}</time>
                      <div className="deal-tl-note">{e.note}</div>
                    </div>
                  </li>
                );
              })}
            </ol> : <div className="mut" style={{ fontSize: 13.5 }}>Нет событий.</div>}
          </section>

          {!compact && actions}
          <RepeatOrderSheet
            open={repeatOpen}
            onClose={() => setRepeatOpen(false)}
            initial={{ dealId: d.id, chatId: d.chatId, title: d.title, desc: repeatDescription(d), price: d.amount, days: d.days }}
          />
          <div className="note">Пополнение баланса и выплаты через СБП скоро будут доступны.</div>
        </div>
      </div>
      <DealVaultLockOverlay open={vaultOpen && d.stage==="held"} onClose={() => setVaultOpen(false)}
        lockedAmount={dealTotal} dealAmount={o.amount} feeAmount={dealFee} feePct={feePct}
        dealId={d.id} dealTitle={d.title} testMode={p.me.testMoney} />
      <DealPayoutOverlay
        open={payoutOpen}
        onClose={() => setPayoutOpen(false)}
        deal={d} holderName={isTeen ? p.me.user.name : d.other} testMode={p.me.testMoney}
      />
    </div>
  );
}

function HoldPanel(p: { d: Deal; onChanged: () => void }) {
  const h = p.d.hold!; const [txt, setTxt] = useState(""); const [busy, setBusy] = useState(false);
  const isTeen = p.d.role === "teen";
  const add = async () => { setBusy(true); try { await call("/cases/" + h.caseId + "/evidence", { text: txt.trim() }); setTxt(""); toast("Доказательство добавлено"); p.onChanged(); } catch (x) { toast(err(x)); } finally { setBusy(false); } };
  const addPhoto = async (f: File) => { setBusy(true); try { await uploadPhoto(f, "evidence", h.caseId, txt.trim() || "Фото"); setTxt(""); toast("Фото добавлено"); p.onChanged(); } catch (x) { toast(err(x)); } finally { setBusy(false); } };
  const nr = !!p.d.noResponse && h.status === "open";
  const title = h.status === "open" ? (h.banned ? "Заказчик заблокирован: деньги на проверке" : nr ? (isTeen ? "Заказчик не отвечает" : "Исполнитель сообщил, что ты не отвечаешь") : "Идёт спор: решает модератор") : "Проверка завершена";
  const text = h.status === "open"
    ? nr ? (isTeen ? "Жалоба у модератора. Деньги на удержании до решения или приёмки. При приёмке выплата сразу." : "При приёмке исполнитель сразу получит оплату. Без ответа решит модератор.")
    : (isTeen ? (h.banned ? "Деньги на удержании. Модератор решит вопрос о полной выплате, разделе 50/50 за часть работы или возврате за невыполненную работу. Добавь описание или ссылку на файл." : "Модератор смотрит переписку и сданную работу. Можно добавить доказательства.") : "Деньги на удержании, решение примет модератор.")
    : "Решение: " + (h.decisionLabel || "принято") + ". Подробности — в истории сделки.";
  return (
    <div className="holdbox" role="region" aria-label="Проверка сделки">
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span className="iconbtn" style={{ background: "#111", color: "#fff" }}><Lock s={18} /></span><div><div className="eyebrow">Дело № {h.caseId} · {h.status === "open" ? "открыто" : "закрыто"}</div><b style={{ fontSize: 17 }}>{title}</b></div></div>
      <p style={{ margin: "10px 0 0", fontSize: 14.5, lineHeight: 1.5 }}>{text}</p>
      {h.evidence.map((e: any, i: number) => <div key={e.id} className="evi"><small>Доказательство {i + 1} · {e.side === "teen" ? "Исполнитель" : "Заказчик"} ({e.author || "сторона"}) · {dateTime(e.at)}</small>{e.fileId ? <AuthImg id={e.fileId} alt="Фото-доказательство" className="pimg" zoom /> : null}{e.text && e.text !== "Фото" ? <div>{e.text}</div> : null}</div>)}
      {h.canAdd && (
        <div style={{ marginTop: 12 }}>
          <textarea className="input" rows={3} maxLength={1000} value={txt} onChange={(x) => setTxt(x.target.value)} placeholder={isTeen ? "Выполненная работа и доказательства" : "Замечания по ТЗ и доказательства"} />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button className="btn black" style={{ flex: 1, minHeight: 44 }} disabled={txt.trim().length < 3 || busy} onClick={add}>Добавить доказательство</button>
            <PhotoButton className="btn line" label="Добавить фото-доказательство" disabled={busy} onPick={addPhoto}><Icon n="camera" s={18} /> Фото</PhotoButton>
          </div>
          <div className="mut" style={{ marginTop: 6, fontSize: 12.5 }}>Обе стороны могут добавить доказательства. Удалить их нельзя.</div>
        </div>
      )}
      {(h as any).canAppeal && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Пересмотр финансового решения</div>
          <textarea className="input" rows={2} maxLength={2000} value={txt} onChange={(x) => setTxt(x.target.value)} placeholder="Причина (от 20 символов). Пересмотр другим модератором без автосписаний" />
          <button className="btn line wide" style={{ marginTop: 8, minHeight: 44 }} disabled={txt.trim().length < 20 || busy} onClick={async () => {
            setBusy(true);
            try { await call("/appeals", { caseId: h.caseId, text: txt.trim() }); setTxt(""); toast("Апелляция отправлена другому модератору"); p.onChanged(); }
            catch (x) { toast(err(x)); } finally { setBusy(false); }
          }}>Подать апелляцию другому модератору</button>
        </div>
      )}
      {(h as any).appeal && (
        <div className="note" style={{ marginTop: 10 }}>
          <b>Апелляция №{(h as any).appeal.id}:</b> {(h as any).appeal.status === "open" ? "ожидает пересмотра другим модератором (средства не меняются автоматически)" : ((h as any).appeal.outcomeLabel + " — " + (h as any).appeal.reason)}
        </div>
      )}
    </div>
  );
}

function CloudPassword() {
  const [status,setStatus]=useState<{enabled:boolean;hint:string}>();
  const [action,choose]=useState<"set"|"disable">();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{call("/profile/cloud-password").then(setStatus).catch(x=>setError(err(x)));},[]);
  const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const password=data.get("password");
    if (password!==data.get("repeat")) return setError("Пароли не совпадают");
    setBusy(true);setError("");
    try {
      setStatus(await call("/profile/cloud-password/"+action,{password,currentPassword:data.get("current"),hint:data.get("hint")}));
      choose(undefined);
    } catch(x){setError(err(x));} finally {setBusy(false);}
  };
  return <>
    <div className="sect"><span className="h2">Облачный пароль</span></div>
    <div className="card tgbox">
      {status && <b>{status.enabled?"Включён":"Выключен"}</b>}
      <p>Пароль потребуется после кода из Telegram.</p>
      {status && (!action ? <div className="tgrow">
        <button className="btn black sm" onClick={()=>choose("set")}>{status.enabled?"Сменить":"Включить"}</button>
        {status.enabled && <button className="btn line sm" onClick={()=>choose("disable")}>Отключить</button>}
      </div> : <form onSubmit={submit}>
        {status.enabled && <label className="field"><span>Текущий облачный пароль</span><input className="input" type="password" name="current" autoComplete="current-password" required maxLength={128}/></label>}
        {action==="set" && <>
          <label className="field"><span>Новый пароль · от 6 символов</span><input className="input" type="password" name="password" autoComplete="new-password" required minLength={6} maxLength={128}/></label>
          <label className="field"><span>Повтори пароль</span><input className="input" type="password" name="repeat" autoComplete="new-password" required maxLength={128}/></label>
          <label className="field"><span>Подсказка (по желанию)</span><input className="input" name="hint" defaultValue={status.hint} maxLength={100}/></label>
        </>}
        <div className="tgrow">
          <button type="button" className="btn line sm" disabled={busy} onClick={()=>{choose(undefined);setError("");}}>Отмена</button>
          <button className="btn black sm" disabled={busy}>{action==="set"?"Сохранить":"Отключить"}</button>
        </div>
      </form>)}
      {error && <div role="alert" className="err">{error}</div>}
    </div>
  </>;
}

function TgBlock() {
  const [st, setSt] = useState<any>(null); const [url, setUrl] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { call("/health").then(h => h.tg ? call("/tg/status") : { enabled: false, linked: false }).then(setSt).catch(() => setSt({ enabled: false, linked: false })); }, []);
  useEffect(load, []);
  usePoll(() => { if (url && st && !st.linked) load(); }, 3000, [url, st?.linked],false,load);
  useEffect(() => { if (st?.linked && url) { setUrl(""); toast("Telegram подключён"); } }, [st?.linked]);
  const [password,setPassword]=useState("");
  const [action,choose]=useState<"link"|"unlink">();
  const submit=async(next=action)=>{
    setBusy(true);
    try {
      const result=await call("/tg/"+next,{password});
      setUrl(result.url||"");
      if(next==="unlink"){toast("Уведомления отключены");load();}
      choose(undefined);
      setPassword("");
    } catch(e){toast(err(e));}
    finally{setBusy(false);}
  };
  return (
    <>
      <div className="sect"><span className="h2">Уведомления в Telegram</span></div>
      <div className="card tgbox">
        <p style={{ margin: 0 }}>Бот уведомляет о сообщениях, офферах, оплате, выплатах и проверках без текста переписки.</p>
        {st?.identity && <p className="mut">Отключение уведомлений не меняет вход через Telegram.</p>}
        {!st ? <div className="mut" style={{ marginTop: 8 }}>Проверяем…</div> : !st.enabled ? (
          <p className="mut">Подключение Telegram сейчас недоступно.</p>
        ) : action ? (
          <form onSubmit={e=>{e.preventDefault();submit();}}>
            <label className="field"><span>Текущий пароль XORUS</span>
              <input autoComplete="current-password" type="password" required className="input" value={password} onChange={e=>setPassword(e.target.value)}/>
            </label>
            <div className="tgrow">
              <button type="button" className="btn ghost" onClick={()=>{choose(undefined);setPassword("");}}>Отмена</button>
              <button className="btn black" disabled={!password||busy}>{action==="link"?"Подключить":"Отключить"}</button>
            </div>
          </form>
        ) : st.linked ? (
          <div className="tgrow"><span className="tag ink" style={{ alignSelf: "center" }}>Подключено</span><button className="btn line" disabled={busy} onClick={()=>st.identity?submit("unlink"):choose("unlink")}>{st.identity?"Отключить уведомления":"Отключить Telegram"}</button></div>
        ) : url ? (
          <div>
            <div className="tgrow"><a className="btn black" href={url} target="_blank" rel="noopener noreferrer">Открыть Telegram</a></div>
            <div className="mut" style={{ marginTop: 8 }}>«Запустить» (Start) в боте. Ссылка одноразовая, действует 15 минут. Статус обновится автоматически.</div>
          </div>
        ) : (
          <div className="tgrow"><button className="btn black" disabled={busy} onClick={()=>st.identity?submit("link"):choose("link")}>Подключить Telegram</button></div>
        )}
      </div>
    </>
  );
}

const LEDGER_LABEL: Record<string, string> = { topup: "Пополнение", hold: "На удержание", release: "Выплата", refund: "Возврат", withdraw: "Вывод", withdraw_fee: "Комиссия за вывод" };
function Profile(p: { me: Me; refreshMe: () => void; onLogout: () => void }) {
  const requestConsent=useParentConsent();
  const [w, setW] = useState<any>(null); const [mine, setMine] = useState<any[]>([]);
  const u = p.me.user;
  const [skinId] = useCardSkin();

  useEffect(() => { p.refreshMe(); }, [p.refreshMe,u.id]);
  const [editing,setEditing] = useState(false);
  const compact = useCompactLayout();
  const [mineError,setMineError]=useState(false);
  const profileRequest=useRef(0);
  const [walletError, setWalletError] = useState(false);
  const [expanded, expand] = useState(false);
  const load = useCallback(() => {
    const request=++profileRequest.current;
    const current=()=>request===profileRequest.current;
    if (u.role !== "moderator") call("/wallet").then(data => {
      if(current()){setW(data);setWalletError(false);}
    }).catch(()=>{if(current())setWalletError(true);});
    if (u.role === "customer") call("/my/tasks").then(r=>{
      if(current()){setMine(r.tasks);setMineError(false);}
    }).catch(()=>{if(current())setMineError(true);});
  }, [u.id, u.role]);
  useEffect(load, [load]);
  useReconnect(load,walletError || mineError);
  const [sharing,setSharing]=useState(false);
  const [walletAction,setWalletAction]=useState("");
  const hasCover = !!p.me.cover && p.me.cover !== "none";
  const [settings,setSettings]=useState(false);
  const vault = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => { if (!compact) setMenu(false); }, [compact]);
  const hasWallet = u.role !== "moderator";

  return (
    <div className="page view profile-page">
      <header className="profile-header" data-card-skin={skinId} data-has-cover={hasCover ? "true" : "false"}>
        <div className="profile-banner">
          {!compact && <Cover name={p.me.cover} />}
          <ProfileEdit compact={compact} open={editing} setOpen={setEditing} user={u} cover={p.me.cover || "none"} photosAllowed={!p.me.limits?.no_photos} refresh={p.refreshMe} />
        </div>

        <div className="profile-identity-bar">
          <div className="profile-id">
            <div className="profile-avatar-ring">
              <Avatar name={u.name} size={76} dark img={u.avatar} />
            </div>
            <div className="profile-id-copy">
              <h1 className="h1"><Nick name={u.name} role={u.role} /></h1>
              <div className="tmeta">
                <span className="tag ink">{ROLE[u.role]}</span>
                {p.me.reputation?.verified && <span className="tag"><Icon n="shield" s={13} /> Проверен</span>}
                {u.status !== "active" && <span className="tag ink">На проверке</span>}
                {(p.me as any).avatarPending && <span className="tag out">Фото на проверке</span>}
              </div>
            </div>
          </div>
          {compact ? <>
            <MoreButton label="Действия профиля" onClick={() => {setSharing(false);setMenu(true)}} />
            {sharing&&<ProfileQr id={u.id} name={u.name} close={()=>setSharing(false)}/>}
            <Sheet open={menu} onClose={() => setMenu(false)} label="Действия профиля">
              <div className="mobile-actions">
                <h2 className="h2">Профиль</h2>
                <button onClick={() => { setMenu(false); setEditing(true); }}>Редактировать профиль</button>
                <ShareProfile name={u.name} id={u.id} onShare={()=>{setMenu(false);setSharing(true)}} />
                <button onClick={() => {
                  setMenu(false);
                  setSettings(true);
                }}>Настройки</button>
                {["teen","customer"].includes(u.role)&&<><button onClick={()=>{setMenu(false);go("/services")}}>Услуги и запросы</button><button onClick={()=>{setMenu(false);go("/sites")}}>Сайты</button><button onClick={()=>{setMenu(false);go("/deals")}}>Сделки</button></>}


              </div>
            </Sheet>
          </> : <ShareProfile name={u.name} id={u.id} />}
          {p.me.reputation && <ProfileHeroMetrics info={p.me.reputation} compact={compact} openAwards={() => vault[1](0)} />}
        </div>
      </header>

      {!!p.me.limits?.no_orders && <p className="note profile-hero-note">Родитель приостановил новые заказы и отклики.</p>}
      {!!p.me.limits?.no_photos && <p className="note profile-hero-note">Отправка фотографий отключена в родительских настройках.</p>}
      {u.status === "hidden" && (
        <a className="holdbox profile-hero-note" href="#/appeal" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
          <b style={{ fontSize: 17 }}>Профиль скрыт после проверки</b>
          <p style={{ margin: "6px 0 0", fontSize: 14.5 }}>Задачи скрыты от исполнителей. Решение можно обжаловать.</p>
          <span className="btn line sm" style={{ marginTop: 10 }}>Обжаловать</span>
        </a>
      )}

      <div className={"profile-workspace" + (hasWallet ? "" : " no-wallet")}>
        <div className="profile-col-main">
          {p.me.reputation && (
            <div className="bento-slot bento-portfolio">
              <ProfilePortfolioCard info={p.me.reputation} uid={u.id} market={p.me.market} refresh={p.refreshMe} />
            </div>
          )}

        </div>

        <div className="profile-col-side">
          {hasWallet && (
            <div className="bento-slot profile-wallet-slot">
              <XorusWalletCard
                key={u.id}
                accountId={u.id}
                balance={w?.balance}
                held={u.role === "teen" ? w?.heldIn : w?.heldOut}
                holderName={u.name}
                progress={p.me.card}
                action={walletError ? <button onClick={load}><Icon n="rotate"/>Повторить</button>
                  : <button onClick={()=>{
                    if(u.role==="teen" && requestConsent)return requestConsent();
                    setWalletAction("Вывод через СБП");
                  }}>
                    <span className="xwallet-arrow" aria-hidden="true">↑</span>Вывести
                  </button>}
              >
                <Suspense fallback={<XLoader/>}>
                  {u.role==="teen" && w && <IncomeChart compact items={w.items} held={w.heldIn}/>}
                  <WalletHistorySection role={u.role} refreshKey={w?.balance}/>
                </Suspense>
                <Sheet open={!!walletAction} onClose={()=>setWalletAction("")} label={walletAction}>
                  <AmountPreview key={walletAction} title={walletAction} limit={w?.balance} close={()=>setWalletAction("")}/>
                  <p className="sub">Вывод без комиссии. Выплаты через СБП пока недоступны.</p>
                </Sheet>
              </XorusWalletCard>
            </div>
          )}
          {u.role === "teen" && (
            <div className="bento-slot profile-showcase" style={{ gridColumn: "1 / -1" }}>
              <PortfolioShowcase3D userId={u.id} editable />
            </div>
          )}
          {u.role === "customer" && (
            <div className="bento-slot profile-showcase" style={{ gridColumn: "1 / -1" }}>
              <MyTasksSection />
            </div>
          )}
          {p.me.reputation && (
              <ProfileAwardsVault vault={vault} info={p.me.reputation} uid={u.id} market={p.me.market} refresh={p.refreshMe} />
          )}
          <div className="bento-slot profile-safety">
            <Kupol market={p.me.market} uid={p.me.user.id} />
            {p.me.platform && ["teen", "customer"].includes(u.role) && <BlockList />}
            {p.me.live && <PushControl />}
            <div className="profile-phones">Помощь <a href="tel:112">112</a> · <a href="tel:124">124</a> · <a href="tel:88002000122">8 800 2000 122</a></div>
          </div>
          <section className="card bento-card profile-settings">
            <AccountBlock settings={()=>setSettings(true)} telegramOnly={p.me.telegramOnly} role={u.role} balance={w?.balance} minWithdraw={w?.withdraw?.min} onLogout={p.onLogout} />
            {p.me.eligibility && (p.me.eligibility.pilot || p.me.eligibility.mailEnabled) &&
              <PilotReadiness status={p.me.eligibility} refresh={p.refreshMe}/>}
            <Sheet open={settings} onClose={()=>setSettings(false)} label="Настройки">
              <div className="account-preferences">
                <h2 className="h2">Настройки</h2>
                <CompanionSwitch /><TgBlock />
                <CloudPassword />
                <button className="btn line wide" style={{minHeight:44,marginTop:14}} onClick={()=>exportMyData().catch(x=>toast(err(x)))}>Выгрузить мои данные</button>
                <button className="profile-logout" onClick={p.onLogout}>Выйти</button>
              </div>
            </Sheet>
            {p.me.securityCenter && <SecurityCenter onLogout={p.onLogout}/>}

          </section>
        </div>
      </div>

      <div className="mut" style={{ textAlign: "center", margin: "18px 0" }}>XORUS · версия {BUILD}</div>
    </div>
  );
}

function Notifications(p: { open: boolean; onClose: () => void; onRead: () => void }) {
  const [items, setItems] = useState<any[] | null>(null);
  const [failure,setFailure] = useState("");
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    if (!p.open) return;
    let current=true;
    setItems(null);
    setFailure("");
    call("/notifications", {}).then(r => {
      if(current){ setItems(r.items); p.onRead(); }
    }).catch(x=>{ if(current)setFailure(err(x)); });
    return ()=>{ current=false; };
  }, [p.open,retry]);
  const goLink = (l: string, id?: number) => {
    if (id) call("/notifications/" + id + "/read", {}).catch(() => {});
    p.onClose();
    if (/^chat:\d+$/.test(l)) go("/chats/" + l.slice(5));
    else if (/^deal:\d+$/.test(l)) go("/deal/" + l.slice(5));
    else if (/^task:\d+$/.test(l)) go("/task/" + l.slice(5));
    else if (/^support:\d+$/.test(l)) go("/support/" + l.slice(8));
    else if (/^mod:\d+$/.test(l)) go("/mod/" + l.slice(4));
    else if (/^appeal:\d+$/.test(l)) go("/mod/appeals/" + l.slice(7));
    else if (l === "services") go("/services");
    else if (l === "questions") window.dispatchEvent(new Event("xorus-questions"));
  };
  return (
    <Sheet open={p.open} onClose={p.onClose} label="Уведомления">
      <div className="sect">
        <h2 className="h2">Уведомления</h2>
        <button className="iconbtn" aria-label="Закрыть" onClick={p.onClose}><Icon n="x"/></button>
      </div>
      {failure ? <DownNote big message={failure} onRetry={()=>setRetry(n=>n+1)}/> :
        !items ? <RouteFallback/> : items.length ? items.map((n) => <button key={n.id} className="logi" style={{ display: "block", width: "100%", textAlign: "left", fontWeight: n.read ? 400 : 700 }} onClick={() => goLink(n.link, n.id)}>{n.text}<br /><span className="mut" style={{ fontWeight: 400 }}>{ago(n.at)} назад</span></button>) : <div className="empty">Нет уведомлений</div>}
    </Sheet>
  );
}
function Questions(p: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [qs, setQs] = useState<any[]>([]); const [ans, setAns] = useState<Record<number, string>>({}); const [own, setOwn] = useState("");
  useEffect(() => { if (p.open) { setAns({}); setOwn(""); call("/questions").then((r: any) => setQs(r.questions)).catch(() => {}); } }, [p.open]);
  const q = qs[0];
  const submit = async (declined: boolean) => { try { await call("/questions/" + q.id, declined ? { declined: true } : { answers: q.items.map((_: any, i: number) => ans[i] || ""), ownWords: own }); toast(declined ? "Защита включена." : "Ответ отправлен"); p.onDone(); const r: any = await call("/questions"); setQs(r.questions); setAns({}); setOwn(""); if (!r.questions.length) p.onClose(); } catch (x) { toast(err(x)); } };
  return (
    <Sheet open={p.open} onClose={p.onClose} label="Вопросы">
      {!q ? <div className="empty">Вопросов нет</div> : (<>
        <div className="eyebrow">{q.gentle ? "Ответ необязателен" : q.neutral ? "Обычная проверка · можно пропустить" : "Проверка · ответь до " + dateTime(q.dueAt)}</div>
        <p style={{ fontSize: 15.5, lineHeight: 1.5 }}>{q.intro}</p>
        {q.items.map((it: any, i: number) => (
          <div key={i} className="field"><span style={{ color: "var(--text)", fontSize: 15 }}>{it.q}</span><div className="chips" style={{ flexWrap: "wrap" }}><SilverBubble />{it.o.map((o: string) => <button key={o} className={"chip" + (ans[i] === o ? " on" : "")} onClick={() => setAns({ ...ans, [i]: o })}>{o}</button>)}</div></div>
        ))}
        <label className="field"><span>Комментарий (необязательно)</span><textarea className="input" rows={3} maxLength={600} value={own} onChange={(e) => setOwn(e.target.value)} /></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button className="btn ghost" onClick={() => submit(true)}>Пропустить</button>
          <button className="btn black" disabled={!Object.keys(ans).length && !own.trim()} onClick={() => submit(false)}>Отправить</button>
        </div>
        {q.gentle && <div className="mut" style={{ marginTop: 12 }}>Телефон доверия: 124 или 8-800-2000-122 — бесплатно и анонимно.</div>}
      </>)}
    </Sheet>
  );
}
function Report(p: { target: any; onClose: () => void; onDone: (r: any) => void }) {
  const [reason, setReason] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(""); setNote(""); }, [p.target]);
  const submit = async () => { if(!reason||busy)return; setBusy(true); try { const r: any = await call("/reports", { ...p.target, reason, note }); p.onDone(r); } catch (x) { toast(err(x)); } finally { setBusy(false); } };
  return (
    <Sheet open={!!p.target} onClose={()=>{if(!busy)p.onClose();}} label="Пожаловаться">
      <div className="sect"><h2 className="h2">{p.target?.messageId?"Жалоба на сообщение":"Пожаловаться"}</h2><button className="btn ghost sm" disabled={busy} onClick={p.onClose}>Отмена</button></div>
      <div className="mut" style={{ margin: "4px 0 12px" }}>{p.target?.chatId ? "После отправки жалобы чат приостановится для обоих участников." : "Задачу проверит модератор."} Текст жалобы увидит модератор.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><SilverBubble />{REPORT_REASONS.map((r) => <button key={r} className={"chip" + (reason === r ? " on" : "")} style={{ justifyContent: "flex-start", minHeight: 44, height:"auto", whiteSpace:"normal", textAlign:"left", borderRadius: 14 }} onClick={() => setReason(r)}>{r}</button>)}</div>
      <textarea className="input" rows={2} maxLength={300} style={{ marginTop: 10, minHeight: 64 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Комментарий (необязательно)" />
      <button className="btn black wide" style={{ marginTop: 12 }} disabled={!reason || busy} onClick={submit}>Отправить жалобу</button>
    </Sheet>
  );
}

const LVL: Record<string, string> = { critical: "КРИТИЧЕСКОЕ", high: "ВЫСОКИЙ", normal: "ОБЫЧНЫЙ" };
const TYPE: Record<string, string> = { quiet:"Тихая проверка",intervention:"Проверка модератором",repeat:"Проверка регистрации",support:"Поддержка",report: "Жалоба в чате", task_report: "Жалоба на задачу", kupol: "Сигнал Купола", spam: "Массовая рассылка", dispute: "Спор по сделке", hold_ban: "Заказчик заблокирован · деньги", no_response: "Заказчик не отвечает", selfharm: "Подростку плохо" };
const SLA: Record<string, number> = { critical: 15, high: 120, normal: 1440 };
function CaseItem(p: { c: any; on: boolean }) {
  const c = p.c;
  return (
    <a className={"casei" + (p.on ? " on" : "")} href={"#/mod/case/" + c.id} style={{ textDecoration: "none" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}><span className={"lvl " + c.level}>{LVL[c.level]}</span>{c.night && c.status === "open" && <span className="tag out">{c.nightHours ? <><Icon n="moon" s={12} /> ночное</> : <><Icon n="clock" s={12} /> вне смены</>}</span>}{c.frozen && <span className="tag out"><Lock s={11} /> заморожен</span>}<span className="mut" style={{ marginLeft: "auto" }}>№ {c.id} · {ago(c.createdAt)}</span></div>
      <div style={{ fontWeight: 700, marginTop: 8 }}>{TYPE[c.type] || c.type}</div>
      <div className="mut" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.reason}</div>
      <div className="mut" style={{ marginTop: 4 }}>{c.status === "open" ? (c.suggestionLabel ? "Предложено: " + c.suggestionLabel + " · " : "") + "ответов " + c.answers + "/" + c.asked : "Решено: " + (c.decisionLabel || "закрыто")}</div>
    </a>
  );
}
function CaseCard(p: { id: number; onChanged: () => void; wide: boolean }) {
  const [d, setD] = useState<any>(null); const [mode, setMode] = useState<"" | "approve" | "change" | "more" | "escalate">(""); const [reason, setReason] = useState(""); const [dec, setDec] = useState(""); const [side, setSide] = useState<"teen" | "adult">("teen"); const [target, setTarget] = useState<"adult" | "teen">("adult"); const [busy, setBusy] = useState(false);
  const [money, setMoney] = useState("");
  const [teenPercent, setTeenPercent] = useState(50);
  const selected = mode === "approve" ? d?.case.suggestion : dec;
  const needsMoney = (mode === "approve" || mode === "change") && d?.case.deal?.moneyHeld && !["pay_teen", "split", "split_custom", "refund"].includes(selected);
  useEffect(() => { setMoney(""); }, [mode, selected, p.id]);
  const load = useCallback(() => { call("/mod/cases/" + p.id).then(setD).catch((x) => toast(err(x))); }, [p.id]);
  useEffect(() => { setD(null); load(); }, [p.id]);
  const submit = async () => {
    if(busy)return;
    setBusy(true);
    try { const r: any = await call("/mod/cases/" + p.id + "/decide", { action: mode, reason, decision: dec, money: needsMoney ? money : undefined, teenPercent: (dec === "split_custom" || money === "split_custom") ? teenPercent : undefined, side, target: mode === "change" && ["warn", "hide_profile", "ban"].includes(dec) && target === "teen" ? "teen" : undefined }); toast(mode === "more" ? "Вопрос отправлен" : "Решение записано в журнал"); setMode(""); setReason(""); setD({ ...d, case: r.case }); p.onChanged(); }
    catch (x) { toast(err(x)); } finally { setBusy(false); }
  };
  if (!d) return <div className="empty"><XLoader />Загружаем дело…</div>;
  const c = d.case; const open = c.status === "open";
  const sla = SLA[c.level]; const left = Math.round((c.createdAt + sla * 60000 - Date.now()) / 60000);
  const qBy = (s: string) => c.questions.filter((q: any) => q.side === s);
  const QA = (s: string, title: string, info: any) => (
    <div className="card fill">
      <div className="eyebrow">{title}</div>
      <b>{info ? <Nick name={info.name} role={info.role} /> : "—"}</b> <span className="mut">{info?.age ? AGE[info.age] : info?.role ? ROLE[info.role] : ""}{info?.status && info.status !== "active" ? " · " + (UST[info.status] || info.status) : ""}</span>
      {qBy(s).length === 0 && <div className="mut" style={{ marginTop: 6 }}>{s === "adult" && c.level === "critical" ? "В критическом деле взрослого о сути не спрашиваем" : "Вопросов не задавали"}</div>}
      {qBy(s).map((q: any) => (
        <div key={q.id} style={{ marginTop: 8 }}>
          {q.declined ? <div className="qa">Ответ пропущен</div> : q.answers ? q.items.map((it: string, i: number) => <div key={i} className="qa"><i>{it}</i>{q.answers[i] || "—"}</div>) : <div className="qa mut">Ждём ответ до {dateTime(q.dueAt)}{q.gentle ? " · мягкая форма" : ""}</div>}
          {q.ownWords && <div className="qa"><i>Своими словами</i>{q.ownWords}</div>}
        </div>
      ))}
    </div>
  );
  return (
    <div className="view" style={{ paddingTop: p.wide ? 16 : 0 }}>
      {!p.wide && <button className="iconbtn" aria-label="Назад" onClick={() => go("/mod")} style={{ marginBottom: 10 }}><Icon n="back" /></button>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}><span className={"lvl " + c.level}>{LVL[c.level]}</span><span className="tag">{TYPE[c.type]}</span>{c.night && <span className="tag out">{c.nightHours ? <><Icon n="moon" s={12} /> пришло ночью — разобрать первым</> : <><Icon n="clock" s={12} /> пришло вне смены — разобрать первым</>}</span>}{c.frozen && <span className="tag ink"><Lock s={11} /> чат пары заморожен</span>}</div>
      <h1 className="h2" style={{ margin: "10px 0 2px" }}>Дело № {c.id}</h1>
      <div className="mut">{dateTime(c.createdAt)}{open ? (left > 0 ? " · утвердить в течение " + (left >= 120 ? Math.round(left / 60) + " ч" : left + " мин") : " · срок утверждения прошёл — уходит запасному") : " · решено " + dateTime(c.decidedAt)}</div>
      <div className="card" style={{ marginTop: 14 }}>
        <Quarantine c={c} refresh={load}/>
        <div className="eyebrow">Что случилось</div>
        <div style={{ fontWeight: 700, fontSize: 16.5, margin: "4px 0" }}>{c.what}</div>
        <div className="sub">{c.reason}</div>
        {c.patternCount>=2 && <div className="note">За сутки Купол задержал подозрительные сообщения этого заказчика в чатах с разными исполнителями ({c.patternCount}). Проверь контекст каждого сигнала.</div>}
        {c.type!=="quiet" && c.reporterSide && <div className="mut" style={{ marginTop: 8 }}>Жалоба от стороны «{c.reporterSide}» · ложных жалоб: <b style={{ color: "var(--text)" }}>{c.reporterFalse}</b> из {c.reporterTotal}. Другой стороне это не показывается.</div>}
      </div>
      {c.type==="quiet"?<div className="card" style={{marginTop:12}}>
        <b>На момент обращения</b><p className="mut">Автор просит проверить чат без уведомления собеседника.</p>
        {c.review?.map((m:any)=><div className="ev" key={m.id}><small>{m.from} · {dateTime(m.at)}</small>{m.text}</div>)}
        {!c.review?.length && <p>Доступных текстовых сообщений нет.</p>}
      </div>:<>
      <div className="eyebrow" style={{ margin: "16px 0 8px" }}>Кто что сказал</div>
      <div className="cols">{QA("teen", "Подросток", c.teenInfo)}{QA("adult", "Заказчик", c.adultInfo)}</div>
      <div className="eyebrow" style={{ margin: "16px 0 8px", display: "flex", gap: 6, alignItems: "center" }}><Lock s={12} /> Доказательства · заблокированы от удаления</div>
      <div className="card">
        {c.messages.length ? c.messages.map((m: any) => <div key={m.id} className={"ev" + (m.flagged ? " flag" : "")}><small>№ {m.id} · {m.from} · {dateTime(m.at)}{m.held ? " · задержано Куполом" : ""}{m.flagged ? " · сигнал" : ""}{m.deleted ? " · попытка удалить" : ""}</small>{m.kind === "offer" ? "Оффер (карточка сделки)" : m.kind === "image" && m.fileId ? <AuthImg id={m.fileId} alt="Фото из чата" className="pimg" zoom /> : m.text}</div>) : <div className="mut">Переписки нет</div>}
        {c.deal && <div style={{ marginTop: 10 }}><div className="eyebrow">Сделка № {c.deal.id} · {rub(c.deal.amount)} · {STAGE[c.deal.stage]}</div><div className="qa"><i>Готово, когда</i>{c.deal.doneText}</div>{c.deal.deliveryNote && <div className="qa"><i>Что сдано</i>{c.deal.deliveryNote}</div>}{c.deal.events.map((e: any, i: number) => <div key={i} className="mut">{dateTime(e.created_at)} · {e.note}</div>)}</div>}
        <div className="mut" style={{ marginTop: 10 }}>Прошлые дела: подросток — {c.pastTeen.length || "нет"}{c.pastTeen.length ? " (" + c.pastTeen.map((x: any) => x.decision).join(", ") + ")" : ""}; заказчик — {c.pastAdult.length || "нет"}{c.pastAdult.length ? " (" + c.pastAdult.map((x: any) => x.decision).join(", ") + ")" : ""}</div>
      </div>
      </>}
      {open && c.deal && (
        <AiArbitrationPanel
          dealId={c.deal.id}
          onPrefillDecision={(rec) => {
            setMode("change");
            if (rec.action === "pay_teen" || rec.action === "refund" || rec.action === "split_custom") {
              setDec(rec.action);
              if (rec.action === "split_custom" && rec.teenPercent != null) setTeenPercent(rec.teenPercent);
            }
            setReason(rec.rationale);
            toast("Рекомендация в форме. Решение требует ручного подтверждения.");
          }}
          onRequestEvidence={(note) => {
            setMode("more");
            setReason(note);
            toast("Форма запроса доказательств открыта");
          }}
        />
      )}
      {(c.type === "hold_ban" || c.type === "dispute" || c.type === "no_response") && <><div className="eyebrow" style={{ margin: "16px 0 8px" }}>Доказательства исполнителя · нельзя править</div><div className="card">{c.evidenceFiles.length ? c.evidenceFiles.map((e: any, i: number) => <div key={e.id} className="evi"><small>№ {i + 1} · {dateTime(e.at)}</small>{e.fileId ? <AuthImg id={e.fileId} alt="Фото-доказательство" className="pimg" zoom /> : null}{e.text.split(/(https?:\/\/[^\s]+)/g).map((part: string, j: number) => /^https?:\/\//.test(part) ? <a key={j} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part)}</div>) : <div className="mut">Нет материалов от исполнителя. Для уточнений — «Нужен ещё ответ».</div>}</div></>}
      {c.type==="selfharm" && !c.chatId && <div className="card">
        <b>Только для модератора</b>
        {c.evidenceFiles.map((e:any)=><div className="evi" key={e.id}><small>{dateTime(e.at)}</small>{e.text}</div>)}
      </div>}
      {c.partyEvidence?.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Доказательства сторон ({c.partyEvidence.length})</div>
          {c.partyEvidence.map((ev: any) => (
            <div key={ev.id} className="evi">
              <small>{ev.side === "teen" ? "Исполнитель" : "Заказчик"} · {ev.author} · {dateTime(ev.at)}</small>
              {ev.fileId ? <AuthImg id={ev.fileId} alt="Доказательство" className="pimg" zoom /> : null}
              <div>{ev.text}</div>
            </div>
          ))}
        </div>
      )}
      <ResultDownloads files={c.dealResults}/>
      {c.dealPhotos?.length > 0 && <><div className="eyebrow" style={{ margin: "16px 0 8px" }}>Фото результата в сделке</div><div className="card"><div className="pgrid">{c.dealPhotos.map((id: number) => <AuthImg key={id} id={id} alt="Фото результата" className="pimg" zoom />)}</div></div></>}
      <div className="sugg" style={{ marginTop: 16 }}>
        <div className="eyebrow">{open ? "Система предлагает" : "Решение"}</div>
        <div style={{ fontSize: 22, fontWeight: 800, margin: "4px 0" }}>{open ? c.suggestionLabel : c.decisionLabel}</div>
        <div style={{ color: "#C7C7CC", fontSize: 14 }}>{open ? c.suggestionWhy : "Причина: " + c.decisionReason}</div>
        {open && <div style={{ color: "#8E8E93", fontSize: 12.5, marginTop: 8 }}>Решение требует обоснования. Заморозка не снимается автоматически.</div>}
      </div>
      {open && (
        <div className="modbar">
          <button className="btn black" onClick={() => setMode("approve")}>{c.type==="quiet"?"Ответить и закрыть":"Утвердить"}</button>
          {c.type==="quiet"?<button className="btn line" onClick={()=>setMode("escalate")}>Остановить чат</button>:!(c.type==="selfharm"&&!c.chatId) && <><button className="btn line" onClick={() => { setDec(c.suggestion); setMode("change"); }}>Изменить решение</button>
          {c.type!=="repeat"&&<button className="btn ghost" onClick={() => setMode("more")}>Нужен ещё ответ</button>}</>}
        </div>
      )}
      {c.type === "avatar" && c.fileId && <><div className="eyebrow" style={{ margin: "16px 0 8px" }}>Новое фото профиля</div><div className="card"><AuthImg id={c.fileId} alt="Новое фото профиля" className="pimg" zoom /></div></>}
      <div className="eyebrow" style={{ margin: "18px 0 6px" }}>Журнал дела · без права правки</div>
      <div className="card">{c.log.map((l: any, i: number) => <div key={i} className="logi"><b>{dateTime(l.at)}</b> · <Nick name={l.actor} role={l.actorRole} /> · {l.detail}</div>)}</div>
      <Sheet open={!!mode} onClose={() => setMode("")} label="Решение">
        <h2 className="h2">{c.type==="quiet"?(mode==="escalate"?"Остановить чат и открыть дело":"Ответить и закрыть"):mode === "approve" ? "Утвердить: " + c.suggestionLabel : mode === "change" ? "Изменить решение" : "Нужен ещё ответ"}</h2>
        {mode === "change" && <div className="chips" style={{ flexWrap: "wrap", margin: "12px 0" }}><SilverBubble />{Object.entries(d.decisions).filter(([k]) => c.type==="repeat"?["close","warn","ban","hide_profile"].includes(k):c.type === "avatar" ? k.startsWith("avatar_") : k.startsWith("avatar_") ? false : (c.type === "hold_ban" || c.type === "hold_ban_teen" || c.type === "no_response") ? ["pay_teen", "split", "split_custom", "refund"].includes(k) : (c.deal?.moneyHeld || !["pay_teen", "refund", "split", "split_custom"].includes(k))).map(([k, v]: any) => <button key={k} className={"chip" + (dec === k ? " on" : "")} onClick={() => setDec(k)}>{v}</button>)}</div>}
        {mode === "change" && dec === "split_custom" && c.deal && <ModSplitControl caseId={c.id} dealAmount={c.deal.amount} teenPercent={teenPercent} onChangePercent={setTeenPercent} />}
        {mode === "change" && c.teenInfo && c.adultInfo && ["warn", "hide_profile", "ban"].includes(dec) && <div style={{ margin: "0 0 12px" }}><div className="mut" style={{ marginBottom: 6 }}>К кому применить меру</div><div className="seg"><SilverBubble /><button className={target === "adult" ? "on" : ""} onClick={() => setTarget("adult")}>Заказчик</button><button className={target === "teen" ? "on" : ""} onClick={() => setTarget("teen")}>Подросток</button></div>{target === "teen" && <div className="note" style={{ marginTop: 8 }}>Подросток сможет обжаловать решение. Другие сделки с деньгами на удержании проверит модератор.</div>}</div>}
        {needsMoney && <div style={{ marginBottom: 12 }}>
          <div className="mut">Куда пойдут деньги</div>
          <div className="chips" style={{ flexWrap: "wrap", marginTop: 6 }}>
            <SilverBubble />
            {[["teen", "Исполнителю"], ["split", "Пополам"], ["split_custom", "По пропорции"], ["customer", "Вернуть заказчику"]].map(([key, label]) =>
              <button key={key} style={{ minHeight: 44 }} aria-pressed={money === key} className={"chip" + (money === key ? " on" : "")} onClick={() => setMoney(key)}>{label}</button>)}
          </div>
          {money === "split_custom" && c.deal && <ModSplitControl caseId={c.id} dealAmount={c.deal.amount} teenPercent={teenPercent} onChangePercent={setTeenPercent} />}
        </div>}
        {mode === "more" && <div className="seg" style={{ margin: "12px 0" }}><SilverBubble /><button className={side === "teen" ? "on" : ""} onClick={() => setSide("teen")}>Подросток</button><button className={side === "adult" ? "on" : ""} onClick={() => setSide("adult")} disabled={c.level === "critical" || c.type === "hold_ban"}>Заказчик</button></div>}
        <label className="field"><span>{c.type==="quiet"?"Ответ автору обращения (будет отправлен)":c.type==="repeat"&&mode==="change"?"Подтверждения нарушения, помимо совпадения браузера":"Причина (обязательно, попадёт в журнал)"}</span><textarea className="input" rows={3} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn black wide" disabled={reason.trim().length < 3 || busy || (needsMoney && !money)} onClick={submit}>Записать</button>
      </Sheet>
    </div>
  );
}
function ModCases(p: { id?: number; wide: boolean; refreshMe: () => void }) {
  const [tab, setTab] = useState<"open" | "decided">("open"); const [list, setList] = useState<any[] | null>(null);
  const load = useCallback(() => { call("/mod/cases?status=" + tab).then((r: any) => setList(r.cases)).catch(() => {}); }, [tab]);
  usePoll(load, 10000, [tab]);
  const night = (list || []).filter((c) => c.night && c.status === "open"); const day = (list || []).filter((c) => !(c.night && c.status === "open"));
  const listEl = (
    <div className="modlist">
      <h1 className="h1" style={{ margin: "6px 0 12px" }}>Дела</h1><a className="btn line wide" style={{marginBottom:12}} href="#/mod/dashboard">Обзор платформы</a>
      <div className="seg" style={{ marginBottom: 12 }}><SilverBubble /><button className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>Открытые</button><button className={tab === "decided" ? "on" : ""} onClick={() => setTab("decided")}>Решённые</button></div>
      {!list ? <div className="empty"><XLoader />Загружаем…</div> : !list.length ? <div className="empty">Дел нет</div> : (<>
        {night.length > 0 && <div className="eyebrow" style={{ margin: "6px 0 8px" }}>Вне смены — первыми</div>}
        {night.map((c) => <CaseItem key={c.id} c={c} on={p.id === c.id} />)}
        {night.length > 0 && day.length > 0 && <div className="eyebrow" style={{ margin: "14px 0 8px" }}>Остальные</div>}
        {day.map((c) => <CaseItem key={c.id} c={c} on={p.id === c.id} />)}
      </>)}
    </div>
  );
  if (!p.wide) return <div className="page view">{p.id ? <CaseCard id={p.id} wide={false} onChanged={() => { load(); p.refreshMe(); }} /> : listEl}</div>;
  return <div className="page"><div className="modpane">{listEl}<div>{p.id ? <CaseCard id={p.id} wide onChanged={() => { load(); p.refreshMe(); }} /> : <div className="empty" style={{ marginTop: 80 }}>Критические и ночные дела — в начале списка.</div>}</div></div></div>;
}
function ConsentPrompt(p: { linked: boolean }) {
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const r: any = await call("/parent/my-invite", {});
      if (r.linked) { toast("Родитель уже подключён — ждём согласия"); return; }
      const text = "Подтверди, пожалуйста, мой аккаунт в XORUS: " + r.url;
      if ((navigator as any).share) { try { await (navigator as any).share({ title: "XORUS", text }); return; } catch {} }
      await navigator.clipboard.writeText(r.url); toast("Ссылка скопирована — отправь её родителю");
    } catch (x) { toast(err(x)); } finally { setBusy(false); }
  };
  return (
    <div className="parent-prompt">
      <h2 className="h2">Нужно согласие родителей</h2>
      <p>{p.linked ? "Родитель подключён. Согласие не подтверждено." : "Для откликов, сделок и выплат в 14–17 лет нужно согласие родителя по ссылке."}</p>
      {!p.linked && <button className="btn black wide" disabled={busy} onClick={share}>Ссылка для родителя</button>}
    </div>
  );
}
function ParentJoin(p: { token: string; me: Me | null; onIn: () => void }) {
  const [info, setInfo] = useState<any>(null); const [e, setE] = useState(""); const [busy, setBusy] = useState(false);
  const [f, setF] = useState<any>({ name: "", login: "", password: "", adult: false, consent: true, terms: false });
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  useEffect(() => { call("/parent/invite/" + p.token).then(setInfo).catch((x) => setE(err(x))); }, [p.token]);
  const submit = async () => { setBusy(true); setE(""); try { if (p.me) await call("/parent/link", { token: p.token, consent: f.consent }); else { const r: any = await call("/auth/register-parent", { token: p.token, ...f }); auth.set(r.token); } go("/"); p.onIn(); } catch (x) { setE(err(x)); } finally { setBusy(false); } };
  return (
    <div className="view" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 18px" }}>
      <div style={{ width: "100%", maxWidth: 440 }}>
        <Wordmark size={30} />
        <h1 className="h1" style={{ marginTop: 20 }}>Кабинет родителя</h1>
        {!info ? <div className="sub">{e || "Проверяем ссылку…"}</div> : (<>
          <div className="sub" style={{ marginBottom: 14 }}>Тебя приглашает <b style={{ color: "var(--text)" }}>{info.teen}</b>. XORUS — площадка, где подростки 14–17 берут небольшие оплачиваемые задачи.</div>
          <div className="note" style={{ marginBottom: 12 }}>Доступны сделки (задача, ник заказчика, сумма, статус), выплаты и проверки. Переписка — по решению модератора. Аккаунт можно приостановить, согласие — отозвать.</div>
          {!p.me && (<>
            <label className="field"><span>Имя</span><input className="input" value={f.name} onChange={(x) => set("name", x.target.value)} maxLength={40} /></label>
            <label className="field"><span>Логин</span><input className="input" value={f.login} autoCapitalize="none" autoCorrect="off" onChange={(x) => set("login", x.target.value)} /></label>
            <label className="field"><span>Пароль (от 8 символов)</span><input className="input" type="password" value={f.password} onChange={(x) => set("password", x.target.value)} /></label>
            <label className="field chk"><input type="checkbox" checked={f.adult} onChange={(x) => set("adult", x.target.checked)} /><span>Мне есть 18 лет, я родитель или законный представитель</span></label>
          </>)}
          <label className="field chk"><input type="checkbox" checked={f.consent} onChange={(x) => set("consent", x.target.checked)} /><span>Даю согласие: {info.teen} может откликаться на задачи, заключать сделки и получать выплаты. Согласие можно отозвать в кабинете в любой момент.</span></label>
          {e && <div className="err">{e}</div>}
          {!p.me && <TermsCheck checked={f.terms} onChange={(v) => set("terms", v)} />}
          <button className="btn black wide" style={{ marginTop: 8 }} disabled={busy || (!p.me && (!f.terms || !f.adult || f.password.length < 8 || f.login.length < 3 || f.name.trim().length < 2))} onClick={submit}>{p.me ? "Подключить к моему кабинету" : "Создать кабинет родителя"}</button>
        </>)}
      </div>
    </div>
  );
}
function ParentHome() {
  const [d, setD] = useState<any>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { call("/parent/overview").then(setD).catch((x) => toast(err(x))); }, []);
  usePoll(load, 20000, []);
  const act = async (path: string, body: any, ok: string, confirmText?: string) => { if (confirmText && !confirm(confirmText)) return; setBusy(true); try { setD(await call(path, body)); toast(ok); } catch (x) { toast(err(x)); } finally { setBusy(false); } };
  if (!d) return <div className="empty"><XLoader />Загружаем…</div>;
  if (!d.teens.length) return <div className="page view"><div className="empty">Нет подключённых аккаунтов. Ссылка для подключения — в профиле подростка.</div></div>;
  return (
    <div className="page view" style={{ maxWidth: 760 }}>
      <h1 className="h1" style={{ margin: "14px 0 4px" }}>Кабинет родителя</h1>
      <div className="note" style={{ marginBottom: 14 }}>Доступны статусы сделок, суммы, выплаты и ограничения. Личная переписка скрыта.</div>
      {d.teens.map((t: any) => (
        <div key={t.id} style={{ marginBottom: 22 }}>
          <div className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Avatar name={t.name} size={48} />
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 18 }}>{t.name}</b><div className="mut">{AGE[t.ageBand] || ""} · {t.blockedUntil ? "приостановлен до " + dateTime(t.blockedUntil) : t.consent ? "согласие дано" : "согласия нет"}</div></div>
          </div>
          <FamilySafety child={t} busy={busy} change={limits=>act("/parent/limits",{...limits,teenId:t.id},"Ограничения обновлены")}/>
          <Activity data={t.insights} items={t.payouts} deals={t.deals}/>
          <div className="pgrid2">
            {t.consent ? <button className="btn line" disabled={busy} onClick={() => act("/parent/consent", { teenId: t.id, consent: false }, "Согласие отозвано", "Отозвать согласие? Новые отклики и вывод денег станут недоступны. Начатые сделки можно завершить.")}>Отозвать согласие</button>
              : <button className="btn black" disabled={busy} onClick={() => act("/parent/consent", { teenId: t.id, consent: true }, "Согласие дано")}>Дать согласие</button>}
            {t.blockedUntil ? <button className="btn line" disabled={busy} onClick={() => act("/parent/block", { teenId: t.id, days: 0 }, "Приостановка снята")}>Снять приостановку</button>
              : <select className="input" disabled={busy} value="" onChange={(x) => { const v = +x.target.value; if (v) act("/parent/block", { teenId: t.id, days: v }, "Аккаунт приостановлен", "Приостановить аккаунт на " + v + " дн.? Сеанс завершится, работа будет недоступна до конца срока."); }} aria-label="Приостановить аккаунт"><option value="">Пауза…</option><option value="1">Пауза на 1 день</option><option value="3">Пауза на 3 дня</option><option value="7">Пауза на 7 дней</option></select>}
          </div>
          <div className="eyebrow" style={{ margin: "16px 0 8px" }}>Сделки</div>
          <div className="card">{t.deals.length ? t.deals.map((x: any) => <div key={x.id} className="logi" style={{ display: "flex", gap: 10 }}><div style={{ flex: 1, minWidth: 0 }}><b>{x.title}</b><div className="mut" style={{ fontSize: 13.5 }}>Заказчик: <Nick name={x.customer} role="customer" /> · {dateShort(x.at)}</div></div><div style={{ textAlign: "right" }}><b>{rub(x.amount)}</b><div className="mut" style={{ fontSize: 13 }}>{x.status}</div></div></div>) : <div className="mut">Сделок пока нет</div>}</div>
          <div className="eyebrow" style={{ margin: "16px 0 8px" }}>Выплаты и выводы</div>
          <div className="card">{t.payouts.length ? t.payouts.map((x: any, i: number) => <div key={i} className="logi" style={{ display: "flex", justifyContent: "space-between" }}><span>{x.label} · <span className="mut">{dateShort(x.at)}</span></span><b>{x.amount > 0 ? "+" : ""}{rub(x.amount)}</b></div>) : <div className="mut">Выплат пока нет</div>}</div>
          <div className="eyebrow" style={{ margin: "16px 0 8px" }}>Проверки</div>
          <div className="card">{t.cases.length ? (<>
            {t.cases.map((c: any) => <div key={c.id} className="logi"><b>№ {c.id} · {c.what}</b> <span className="mut">· идёт с {dateShort(c.at)}</span></div>)}
            </>) : <div className="mut">Активных проверок нет</div>}</div>
        </div>
      ))}

    </div>
  );
}
function MfaScreen(p: { me: Me; onLogout: () => void; onDone: () => void }) {
  const f = p.me.mfa!; const [code, setCode] = useState(""); const [sent, setSent] = useState(0); const [busy, setBusy] = useState(false); const [e, setE] = useState(""); const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (f.totp_enabled || f.tgLinked) return; const t = setInterval(p.onDone, 3000); return () => clearInterval(t); }, [f.tgLinked,f.totp_enabled]);
  const link = async () => { setBusy(true); setE(""); try { const r: any = await call("/tg/link", {}); window.open(r.url, "_blank", "noopener"); } catch (x) { setE(err(x)); } finally { setBusy(false); } };
  const send = async () => { setBusy(true); setE(""); try { await call("/auth/mfa/send", {}); setSent(Date.now()); setCode(""); toast("Код отправлен в Telegram"); } catch (x) { setE(err(x)); } finally { setBusy(false); } };
  const verify = async () => { setBusy(true); setE(""); try { await call("/auth/mfa/verify", { code }); toast("Вход подтверждён"); go("/mod"); p.onDone(); } catch (x) { setE(err(x)); } finally { setBusy(false); } };
  const wait = sent ? Math.max(0, 60 - Math.floor((now - sent) / 1000)) : 0; const left = sent ? Math.max(0, 300 - Math.floor((now - sent) / 1000)) : 0;
  return (
    <div className="view" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 18px" }}>
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Wordmark size={26} /><button className="btn ghost sm" onClick={p.onLogout}><Icon n="logout" s={18} /> Выйти</button></div>
        <h1 className="h1" style={{ marginTop: 22 }}>Подтверди вход</h1>
        {f.totp_enabled ? <form className="card" onSubmit={event=>{event.preventDefault();verify();}}>
          <label className="field">Код 2FA или резервный код
            <input className="input" style={{fontSize:16,minHeight:44}} autoComplete="one-time-code" value={code} required onChange={event=>setCode(event.target.value)}/>
          </label>
          <button className="btn black wide" style={{minHeight:44}} disabled={busy}>Войти</button>
        </form> : <>
        <div className="sub" style={{ marginBottom: 16 }}>Ты модератор <b style={{ color: "var(--text)" }}>{p.me.user.name}</b>. Для входа нужны пароль и код из Telegram.</div>
        {!f.tgLinked ? (f.canLink ? (
          <div className="card">
            <div className="eyebrow">Шаг 1 из 2</div>
            <b style={{ fontSize: 17, display: "block", margin: "4px 0 6px" }}>Подключи Telegram</b>
            <div className="mut" style={{ fontSize: 14.5, lineHeight: 1.5 }}>Откроется бот @{f.bot || "xoruswork_bot"}. После запуска экран обновится автоматически. Привязка Telegram без кода доступна только при первом входе.</div>
            <button className="btn black wide" style={{ marginTop: 12 }} disabled={busy} onClick={link}>Подключить Telegram</button>
          </div>
        ) : <div className="holdbox">Telegram этого модератора отвязан. Без него войти нельзя — обратись в поддержку.</div>) : (
          <div className="card">
            <div className="eyebrow">{sent ? "Код отправлен" : "Telegram подключён"}</div>
            {!sent ? <button className="btn black wide" style={{ marginTop: 10 }} disabled={busy} onClick={send}>Получить код в Telegram</button> : (<>
              <label className="field" style={{ marginTop: 8 }}><span>Код из 6 цифр</span><input className="input mfacode" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus onChange={(x) => setCode(x.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(x) => { if (x.key === "Enter" && code.length === 6) verify(); }} placeholder="000000" /></label>
              <button className="btn black wide" disabled={busy || code.length !== 6} onClick={verify}>Войти</button>
              <div className="mut" style={{ marginTop: 8, fontSize: 13.5 }}>{left ? "Код действует ещё " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " · 5 попыток" : "Код истёк — запроси новый"}</div>
              <button className="btn ghost wide" style={{ marginTop: 6 }} disabled={busy || wait > 0} onClick={send}>{wait ? "Новый код через " + wait + " с" : "Отправить новый код"}</button>
            </>)}
          </div>
        )}</>}
        {e && <div className="err" style={{ marginTop: 10 }}>{e}</div>}
      </div>
    </div>
  );
}
function BannedScreen(p: { me: Me; onLogout: () => void; onChanged: () => void }) {
  return (
    <div className="view" style={{ minHeight: "100dvh", padding: "calc(20px + var(--safe-t)) 18px calc(24px + var(--safe-b))" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Wordmark size={24} /><div style={{flex:1}}/><button className="btn ghost sm" onClick={p.onLogout}><Icon n="logout" s={18} /> Выйти</button></div>
        <div className="paused" style={{ marginTop: 22, textAlign: "left" }}><Lock s={22} /><div style={{ fontWeight: 800, fontSize: 22, marginTop: 8 }}>Аккаунт заблокирован</div><div className="mut" style={{ marginTop: 6, lineHeight: 1.5 }}>Лента, чаты и сделки закрыты. Модератор решит вопрос об оплате по каждой сделке на удержании. Блокировку можно обжаловать.</div></div>
        <Appeals onChanged={p.onChanged} />
      </div>
    </div>
  );
}
function Appeals(p: { onChanged: () => void }) {
  const [d, setD] = useState<any>(null); const [txt, setTxt] = useState<Record<number, string>>({}); const [pics, setPics] = useState<Record<number, File[]>>({}); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { call("/appeals").then(setD).catch((x) => toast(err(x))); }, []);
  useEffect(load, []);
  const send = async (caseId: number) => {
    setBusy(true);
    try {
      const r: any = await call("/appeals", { caseId, text: (txt[caseId] || "").trim() });
      for (const f of pics[caseId] || []) { try { await uploadPhoto(f, "appeal", r.appeal.id); } catch (x) { toast(err(x)); } }
      toast("Апелляция отправлена"); load(); p.onChanged();
    } catch (x) { toast(err(x)); } finally { setBusy(false); }
  };
  if (!d) return <div className="empty"><XLoader />Загружаем…</div>;
  if (!d.items.length) return <div className="empty">Решений, которые можно обжаловать, нет</div>;
  return (<><p className="note">По каждому делу можно подать одну апелляцию. Её рассмотрит другой модератор.</p>{d.items.map((it: any) => (
    <div key={it.caseId} className="card" style={{ marginTop: 16 }}>
      <div className="eyebrow">Решение по делу № {it.caseId} · {dateShort(it.at)}</div>
      <div style={{ fontWeight: 800, fontSize: 19, margin: "4px 0" }}>{it.decisionLabel}</div>
      <div className="mut" style={{ fontSize: 14.5 }}>Причина проверки: {it.what}</div>
      {it.appeal ? (
        <div style={{ marginTop: 12 }}>
          <div className="evi"><small>Твоя апелляция · {dateTime(it.appeal.createdAt)}</small>{it.appeal.text}{it.appeal.photos.length > 0 && <div className="pgrid" style={{ marginTop: 8 }}>{it.appeal.photos.map((id: number) => <AuthImg key={id} id={id} alt="Фото к апелляции" className="pimg" zoom />)}</div>}</div>
          {it.appeal.status === "open"
            ? <div className="note" style={{ marginTop: 10 }}><b style={{ color: "var(--text)" }}>На рассмотрении.</b> Апелляцию рассмотрит другой модератор. Ответ — в уведомлениях.</div>
            : <div className="sugg" style={{ marginTop: 10 }}><div className="eyebrow">Итог апелляции</div><div style={{ fontSize: 19, fontWeight: 800, margin: "4px 0" }}>{it.appeal.outcomeLabel}</div><div style={{ color: "#C7C7CC", fontSize: 14 }}>{it.appeal.reason}</div></div>}
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <label className="field" style={{ margin: 0 }}><span>Почему решение неверное</span><textarea className="input" rows={4} maxLength={2000} value={txt[it.caseId] || ""} onChange={(x) => setTxt((t) => ({ ...t, [it.caseId]: x.target.value }))} placeholder="Описание (от 20 символов)" /></label>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
            <PhotoButton className="btn line sm" label="Приложить фото" disabled={busy || (pics[it.caseId]?.length || 0) >= 3} onPick={(f) => setPics((x) => ({ ...x, [it.caseId]: [...(x[it.caseId] || []), f].slice(0, 3) }))}><Icon n="camera" s={18} /> Фото</PhotoButton>
            {(pics[it.caseId]?.length || 0) > 0 && <span className="mut" style={{ fontSize: 14 }}>Приложено: {pics[it.caseId].length} из 3 <button className="linkbtn" onClick={() => setPics((x) => ({ ...x, [it.caseId]: [] }))}>убрать</button></span>}
          </div>
          <button className="btn black wide" style={{ marginTop: 12 }} disabled={busy || (txt[it.caseId] || "").trim().length < 20} onClick={() => send(it.caseId)}>Подать апелляцию</button>
          <div className="mut" style={{ marginTop: 6, fontSize: 12.5 }}>Одна апелляция на дело. Другой модератор может оставить решение в силе, отменить или смягчить меру.</div>
        </div>
      )}
    </div>
  ))}</>);
}
function AppealCard(p: { id: number; onChanged: () => void; wide: boolean }) {
  const [a, setA] = useState<any>(null); const [out, setOut] = useState(""); const [to, setTo] = useState(""); const [pct, setPct] = useState(50); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { call("/mod/appeals/" + p.id).then((r: any) => setA(r.appeal)).catch((x) => toast(err(x))); }, [p.id]);
  useEffect(() => { setA(null); setOut(""); setTo(""); setPct(50); setReason(""); load(); }, [p.id]);
  if (!a) return <div className="empty"><XLoader />Загружаем…</div>;
  const isFin = a.kind === "financial" || ["pay_teen", "refund", "split", "split_custom"].includes(a.decision);
  const SEV: Record<string, number> = { ban: 3, police: 3, hide_profile: 2, warn: 1 };
  const softer = [["hide_profile", "Скрыть профиль"], ["warn", "Предупреждение"]].filter(([k]) => SEV[k] < (SEV[a.decision] || 0));
  const decide = async () => { setBusy(true); try { await call("/mod/appeals/" + a.id + "/decide", { outcome: out, reduceTo: out === "reduce" ? to : undefined, decision: isFin && out === "adjust" ? "split_custom" : undefined, teenPercent: isFin && out === "adjust" ? pct : undefined, reason: reason.trim() }); toast("Апелляция рассмотрена"); load(); p.onChanged(); } catch (x) { toast(err(x)); } finally { setBusy(false); } };
  return (
    <div className="card" style={{ padding: 18 }}>
      {!p.wide && <button className="iconbtn" aria-label="Назад" onClick={() => go("/mod/appeals")} style={{ marginBottom: 8 }}><Icon n="back" /></button>}
      <div className="eyebrow">Апелляция № {a.id} · {dateTime(a.createdAt)}</div>
      <h2 className="h2" style={{ margin: "4px 0" }}><Nick name={a.user?.name || "—"} role={a.user?.role} /></h2>
      <div className="mut" style={{ fontSize: 14.5 }}>Обжалует: <b style={{ color: "var(--text)" }}>{a.decisionLabel}</b> · дело <a href={"#/mod/case/" + a.caseId}>№ {a.caseId}</a> · модератор {a.decidedBy || "—"}{a.decidedByMe ? " (ты)" : ""}</div>
      <div className="evi" style={{ marginTop: 12 }}><small>Текст апелляции</small>{a.text}</div>
      {a.photos.length > 0 && <div className="pgrid" style={{ marginTop: 10 }}>{a.photos.map((id: number) => <AuthImg key={id} id={id} alt="Фото к апелляции" className="pimg" zoom />)}</div>}
      {a.case && <div className="note" style={{ marginTop: 12 }}><b style={{ color: "var(--text)" }}>{a.case.what}.</b> Причина решения: {a.case.decisionReason || "—"}</div>}
      {a.status === "decided" ? (
        <div className="sugg" style={{ marginTop: 14 }}><div className="eyebrow">Итог</div><div style={{ fontSize: 20, fontWeight: 800, margin: "4px 0" }}>{a.outcomeLabel}</div><div style={{ color: "#C7C7CC", fontSize: 14 }}>{a.reason} · {a.appealDecidedBy}</div></div>
      ) : !a.canDecide ? (
        <div className="holdbox" style={{ marginTop: 14 }}><b>Разбирает другой модератор</b><p style={{ margin: "6px 0 0", fontSize: 14.5 }}>{a.whyNot}</p></div>
      ) : (
        <div style={{ marginTop: 14 }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Итог апелляции</div>
          {isFin ? (
            <>
              <div className="seg"><SilverBubble /><button className={out === "uphold" ? "on" : ""} onClick={() => setOut("uphold")}>Оставить в силе</button><button className={out === "adjust" ? "on" : ""} onClick={() => setOut("adjust")}>Изменить пропорцию</button></div>
              {out === "adjust" && a.case?.deal && <ModSplitControl caseId={a.caseId} dealAmount={a.case.deal.amount} teenPercent={pct} onChangePercent={setPct} />}
            </>
          ) : (
            <>
              <div className="seg"><SilverBubble /><button className={out === "uphold" ? "on" : ""} onClick={() => setOut("uphold")}>Оставить</button><button className={out === "lift" ? "on" : ""} onClick={() => setOut("lift")}>Снять</button><button className={out === "reduce" ? "on" : ""} disabled={!softer.length} onClick={() => { setOut("reduce"); setTo(softer[0]?.[0] || ""); }}>Смягчить</button></div>
              {out === "reduce" && <div className="seg" style={{ marginTop: 8 }}><SilverBubble />{softer.map(([k, l]) => <button key={k} className={to === k ? "on" : ""} onClick={() => setTo(k)}>{l}</button>)}</div>}
            </>
          )}
          <textarea className="input" rows={3} style={{ marginTop: 10 }} maxLength={1000} value={reason} onChange={(x) => setReason(x.target.value)} placeholder="Причина — её увидит автор апелляции" />
          <button className="btn black wide" style={{ marginTop: 10 }} disabled={busy || !out || reason.trim().length < 5 || (out === "reduce" && !to)} onClick={decide}>Принять решение</button>
        </div>
      )}
    </div>
  );
}
function ModAppeals(p: { id?: number; wide: boolean }) {
  const [tab, setTab] = useState<"open" | "decided">("open"); const [list, setList] = useState<any[] | null>(null);
  const load = useCallback(() => { call("/mod/appeals?status=" + tab).then((r: any) => setList(r.appeals)).catch(() => {}); }, [tab]);
  usePoll(load, 15000, [tab]);
  const listEl = (
    <div className="modlist">
      <h1 className="h1" style={{ margin: "6px 0 12px" }}>Апелляции</h1>
      <div className="seg" style={{ marginBottom: 12 }}><SilverBubble /><button className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>Ждут</button><button className={tab === "decided" ? "on" : ""} onClick={() => setTab("decided")}>Рассмотрены</button></div>
      {!list ? <div className="empty"><XLoader />Загружаем…</div> : !list.length ? <div className="empty">Апелляций нет</div> : list.map((a) => (
        <a key={a.id} className={"casei" + (p.id === a.id ? " on" : "")} href={"#/mod/appeals/" + a.id} style={{ display: "block", textDecoration: "none" }}>
          <div className="eyebrow">№ {a.id} · {ago(a.createdAt)}</div>
          <b><Nick name={a.user?.name || "—"} role={a.user?.role} /></b> <span className="mut">· {a.decisionLabel}</span>
          <div className="mut" style={{ fontSize: 13.5, marginTop: 2 }}>{a.status === "decided" ? a.outcomeLabel : a.canDecide ? "Можно разобрать" : "Это твоё решение. Апелляцию рассмотрит другой модератор"}</div>
        </a>
      ))}
    </div>
  );
  if (!p.wide) return <div className="page view">{p.id ? <AppealCard id={p.id} wide={false} onChanged={load} /> : listEl}</div>;
  return <div className="page"><div className="modpane">{listEl}<div>{p.id ? <AppealCard id={p.id} wide onChanged={load} /> : <div className="empty" style={{ marginTop: 80 }}>Пересматривать собственные решения нельзя.</div>}</div></div></div>;
}
function ModLog() {
  const [log, setLog] = useState<any[]>([]);
  useEffect(() => { call("/mod/log").then((r: any) => setLog(r.log)).catch(() => {}); }, []);
  return <div className="page view" style={{ maxWidth: 900 }}><h1 className="h1" style={{ margin: "14px 0" }}>Журнал</h1><div className="note" style={{ marginBottom: 12 }}>Журнал фиксирует все действия по делам. Изменение и удаление записей запрещены.</div><div className="card">{log.map((l) => <div key={l.id} className="logi"><b>{dateTime(l.at)}</b> · {l.caseId ? <a href={"#/mod/case/" + l.caseId}>дело № {l.caseId}</a> : l.action === "verify_customer" ? "Профиль подтверждён" : "Отметка снята"} · <Nick name={l.actor} role={l.actorRole} /> · {l.detail}</div>)}</div></div>;
}
function ModUsers() {
  const [users, setUsers] = useState<any[] | null>(null);
  const [failure, setFailure] = useState("");
  const load = () => {
    setFailure("");
    return call("/mod/users").then((r: any) => setUsers(r.users)).catch(x => setFailure(err(x)));
  };
  useEffect(() => { load(); }, []);
  return (
    <div className="page view" style={{ maxWidth: 900 }}>
      <h1 className="h1" style={{ margin: "14px 0" }}>Аккаунты</h1>
      {failure ? <DownNote big message={failure} onRetry={load}/> : !users ? <RouteFallback/> :
       !users.length ? <p className="empty">Нет аккаунтов</p> :
       <div className="card mod-accounts">{users.map((u) => (
        <div key={u.id} className="logi">
          <Avatar name={u.name} size={34} />
          <div style={{ flex: 1, minWidth: 0 }}><b><Nick name={u.name} role={u.role} /></b> <span className="mut">@{u.login} · {ROLE[u.role]}{u.ageBand ? " · " + AGE[u.ageBand] : ""} · {UST[u.status] || u.status}{u.falseReports ? " · ложных жалоб: " + u.falseReports : ""}</span></div>
          <div className="mod-user-actions">
          {u.role === "customer" && u.status === "active" && typeof u.verified === "boolean" &&
            <button className="btn line sm" onClick={async () => {
              if (!confirm((u.verified ? "Снять отметку проверки у " : "Подтвердить проверку профиля ") + u.name + "?")) return;
              try { await call("/mod/users/" + u.id + "/verify", {verified: !u.verified}); load(); }
              catch (x) { toast(err(x)); }
            }}>{u.verified ? "Снять отметку" : "Подтвердить профиль"}</button>}
          {u.identityReviewer && !u.demo && ["teen","customer","parent"].includes(u.role) && u.status==="active" &&
            <div className="pilot-review">
              <button className="btn line sm" onClick={async()=>{
                if(!confirm(u.ageVerified?"Снять подтверждение возраста?":"Возраст проверен по доверенному источнику?"))return;
                try{await call("/mod/users/"+u.id+"/review-age",{approved:!u.ageVerified});load();}catch(e){toast(err(e));}
              }}>{u.ageVerified?"Снять проверку возраста":"Подтвердить возраст"}</button>
              {u.ageVerified && u.ageBand && u.ageBand!=="18+" && <button className="btn line sm" onClick={async()=>{
                if(!confirm(u.guardianVerified?"Снять подтверждение родителя?":"Подтверждены личность и полномочия родителя?"))return;
                try{await call("/mod/users/"+u.id+"/review-guardian",{approved:!u.guardianVerified});load();}catch(e){toast(err(e));}
              }}>{u.guardianVerified?"Снять проверку родителя":"Подтвердить родителя"}</button>}
            </div>}
          {u.role === "teen" && !u.consent && <button className="btn sm black" onClick={async () => { try { await call("/mod/users/" + u.id + "/consent", {}); toast("Согласие отмечено"); load(); } catch (x) { toast(err(x)); } }}>Отметить согласие</button>}
          {(u.role === "teen" || u.role === "customer") && <button className="btn sm line" onClick={async () => { const reason = window.prompt("Что насторожило? Это попадёт в журнал дела"); if (!reason) return; try { const r: any = await call("/mod/users/" + u.id + "/case", { reason }); go("/mod/case/" + r.id); } catch (x) { toast(err(x)); } }}>Открыть дело</button>}
          </div>
        </div>
      ))}</div>}
    </div>
  );
}

function Root(){
  return useRoute()==="/owner" ? <><OwnerDashboard/><Toaster/></> : <App/>;
}

function App() {
  useEffect(scheduleNavigation, []);
  const route = useRoute(); const { wide, desk } = useWide();
  useEffect(initTelegramWebApp, []);
  useEffect(() => syncTelegramBackButton(route), [route]);
  const [me, setMe] = useState<Me | null>(null); const [ready, setReady] = useState(false);
  const [siteIntent, setSiteIntent] = useState<Intent["site"]>();
  const openingGoal=useRef(false);
  const [createService, setCreateService] = useState<boolean|GoalFields>(false);
  const marketMotion = useRef<SilverMemory>(null);
  const filters = useFeedFilters(me?.user.id??0,route==="/services");
  useEffect(() => {
    const sync = () => document.documentElement.classList.toggle("scrolled", window.scrollY > 8);
    sync();
    window.addEventListener("scroll", sync, {passive:true});
    return () => window.removeEventListener("scroll", sync);
  }, []);
  const [gate,setGate]=useState<number|null>(null);
  const [bell, setBell] = useState(false); const [qOpen, setQOpen] = useState(false); const [report, setReport] = useState<any>(null);
  const [authIntent, setAuthIntent] = useState<Intent | null>(null); const [down, setDown] = useState("");
  const meRequest = useRef(0);
  const refreshMe = useCallback(() => {
    const token=auth.token, id=++meRequest.current;
    if (!token) { setMe(null); setReady(true); return; }
    const current = () => token===auth.token && id===meRequest.current;
    call<Me>(document.visibilityState === "visible" ? "/me?visible=1" : "/me")
      .then(m => {
        if(!current())return;
        // Login clears guest storage. Transfer only the explicitly submitted goal.
        const goal=pendingIntent?.goal;
        if(goal)try{sessionStorage.setItem(goalKey(m.user.id,goal.mode),JSON.stringify(goal.fields))}catch{}
        setMe(m);setDown("");setReady(true);
      })
      .catch(x => { if(current()){setDown(err(x));setReady(true);} });
  }, []);
  useLive(me?.live && !me.mfa?.required && me.user.status!=="banned"?me.user.id:undefined);
  usePoll(refreshMe, 20000, [],true);
  useEffect(()=>{
    if(!me?.user.id)return;
    const open=(e:MessageEvent)=>{if(e.data==="xorus-bell")setBell(true);};
    const url=new URL(location.href);
    if(url.searchParams.get("bell")==="1"){url.searchParams.delete("bell");history.replaceState(null,"",url);setBell(true);}
    navigator.serviceWorker?.addEventListener("message",open);
    return ()=>navigator.serviceWorker?.removeEventListener("message",open);
  },[me?.user.id]);
  useEffect(() => {
    const f = () => {
      pendingIntent=null;
      setMe(null);
      setSiteIntent(undefined);
      setDown("");
      setReady(true);
    };
    window.addEventListener("xorus-logout", f); const g = () => setQOpen(true); window.addEventListener("xorus-questions", g); return () => { window.removeEventListener("xorus-logout", f); window.removeEventListener("xorus-questions", g); }; }, []);
  const scrollSection = route.startsWith("/task/") ? "" : route.split("/")[1];
  useEffect(() => { window.scrollTo({ top: 0 }); }, [scrollSection]);
  useEffect(() => { const f = (e: any) => setAuthIntent(e.detail as Intent); window.addEventListener("xorus-auth", f); return () => window.removeEventListener("xorus-auth", f); }, []);
  // гость открыл по ссылке закрытый раздел: показываем ленту, а окно входа открывается само, потому что человек сам пошёл туда
  useEffect(() => {
    if (!ready || me) return;
    const s = route.split("/").filter(Boolean)[0] || "";
    const kinds: Record<string, Intent["kind"]> = { chats: "chats", deals: "deals", deal: "deals", profile: "profile", new: "post", appeal: "profile", login: "generic" };
    if (kinds[s]) setAuthIntent({ kind: kinds[s], route: s === "login" ? "/" : route });
  }, [route, me, ready]);
  // после входа: довести начатое до конца или спокойно объяснить, почему так нельзя
  useEffect(() => {
    if (!me || !pendingIntent) return;
    const i = pendingIntent; const role = me.user.role;
    if (role === "teen" && (i.kind === "respond" || i.kind === "write")) return;
    pendingIntent = null;
    if (i.goal) {void proceed(i.goal);return}
    if ((i.kind === "respond" || i.kind === "write") && role === "customer") toast("Отклики доступны исполнителям. Для публикации задачи — «+».");
    else if (i.kind === "post" && role === "teen") void createTask();
    else if (i.kind === "publishService" && role === "teen") setCreateService(true);
    else if (i.kind === "report") toast("Отправка жалобы доступна.");
  }, [me]);
  if (!ready) return <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center" }}><XLoader /></div>;
  const closeSheet = () => { setAuthIntent(null); const s = route.split("/").filter(Boolean)[0] || ""; if (s && s !== "task" && s !== "services" && s !== "radar" && s !== "sites") go("/"); };
  const onGuestIn = (role?: string) => {
    const i = authIntent; pendingIntent = i; setAuthIntent(null);
    if (role === "moderator") { pendingIntent = null; go("/mod"); }
    else if (i?.route) {setSiteIntent(i.site);go(i.route);}
    else if (!i?.goal && !/^\/(task\/|radar$|sites$)/.test(route)) go("/");
    refreshMe();
  };
  if (!me && auth.token && down) return <><div className="view" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 18px" }}><div style={{ maxWidth: 420, textAlign: "center" }}><Wordmark size={30} /><DownNote big message={down} onRetry={refreshMe} /></div></div><Toaster /></>;
  const palette = <CommandPalette key={me?.user.id ?? 0} role={me?.user.role}
    cats={me?.platform?.cats || CATS} stages={STAGE}
    login={() => askAuth({kind:"generic"})}
    post={() => me ? go("/new") : askAuth({kind:"post", route:"/new"})}
    selectCategory={cat => { filters.selectTaskCategory(cat); go("/"); }} />;
  const routePath = route.split("?")[0];
  const routeQuery = new URLSearchParams(route.includes("?") ? route.slice(route.indexOf("?") + 1) : "");
  const legalParts = routePath.split("/").filter(Boolean);
  const legalSeg = legalParts[0] || "";
  const helpDealId = routeQuery.get("deal") ? Number(routeQuery.get("deal")) : null;
  const supportTicketId = legalSeg === "support" && legalParts[1] ? Number(legalParts[1]) : null;
  const createTask = async (goal?:GoalFields) => {
    if (!me) return askAuth({kind:"post", route:"/new"});
    if (me.user.role === "teen") {
      try {
        await call("/me/mode", {mode:"customer"});
        refreshMe();
        toast("Включён режим заказчика");
      } catch (x) { toast(err(x)); return; }
    } else if (me.user.role !== "customer") return toast("Задачи можно создавать в режиме заказчика");
    go(goal?"/new/goal":"/new");
  };
  async function proceed(goal:Goal){
    const hire=goal.mode==="hire";
    if(!me)return askAuth({kind:hire?"post":"publishService",goal});
    if(openingGoal.current || !["teen","customer"].includes(me.user.role))return;
    if((me.user.role==="customer")!==hire &&
      !confirm(hire?"Перейти в режим заказчика и открыть форму?":"Перейти в режим исполнителя и открыть форму?"))return;
    try {
      if(hire && !prepareComposer(me.user.id,goal.fields))return;
    } catch {return toast("Не удалось сохранить черновик в этой вкладке")}
    openingGoal.current=true;
    try{
      if(hire)await createTask(goal.fields);
      else await openServiceForm(goal.fields);
    }finally{openingGoal.current=false}
  }
  const standalone = routePath === "/how-it-works" ? <HowItWorks create={()=>createTask()} switchMode={me?.user.role === "teen"}/>
    : /^\/u\/\d+$/.test(routePath) ? <PublicProfile key={routePath} id={Number(legalParts[1])}/>
    : ["terms", "privacy", "rules"].includes(legalSeg)
    ? <LegalPage kind={legalSeg} standalone={!me} />
    : (legalSeg === "help" || legalSeg === "support") ? <HelpPage loggedIn={!!me} standalone initialDealId={helpDealId} initialTicketId={supportTicketId} />
    : !me && route.startsWith("/parent/") ? <ParentJoin token={route.slice(8)} me={null} onIn={refreshMe} /> : null;
  if (standalone) return <>{palette}{standalone}
    {!me && <AuthSheet intent={authIntent} onClose={closeSheet} onIn={onGuestIn} />}
    <Toaster /></>;
  if (!me) {
    const gseg = route.split("/").filter(Boolean); const gtid = gseg[0] === "task" ? +gseg[1] : 0;
    const known = gseg[0]==="services" || gseg[0]==="radar" || gseg[0]==="sites" || !gseg[0] || gseg[0] === "task" || ["chats", "deals", "deal", "profile", "appeal", "new", "login"].includes(gseg[0]);
    const gscreen = !known ? <NotFound /> : gseg[0] === "radar" ? <RadarView me={null} /> : gseg[0] === "sites" ? <SitesView me={null} /> : <Feed proceed={proceed} marketMotion={marketMotion} filters={filters} me={null} wide={wide} onQuestions={() => {}} />;
    return (
      <div className="app">
        {palette}<Consultant/>
        {wide ? <GuestNav route={route}/> : <GuestHead />}
        <div className="route-view" key={gtid ? "feed" : gseg[0] || "feed"}><Suspense fallback={<RouteFallback />}>{gscreen}</Suspense></div>
        {wide ? (<>
          <div className={"scrim" + (gtid ? " on" : "")} style={{ top: 64, zIndex: 39 }} onClick={closeTask} />
          <TaskSheet drawer open={!!gtid}>{gtid ? <Suspense fallback={<InlineFallback />}><TaskDetail id={gtid} me={null} onReport={() => {}} asDrawer /></Suspense> : null}</TaskSheet>
        </>) : (<>
          <div className={"scrim" + (gtid ? " on" : "")} style={{ zIndex: 59 }} onClick={closeTask} />
          <TaskSheet open={!!gtid}>
            {gtid ? <Suspense fallback={<InlineFallback />}><TaskDetail id={gtid} me={null} onReport={() => {}} asDrawer /></Suspense> : null}
          </TaskSheet>
        </>)}
        {!wide && <GuestTabBar route={route} />}
        <AuthSheet intent={authIntent} onClose={closeSheet} onIn={onGuestIn} />
        <Toaster /><PhotoViewer />
      </div>
    );
  }
  const role = me.user.role; const seg = route.split("/").filter(Boolean);
  const logout = async () => { try { await call("/auth/logout", {}); } catch {} auth.set(""); setMe(null); go("/"); };
  if (me.mfa?.required) return <><MfaScreen me={me} onLogout={logout} onDone={refreshMe} /><Toaster /></>;
  if (me.parent?.blockedUntil) return <><div className="view" style={{ minHeight: "100dvh", padding: "calc(20px + var(--safe-t)) 18px" }}><div style={{ maxWidth: 520, margin: "0 auto" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Wordmark size={24} /><div style={{flex:1}}/><button className="btn ghost sm" onClick={logout}><Icon n="logout" s={18} /> Выйти</button></div><div className="paused" style={{ marginTop: 22, textAlign: "left" }}><Lock s={22} /><div style={{ fontWeight: 800, fontSize: 22, marginTop: 8 }}>Аккаунт приостановлен родителем</div><div className="mut" style={{ marginTop: 6, lineHeight: 1.5 }}>До {dateTime(me.parent.blockedUntil)}. Деньги остаются на удержании. Помощь — в разделе «Безопасность» профиля.</div></div></div></div><Toaster /></>;
  if (me.user.status === "banned") return <><BannedScreen me={me} onLogout={logout} onChanged={refreshMe} /><Toaster /><PhotoViewer /></>;
  const onReportDone = (r:any)=>{
    if(r.frozen && report.chatId)window.dispatchEvent(new CustomEvent("xorus-chat-paused",{detail:report.chatId}));
    if(!me.market)rememberReport(me.user.id,r.caseId);
    setReport(null);
    toast("Жалоба"+(r.caseId?" № "+r.caseId:"")+" отправлена."+(r.frozen?" Чат на проверке.":""));
    refreshMe();
  };
  let screen: React.ReactNode = null; let chrome = true; let full = false;
  const tid = seg[0] === "task" ? +seg[1] : 0;
  if (seg[0] && !["services", "radar", "sites", "task", "chats", "deals", "deal", "profile", "appeal", "new", "mod", "parent"].includes(seg[0])) screen = <NotFound />;
  else if (role === "parent") {
    if (seg[0] === "parent" && seg[1]) screen = <ParentJoin token={seg[1]} me={me} onIn={refreshMe} />;
    else if (seg[0] === "profile") screen = <Profile me={me} refreshMe={refreshMe} onLogout={logout} />;
    else screen = <ParentHome />;
  } else if (role === "moderator") {
    if(seg[0]==="mod"&&seg[1]==="dashboard")screen=<Dashboard/>;
    else if (seg[0] === "mod" && seg[1] === "log") screen = <ModLog />;
    else if (seg[0] === "mod" && seg[1] === "appeals") screen = <ModAppeals id={seg[2] ? +seg[2] : undefined} wide={wide} />;
    else if (seg[0] === "mod" && seg[1] === "users") screen = <ModUsers />;
    else if (seg[0] === "profile") screen = <Profile me={me} refreshMe={refreshMe} onLogout={logout} />;
    else screen = <ModCases id={seg[0] === "mod" && seg[1] === "case" ? +seg[2] : undefined} wide={wide} refreshMe={refreshMe} />;
  } else if (seg[0] === "chats") { screen = <Chats key="chats" id={seg[1] ? +seg[1] : undefined} me={me} wide={wide} desk={desk} onReport={setReport} onQuestions={() => setQOpen(true)} refreshMe={refreshMe} setChatBadge={() => {}} />; if (!wide && seg[1]) chrome = false; if (wide) full = true; }
  else if (seg[0] === "deals") screen = <Deals me={me} />;
  else if (seg[0] === "deal") screen = <DealPage key={seg[1]} id={+seg[1]} me={me} refreshMe={refreshMe} />;
  else if (seg[0] === "profile") screen = <Profile me={me} refreshMe={refreshMe} onLogout={logout} />;
  else if (seg[0] === "appeal") screen = <div className="page view" style={{ maxWidth: 680 }}><div style={{ display: "flex", alignItems: "center", gap: 12, margin: "14px 0" }}><button className="iconbtn" aria-label="Назад" onClick={() => go("/profile")}><Icon n="back" /></button><h1 className="h2" style={{ margin: 0 }}>Обжаловать решение</h1></div><Appeals onChanged={refreshMe} /></div>;
  else if (seg[0] === "radar") screen = <RadarView me={me} />;
  else if (seg[0] === "sites") screen = <SitesView me={me} resume={siteIntent} consumed={()=>setSiteIntent(undefined)} />;
  else if (seg[0] === "new" && role === "customer") screen = <LiveContractComposer fromGoal={route==="/new/goal"} onPublished={id=>go("/task/"+id)} rates={me.platform} key={me.user.id} uid={me.user.id} cats={me.platform?.cats||CATS} market={me.market}/>;
  else screen = <Feed proceed={proceed} createService={createService} serviceOpened={() => setCreateService(false)} marketMotion={marketMotion} filters={filters} me={me} wide={wide} onQuestions={() => setQOpen(true)} />;
  const selectSkin = async (id: CardSkinId) => {
    const token = auth.token;
    const { card } = await call<{ card: CardProgress }>("/profile/card-skin", { skin: id });
    if (auth.token === token) setMe(current => current?.user.id === me.user.id ? { ...current, card } : current);
  };
  const minor=me.eligibility?.underage ?? ["under18","14-15","16-17"].includes(me.user.ageBand ?? "");
  const needsConsent=minor && (!me.user.consent || (me.eligibility?.pilot && !me.eligibility.guardianVerified));
  const requestConsent=needsConsent ? ()=>setGate(me.user.id) : null;
  const openServiceForm=async(seed?:GoalFields)=>{
    if (!me.market) return toast("Публикация услуг пока недоступна");
    if (requestConsent) return requestConsent();
    if (!me.user.consent || me.eligibility?.orderAllowed === false) return toast("Для публикации заверши проверки в профиле");
    if(role==="customer"){
      try {
        await call("/me/mode",{mode:"teen"});
        setMe(await call<Me>("/me"));
        toast("Включён режим исполнителя");
      } catch(x){toast(err(x));return}
    }
    setCreateService(seed??true);
    go("/services");
  };
  return (
    <ParentConsent.Provider value={requestConsent}>
    <CardSelectionContext.Provider value={{ skin: me.card?.selected ?? "obsidian", select: selectSkin }}>
    <div className="app">
      {me.user.status === "review" && <div className="statusbar">Аккаунт на проверке</div>}
      {palette}<Consultant/>
      {wide ? <TopNav me={me} route={route} chats={me.unreadMessages || me.unreadChats || 0} onBell={() => setBell(true)} /> : chrome && <MobileHead me={me} onBell={() => setBell(true)} />}
      <Sheet open={gate===me.user.id && !!requestConsent} onClose={()=>{setGate(null);refreshMe()}} label="Согласие родителей">
        <ConsentPrompt linked={!!me.parent?.linked}/>
      </Sheet>
      {!!me.until&&me.until>Date.now()&&<div className="note ops-hold">Проверка до {dateTime(me.until)} · общение и новые заказы временно ограничены. <a className="btn line sm" href="#/help">Поддержка</a></div>}
      <div className="route-view" key={tid ? "feed" : route.split("/").slice(1,3).join("/") || "feed"}><Suspense fallback={<RouteFallback />}>{screen}</Suspense></div>
      {role !== "moderator" && (wide ? (<>
        <div className={"scrim" + (tid ? " on" : "")} style={{ top: 64, zIndex: 39 }} onClick={closeTask} />
        <TaskSheet drawer open={!!tid}>{tid ? <Suspense fallback={<InlineFallback />}><TaskDetail id={tid} me={me} onReport={setReport} asDrawer /></Suspense> : null}</TaskSheet>
      </>) : (<>
        <div className={"scrim" + (tid ? " on" : "")} style={{ zIndex: 59 }} onClick={closeTask} />
        <TaskSheet open={!!tid}>
          {tid ? <Suspense fallback={<InlineFallback />}><TaskDetail id={tid} me={me} onReport={setReport} asDrawer /></Suspense> : null}
        </TaskSheet>
      </>))}
      {!wide && chrome && <TabBar createTask={()=>createTask()} createService={()=>openServiceForm()} me={me} route={route} chats={me.unreadMessages || me.unreadChats || 0} />}
      <Notifications open={bell} onClose={() => setBell(false)} onRead={refreshMe} />
      <Questions open={qOpen} onClose={() => setQOpen(false)} onDone={refreshMe} />
      <Report target={report} onClose={() => setReport(null)} onDone={onReportDone} />
      <Toaster /><PhotoViewer />
    </div>
    </CardSelectionContext.Provider>
    </ParentConsent.Provider>
  );
}

/* обновление версии: один перезапуск, без циклов */
(async () => {
  try {
    const r = await fetch("version.json?cb=" + Date.now(), { cache: "no-store" }); const v = await r.json();
    if (v.build && v.build !== BUILD && sessionStorage.getItem("xorus-reloaded") !== v.build) { sessionStorage.setItem("xorus-reloaded", v.build); location.reload(); }
  } catch {}
})();
installErrorReporter();
createRoot(document.getElementById("root")!).render(<Suspense fallback={<RouteFallback />}><Root /><ScanStatus/><NetworkStatus/></Suspense>);

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
