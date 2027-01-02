import { OperationPill } from "./OperationPill";
import { WalletAmount, WalletPanel } from "./WalletPanel";
import {useMoney} from "./Money";
import { MobileSegmentBubble } from "./SilverBubble";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { API, auth, call } from "./api";
const errText = (x: any) => String(x?.message || x || "Ошибка");
import { Icon, Sheet, toast, rub, dateTime } from "./ui";
import "./stage2.css";

function fmtRemaining(dueAt: number | null | undefined, nowMs: number): string {
  if (!dueAt) return "";
  const diff = dueAt - nowMs;
  if (diff <= 0) return "Срок истёк";
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days >= 1) return days + " д " + (hrs % 24) + " ч";
  if (hrs >= 1) return hrs + " ч " + (mins % 60) + " мин";
  return Math.max(1, mins) + " мин";
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(2) + " МБ";
}

export function DealStatusStrip(p: {
  deal: any;
  nowMs: number;
  busy: boolean;
  onPrimary?: (id: string) => void;
}) {
  const { deal: d, nowMs } = p;
  const sv = d.statusView;
  if (!sv) return null;
  const feePct = d.economy?.feePercent ?? 5;
  const isMyStep = sv.nextActor === "me";
  return (
    <>
      <section className="s2-strip" aria-label="Статус сделки и следующий шаг">
        <div className="s2-cell">
          <span className="s2-lbl">Этап</span>
          <span className="s2-val">{sv.stageLabel}</span>
        </div>
        <div className="s2-cell">
          <span className="s2-lbl">Следующий шаг</span>
          <span className={"s2-pill" + (isMyStep ? " ink" : "")}>{sv.nextStepLabel}</span>
        </div>
        <div className="s2-cell">
          <span className="s2-lbl">Средства</span>
          <span className={"s2-pill" + (sv.fundsState === "dispute_frozen" ? " warn" : "")}>{sv.fundsLabel}</span>
        </div>
        {sv.timer && (
          <div className="s2-cell">
            <span className="s2-lbl">{sv.timer.label}</span>
            <span className="s2-val num">{fmtRemaining(sv.timer.dueAt, nowMs)}</span>
          </div>
        )}
      </section>

      {d.stage === "accepted" && (
        <div className="s2-price-box" aria-label="Расчёт стоимости до оплаты">
          <div className="eyebrow">Прозрачный расчёт до оплаты</div>
          <div className="s2-price-row">
            <span>Стоимость работы (получит исполнитель)</span>
            <b className="num">{rub(d.payout)}</b>
          </div>
          <div className="s2-price-row">
            <span>Комиссия сервиса XORUS ({feePct}% сверху)</span>
            <span className="num">{rub(d.fee)}</span>
          </div>
          <div className="s2-price-row total">
            <span>Итого к оплате на удержание</span>
            <span className="num">{rub(d.total)}</span>
          </div>
          {sv.primaryAction && p.onPrimary && (
            <button
              type="button"
              className="btn deal-positive wide"
              style={{ marginTop: 6, minHeight: 44 }}
              disabled={p.busy}
              onClick={() => p.onPrimary!(sv.primaryAction.id)}
            >
              {sv.primaryAction.label}
            </button>
          )}
        </div>
      )}
    </>
  );
}

