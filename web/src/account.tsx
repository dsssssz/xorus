import { withChunkCss } from "./lazyCss";
import type { CodeResult } from "./EmailCode";
import { Cover, profileCovers } from "./Platform";
import { SilverBubble } from "./SilverBubble";
import React, {lazy, Suspense, useEffect, useState } from "react";
import { call, uploadPhoto } from "./api";
import { Avatar, Icon, PhotoButton, Sheet, toast, AuthImg } from "./ui";

const EmailCode = lazy(() => withChunkCss("EmailCode", import("./EmailCode")).then(m => ({ default: m.EmailCode })));
const SupportCenter = lazy(() => withChunkCss("Stage3", import("./Stage3")).then(m => ({ default: m.SupportCenter })));
const AiSupportHelper = lazy(() => withChunkCss("Stage4AI", import("./Stage4AI")).then(m => ({ default: m.AiSupportHelper })));

const go = (p: string) => { if (location.hash !== "#" + p) location.hash = p; };
const errText = (x: any) => (x && x.message) || "Что-то пошло не так";

const categories = "ТГ-боты, Превью и дизайн, Монтаж, Игры и Discord, Оформление, Тексты.";
const registration = "Регистрация открыта для исполнителей и заказчиков двух возрастных групп — 14–17 лет и 18+.";
const pricing = "Минимальный бюджет задачи — 500 ₽. Комиссию сервиса заказчик видит до отправки предложения.";
const payout = "Выплаты через СБП подключаются и скоро будут доступны.";
const acceptance = "Если заказчик не примет работу и не откроет спор, через 72 часа после сдачи сервис примет работу автоматически.";
const contacts: [string, string[]] = ["Реквизиты и контакты", ["Реквизиты оператора и официальная почта поддержки будут опубликованы до включения реальных платежей."]];
type Doc = { title: string; lead: string; sections: [string, string[]][] };
const DOCS: Record<string, Doc> = {
  terms: {
    title: "Правила сервиса",
    lead: "Как устроен XORUS и что здесь можно и нельзя. Коротко и по делу.",
    sections: [
      ["Что такое XORUS", ["На XORUS размещают цифровые микрозадачи в шести категориях. " + categories, "Пополнение баланса и вывод через СБП пока недоступны."]],
      ["Кто может пользоваться", [registration, "Родительский аккаунт доступен с 18 лет. Используй один аккаунт и указывай только свои данные."]],
      ["Безопасная сделка", [pricing, "До приёмки работы деньги остаются на удержании.", acceptance, payout, "При споре арбитр может вернуть сумму заказчику, выплатить её исполнителю или разделить в пропорции по фактически выполненной работе."]],
      contacts,
      ["Что запрещено", ["Общаться и платить мимо XORUS, оставлять телефоны, ники в мессенджерах, почту и ссылки.", "Просить фото, встречу, адрес, школу, коды из SMS и любые личные данные.", "Офлайн-задачи, задачи 18+, азартные игры, всё незаконное.", "Оскорбления, угрозы, давление, обман, накрутка отзывов."]],
      ["Купол и модерация", ["Сообщения проверяет автоматическая защита «Купол»: контакты скрываются, опасные сообщения задерживаются.", "По жалобе чат этой пары сразу замораживается, другие чаты работают. Кто пожаловался, не раскрывается.", "Решение принимает живой модератор. Его можно обжаловать один раз — апелляцию разбирает другой модератор."]],
      ["Родители", ["Родитель даёт согласие по ссылке из профиля подростка, видит сделки, выплаты и активные проверки.", "Переписку родитель не видит. Исключение — если модератор открыл её по конкретной проверке.", "Родитель может приостановить аккаунт на 1–7 дней или отозвать согласие."]],
      ["Удаление аккаунта", ["Удалить аккаунт можно в профиле, когда нет активных сделок, проверок и денег на балансе.", "Профиль обезличивается сразу. Записи о сделках и платежах хранятся столько, сколько требует закон."]],
      ["Изменения", ["Правила могут обновляться. О важных изменениях напишем в уведомлениях заранее."]],
    ],
  },
  privacy: {
    title: "Политика конфиденциальности",
    lead: "Какие данные мы храним, зачем и как ты можешь ими управлять.",
    sections: [
      contacts,
      ["Регистрация", [registration]],
      ["Какие данные", ["Логин, имя или ник, возрастная группа. Если установлен пароль, храним его хеш.", "Контакт родителя — его видит только модератор.", "Переписка, фото (данные о месте съёмки удаляются), сделки, выплаты и выводы.", "Для входа и уведомлений через Telegram — идентификаторы пользователя и чата. При входе временно сохраняем имя и ник из Telegram.", "Технические данные для защиты от взлома и спама: IP-адрес и время запросов, недолго."]],
      ["Зачем", ["Чтобы площадка работала: задачи, чат, сделки и расчёты.", "Чтобы защищать подростков: проверка сообщений, разбор жалоб и споров.", "Чтобы выполнять закон: бухгалтерский учёт, запросы госорганов."]],
      ["Статус заказчика", ["Пока вкладка открыта и видна, обновляется время активности заказчика. В открытых задачах посетители видят статус и примерное время последнего визита. Для подростков такой статус не ведётся."]],
      ["Настройки ленты", ["После входа избранное, интересы, настройки и черновики синхронизируются с сервером аккаунта и доступны на других устройствах, а в браузере хранится их локальная копия. Без входа избранное остаётся в этом браузере. Для рекомендаций используются выбранные категории, избранное и отклики."]],
      ["Отзывы и портфолио", ["После оплаты сделки обе стороны могут оставить оценку и выбрать отзыв из списка. Имена авторов отзывов другим пользователям не показываются.", "Исполнитель выбирает работы для портфолио и может их убрать. Заказчикам в его чатах видны названия и категории выбранных задач без файлов, переписки и сумм."]],
      ["Проверки Купола", ["Перед отправкой обычного фото сайт ищет QR-коды и контакты на устройстве. Распознанный текст не отправляется. Для доказательств и апелляций проверка пропускается.", "При тихой проверке модератор получает комментарий и, если поддерживается сервером, до 20 последних видимых текстовых сообщений в чате. Собеседник не получает уведомление о запросе."]],
      ["Кто видит", ["Собеседник — твои сообщения и репутацию. После входа в задаче видны отзывы о заказчике, месяц регистрации, отметка проверки профиля и одобренный аватар.", "Модераторы — при проверках и спорах.", "Родитель — сделки, выплаты и проверки, без переписки.", "Платёжный провайдер — когда подключим настоящие платежи. Мы не продаём и не передаём данные рекламщикам."]],
      ["Сколько храним", ["Пока аккаунт существует. После удаления профиль обезличивается сразу.", "Записи о сделках, платежах и материалы проверок храним столько, сколько требует закон, затем удаляем."]],
      ["Где хранятся", ["Данные хранятся на серверах Cloudflare."]],
      ["Cookie и трекеры", ["Мы не используем рекламные cookie. Для улучшения сайта считаем открытия ленты и карточек, входы, публикации, отклики и этапы сделок за день. Тексты, суммы и аккаунты не сохраняются в этих счётчиках. Храним сводные числа до 90 дней. В браузере сохраняются ключ входа и настройки. Для проверки повторных регистраций создаётся случайный код браузера, без сбора отпечатка устройства. Код действует 30 дней после входа. На обновлённом сервере хранится его хеш, просроченные записи удаляются ежедневно. Совпадение само по себе не приводит к блокировке."]],
      ["Несовершеннолетние", ["Родитель или законный представитель может дать согласие по ссылке из профиля подростка и отозвать его в кабинете родителя."]],
      ["Твои права", ["Узнать, какие данные о тебе хранятся, исправить их, удалить аккаунт, отозвать согласие. Напиши в поддержку в разделе «Помощь» — ответим в течение 10 рабочих дней."]],
    ],
  },
  rules: {
    title: "Правила безопасности",
    lead: "Пять правил, которые защищают тебя и твои деньги.",
    sections: [
      ["1. Всё — только в XORUS", ["Не переходи в Telegram, WhatsApp и другие мессенджеры. Там нет защиты и безопасной сделки."]],
      ["2. Никаких личных данных", ["Не отправляй фамилию, адрес, школу, свои фото и коды из SMS. Нормальному заказчику это не нужно."]],
      ["3. Деньги — только через сделку", ["Начинай работу, когда деньги на удержании. Оплата «напрямую на карту» — почти всегда обман."]],
      ["4. Странно — жми флажок", ["Просят фото, встречу, держать в секрете, угрожают? Нажми флажок в чате. Чат сразу закроется, а кто пожаловался, никто не узнает. Твоей вины здесь нет."]],
      ["5. Есть кому позвонить", ["112 — если есть угроза жизни. 124 и 8-800-2000-122 — детский телефон доверия, бесплатно и анонимно."]],
    ],
  },
};

