import React, { useCallback, useEffect, useRef, useState } from "react";
import { call, fileUrl } from "./api";
import { Sheet, toast, rub } from "./ui";

const errMsg = (x: any) => (x && x.message) || "Что-то пошло не так";

export type TaskRevision = {
  id: number;
  changes: { field: string; from: string | number; to: string | number }[];
  at: number;
};

export type PortfolioItem = {
  id: number;
  userId: number;
  dealId: number | null;
  title: string;
  descr: string;
  fileId: number | null;
  mediaType: "image" | "video";
  mime: string;
  voluntary: boolean;
  clientConsent: boolean;
  verifiedDeal: boolean;
  createdAt: number;
};

export type SupportTicket = {
  id: number;
  userId: number;
  userName: string;
  dealId: number | null;
  dealTitle: string | null;
  topic: string;
  status: "open" | "answered" | "closed";
  caseId: number | null;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  lastMessage: string;
  messages: { id: number; senderId: number; senderRole: string; senderName: string; body: string; at: number }[];
};

const FIELD_LABEL: Record<string, string> = {
  title: "Название",
  desc: "Описание",
  price: "Бюджет",
  days: "Срок",
};

function fmtDate(ts: number | null | undefined) {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function fmtDaysLeft(expiresAt: number | null | undefined) {
  if (!expiresAt) return "Актуально";
  const diff = expiresAt - Date.now();
  if (diff <= 0) return "Срок истёк";
  const d = Math.ceil(diff / 86400000);
  return d === 1 ? "Остался 1 день" : d <= 4 ? "Осталось " + d + " дня" : "Осталось " + d + " дн.";
}

export function TaskManagePanel(p: {
  task: any;
  revisions: TaskRevision[];
  onUpdated: () => void;
}) {
  const t = p.task;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(t.title || "");
  const [desc, setDesc] = useState(t.desc || "");
  const [price, setPrice] = useState(String(t.price || 500));
  const [days, setDays] = useState(String(t.days || 3));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const resetDraft = useCallback(() => {
    setTitle(t.title || "");
    setDesc(t.desc || "");
    setPrice(String(t.price || 500));
    setDays(String(t.days || 3));
  }, [t.id, t.title, t.desc, t.price, t.days]);

  useEffect(resetDraft,[resetDraft]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try { await fn(); p.onUpdated(); }
    catch (x) { setErr(errMsg(x)); }
    finally { setBusy(false); }
  };

  const saveEdit = () => run(async () => {
    const r: any = await call("/tasks/" + t.id + "/edit", {
      title,
      desc,
      price: Number(price),
      days: Number(days),
    });
    setEditing(false);
    toast(r.notified ? "Задача обновлена · уведомлено исполнителей: " + r.notified : "Изменения сохранены");
  });

  const extendTask = () => run(async () => {
    await call("/tasks/" + t.id + "/extend", { days: 14 });
    toast("Срок актуальности продлён на 14 дней");
  });

  const unpublishTask = () => run(async () => {
    await call("/tasks/" + t.id + "/unpublish", {});
    toast("Объявление снято с публикации");
  });

  const republishTask = () => run(async () => {
    await call("/tasks/" + t.id + "/republish", {});
    toast("Объявление возвращено в ленту");
  });

  const isOpen = t.status === "open";
  const isUnpub = t.status === "unpublished" || t.status === "closed";

  return (
    <section className="xpanel" aria-label="Управление объявлением">
      <div className="xpanel-head">
        <h3 className="xpanel-title">Управление объявлением</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {isOpen && !t.expired && <span className="xchip ok">{fmtDaysLeft(t.expiresAt)}</span>}
          {isOpen && t.expired && <span className="xchip warn">Срок истёк · скрыто из ленты</span>}
          {t.status === "unpublished" && <span className="xchip danger">Снято с публикации</span>}
          {t.status === "closed" && <span className="xchip">Закрыто</span>}
          {t.expiresAt && isOpen && <span className="xchip">до {fmtDate(t.expiresAt)}</span>}
        </div>
      </div>

      {err && <div className="err" style={{ marginBottom: 8 }}>{err}</div>}

      {!editing ? (
        <div className="xpanel-actions">
          {isOpen && (
            <>
              <button type="button" className="xbtn xbtn-silver sm" disabled={busy} onClick={() => setEditing(true)}>Редактировать</button>
              <button type="button" className="xbtn xbtn-ok sm" disabled={busy} onClick={extendTask}>Продлить +14 дн.</button>
              <button type="button" className="xbtn xbtn-danger sm" disabled={busy} onClick={unpublishTask}>Снять с публикации</button>
            </>
          )}
          {isUnpub && (
            <button type="button" className="xbtn xbtn-ok sm" disabled={busy} onClick={republishTask}>Вернуть в ленту</button>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="field"><span>Название</span><input className="input" value={title} maxLength={90} onChange={e => setTitle(e.target.value)} /></label>
          <label className="field"><span>Описание и ТЗ</span><textarea className="input" rows={3} value={desc} maxLength={1200} onChange={e => setDesc(e.target.value)} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label className="field"><span>Бюджет (₽)</span><input className="input" type="number" min={500} max={50000} value={price} onChange={e => setPrice(e.target.value)} /></label>
            <label className="field"><span>Срок (дней)</span><input className="input" type="number" min={1} max={30} value={days} onChange={e => setDays(e.target.value)} /></label>
          </div>
          <p className="mut" style={{ margin: 0, fontSize: 12.5 }}>Откликнувшиеся получат уведомление об изменении цены, срока или существенных правках ТЗ. Принятые офферы не изменятся.</p>
          <div className="xpanel-actions">
            <button type="button" className="xbtn xbtn-ok sm" disabled={busy} onClick={saveEdit}>Сохранить изменения</button>
            <button type="button" className="xbtn xbtn-silver sm" disabled={busy} onClick={() => {
              resetDraft();
              setErr("");
              setEditing(false);
            }}>Отмена</button>
          </div>
        </div>
      )}

      {p.revisions?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#1d2430" }}>История изменений ({p.revisions.length})</div>
          <div className="xrev-list">
            {p.revisions.map((rev) => (
              <div className="xrev-item" key={rev.id}>
                <div className="xrev-meta">{fmtDate(rev.at)}</div>
                <div className="xrev-diff">
                  {rev.changes.map((c, idx) => (
                    <span className="xrev-tag" key={idx}>
                      <b>{FIELD_LABEL[c.field] || c.field}:</b> {String(c.from).slice(0, 28)} → {String(c.to).slice(0, 28)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function MyTasksSection() {
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const load = useCallback(() => {
    call<{ tasks: any[] }>("/me/tasks").then(r => setTasks(r.tasks)).catch(() => setTasks([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (id: number, path: string, msg: string) => {
    setBusyId(id);
    try { await call(path, {}); toast(msg); load(); }
    catch (x) { toast(errMsg(x)); }
    finally { setBusyId(null); }
  };

  if (!tasks) return null;
  if (!tasks.length) return (
    <section className="card bento-card bento-tasks">
      <div className="bento-head"><h2 className="h2">Мои задачи</h2><a className="btn text sm" href="#/new">+ Новая</a></div>
      <div className="note">Нет задач.</div>
    </section>
  );
  return (
    <section className="xpanel" aria-label="Мои объявления">
      <div className="xpanel-head">
        <h3 className="xpanel-title">Мои объявления ({tasks.length})</h3>
        <span className="xchip">Срок актуальности 14 дн.</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {tasks.slice(0, 8).map((t) => (
          <div className="listing-row" key={t.id} style={{ padding: "12px 14px", borderRadius: 14, background: "#ffffff", border: "1px solid rgba(15,23,42,0.09)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <a href={"#/task/" + t.id} style={{ fontWeight: 700, color: "#0f1216", textDecoration: "none", fontSize: 14.5 }}>{t.title}</a>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="xchip">{rub(t.price)} · {t.days} дн.</span>
                {t.status === "open" && !t.expired && <span className="xchip ok">{fmtDaysLeft(t.expiresAt)}</span>}
                {t.status === "open" && t.expired && <span className="xchip warn">Истекло</span>}
                {t.status === "unpublished" && <span className="xchip danger">Снято</span>}
                {t.status === "closed" && <span className="xchip">Закрыто</span>}
              </div>
            </div>
            <div className="xpanel-actions" style={{ marginTop: 10 }}>
              <a className="xbtn xbtn-silver sm" href={"#/task/" + t.id}>Открыть и править</a>
              {t.status === "open" && (
                <>
                  <button type="button" className="xbtn xbtn-ok sm" disabled={busyId === t.id} onClick={() => act(t.id, "/tasks/" + t.id + "/extend", "Продлено на 14 дней")}>Продлить</button>
                  <button type="button" className="xbtn xbtn-danger sm" disabled={busyId === t.id} onClick={() => act(t.id, "/tasks/" + t.id + "/unpublish", "Снято с публикации")}>Снять</button>
                </>
              )}
              {t.status === "unpublished" && (
                <button type="button" className="xbtn xbtn-ok sm" disabled={busyId === t.id} onClick={() => act(t.id, "/tasks/" + t.id + "/republish", "Возвращено в ленту")}>Вернуть в ленту</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function PortfolioMediaPreview({ fileId, mediaType, title }: { fileId: number | null; mediaType: "image" | "video"; title: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!fileId) return;
    let alive = true;
    fileUrl(fileId).then(u => { if (alive) setUrl(u); }).catch(() => {});
    return () => { alive = false; };
  }, [fileId]);
  if (!url) return <div className="x3d-media"><span className="mut" style={{ fontSize: 12 }}>Загрузка…</span></div>;
  return (
    <div className="x3d-media">
      {mediaType === "video"
        ? <video src={url} controls muted playsInline preload="metadata" />
        : <img src={url} alt={title} loading="lazy" />}
    </div>
  );
}

export function PortfolioShowcase3D(p: { userId: number; editable?: boolean; deals?: any[] }) {
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [descr, setDescr] = useState("");
  const [dealId, setDealId] = useState("");
  const [voluntary, setVoluntary] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    call<{ items: PortfolioItem[] }>("/users/" + p.userId + "/portfolio")
      .then(r => setItems(r.items || []))
      .catch(() => {});
  }, [p.userId]);

  useEffect(() => { load(); }, [load]);

  const completedDeals = (p.deals || []).filter((d: any) => ["paid", "split"].includes(d.stage));

  const clearDraft = () => {
    setOpen(false);
    setTitle("");
    setDescr("");
    setDealId("");
    setVoluntary(false);
    setFile(null);
    setErr("");
  };
  const cancel = () => { if (!busy) clearDraft(); };

  const submit = async () => {
    if (busy || !voluntary) return;
    if (!file) { setErr("Выбери фото (PNG/JPG/WebP) или видео (MP4/WebM/MOV)"); return; }
    setBusy(true); setErr("");
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const data = btoa(bin);
      const r: any = await call("/me/portfolio", {
        title,
        descr,
        voluntary,
        dealId: dealId ? Number(dealId) : undefined,
        fileName: file.name,
        mime: file.type,
        data,
      });
      setItems(r.items || []);
      clearDraft();
      toast("Пример опубликован в портфолио");
    } catch (x) {
      setErr(errMsg(x));
    } finally { setBusy(false); }
  };

  const remove = async (id: number) => {
    setBusy(true);
    try {
      const r: any = await call("/me/portfolio/" + id + "/delete", {});
      setItems(r.items || []);
      toast("Пример удалён из портфолио");
    } catch (x) { toast(errMsg(x)); }
    finally { setBusy(false); }
  };

  return (
    <section className="xpanel" aria-label="Портфолио">
      <div className="xpanel-head">
        <div>
          <h3 className="xpanel-title">Витрина портфолио</h3>
          <p className="mut" style={{ margin: "2px 0 0", fontSize: 12.5 }}>До 3 добровольных примеров с фото или видео. Материалы клиента публикуются только с его разрешения.</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="xchip">{items.length} / 3</span>
          {p.editable && items.length < 3 && (
            <button type="button" className="xbtn xbtn-ok sm btn-action" onClick={() => { setErr(""); setOpen(true); }}>+ Добавить пример</button>
          )}
        </div>
      </div>

      {items.length ? (
        <div className="x3d-grid">
          {items.map((item) => (
            <article key={item.id} className="x3d-card">
              <PortfolioMediaPreview fileId={item.fileId} mediaType={item.mediaType} title={item.title} />
              <div className="x3d-body">
                <h4 className="x3d-title">{item.title}</h4>
                {item.descr && <p className="x3d-desc">{item.descr}</p>}
                <div className="x3d-foot">
                  <span className={"xchip" + (item.verifiedDeal ? " ok" : "")}>
                    {item.verifiedDeal ? "Подтверждено сделкой" : item.mediaType === "video" ? "Видео-пример" : "Фото-пример"}
                  </span>
                  {p.editable && (
                    <button type="button" className="xbtn xbtn-danger sm" disabled={busy} onClick={() => remove(item.id)}>Удалить</button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div style={{ padding: "14px 12px", borderRadius: 14, background: "#ffffff", border: "1px dashed rgba(15,23,42,0.16)", fontSize: 13.5, color: "#4b5563" }}>
          Нет примеров работ.
        </div>
      )}

      <Sheet open={open} onClose={cancel} label="Новый пример в портфолио">
        <h2 className="h2">Добавить в портфолио</h2>
        <label className="field"><span>Название работы</span><input className="input" maxLength={80} placeholder="Обложка YouTube-выпуска" value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field"><span>Короткое описание</span><textarea className="input" rows={2} maxLength={300} placeholder="Результат работы" value={descr} onChange={e => setDescr(e.target.value)} /></label>
        <label className="field">
          <span>Фото (PNG/JPG/WebP) или видео (MP4/WebM/MOV)</span>
          <input className="input" type="file" disabled={busy} accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime" onChange={e => setFile(e.target.files?.[0] || null)} />
        </label>
        {completedDeals.length > 0 && (
          <label className="field">
            <span>Привязать к завершённой сделке (необязательно)</span>
            <select className="input" value={dealId} onChange={e => setDealId(e.target.value)}>
              <option value="">Самостоятельный пример (без материалов клиента)</option>
              {completedDeals.map((d: any) => (
                <option key={d.id} value={String(d.id)}>
                  №{d.id} · {d.title} {d.portfolioConsent ? "(есть разрешение заказчика)" : "(нет разрешения заказчика)"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label style={{ display: "flex", alignItems: "flex-start", gap: 10, margin: "10px 0 12px", fontSize: 13.5, cursor: "pointer" }}>
          <input type="checkbox" disabled={busy} checked={voluntary} onChange={e => setVoluntary(e.target.checked)} style={{ width: 22, height: 22, flexShrink: 0, marginTop: 1 }} />
          <span>Публикую добровольно и подтверждаю, что не раскрываю чужие личные данные или материалы клиента без разрешения.</span>
        </label>
        {err && <div className="err" style={{ marginBottom: 8 }}>{err}</div>}
        <div className="mut" role="status">
          {title.trim().length < 3 ? "Введи название от 3 символов." : !file ? "Прикрепи фото или видео." : !voluntary ? "Подтверди условия публикации." : null}
        </div>
        <div className="xpanel-actions">
          <button type="button" className="xbtn xbtn-ok wide" disabled={busy || !voluntary || title.trim().length < 3 || !file} onClick={submit}>{busy ? "Публикуем…" : "Опубликовать пример"}</button>
          <button type="button" className="xbtn xbtn-silver wide" disabled={busy} onClick={cancel}>Отмена</button>
        </div>
      </Sheet>
    </section>
  );
}

export function RepeatOrderSheet(p: {
  open: boolean;
  onClose: () => void;
  initial: { pairCompletedDeals?: number; dealId?: number; chatId?: number; title: string; desc?: string; price: number; days: number } | null;
  onSent?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("1000");
  const [days, setDays] = useState("3");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!p.initial) return;
    setTitle(p.initial.title || "");
    setDesc(p.initial.desc || "Повторный заказ по обновлённому ТЗ: уточни детали перед отправкой.");
    setPrice(String(p.initial.price || 1000));
    setDays(String(p.initial.days || 3));
    setErr("");
  }, [p.open,p.initial?.dealId,p.initial?.chatId]);

  const send = async () => {
    if (!p.initial) return;
    setBusy(true); setErr("");
    try {
      await call("/service-orders", {
        dealId: p.initial.dealId,
        chatId: p.initial.dealId ? undefined : p.initial.chatId,
        title,
        desc,
        price: Number(price),
        days: Number(days),
      });
      toast("Повторный заказ отправлен исполнителю");
      p.onClose();
      p.onSent?.();
    } catch (x) {
      setErr(errMsg(x));
    } finally { setBusy(false); }
  };

  return (
    <Sheet open={p.open} onClose={p.onClose} label="Повторный заказ">
      <div className="repeat-order">
      <h2 className="h2">Повторный заказ</h2>
      <span className="trust-pill">Постоянный клиент · повторная сделка{p.initial?.pairCompletedDeals ? " · сделок: "+p.initial.pairCompletedDeals : ""}</span>
      <p>Повторный заказ оформляется как обычная сделка через Сейф.</p>
      <p className="mut" style={{ marginTop: 0 }}>Исполнитель получит обновлённые ТЗ, срок и сумму для подтверждения.</p>
      <label className="field"><span>Название задачи</span><input className="input" maxLength={90} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="field"><span>Техническое задание</span><textarea className="input" rows={3} maxLength={1200} value={desc} onChange={e => setDesc(e.target.value)} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label className="field"><span>Сумма (₽)</span><input className="input" type="number" min={500} max={50000} value={price} onChange={e => setPrice(e.target.value)} /></label>
        <label className="field"><span>Срок (дней)</span><input className="input" type="number" min={1} max={Math.max(30,p.initial?.days ?? 0)} value={days} onChange={e => setDays(e.target.value)} /></label>
      </div>
      {err && <div className="err" style={{ marginBottom: 8 }}>{err}</div>}
      <div className="xpanel-actions">
        <button type="button" className="btn black wide" disabled={busy || title.trim().length < 5 || desc.trim().length < 10} onClick={send}>Отправить повторный заказ</button>
        <button type="button" className="xbtn xbtn-silver wide" onClick={p.onClose}>Отмена</button>
      </div>
      </div>
    </Sheet>
  );
}

const TICKET_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Открыто · ждёт ответа", cls: "warn" },
  answered: { label: "Есть ответ поддержки", cls: "ok" },
  closed: { label: "Закрыто · можно продолжить", cls: "" },
};

function GuestSupport() {
  const [sent,setSent]=useState<number>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function send(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data=new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result=await call<{ticketId:number}>("/public/support",Object.fromEntries(data));
      setSent(result.ticketId);
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  }
  const input={fontSize:16,minHeight:44};
  return <section className="xpanel s3-support">
    <h3 className="xpanel-title">Написать в поддержку</h3>
    {sent ? <p role="status">Обращение №{sent} отправлено</p> :
      <form onSubmit={send}>
        <label className="field"><span>Email или @telegram</span>
          <input name="contact" className="input" style={input} required maxLength={254} autoCapitalize="none" spellCheck={false}/>
        </label>
        <label className="field"><span>Твой вопрос</span>
          <textarea name="message" className="input" style={input} required minLength={10} maxLength={2000} rows={4}/>
        </label>
        <input name="website" style={{display:"none"}} aria-hidden="true" tabIndex={-1} autoComplete="off"/>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn black" style={{minHeight:44}} disabled={busy}>Отправить</button>
      </form>}
  </section>;
}

export function SupportCenter(p: { loggedIn: boolean; initialDealId?: number | null; initialTicketId?: number | null }) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(p.initialTicketId ?? null);
  const [topic, setTopic] = useState(p.initialDealId ? "Сделка" : "Аккаунт");
  const [text, setText] = useState("");
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    if (!p.loggedIn) return;
    call<{ tickets: SupportTicket[] }>("/support/tickets").then(r => {
      const list = r.tickets || [];
      setTickets(list);
      if (p.initialTicketId) setSelectedId(p.initialTicketId);
      else if (p.initialDealId) {
        const match = list.find(t => t.dealId === p.initialDealId);
        if (match) setSelectedId(match.id);
      } else if (!selectedId && list.length) {
        setSelectedId(list[0].id);
      }
    }).catch(() => {});
  }, [p.loggedIn, p.initialDealId, p.initialTicketId]);

  useEffect(() => { load(); }, [load]);

  const active = tickets.find(t => t.id === selectedId) || null;

  const createTicket = async () => {
    setBusy(true); setErr("");
    try {
      const r: any = await call("/support/tickets", {
        topic,
        text,
        dealId: p.initialDealId || undefined,
      });
      setText("");
      toast("Обращение №" + r.ticketId + " отправлено в поддержку");
      await load();
      setSelectedId(r.ticketId);
    } catch (x) { setErr(errMsg(x)); }
    finally { setBusy(false); }
  };

  const sendReply = async () => {
    if (!active) return;
    setBusy(true); setErr("");
    try {
      const r: any = await call("/support/tickets/" + active.id + "/reply", { text: replyText });
      setReplyText("");
      setTickets(prev => prev.map(t => t.id === active.id ? r.ticket : t));
      toast("Сообщение добавлено в обращение №" + active.id);
    } catch (x) { setErr(errMsg(x)); }
    finally { setBusy(false); }
  };

  if (!p.loggedIn) return <GuestSupport/>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <section className="xpanel" aria-label="Новое обращение в поддержку">
        <div className="xpanel-head">
          <h3 className="xpanel-title">Написать в поддержку</h3>
          {p.initialDealId && <span className="xchip ok">Привязано к сделке №{p.initialDealId}</span>}
        </div>
        <label className="field">
          <span>Тема</span>
          <select className="input" value={topic} onChange={e => setTopic(e.target.value)}>
            {["Аккаунт", "Деньги", "Сделка", "Безопасность", "Другое"].map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Опиши вопрос</span>
          <textarea className="input" rows={3} maxLength={1000} placeholder="Описание проблемы" value={text} onChange={e => setText(e.target.value)} />
        </label>
        {err && <div className="err" style={{ marginBottom: 8 }}>{err}</div>}
        <button type="button" className="xbtn xbtn-ok wide" disabled={busy || text.trim().length < 10} onClick={createTicket}>
          Отправить обращение
        </button>
      </section>

      <section className="xpanel" aria-label="История обращений">
        <div className="xpanel-head">
          <h3 className="xpanel-title">История обращений ({tickets.length})</h3>
          <span className="xchip">Диалог в одном окне</span>
        </div>

        {!tickets.length ? (
          <p className="mut" style={{ margin: 0 }}>Нет обращений.</p>
        ) : (
          <div className="xticket-grid">
            {tickets.map((t) => {
              const st = TICKET_STATUS[t.status] || { label: t.status, cls: "" };
              const isSelected = active?.id === t.id;
              return (
                <article key={t.id} className={"xticket-card" + (isSelected ? " active" : "")}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", cursor: "pointer" }} onClick={() => setSelectedId(t.id)}>
                    <div>
                      <strong style={{ fontSize: 15 }}>Обращение №{t.id} · {t.topic}</strong>
                      {t.dealId && <span className="xchip" style={{ marginLeft: 8 }}>Сделка №{t.dealId}{t.dealTitle ? " · " + t.dealTitle : ""}</span>}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span className={"xchip " + st.cls}>{st.label}</span>
                      <span className="mut" style={{ fontSize: 12 }}>{fmtDate(t.updatedAt)}</span>
                    </div>
                  </div>
                  {!isSelected && <p className="mut" style={{ margin: "6px 0 0", fontSize: 13 }}>{t.lastMessage}</p>}

                  {isSelected && (
                    <>
                      <div className="xticket-thread">
                        {t.messages.map((m) => (
                          <div key={m.id} className={"xticket-msg " + (m.senderRole === "moderator" ? "mod" : "user")}>
                            <div className="xticket-msg-meta">{m.senderName} · {fmtDate(m.at)}</div>
                            <div>{m.body}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                        <textarea
                          className="input"
                          rows={2}
                          style={{ flex: "1 1 220px", margin: 0 }}
                          placeholder="Сообщение"
                          value={replyText}
                          onChange={e => setReplyText(e.target.value)}
                        />
                        <button type="button" className="xbtn xbtn-ok sm" disabled={busy || replyText.trim().length < 2} onClick={sendReply}>
                          Ответить
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
