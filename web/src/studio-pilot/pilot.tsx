import { Repository } from "./repository";
import { Attachments, type Transfer } from "./attachments";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Icon, PlatinumX, Wordmark, dateTime } from "../ui";
import { clientPage } from "../../../shared/studio-render";
import {
  actions,
  checks,
  documentText,
  flow,
  milestones,
  money,
  roles,
  stages,
  type Job,
  type Role,
  type View,
} from "../../../studio/contract";
import { ActionForm, Economics, type Send } from "./forms";
import "../app.css";
import "../titanium.css";
import "./pilot.css";

function download(j: Job, price: boolean) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([documentText(j, price)], { type: "text/plain;charset=utf-8" }),
  );
  link.download = "XORUS-" + j.id + (price ? "-offer" : "-brief") + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function Versions({
  job: j,
  index,
  set,
}: {
  job: Job;
  index: number;
  set: (v: number) => void;
}) {
  const version = j.versions[index];
  if (!version) return null;
  return (
    <section className="versions">
      <h2>Preview Studio</h2>
      <label>
        Снимок макета
        <select value={index} onChange={(e) => set(Number(e.target.value))}>
          {j.versions.map((v, i) => (
            <option key={v.n} value={i}>
              Версия {v.n} · {v.doc.title}
            </option>
          ))}
        </select>
      </label>
      <iframe
        title={"Версия " + version.n}
        sandbox=""
        srcDoc={clientPage(version.doc, "")}
      />
      {index !== j.versions.length - 1 && (
        <p>Архив. Для продолжения выберите последнюю версию.</p>
      )}
    </section>
  );
}

function Details({
  job: j,
  send,
  role,
  transfer,
}: {
  job: Job;
  send: Send;
  role: Role;
  transfer: Transfer;
}) {
  const [index, set] = useState(j.versions.length - 1);
  const pendingSource =
    ["accepted", "delivered"].includes(j.stage) && !j.repository?.accepted;
  const available = (flow[j.stage][role] ?? []).filter(
    (a) =>
      !(pendingSource && (a === "deliver" || a === "receipt")) &&
      !(a === "defect" && j.stage === "warranty" && j.end! <= Date.now()),
  );
  const waiting =
    pendingSource && j.repository
      ? roles.client
      : Object.keys(flow[j.stage])
          .map((k) => roles[k as Role])
          .join(", ");
  const progress = Math.round(
    (Object.keys(stages).indexOf(j.stage) * 100) /
      (Object.keys(stages).length - 2),
  );
  return (
    <div className="project">
      <div className="ribbon">
        <div className="metal">
          <PlatinumX h={114} />
        </div>
        <small>
          № {String(j.id).padStart(3, "0")} · {j.sector}
        </small>
        <h1>{j.title}</h1>
        <div className="status">
          <i />
          {stages[j.stage]}
        </div>
        <div className="scale" aria-hidden="true">
          <div style={{ width: Math.min(100, progress + 5) + "%" }} />
        </div>
      </div>
      {j.company && (
        <section>
          <div className="eyebrow">
            <Icon n="radar" s={18} /> Радар · {j.company.city}
          </div>
          <h2>{j.company.problem}</h2>
          <details>
            <summary>Контакт клиента · только менеджеру</summary>
            <p>{j.company.contact}</p>
          </details>
          {j.stage === "lead" && (
            <p>
              Уточните, нужен ли новый сервис. Если достаточно изменить текущий
              процесс, завершите заявку без заказа.
            </p>
          )}
        </section>
      )}
      {j.brief && j.stage !== "qualified" && (
        <section>
          <h2>
            {j.offer ? "Коммерческое предложение" : "Согласованный объём"}
          </h2>
          {j.offer && (
            <strong className="amount">{money(j.offer.total)}</strong>
          )}
          {j.fee != null && (
            <strong className="amount">{money(j.fee)} за работу</strong>
          )}
          <p>
            {j.brief.result} · {j.brief.days} дн. · Правки {j.rounds} из{" "}
            {j.brief.rounds}
          </p>
          {j.due && (
            <p>Срок сдачи до {new Date(j.due).toLocaleDateString("ru-RU")}</p>
          )}
          {j.maker && (
            <p>
              Исполнитель ·{" "}
              {j.talent?.find((t) => t.id === j.maker)?.name ?? "Недоступен"}
            </p>
          )}
          <details
            open={[
              "proposal",
              "assigned",
              "estimate",
              "review",
              "acceptance",
            ].includes(j.stage)}
          >
            <summary>Условия и критерии</summary>
            <pre>{documentText(j, !!j.offer)}</pre>
          </details>
          <div className="buttons">
            <button className="btn line" onClick={() => download(j, false)}>
              Скачать бриф
            </button>
            {j.offer && (
              <button className="btn line" onClick={() => download(j, true)}>
                Скачать КП
              </button>
            )}
          </div>
          {j.quote && (
            <details open={j.stage === "estimate"}>
              <summary>Внутренний расчёт</summary>
              <p>
                Исполнитель {money(j.quote.fee)} · QA {money(j.quote.qa)} ·
                Резерв {money(j.quote.reserve)}
              </p>
              <Economics q={j.quote} />
            </details>
          )}
        </section>
      )}
      {j.versions.length > 0 && <Versions job={j} index={index} set={set} />}
      <Attachments job={j} role={role} transfer={transfer} />
      {index === j.versions.length - 1 && (
        <Repository job={j} role={role} send={send} transfer={transfer} />
      )}
      {j.handoff && (
        <section>
          <h2>Комплект передан</h2>
          {checks.map((c) => (
            <p key={c}>✓ {c}</p>
          ))}
          {j.end && (
            <p>Гарантия до {new Date(j.end).toLocaleString("ru-RU")}</p>
          )}
        </section>
      )}
      {!(
        pendingSource &&
        ((role === "client" && j.repository) ||
          (role === "manager" && !j.repository))
      ) && (
        <section className="steps">
          <div className="eyebrow">
            {available.length
              ? "Следующий шаг"
              : waiting
                ? "Ожидание · " + waiting
                : "Завершено"}
          </div>
          {j.events.at(-1)?.note && (
            <p>Комментарий · {j.events.at(-1)?.note}</p>
          )}
          {!available.length && waiting && (
            <p>Обновите проект после ответа участника.</p>
          )}
          {index === j.versions.length - 1 &&
            available.map((a) => (
              <ActionForm key={a} action={a} job={j} send={send} />
            ))}
        </section>
      )}
      {j.paid && (
        <section>
          <h2>Внешние расчёты</h2>
          <p>
            Учебный договор проверен вручную. Ручные отметки по образцу. Деньги
            не переводятся.
          </p>
          {milestones.map((name, i) => (
            <div className="pay" key={name}>
              <span>
                {name} · {j.offer!.split[i]}%<br />
                <b>{money(j.offer!.parts[i])}</b>
              </span>
              <button
                className="btn line"
                disabled={j.stage === "closed"}
                aria-label={
                  name + " · " + (j.paid![i] ? "Снять отметку" : "Отметить")
                }
                onClick={() =>
                  send(j.paid![i] ? "undo" : "payment", { index: i })
                }
              >
                {j.paid![i] ? "✓ Учтено" : "Отметить"}
              </button>
            </div>
          ))}
        </section>
      )}
      {j.events.length > 0 && (
        <section>
          <h2>История</h2>
          {j.events
            .slice()
            .reverse()
            .map((e, i) => (
              <div key={i} className="entry">
                <small>
                  {dateTime(e.at)} · {roles[e.role]}{" "}
                  {e.version ? "· v" + e.version : ""}
                </small>
                <div>
                  {actions[e.action]}
                  {e.note && " · " + e.note}
                </div>
              </div>
            ))}
        </section>
      )}
    </div>
  );
}