const legalLabels={name:"Наименование оператора",inn:"ИНН",ogrn:"ОГРН/ОГРНИП",address:"Адрес",supportEmail:"Почта поддержки"};
type Legal=Record<keyof typeof legalLabels,string>;
let legalRequest:Promise<Legal>|undefined;

export function LegalPage(p: { kind: string; standalone?: boolean }) {
  const [legal,setLegal]=useState<Legal>();
  useEffect(()=>{
    if(p.kind!=="terms" && p.kind!=="privacy") return;
    legalRequest??=call("/health").then(data=>data.legal);
    legalRequest.then(setLegal).catch(()=>{legalRequest=undefined;});
  },[p.kind]);
  const details=legal && (legal.name||legal.inn||legal.supportEmail)
    ? (Object.keys(legalLabels) as (keyof Legal)[]).filter(k=>legal[k]).map(k=>legalLabels[k]+" · "+legal[k])
    : contacts[1];
  const d = DOCS[p.kind]; if (!d) return null;
  return (
    <div className="page view legal" style={{ maxWidth: 720, padding: p.standalone ? "calc(16px + var(--safe-t)) 18px 40px" : undefined }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "14px 0" }}>
        <button className="iconbtn" aria-label="Назад" onClick={() => (history.length > 1 ? history.back() : go("/"))}><Icon n="back" /></button>
        <h1 className="h2" style={{ margin: 0 }}>{d.title}</h1>
      </div>
      <p className="sub" style={{ marginTop: 0 }}>{d.lead}</p>
      {d.sections.map(([h, ps]) => <section key={h} className="card" style={{ marginBottom: 10 }}><h2 className="h3" style={{ margin: "0 0 6px", fontSize: 17 }}>{h}</h2>{(h===contacts[0]?details:ps).map((x, i) => <p key={i} style={{ margin: i ? "8px 0 0" : 0, lineHeight: 1.5 }}>{x}</p>)}</section>)}
      <DocLinks />
    </div>
  );
}

