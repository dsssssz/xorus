import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import "./email-code.css";

const size = 6;
const onlyDigits = (text: string) => text.replace(/[^0-9]/g, "");

export type CodeResult = "verified" | "incorrect" | "expired";
export type EmailChallenge = { id: string; email: string };
type Props = {
  challenge: EmailChallenge;
  initialResult?: CodeResult;
  initialCode?: string;
  titleText?: string;
  leadPrefix?: string;
  actionText?: string;
  verifiedTitle?: string;
  verifiedLead?: string;
  doneText?: string;
  changeLabel?: string;
  verify: (id: string, code: string) => Promise<CodeResult>;
  resend: () => Promise<void>;
  changeEmail: () => void;
  complete: () => void;
};

export function EmailCode({
  challenge,
  verify,
  resend,
  changeEmail,
  complete,
  initialResult,
  initialCode = "",
  titleText = "Введи код из письма",
  leadPrefix = "Отправили шестизначный код на",
  actionText = "Подтвердить почту",
  verifiedTitle = "Почта подтверждена",
  verifiedLead,
  doneText = "Готово",
  changeLabel = "Изменить адрес",
}: Props) {
  const title = useId();
  const field = useId();
  const message = useId();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const success = useRef<HTMLHeadingElement>(null);
  const [code, setCode] = useState(initialCode);
  const [selection, setSelection] = useState([0, 0]);
  const [hasFocus, setHasFocus] = useState(false);
  const [result, setResult] = useState<CodeResult | undefined>(initialResult);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const isVerified = result === "verified";
  const invalid = result === "incorrect" || result === "expired";

  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  useLayoutEffect(() => { if (isVerified) success.current?.focus(); }, [isVerified]);

  function update(raw: string, position: number) {
    const next = onlyDigits(raw).slice(0, size);
    const at = Math.min(next.length, onlyDigits(raw.slice(0, position)).length);
    caret.current = at;
    setSelection([at, at]);
    setCode(next);
    if (result === "incorrect") setResult(undefined);
    setNote("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length !== size || busy || result === "expired" || isVerified) return;
    setBusy(true);
    setNote("");
    try {
      const confirmed = await verify(challenge.id, code);
      setResult(confirmed);
    } catch {
      setNote("Не удалось проверить код. Попробуй ещё раз.");
    } finally { setBusy(false); }
  }

  async function sendAgain() {
    if (busy) return;
    setBusy(true);
    setNote("");
    try { await resend(); }
    catch { setNote("Не удалось отправить новый код. Попробуй ещё раз."); }
    finally { setBusy(false); }
  }

  return <section className="email-card" aria-labelledby={title} data-email-state={result || "entry"}>
    <form onSubmit={submit}>
      <div className="email-copy" aria-live="polite">
        {isVerified ? <>
          <h1 id={title} ref={success} tabIndex={-1}>{verifiedTitle}</h1>
          <p>{verifiedLead ?? <>Адрес <b>{challenge.email}</b> подтверждён.</>}</p>
        </> : <>
          <h1 id={title}>{titleText}</h1>
          <p>{leadPrefix} <b>{challenge.email}</b>.</p>
          <button type="button" className="email-link" disabled={busy} onClick={changeEmail}>{changeLabel}</button>
        </>}
      </div>
      <label id={field} className="email-sr" htmlFor={field + "-input"}>Код из письма</label>
      <div className="email-digits">
        <div className="email-cells" aria-hidden="true">
          {Array.from({ length: size }, (_, i) => <span key={i} style={{ "--i": i } as CSSProperties}
            data-current={hasFocus && selection[0] === selection[1] && Math.min(selection[0], size - 1) === i}
            data-selected={hasFocus && i >= selection[0] && i < selection[1]}>{code[i]}</span>)}
        </div>
        {!isVerified && <input ref={input} id={field + "-input"} type="text" inputMode="numeric" autoComplete="one-time-code"
          autoCapitalize="off" spellCheck={false} aria-invalid={invalid} aria-describedby={message}
          value={code} readOnly={busy}
          onFocus={() => setHasFocus(true)} onBlur={() => setHasFocus(false)}
          onSelect={event => setSelection([event.currentTarget.selectionStart ?? 0, event.currentTarget.selectionEnd ?? 0])}
          onClick={event => {
            if (event.detail !== 1 || busy) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const at = Math.max(0, Math.min(code.length, Math.round((event.clientX - rect.left) / rect.width * size)));
            event.currentTarget.setSelectionRange(at, at);
            setSelection([at, at]);
          }}
          onChange={event => update(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)}
          onPaste={event => {
            const pasted = onlyDigits(event.clipboardData.getData("text"));
            if (busy || pasted.length < size) return;
            event.preventDefault();
            update(pasted, size);
          }} />}
        {isVerified && <div className="email-medal" aria-hidden="true"><i /></div>}
      </div>
      <p className="email-message" id={message} role={invalid || note ? "alert" : undefined}>
        {note || (result === "incorrect" ? "Неверный код" : result === "expired" ? "Срок кода истёк" : "")}
      </p>
      {isVerified ? <button className="email-action" type="button" onClick={complete}>{doneText}</button> : <>
        <button className="email-action" type="submit" disabled={busy || code.length !== size || result === "expired"}>
          {busy ? "Подожди…" : actionText}
        </button>
        <button className="email-link email-resend" type="button" disabled={busy} onClick={sendAgain}>Отправить новый код</button>
      </>}
    </form>
  </section>;
}