const sessionKey = "xorus-studio-tab";
async function request(path: string, body?: string) {
  const res = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (sessionStorage.getItem(sessionKey) ?? ""),
    },
    method: body ? "POST" : "GET",
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403)
      sessionStorage.removeItem(sessionKey);
    throw Error(data.error || "Не удалось получить данные");
  }
  return data;
}
function App() {
  const [view, setView] = useState<View>();
  const [selected, select] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const attempt = useRef({ key: "", fingerprint: "" });
  const j = view?.jobs.find((x) => x.id === selected) ?? view?.jobs[0];
  async function run(credentials?: object, body?: object) {
    setBusy(true);
    setError("");
    try {
      if (credentials) {
        sessionStorage.removeItem(sessionKey);
        const { token } = await request(
          "/api/studio/login",
          JSON.stringify(credentials),
        );
        sessionStorage.setItem(sessionKey, token);
      }
      const reply = await request(
        "/api/studio" + (body ? "/" + j!.id : ""),
        body ? JSON.stringify(body) : undefined,
      );
      setView(reply);
      if (body) window.scrollTo(0, 0);
    } catch (e) {
      if (!body || !sessionStorage.getItem(sessionKey)) setView(undefined);
      setError(e instanceof Error ? e.message : "Нет связи со стендом");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (sessionStorage.getItem(sessionKey)) void run();
    else setBusy(false);
  }, []);
  const pendingFile = useRef<
    | {
        upload?: File;
        route: string;
        key: string;
        rev: number;
        job: number;
        hours?: number;
      }
    | undefined
  >(undefined);
  const transfer: Transfer = async (route, upload, hours) => {
    if (!j || busy) return false;
    const source = route === "/source" ? j.repository : undefined;
    const endpoint = source ? "/source/" + source.digest : "/files" + route;
    const download = !!source || /^\/\d+$/.test(route);
    setBusy(true);
    setError("");
    try {
      const old = pendingFile.current;
      if (
        !old ||
        old.route !== route ||
        old.rev !== j.rev ||
        old.job !== j.id ||
        old.hours !== hours ||
        old.upload !== upload
      )
        pendingFile.current = {
          route,
          job: j.id,
          rev: j.rev,
          key: crypto.randomUUID(),
          upload,
          hours,
        };
      const res = await fetch("/api/studio/" + j.id + endpoint, {
        method: download ? "GET" : "POST",
        body: upload,
        signal: AbortSignal.timeout(30000),
        headers: {
          Authorization: "Bearer " + (sessionStorage.getItem(sessionKey) ?? ""),
          "X-Revision": String(j.rev),
          "Idempotency-Key": pendingFile.current!.key,
          "X-Hours": String(hours ?? 0),
        },
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          sessionStorage.removeItem(sessionKey);
          setView(undefined);
        }
        const detail = await res.json().catch(() => null);
        throw Error(detail?.error ?? "Ошибка передачи файла");
      }
      if (download) {
        const link = document.createElement("a");
        link.download =
          res.headers
            .get("Content-Disposition")
            ?.match(/filename="([\w.-]+)"/)?.[1] ?? "XORUS";
        const blob = await res.blob();
        if (source) {
          const bytes = await crypto.subtle.digest(
            "SHA-256",
            await blob.arrayBuffer(),
          );
          const hash = Array.from(new Uint8Array(bytes), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join("");
          if (hash !== source.digest)
            throw Error("Контрольная сумма не совпадает");
        }
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      } else setView(await res.json());
      pendingFile.current = undefined;
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось передать файл");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send: Send = (action, data = {}) => {
    if (!j || busy) return;
    const fingerprint = JSON.stringify([j.id, j.rev, action, data]);
    if (attempt.current.fingerprint !== fingerprint)
      attempt.current = { key: crypto.randomUUID(), fingerprint };
    void run(undefined, { action, data, rev: j.rev, key: attempt.current.key });
  };
  return (
    <div className="pilot">
      <header>
        <div>
          <Wordmark
            size={22}
            onClick={() => {
              window.scrollTo(0, 0);
            }}
          />
          <b>Studio</b>
        </div>
        <div>
          {view && <span>{roles[view.role]}</span>}
          {view && (
            <>
              <button
                className="iconbtn"
                aria-label="Обновить"
                disabled={busy}
                onClick={() => run()}
              >
                <Icon n="rotate" s={19} />
              </button>
              <button
                className="exit"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await request("/api/studio/logout", "{}");
                    setError("");
                  } catch {
                    setError(
                      "Сессия удалена из вкладки. Выход на сервере не подтверждён.",
                    );
                  } finally {
                    sessionStorage.removeItem(sessionKey);
                    setView(undefined);
                    setBusy(false);
                  }
                }}
              >
                Выйти
              </button>
            </>
          )}
        </div>
      </header>
      <div className="notice">Закрытый тест · Только вымышленные данные</div>
      {busy && (
        <div className="floating" role="status">
          Загрузка…
        </div>
      )}
      {error && (
        <div className="floating error" role="alert">
          {error}
          <button onClick={() => (view ? run() : setError(""))}>
            {view ? "Обновить" : "Закрыть"}
          </button>
        </div>
      )}
      {!view && !busy && (
        <section className="signin">
          <h1>Вход в студию</h1>
          <p>Используйте только аккаунт закрытого стенда.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label>
              Логин
              <input
                name="login"
                autoComplete="username"
                autoCapitalize="none"
                required
                maxLength={64}
              />
            </label>
            <label>
              Пароль
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </label>
            <label>
              Код 2FA для менеджера и администратора
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </label>
            <button className="btn black">Войти</button>
          </form>
        </section>
      )}
      {view && !j && (
        <section>
          <h1>Пока нет проектов</h1>
          <p>Когда менеджер передаст вам проект, нажмите «Обновить».</p>
        </section>
      )}
      {view && j && (
        <main aria-busy={busy}>
          <nav aria-label="Проекты">
            <h2>{view.role === "manager" ? "База Радара" : "Проекты"}</h2>
            {view.jobs.map((x) => (
              <button
                key={x.id}
                aria-current={x.id === j.id}
                onClick={() => {
                  select(x.id);
                  setError("");
                }}
              >
                <b>{x.title}</b>
                <small>{stages[x.stage]}</small>
              </button>
            ))}
          </nav>
          <fieldset disabled={busy}>
            <Details
              key={j.id + "-" + j.rev}
              job={j}
              send={send}
              transfer={transfer}
              role={view.role}
            />
          </fieldset>
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