export function DocLinks() {
  return <div className="doclinks"><a href="#/terms">Правила</a><a href="#/privacy">Конфиденциальность</a><a href="#/rules">Безопасность</a><a href="#/help">Помощь</a></div>;
}

export function NotFound() {
  return <div className="page view" style={{ maxWidth: 520 }}><div className="empty" style={{ textAlign: "left", padding: "40px 4px" }}><h1 className="h1">Такой страницы нет</h1><p className="sub">Ссылка устарела или в ней опечатка.</p><a className="btn black wide" href="#/" style={{ textDecoration: "none" }}>На главную</a></div></div>;
}

const FAQ: [string, string][] = [
  ["Кто может зарегистрироваться?", registration],
  ["Какие задачи можно разместить?", categories],
  ["Сколько платит заказчик?", pricing],
  ["Когда я получу деньги?", "После приёмки работы. " + acceptance + " " + payout],
  ["Заказчик не отвечает после сдачи работы", "Если после сдачи работы прошло 48 часов, а заказчик не принял её и не ответил, открой сделку и нажми «Заказчик не отвечает». Деньги останутся на удержании, модератор разберётся и может выплатить их тебе."],
  ["Меня просят перейти в Telegram", "Не переходи: там нет защиты. Нажми флажок в чате, если настаивают."],
  ["Не помню пароль", "Если забыл облачный пароль, обратись в поддержку. Для обычного пароля выбери «Войти по логину и паролю», затем «Не помнишь пароль?»."],
  ["Как удалить аккаунт?", "Профиль → «Удалить аккаунт». Перед этим заверши сделки и выведи деньги."],
];
export function HelpPage(p: { loggedIn: boolean; standalone?: boolean; initialDealId?: number | null; initialTicketId?: number | null }) {
  return (
    <div className="page view" style={{ maxWidth: 740, padding: p.standalone ? "calc(16px + var(--safe-t)) 18px 40px" : undefined }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "14px 0" }}>
        <button className="iconbtn" aria-label="Назад" onClick={() => (history.length > 1 ? history.back() : go("/"))}><Icon n="back" /></button>
        <h1 className="h2" style={{ margin: 0 }}>Помощь и поддержка</h1>
      </div>
      <div className="card" style={{ marginBottom: 12 }}>
        <b>Экстренная помощь</b>
        <p style={{ margin: "6px 0 10px" }}>При угрозе безопасности звони 112. Чтобы остановить переписку на платформе, нажми на флажок в чате и отправь жалобу.</p>
        <div className="phones"><a className="phone" href="tel:112"><b className="num">112</b><span>Экстренные службы</span></a><a className="phone" href="tel:124"><b className="num">124</b><span>Детский телефон доверия</span></a><a className="phone" href="tel:88002000122"><b className="num">8-800-2000-122</b><span>Бесплатно и анонимно</span></a></div>
      </div>
      <Suspense fallback={null}><AiSupportHelper onOpenTicket={() => { document.querySelector(".s3-support")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} /></Suspense>
      <Suspense fallback={null}><SupportCenter loggedIn={p.loggedIn} initialDealId={p.initialDealId} initialTicketId={p.initialTicketId} /></Suspense>
      <div className="sect" style={{ marginTop: 18 }}><span className="h2">Частые вопросы</span></div>
      <div className="card">{FAQ.map(([q, a]) => <details key={q} className="faq"><summary>{q}</summary><p>{a}</p></details>)}</div>
    </div>
  );
}

