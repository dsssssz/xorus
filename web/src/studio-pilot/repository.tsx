import React, { useState } from "react";
import { actions, type Job, type Role } from "../../../studio/contract";
import type { Send } from "./forms";
import type { Transfer } from "./attachments";

export function Repository({
  job,
  role,
  transfer,
  send,
}: {
  job: Job;
  role: Role;
  transfer: Transfer;
  send: Send;
}) {
  const [verified, setVerified] = useState(false);
  const repo = job.repository;
  const client = role === "client";
  if (!client && role !== "manager") return null;
  if (!repo && !["accepted", "delivered"].includes(job.stage)) return null;
  const version = job.versions.at(-1)?.n;
  return (
    <section className="repository">
      <div className="eyebrow">
        Приватный проект №{job.id} · v{version}
      </div>
      <h2>Исходники сайта</h2>
      <p>
        Учебная передача владения без внешнего Git. Внутри один статический
        макет без рабочих форм.
      </p>
      {job.company && <p>Получатель · {job.company.recipient}</p>}
      {!repo ? (
        client ? (
          <p>После приглашения менеджера обновите проект.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send("offerSource", { confirmed: true });
            }}
          >
            <label className="tick">
              <input type="checkbox" required />
              Сверил версию, права и получателя по этому заказу
            </label>
            <button className="btn black">{actions.offerSource}</button>
          </form>
        )
      ) : (
        <>
          <p>
            SHA-256 <code>{repo.digest}</code>
          </p>
          {repo.accepted ? (
            <strong>
              Владелец · клиент с{" "}
              {new Date(repo.accepted).toLocaleString("ru-RU")}
            </strong>
          ) : (
            <p>
              Приглашение до {new Date(repo.expires).toLocaleString("ru-RU")}
            </p>
          )}
          {client && (
            <div className="buttons">
              <button
                className="btn line"
                onClick={async () => setVerified(await transfer("/source"))}
              >
                Скачать index.html
              </button>
            </div>
          )}
          {client && verified && <p role="status">Контрольная сумма совпала</p>}
          {!repo.accepted &&
            (client ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (verified)
                    send("claimSource", {
                      confirmed: true,
                      digest: repo.digest,
                    });
                }}
              >
                <label className="tick">
                  <input type="checkbox" required disabled={!verified} />
                  Скачал и проверил макет. Принимаю владение этой версией.
                </label>
                <button className="btn black" disabled={!verified}>
                  {actions.claimSource}
                </button>
              </form>
            ) : (
              <button
                className="btn line"
                onClick={() =>
                  send("revokeSource", { confirmed: true, digest: repo.digest })
                }
              >
                {actions.revokeSource}
              </button>
            ))}
        </>
      )}
    </section>
  );
}
