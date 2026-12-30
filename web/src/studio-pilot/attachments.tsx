import React, { useState } from "react";
import { fileLimit, type Job, type Role } from "../../../studio/contract";
export type Transfer = (
  route: string,
  upload?: File,
  hours?: number,
) => Promise<boolean>;
export function Attachments({
  job,
  role,
  transfer,
}: {
  job: Job;
  role: Role;
  transfer: Transfer;
}) {
  const [hours, setHours] = useState(24);
  const [error, setError] = useState("");
  const accepted = ["accepted", "delivered", "warranty"].includes(job.stage);
  const upload =
    (role === "maker" && ["work", "fix"].includes(job.stage)) ||
    (role === "manager" && accepted);
  const files = job.files ?? [];
  if (!upload && !files.length) return null;
  return (
    <section className="attachments">
      <h2>Файлы проекта</h2>
      {upload && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const file = new FormData(e.currentTarget).get("attachment");
            if (
              !(file instanceof File) ||
              !file.size ||
              file.size > fileLimit ||
              !["text/plain", "image/jpeg", "image/png"].includes(file.type)
            ) {
              setError("Выберите непустой TXT, JPEG или PNG до 2 МиБ");
              return;
            }
            setError("");
            transfer("", file);
          }}
        >
          <p>
            Только учебные материалы без контактов, ссылок с ключами и паролей.
            Клиент получит файл после проверки менеджером.
          </p>
          <label>
            TXT, JPEG или PNG до 2 МиБ
            <input
              type="file"
              name="attachment"
              required
              accept="text/plain,image/jpeg,image/png"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="btn line">Загрузить файл</button>
        </form>
      )}
      {role === "manager" && accepted && files.length > 0 && (
        <label>
          Доступ клиента, часов
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          >
            {[1, 24, 72, 168].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {files.map((f) => {
        const active = f.expires > Date.now() && !f.revoked;
        return (
          <div className="entry" key={f.id}>
            <b>
              Файл №{f.id} · v{f.version}
            </b>
            <p>
              {f.mime === "text/plain"
                ? "TXT"
                : f.mime.split("/")[1].toUpperCase()}{" "}
              · {Math.ceil(f.bytes / 1024)} КиБ
            </p>
            {role !== "maker" && (
              <p>
                {f.revoked
                  ? "Доступ клиента отозван"
                  : active
                    ? "Доступ до " + new Date(f.expires).toLocaleString("ru-RU")
                    : f.expires
                      ? "Срок доступа истёк"
                      : "Не передан клиенту"}
              </p>
            )}
            <div className="buttons">
              <button className="btn line" onClick={() => transfer("/" + f.id)}>
                Скачать файл №{f.id}
              </button>
              {role === "manager" && !!active && (
                <button
                  className="btn line"
                  onClick={() => transfer("/" + f.id + "/revoke")}
                >
                  Отозвать доступ
                </button>
              )}
            </div>
            {role === "manager" &&
              accepted &&
              !f.revoked &&
              f.version === job.versions.length && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    transfer("/" + f.id + "/release", undefined, hours);
                  }}
                >
                  <label className="tick">
                    <input type="checkbox" required />
                    Проверил файл №{f.id}, права и отсутствие секретов
                  </label>
                  <button className="btn black">
                    {active ? "Обновить срок" : "Открыть клиенту"}
                  </button>
                </form>
              )}
          </div>
        );
      })}
    </section>
  );
}