export function TermsCheck(p: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="field termscheck" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <input type="checkbox" checked={p.checked} onChange={(x) => p.onChange(x.target.checked)} style={{ width: 22, height: 22, flex: "none", marginTop: 1 }} />
      <span style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>Принимаю <a href="#/terms" target="_blank" rel="noopener">правила</a> и <a href="#/privacy" target="_blank" rel="noopener">политику конфиденциальности</a> и даю согласие на обработку данных</span>
    </label>
  );
}

export function ResetPassword(p: { onBack: () => void; initialLogin?: string }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [login, setLogin] = useState(p.initialLogin || "");
  const [verifiedCode, setVerifiedCode] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [e, setE] = useState("");
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(1);

  const start = async () => {
    setBusy(true); setE("");
    try {
      const r: any = await call("/auth/reset/start", { login: login.trim() });
      setMsg(r.text || "Код отправлен на подтверждённую почту или в Telegram.");
      setRound(x => x + 1);
      setStep(2);
    } catch (x) { setE(errText(x)); } finally { setBusy(false); }
  };

  const finish = async () => {
    setBusy(true); setE("");
    try {
      await call("/auth/reset/finish", { login: login.trim(), code: verifiedCode, password: pw });
      toast("Пароль изменён. Войди с новым паролем");
      p.onBack();
    } catch (x) { setE(errText(x)); } finally { setBusy(false); }
  };

  return (
    <div>
      <h1 className="h1" style={{ marginTop: 22 }}>Восстановление доступа</h1>
      {step === 1 && (<>
        <div className="sub" style={{ marginBottom: 12 }}>Пришлём шестизначный код на подтверждённую почту или в Telegram.</div>
        <label className="field"><span>Логин или подтверждённая почта</span><input className="input" value={login} autoCapitalize="none" autoCorrect="off" onChange={(x) => setLogin(x.target.value)} /></label>
        {e && <div className="err">{e}</div>}
        <button className="btn black wide" disabled={busy || login.trim().length < 3} onClick={start}>Получить код</button>
      </>)}
      {step === 2 && (<>
        {msg && <div className="note" style={{ margin: "8px 0 12px" }}>{msg}</div>}
        <Suspense fallback={null}><EmailCode
          key={round}
          challenge={{ id: "reset-" + round, email: login.trim() }}
          titleText="Код восстановления"
          leadPrefix="Если аккаунт найден, код отправлен для"
          actionText="Проверить код"
          verifiedTitle="Код подтверждён"
          verifiedLead="Сервер подтвердил код. Теперь задай новый пароль."
          doneText="Задать новый пароль"
          changeLabel="Изменить логин или почту"
          changeEmail={() => setStep(1)}
          resend={async () => { await start(); }}
          verify={async (_id, code) => {
            const { result } = await call<{ result: CodeResult }>("/auth/reset/verify", { login: login.trim(), code });
            if (result === "verified") setVerifiedCode(code);
            return result;
          }}
          complete={() => setStep(3)}
        /></Suspense>
      </>)}
      {step === 3 && (<>
        <div className="sub" style={{ marginBottom: 12 }}>Придумай новый пароль минимум из 8 символов.</div>
        <label className="field"><span>Новый пароль (от 8 символов)</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(x) => setPw(x.target.value)} /></label>
        {e && <div className="err">{e}</div>}
        <button className="btn black wide" disabled={busy || pw.length < 8} onClick={finish}>Сохранить пароль</button>
      </>)}
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={p.onBack}>Назад ко входу</button>
    </div>
  );
}

