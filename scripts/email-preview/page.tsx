import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { EmailCode, type CodeResult, type EmailChallenge } from "../../web/src/EmailCode";
import { XEmblem } from "../../web/src/ui";
import "./preview.css";

type TestChallenge = EmailChallenge & { testCode: string };
async function testReply<T>(method: "start" | "confirm", payload: object): Promise<T> {
  const response = await fetch("../api/email-preview/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("Сбой тестового сервера");
  return response.json();
}

function Preview() {
  const [challenge, setChallenge] = useState<TestChallenge>();
  const [email, setEmail] = useState("demo@xorus.example");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"entry" | "incorrect" | "verified">("entry");
  const [example, setExample] = useState<{ code: string; result: CodeResult }>();
  const [serial, setSerial] = useState(0);

  function requestCode(address: string) {
    return testReply<TestChallenge>("start", { email: address, previous: challenge?.id });
  }

  function showChallenge(next: TestChallenge, state: typeof mode, sample?: { code: string; result: CodeResult }) {
    setChallenge(next);
    setMode(state);
    setExample(sample);
    setSerial(n => n + 1);
    setEditing(false);
  }

  async function send(address: string) {
    showChallenge(await requestCode(address), "entry");
  }

  async function show(state: typeof mode) {
    setLoading(true);
    setError("");
    try {
      const current = await requestCode(challenge?.email ?? email);
      if (state === "entry") {
        showChallenge(current, state);
      } else {
        const sample = state === "verified" ? current.testCode :
          String((Number(current.testCode) + 1) % 1000000).padStart(6, "0");
        const result = await testReply<CodeResult>("confirm", { id: current.id, code: sample });
        showChallenge(current, state, { code: sample, result });
      }
    } catch { setError("Тестовый сервер недоступен. Попробуйте ещё раз."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const state = new URLSearchParams(location.search).get("state");
    void show(state === "incorrect" || state === "verified" ? state : "entry");
  }, []);

  async function changeAddress(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try { await send(email.trim()); }
    catch { setError("Не удалось запросить код для этого адреса."); }
    finally { setLoading(false); }
  }

  return <>
    <header className="mail-preview-header"><a className="wm" href="../#/" aria-label="XORUS"><XEmblem h={17} />ORUS</a><a href="../#/">В ленту</a></header>
    <main className="mail-preview">
      <aside className="mail-preview-aside">
        <p className="mail-kicker">Тестовый режим</p>
        <h2>Подтверждение почты</h2>
        <p>Письма не отправляются. Используйте адрес-пример и код из тестового письма ниже.</p>
        {challenge && <div className="mail-fixture"><span>Тестовое письмо</span><b>{challenge.testCode}</b></div>}
        <div className="mail-demo-tabs" role="group" aria-label="Состояния экрана">
          {([["entry", "Ввод"], ["incorrect", "Неверный код"], ["verified", "Успех"]] as const).map(([v, label]) =>
            <button key={v} type="button" aria-pressed={mode === v} disabled={loading} onClick={() => void show(v)}>{label}</button>)}
        </div>
        {error && challenge && !editing && <p role="alert">{error}</p>}
      </aside>

      {editing || !challenge ? <section className="email-card email-edit">
        <form onSubmit={changeAddress}>
          <h1>{editing ? "Изменить адрес" : "Введите код из письма"}</h1>
          <p>Укажите адрес для тестового письма.</p>
          <label htmlFor="preview-email">Почта</label>
          <input type="email" autoComplete="email" id="preview-email" required value={email} onChange={event => setEmail(event.currentTarget.value)} />
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="email-action" disabled={loading}>Получить код</button>
          {editing && <button className="email-link" type="button" onClick={() => setEditing(false)}>Отмена</button>}
        </form>
      </section> : <EmailCode key={serial} challenge={challenge}
        initialResult={example?.result}
        initialCode={example?.code}
        verify={(id, code) => testReply<CodeResult>("confirm", { id, code })}
        resend={() => send(challenge.email).then(() => {})}
        changeEmail={() => { setEmail(challenge.email); setEditing(true); }}
        complete={() => { window.location.href = "../#/"; }} />}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<Preview />);