export function DealFilesVault(p: {
  deal: any;
  isTeen: boolean;
  onReload: () => Promise<void> | void;
}) {
  const { deal: d, isTeen } = p;
  const [role, setRole] = useState<"source" | "delivery">(isTeen ? "delivery" : "source");
  const [progress, setProgress] = useState<number>();
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const uploadRequest = useRef<XMLHttpRequest | null>(null);
  useEffect(() => () => uploadRequest.current?.abort(), [d.id]);
  const [uploadErr, setUploadErr] = useState<string>("");
  const [lastFile, setLastFile] = useState<{ file: File; role: "source" | "delivery"; requestId: string; dealId: number } | null>(null);
  const [preview, setPreview] = useState<{ name: string; mime: string; url: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const canUpload = ["accepted", "held", "delivered", "dispute"].includes(d.stage);
  const files: any[] = d.dealFiles || [];
  const sources = files.filter((f) => f.role === "source");
  const deliveries = files.filter((f) => f.role === "delivery");

  const doUpload = (file: File, targetRole: "source" | "delivery", requestId: string = crypto.randomUUID()) => {
    if(uploadRequest.current)return;
    setUploadErr("");
    setUploaded(false);
    setLastFile({ file, role: targetRole, requestId, dealId: d.id });
    setProgress(undefined);
    setUploading(true);
    const xhr = uploadRequest.current = new XMLHttpRequest();
    const qs = new URLSearchParams({ role: targetRole, name: file.name, requestId }).toString();
    xhr.open("POST", API + "/deals/" + d.id + "/files?" + qs, true);
    if (auth.token) xhr.setRequestHeader("Authorization", "Bearer " + auth.token);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = async () => {
      uploadRequest.current = null;
      setUploading(false);
      let body: any = null;
      try { body = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && body?.ok && Number.isSafeInteger(body.file?.id)) {
        setLastFile(null);
        setUploaded(true);
        await p.onReload();
      } else {
        setUploadErr(body?.error || "Не удалось загрузить файл (" + xhr.status + ")");
      }
    };
    xhr.timeout = 60000;
    xhr.onerror = xhr.ontimeout = () => {
      uploadRequest.current = null;
      setUploading(false);
      setUploadErr("Ошибка сети при загрузке файла.");
    };
    xhr.send(file);
  };

  const fetchBlobUrl = async (id: number, inline: boolean) => {
    const r = await fetch(API + "/files/" + id + (inline ? "?inline=1" : "?download=1"), {
      headers: auth.token ? { Authorization: "Bearer " + auth.token } : {},
    });
    if (!r.ok) throw new Error("Не удалось открыть файл (" + r.status + ")");
    const blob = await r.blob();
    return URL.createObjectURL(blob);
  };

  const downloadFile = async (f: any) => {
    try {
      const url = await fetchBlobUrl(f.id, false);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name || "file-" + f.id;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (x) {
      toast(errText(x));
    }
  };

  const openPreview = async (f: any) => {
    try {
      const url = await fetchBlobUrl(f.id, true);
      setPreview({ name: f.name, mime: f.mime, url });
    } catch (x) {
      toast(errText(x));
    }
  };

  const closePreview = () => {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const renderRow = (f: any) => (
    <div key={f.id} className="s2-file-row">
      <div className="s2-file-meta">
        <span className="s2-file-name">
          {f.role === "delivery" && f.version > 0 ? "[v" + f.version + "] " : ""}{f.name}
        </span>
        <span className="s2-file-sub">
          {f.ext?.toUpperCase()} · {fmtSize(f.size)} · {f.ownerName} · {dateTime(f.at)}
        </span>
      </div>
      <div className="s2-file-acts">
        {f.previewable && (
          <button type="button" className="btn line sm" style={{ minHeight: 38 }} onClick={() => openPreview(f)}>
            Просмотр
          </button>
        )}
        <button type="button" className="btn line sm" style={{ minHeight: 38 }} onClick={() => downloadFile(f)}>
          Скачать
        </button>
      </div>
    </div>
  );

  return (
    <section className="card" style={{ marginTop: 12 }} aria-label="Файлы сделки">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="eyebrow">Файлы сделки · защищённое хранилище</div>
        <span className="mut" style={{ fontSize: 12 }}>Доступ только участникам и арбитру</span>
      </div>

      {canUpload && (
        <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {isTeen && (
            <div className="x-seg s2-role-seg" role="tablist" aria-label="Тип загружаемого файла">
              <MobileSegmentBubble />
              <button type="button" role="tab" aria-selected={role === "source"} className={"x-seg-btn" + (role === "source" ? " on" : "")} onClick={() => setRole("source")}>Исходник</button>
              <button type="button" role="tab" aria-selected={role === "delivery"} className={"x-seg-btn" + (role === "delivery" ? " on" : "")} onClick={() => setRole("delivery")}>Результат (v{(d.deliveryVersion || 0) + (d.stage === "delivered" ? 0 : 1)})</button>
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            style={{ display: "none" }}
            accept=".mp4,.webm,.mov,.png,.jpg,.jpeg,.webp,.pdf,.txt,.docx,.xlsx,.pptx,.zip"
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              ev.target.value = "";
              if (file) doUpload(file, isTeen ? role : "source");
            }}
          />
          <button
            type="button"
            className="btn black btn-action"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            Загрузить файл
          </button>
        </div>
      )}

      {(canUpload || uploading || uploaded || uploadErr) && <OperationPill
        phase={uploading?"processing":uploadErr?"error":uploaded?"success":"idle"}
        label={uploading?(progress===100?"Проверяем файл…":"Загружаем файл…"):uploadErr?"Файл не загружен":uploaded?"Файл загружен":"Файл не выбран"}
        progress={progress}
        onRetry={canUpload&&lastFile&&lastFile.dealId===d.id?()=>doUpload(lastFile.file,lastFile.role,lastFile.requestId):undefined}/>}
      {uploadErr && <p className="mut">{uploadErr}</p>}

      <div style={{ marginTop: 12 }}>
        <div className="s2-lbl">Исходники ({sources.length})</div>
        {sources.length ? <div className="s2-file-list">{sources.map(renderRow)}</div> : <div className="mut" style={{ fontSize: 13, marginTop: 4 }}>Нет исходников.</div>}
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="s2-lbl">Версии результата ({deliveries.length})</div>
        {deliveries.length ? <div className="s2-file-list">{deliveries.map(renderRow)}</div> : <div className="mut" style={{ fontSize: 13, marginTop: 4 }}>Нет версий результата.</div>}
      </div>

      <div className="mut s2-formats" style={{ marginTop: 10, fontSize: 12 }}>
        Поддерживаются: MP4, WebM, MOV (до 25 МБ), PNG, JPG, WebP, PDF, TXT, DOCX, XLSX, PPTX, безопасный ZIP (до 15 МБ). Исполнение загруженных файлов заблокировано.
      </div>

      <Sheet open={!!preview} onClose={closePreview} label={preview?.name || "Просмотр файла"}>
        {preview && (
          <div>
            <h2 className="h2" style={{ marginBottom: 10 }}>{preview.name}</h2>
            {preview.mime.startsWith("image/") && <img src={preview.url} alt={preview.name} className="s2-preview-media" />}
            {preview.mime.startsWith("video/") && <video src={preview.url} controls className="s2-preview-media" />}
            {preview.mime === "application/pdf" && <iframe src={preview.url} title={preview.name} style={{ width: "100%", height: "65vh", border: "1px solid var(--line)", borderRadius: 10 }} />}
            <button type="button" className="btn black wide" style={{ marginTop: 12, minHeight: 44 }} onClick={closePreview}>Закрыть</button>
          </div>
        )}
      </Sheet>
    </section>
  );
}

export function DealRevisionPanel(p: {
  deal: any;
  isTeen: boolean;
  busy: boolean;
  onRevision: (note: string) => Promise<boolean>;
}) {
  const { deal: d, isTeen, busy } = p;
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const revCount = d.revisionCount ?? 0;
  const maxRev = d.maxRevisions ?? 2;
  const left = Math.max(0, maxRev - revCount);
  const versions: any[] = d.versions || [];

  return (
    <section className="card" style={{ marginTop: 12 }} aria-label="Доработки и версии результата">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="eyebrow">Версии и доработки</div>
        <span className="s2-pill">Доработки: {revCount} из {maxRev}</span>
      </div>

      {d.lastRevisionNote && d.stage === "held" && (
        <div className="note" style={{ marginTop: 8 }}>
          <b>Замечания заказчика по ТЗ:</b> {d.lastRevisionNote}
        </div>
      )}

      {!isTeen && d.stage === "delivered" && (
        <div style={{ marginTop: 10 }}>
          {left > 0 ? (
            !open ? (
              <button type="button" className="btn line wide" style={{ minHeight: 44 }} disabled={busy} onClick={() => setOpen(true)}>
                Вернуть на доработку (осталось {left})
              </button>
            ) : (
              <div>
                <textarea
                  className="input"
                  rows={3}
                  maxLength={800}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Замечания по ТЗ (от 10 символов)"
                />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn black"
                    style={{ minHeight: 44, flex: 1 }}
                    disabled={busy || note.trim().length < 10}
                    onClick={async () => {
                      if (await p.onRevision(note.trim())) { setNote(""); setOpen(false); }
                    }}
                  >
                    Отправить на доработку
                  </button>
                  <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={() => setOpen(false)}>Отмена</button>
                </div>
              </div>
            )
          ) : (
            <div className="mut" style={{ fontSize: 13 }}>
              Лимит доработок ({maxRev}) исчерпан. Можно принять работу или открыть спор.
            </div>
          )}
        </div>
      )}

      {versions.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {versions.map((v) => (
            <div key={v.id} className={"s2-ver-item" + (v.kind === "revision" ? " rev" : "")}>
              <div style={{ fontSize: 13, fontWeight: 650 }}>
                {v.kind === "delivery" ? "Сдача версии v" + v.version : "Возврат на доработку №" + v.version}
                <span className="mut" style={{ fontWeight: 400 }}> · {v.author} · {dateTime(v.at)}</span>
              </div>
              <div style={{ fontSize: 13.5, marginTop: 2 }}>{v.note}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DealMutualCancelPanel(p: {
  deal: any;
  busy: boolean;
  onAction: (body: any, okMsg: string) => Promise<boolean>;
  onEarlyDispute: (reason: string) => Promise<boolean>;
}) {
  const { deal: d, busy } = p;
  const mc = d.mutualCancel;
  const [openMc, setOpenMc] = useState(false);
  const [teenAmt, setTeenAmt] = useState(String(Math.round(d.amount / 2)));
  const [mcReason, setMcReason] = useState("");
  const [openUrgent, setOpenUrgent] = useState(false);
  const [urgentReason, setUrgentReason] = useState("");

  if (!["held", "delivered"].includes(d.stage) && !mc) return null;

  const amtNum = Math.max(0, Math.min(d.amount, Math.round(Number(teenAmt) || 0)));
  const feeNum = amtNum === 0 ? 0 : amtNum === d.amount ? d.fee : Math.round((d.fee * amtNum) / d.amount);
  const refundNum = (d.amount + d.fee) - amtNum - feeNum;

  return (
    <section className="card" style={{ marginTop: 12 }} aria-label="Взаимное расторжение и досрочный спор">
      <div className="eyebrow" style={{ marginBottom: 8 }}>Особые действия по сделке</div>

      {mc && mc.status === "pending" && (
        <div className="s2-split-box" style={{ marginTop: 0, marginBottom: 10 }}>
          <b>Предложено взаимное расторжение</b>
          <div style={{ fontSize: 14, marginTop: 6 }}>
            Исполнителю: <b className="num">{rub(mc.teenAmount)}</b> · Возврат заказчику: <b className="num">{rub(mc.customerRefund)}</b> · Комиссия: <span className="num">{rub(mc.feeAmount)}</span>
          </div>
          <div className="mut" style={{ fontSize: 13, marginTop: 4 }}>Причина: {mc.reason}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {mc.byMe ? (
              <button type="button" className="btn deal-negative sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => p.onAction({ action: "withdraw" }, "Предложение отозвано")}>
                Отозвать предложение
              </button>
            ) : (
              <>
                <button type="button" className="btn deal-positive sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => p.onAction({ action: "accept" }, "Взаимное расторжение подтверждено")}>
                  Подтвердить расторжение
                </button>
                <button type="button" className="btn deal-negative sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => p.onAction({ action: "decline" }, "Предложение отклонено")}>
                  Отклонить
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {["held", "delivered"].includes(d.stage) && (!mc || mc.status !== "pending") && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn line sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => { setOpenMc(!openMc); setOpenUrgent(false); }}>
            Взаимное расторжение
          </button>
          {d.stage === "held" && (
            <button type="button" className="btn deal-negative sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => { setOpenUrgent(!openUrgent); setOpenMc(false); }}>
              Досрочное обращение в арбитраж
            </button>
          )}
        </div>
      )}

      {openMc && (
        <div className="s2-split-box">
          <label className="field">
            <span>Сумма исполнителю (от 0 до {rub(d.amount)})</span>
            <input className="input" type="number" min={0} max={d.amount} value={teenAmt} onChange={(e) => setTeenAmt(e.target.value)} />
          </label>
          <div className="mut" style={{ fontSize: 13, marginBottom: 8 }}>
            Предрасчёт: исполнителю <b className="num">{rub(amtNum)}</b> · возврат заказчику <b className="num">{rub(refundNum)}</b> · комиссия <span className="num">{rub(feeNum)}</span>
          </div>
          <textarea className="input" rows={2} maxLength={400} value={mcReason} onChange={(e) => setMcReason(e.target.value)} placeholder="Причина расторжения (минимум 5 символов)" />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn black"
              style={{ minHeight: 44, flex: 1 }}
              disabled={busy || mcReason.trim().length < 5}
              onClick={async () => {
                if (await p.onAction({ action: "propose", teenAmount: amtNum, reason: mcReason.trim() }, "Предложение о расторжении отправлено")) {
                  setOpenMc(false); setMcReason("");
                }
              }}
            >
              Предложить расторжение
            </button>
            <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={() => setOpenMc(false)}>Отмена</button>
          </div>
        </div>
      )}

      {openUrgent && (
        <div className="s2-split-box">
          <div className="mut" style={{ fontSize: 13, marginBottom: 6 }}>
            При отказе от работы, подозрении на мошенничество или другой серьёзной проблеме деньги останутся на удержании до решения арбитража.
          </div>
          <textarea className="input" rows={3} maxLength={400} value={urgentReason} onChange={(e) => setUrgentReason(e.target.value)} placeholder="Описание проблемы (от 10 символов)" />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn black"
              style={{ minHeight: 44, flex: 1 }}
              disabled={busy || urgentReason.trim().length < 10}
              onClick={async () => {
                if (await p.onEarlyDispute(urgentReason.trim())) { setOpenUrgent(false); setUrgentReason(""); }
              }}
            >
              Открыть досрочный спор
            </button>
            <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={() => setOpenUrgent(false)}>Отмена</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function WalletHistorySection(p: { role: string; refreshKey?: number }) {
  const money=useMoney(rub);
  const [page, setPage] = useState(1);
  const [dealId, setDealId] = useState("");
  const [type, setType] = useState("");
  const [data, setData] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);

  const [latest, setLatest] = useState<{ typeLabel: string; amount: number; at: number }>();
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), limit: "10" });
    if (dealId) qs.set("dealId", dealId);
    if (type) qs.set("type", type);
    call("/wallet?" + qs.toString()).then((result: any) => {
      setData(result);
      if (page === 1 && !dealId && !type) setLatest(result.items?.[0]);
    }).catch(() => {});
  }, [page, dealId, type, p.refreshKey]);

  useEffect(load, [load]);

  const openReceipt = async (id: number) => {
    try {
      const r: any = await call("/wallet/receipt/" + id);
      setReceipt(r.receipt);
    } catch (x) {
      toast(errText(x));
    }
  };

  const downloadReceipt = (r: any) => {
    const text = [
      "КВИТАНЦИЯ XORUS",
      "Номер: " + r.receiptNo,
      "Дата и время: " + dateTime(r.at),
      "Статус: " + r.status,
      "Тип операции: " + r.typeLabel,
      "Сумма: " + (r.amount > 0 ? "+" : "") + r.amount + " ₽",
      "Комиссия: " + (r.fee || 0) + " ₽",
      "Итог: " + r.net + " ₽",
      r.dealId ? "Сделка: №" + r.dealId + (r.title ? " — " + r.title : "") : "Сделка: —",
      "Описание: " + (r.note || ""),
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = r.receiptNo + ".txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  if (!data) return null;

  return (
    <section className="card bento-card profile-ledger" aria-label="История операций кошелька">
      <WalletPanel id="history" title="История кошелька" summary={latest ? <>
        <WalletAmount value={(latest.amount > 0 ? "+" : "−") + money(Math.abs(latest.amount))}/>
        <span className="wallet-operation">{latest.typeLabel}</span>
        <span>{new Date(latest.at).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" })}</span>
      </> : <><strong>0</strong><span>Операций</span><span>За всё время</span></>}
        header={<div className="bento-head">
        <h2 className="h2">История кошелька</h2>
        <span className="ledger-total-pill num">Операций: {data.total}</span>
      </div>}>
        <div className="s2-wallet-filters">
          <select aria-label="Фильтр по сделке" value={dealId} onChange={(e) => { setDealId(e.target.value); setPage(1); }}>
            <option value="">Все сделки</option>
            {(data.deals || []).map((d: any) => (
              <option key={d.id} value={String(d.id)}>Сделка №{d.id} · {d.title}</option>
            ))}
          </select>
          <select aria-label="Фильтр по типу операции" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">Все типы</option>
            <option value="topup">Пополнение</option>
            <option value="hold">Оплата на удержание</option>
            <option value="release">Выплата за сделку</option>
            <option value="refund">Возврат средств</option>
            <option value="withdraw">Вывод через СБП</option>
            <option value="appeal_adjust">Корректировка по апелляции</option>
            <option value="account_close_forfeit">Аннулирование остатка</option>
          </select>
        </div>

        {data.items?.length ? (
          <>
            <div className="ledger-list">
              {data.items.map((l: any) => (
                <div key={l.id} className="logi" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span style={{ minWidth: 0 }}>
                    <b>{l.typeLabel}</b>{l.title ? " · " + l.title : ""}
                    <br />
                    <span className="mut">{l.receiptNo} · {dateTime(l.at)}</span>
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <b className="num" style={{ whiteSpace: "nowrap" }}>{l.amount > 0 ? "+" : "−"}{money(Math.abs(l.amount))}</b>
                    <button type="button" className="btn line sm" style={{ minHeight: 36 }} onClick={() => openReceipt(l.id)}>
                      Квитанция
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="s2-pager">
              <button type="button" className="btn line sm" style={{ minHeight: 40 }} disabled={data.page <= 1} onClick={() => setPage((x) => Math.max(1, x - 1))}>
                ← Назад
              </button>
              <span className="mut" style={{ fontSize: 13 }}>Стр. {data.page} из {data.totalPages}</span>
              <button type="button" className="btn line sm" style={{ minHeight: 40 }} disabled={!data.hasMore} onClick={() => setPage((x) => x + 1)}>
                Вперёд →
              </button>
            </div>
          </>
        ) : (
          <div className="note">Нет операций по фильтру.</div>
        )}
      </WalletPanel>
      <Sheet open={!!receipt} onClose={() => setReceipt(null)} label="Квитанция операции">
        {receipt && (
          <div>
            <div className="eyebrow">Квитанция XORUS</div>
            <h2 className="h2" style={{ marginTop: 4, marginBottom: 12 }}>{receipt.receiptNo}</h2>
            <div className="s2-receipt-row"><span className="mut">Дата и время</span><b>{dateTime(receipt.at)}</b></div>
            <div className="s2-receipt-row"><span className="mut">Тип операции</span><b>{receipt.typeLabel}</b></div>
            <div className="s2-receipt-row"><span className="mut">Сумма</span><b className="num">{receipt.amount > 0 ? "+" : "−"}{money(Math.abs(receipt.amount))}</b></div>
            <div className="s2-receipt-row"><span className="mut">Комиссия</span><b className="num">{money(receipt.fee || 0)}</b></div>
            <div className="s2-receipt-row"><span className="mut">Итог</span><b className="num">{receipt.net > 0 ? "+" : ""}{money(receipt.net)}</b></div>
            <div className="s2-receipt-row"><span className="mut">Статус</span><b>{receipt.status}</b></div>
            {receipt.dealId && <div className="s2-receipt-row"><span className="mut">Сделка</span><b>№{receipt.dealId}{receipt.title ? " · " + receipt.title : ""}</b></div>}
            <div className="s2-receipt-row"><span className="mut">Комментарий</span><span>{receipt.note}</span></div>
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn black" style={{ minHeight: 44, flex: 1 }} onClick={() => downloadReceipt(receipt)}>Скачать квитанцию</button>
              <button type="button" className="btn line" style={{ minHeight: 44 }} onClick={() => window.print()}>Печать</button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}

export function ModSplitControl(p: {
  caseId: number;
  dealAmount: number;
  teenPercent: number;
  onChangePercent: (pct: number) => void;
}) {
  const [preview, setPreview] = useState<any>(null);

  useEffect(() => {
    let alive = true;
    call("/mod/cases/" + p.caseId + "/split-preview", { teenPercent: p.teenPercent })
      .then((r: any) => { if (alive) setPreview(r.split); })
      .catch(() => {});
    return () => { alive = false; };
  }, [p.caseId, p.teenPercent]);

  return (
    <div className="s2-split-box">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span className="s2-lbl">Пропорция разделения (исполнителю / заказчику)</span>
        <b className="num">{p.teenPercent}% / {100 - p.teenPercent}%</b>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={p.teenPercent}
        onChange={(e) => p.onChangePercent(Number(e.target.value))}
        style={{ width: "100%", accentColor: "#111" }}
      />
      {preview && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 8, fontSize: 13 }}>
          <div><span className="mut">Исполнителю</span><br /><b className="num">{rub(preview.teenPayout)}</b></div>
          <div><span className="mut">Возврат заказчику</span><br /><b className="num">{rub(preview.customerRefund)}</b></div>
          <div><span className="mut">Комиссия</span><br /><b className="num">{rub(preview.fee)}</b></div>
        </div>
      )}
    </div>
  );
}