type ProfileEditProps = {
  user: { name: string; role: string; avatar?: number | null };
  cover: string;
  photosAllowed: boolean;
  refresh: () => void;
};

export function ProfileEdit({open,setOpen,compact,...p}: ProfileEditProps & {compact?:boolean; open:boolean; setOpen:(value:boolean)=>void}) {
  return <>
    <button className={compact ? "profile-edit" : "btn line profile-edit"} aria-label="Редактировать профиль" onClick={() => setOpen(true)}>
      {compact ? <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21l4.5-1 13-13a2.48 2.48 0 0 0-3.5-3.5l-13 13L3 21Zm11-14.5 3.5 3.5" />
      </svg> : "Редактировать профиль"}
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} label="Редактировать профиль">
      {open && <ProfileFields {...p} close={() => setOpen(false)} />}
    </Sheet>
  </>;
}

function ProfileFields({ user, cover, photosAllowed, refresh, close }: ProfileEditProps & { close: () => void }) {
  const [name, setName] = useState(user.name);
  const [about, setAbout] = useState("");
  const [choice, setChoice] = useState(cover);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    call<{ about: string }>("/me/profile").then(profile => {
      if (!current) return;
      setAbout(profile.about);
      setReady(true);
    }).catch(err => { if (current) setError(errText(err)); });
    return () => { current = false; };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || busy || name.trim().length < 2) return;
    setBusy(true);
    setError("");
    try {
      await call("/me/profile", { name, about, cover: choice });
      refresh();
      toast("Профиль сохранён");
      close();
    } catch (error) { setError(errText(error)); }
    finally { setBusy(false); }
  }

  async function changePhoto(file: File) {
    setBusy(true);
    setError("");
    try {
      await uploadPhoto(file, "avatar");
      toast(user.role === "moderator" ? "Фото обновлено" : "Фото отправлено на проверку");
      refresh();
    } catch (error) { setError(errText(error)); }
    finally { setBusy(false); }
  }

  return <form className="profile-edit-form" onSubmit={save}>
    <h2 className="h2">Редактировать профиль</h2>
    <div className="profile-edit-photo">
      <Avatar size={54} name={user.name} img={user.avatar} dark />
      <PhotoButton className="btn line sm" label="Сменить аватар" disabled={busy || !photosAllowed} onPick={changePhoto}>
        <Icon n="camera" s={16} /> Сменить аватар
      </PhotoButton>
    </div>
    <label className="field"><span>Имя или ник</span><input className="input" maxLength={40} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
    {name.trim().length < 2 && <p className="mut" role="status">Введи имя или ник от 2 символов.</p>}
    {!ready && !error && <p className="mut" role="status">Загружаем профиль…</p>}
    <label className="field"><span>О себе</span><textarea className="input" rows={3} maxLength={300} disabled={!ready} value={about} onChange={event => setAbout(event.currentTarget.value)} /></label>
    <fieldset className="profile-cover-field">
      <legend>Обложка</legend>
      <Cover name={choice} />
      <div className="chips cover-choices"><SilverBubble />{Object.entries(profileCovers).map(([id, label]) =>
        <button key={id} type="button" className={"chip" + (choice === id ? " on" : "")}
          aria-pressed={choice === id} onClick={() => setChoice(id)}>{label}</button>)}</div>
    </fieldset>
    {error && <p className="err" role="alert">{error}</p>}
    <div className="sect"><button type="button" className="btn ghost" onClick={close}>Отмена</button>
      <button type="submit" className="btn black" disabled={!ready || busy || name.trim().length < 2}>Сохранить</button></div>
  </form>;
}

export function AccountBlock(p: { settings: () => void; telegramOnly?: boolean; role: string; demo?: boolean; balance?: number; minWithdraw?: number; onLogout: () => void }) {
  const [sheet, setSheet] = useState<"" | "password" | "delete">("");
  const [pw, setPw] = useState({ old: "", password: "" }); const [delPw, setDelPw] = useState(""); const [forfeitOk, setForfeitOk] = useState(false); const [busy, setBusy] = useState(false); const [e, setE] = useState("");
  const minW = p.minWithdraw ?? 500;
  const bal = p.balance ?? 0;
  const isSmallBal = bal > 0 && bal < minW;
  const open = (next: typeof sheet) => { setE(""); setForfeitOk(false); setSheet(next); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setE(""); try { await fn(); } catch (x) { setE(errText(x)); } finally { setBusy(false); } };
  const savePw = () => run(async () => { await call("/me/password", pw); toast("Пароль изменён. Другие входы завершены"); setPw({ old: "", password: "" }); setSheet(""); });
  const del = () => run(async () => { await call("/me/delete", { password: delPw, forfeitSmallBalance: isSmallBal ? forfeitOk : undefined }); toast("Аккаунт удалён"); p.onLogout(); });
  const Row = (q: { label: string; onClick: () => void; ic: string }) => <button type="button" className="setrow" onClick={q.onClick}><Icon n={q.ic} s={18} /><span>{q.label}</span><Icon n="chev" s={16} /></button>;
  return (<>
    <div className="sect"><span className="h2">Аккаунт</span></div>
    <div className="card setlist">
      <Row ic="lock" label="Настройки" onClick={p.settings} />
      {!p.telegramOnly && <Row ic="lock" label="Сменить пароль" onClick={() => open("password")} />}
      <Row ic="shield" label="Правила и документы" onClick={() => go("/terms")} />
      <Row ic="chat" label="Помощь и поддержка" onClick={() => go("/help")} />
      {p.role !== "moderator" && <Row ic="x" label="Удалить аккаунт" onClick={() => open("delete")} />}
    </div>
    <Sheet open={sheet === "password"} onClose={() => setSheet("")} label="Пароль">
      <h2 className="h2">Сменить пароль</h2>
      <label className="field"><span>Текущий пароль</span><input className="input" type="password" autoComplete="current-password" value={pw.old} onChange={(x) => setPw({ ...pw, old: x.target.value })} /></label>
      <label className="field"><span>Новый пароль (от 8 символов)</span><input className="input" type="password" autoComplete="new-password" value={pw.password} onChange={(x) => setPw({ ...pw, password: x.target.value })} /></label>
      {e && <div className="err">{e}</div>}
      <button className="btn black wide" disabled={busy || !pw.old || pw.password.length < 8} onClick={savePw}>Сменить пароль</button>
    </Sheet>
    <Sheet open={sheet === "delete"} onClose={() => setSheet("")} label="Удаление аккаунта">
      <h2 className="h2">Удалить аккаунт?</h2>
      <p style={{ margin: "0 0 10px", lineHeight: 1.5 }}>Имя, фото и «о себе» сотрутся, войти будет нельзя. Записи о сделках и платежах останутся обезличенными — так требует закон.</p>
      <div className="note" style={{ marginBottom: 10 }}>Сначала заверши сделки и выведи деньги с баланса.</div>
      {p.demo ? <div className="mut">Этот аккаунт удалить нельзя.</div> : (<>
        {isSmallBal && (
          <div className="note" style={{ margin: "10px 0" }}>
            <b>Остаток ниже минимального вывода ({bal} ₽ из {minW} ₽)</b>
            <p style={{ margin: "6px 0 8px", fontSize: 13.5 }}>Эту сумму нельзя вывести через СБП, но ты можешь удалить аккаунт, подтвердив аннулирование остатка. Операция фиксируется в финансовом журнале.</p>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer", fontSize: 13.5 }}>
              <input type="checkbox" checked={forfeitOk} onChange={(x) => setForfeitOk(x.target.checked)} style={{ width: 20, height: 20, marginTop: 1 }} />
              <span>Я понимаю, что остаток {bal} ₽ ниже порога вывода {minW} ₽ и будет аннулирован при удалении аккаунта</span>
            </label>
          </div>
        )}
        <label className="field"><span>{p.telegramOnly?"Облачный пароль для подтверждения":"Пароль для подтверждения"}</span><input className="input" type="password" autoComplete="current-password" value={delPw} onChange={(x) => setDelPw(x.target.value)} /></label>
        {e && <div className="err">{e}</div>}
        <button className="btn black wide" disabled={busy || !delPw || (isSmallBal && !forfeitOk)} onClick={del}>Удалить навсегда</button>
      </>)}
      <button className="btn ghost wide" style={{ marginTop: 8 }} onClick={() => setSheet("")}>Отмена</button>
    </Sheet>
  </>);
}

export function GuardedImg(p: { id: number; pre: boolean }) {
  const [show, setShow] = useState(!p.pre);
  if (show) return <AuthImg id={p.id} alt="Фото в чате" className="msgimg" zoom />;
  return <button type="button" className="preimg" onClick={() => setShow(true)}><Icon n="shield" s={20} /><b>Фото скрыто</b><span>Его прислали до оплаты сделки. Показать?</span><small>Если фото неприятное — нажми флажок в чате</small></button>;
}

export function installErrorReporter() {
  let n = 0; const seen = new Set<string>();
  const send = (msg: string) => { const k = msg.slice(0, 120); if (n >= 5 || seen.has(k)) return; n++; seen.add(k); call("/client-log", { msg: msg.slice(0, 800), where: location.hash.slice(0, 60) + " · " + (document.querySelector('meta[name="build"]')?.getAttribute("content") || "") }).catch(() => {}); };
  window.addEventListener("error", (e) => send(String(e.message || e.error)));
  window.addEventListener("unhandledrejection", (e) => { const r: any = e.reason; if (r && typeof r.status === "number") return; send("promise: " + String(r?.message || r)); });
}
