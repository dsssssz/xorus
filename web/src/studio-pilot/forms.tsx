import { confirmations } from "../../../studio/contract";
import React, { useState } from "react";
import {
  actions,
  bounds,
  calculate,
  checks,
  entries,
  extras,
  labels,
  milestones,
  money,
  notes,
  palettes,
  plans,
  previewTitles,
  questions,
  type Job,
  type Action,
  type Quote,
} from "../../../studio/contract";
import { formats } from "../../../shared/studio";
import { Icon } from "../ui";

export type Send = (action: Action, data?: object) => void;
type Props = { job: Job; send: Send };
function Button({ action }: { action: Action }) {
  return (
    <button className="btn black">
      {actions[action]}
      <Icon n="arrow" s={18} />
    </button>
  );
}
function choice(
  label: string,
  name: string,
  options: string[],
  initial?: string,
) {
  return (
    <label key={name}>
      {label}
      <select name={name} defaultValue={initial}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
const kopecks = (value: string) => {
  return Math.round(Number(value) * 100);
};
// Optional, local-only handoff. Never include pasted text or missing answers in a request.
function DraftImport() {
  const [message, setMessage] = useState("");
  const input = React.useRef<HTMLTextAreaElement>(null);
  function apply() {
    const source = input.current!;
    try {
      const draft: unknown = JSON.parse(source.value);
      if (
        !draft ||
        typeof draft !== "object" ||
        Array.isArray(draft) ||
        !Object.keys(draft).length
      )
        throw Error();
      const rows = Object.entries(draft);
      for (const [key, value] of rows) {
        if (
          Object.hasOwn(questions, key) &&
          questions[key as keyof typeof questions].slice(1).includes(value)
        )
          continue;
        if (Object.hasOwn(bounds, key)) {
          const [min, max] = bounds[key as keyof typeof bounds];
          if (Number.isSafeInteger(value) && value >= min && value <= max)
            continue;
        }
        throw Error();
      }
      for (const [key, value] of rows) {
        const field = source.form!.elements.namedItem(key) as
          HTMLInputElement | HTMLSelectElement;
        field.value = String(value);
      }
      setMessage(
        "Заполнено полей — " +
          rows.length +
          ". Сверьте все ответы перед утверждением.",
      );
    } catch {
      setMessage(
        "Не удалось применить JSON. Допустимы только поля и варианты из брифа без бюджета и контактов.",
      );
    }
    source.value = "";
  }
  return (
    <details>
      <summary>Черновик из Codex</summary>
      <p>
        Необязательно. Вставьте JSON только с учебными ответами. Применённые
        поля заменят текущие. Остальные останутся как есть.
      </p>
      <label>
        Обезличенный JSON
        <textarea
          rows={3}
          ref={input}
          autoComplete="off"
          maxLength={4096}
          spellCheck={false}
          placeholder={'{"pages": 3, "items": 12}'}
        />
      </label>
      <button type="button" className="btn line" onClick={apply}>
        Заполнить поля
      </button>
      <p role="status">{message}</p>
    </details>
  );
}
export function BriefForm({ job: j, send }: Props) {
  const defaults = {
    pages: 5,
    items: 12,
    days: 14,
    rounds: 2,
    warranty: 7,
    blocks: 10,
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(
          new FormData(e.currentTarget),
        ) as Record<string, string>;
        send("brief", {
          ...data,
          ...Object.fromEntries(
            entries(bounds).map(([k]) => [k, Number(data[k])]),
          ),
          budget: kopecks(data.budget),
        });
      }}
    >
      <h2>Бриф по задаче</h2>
      <p>
        {j.sector} · Выберите подтверждённые ответы. Контакты и доступы не
        нужны.
      </p>
      <DraftImport />
      <div className="fields">
        {entries(questions).map(([k, [label, ...list]]) =>
          choice(
            label,
            k,
            list,
            j.brief?.[k] ??
              (["need", "form"].includes(k) ? list[j.id - 1] : undefined),
          ),
        )}
        {entries(bounds).map(([k, [min, max]]) => (
          <label key={k}>
            {labels[k]}
            <input
              name={k}
              type="number"
              min={min}
              max={max}
              required
              defaultValue={j.brief?.[k] ?? defaults[k]}
            />
          </label>
        ))}
        <label>
          Бюджет клиента, ₽
          <input
            name="budget"
            type="number"
            step=".01"
            min="1"
            required
            defaultValue={(j.budget ?? 3000000) / 100}
          />
        </label>
      </div>
      <Button action="brief" />
    </form>
  );
}

export function Economics({ q }: { q: Quote }) {
  const { total, direct, gross, limit } = calculate(q);
  return (
    <section className="cost" aria-live="polite">
      <small>Цена клиенту</small>
      <strong>{money(total)}</strong>
      <div className="bar" aria-hidden="true">
        <i
          style={{
            width: Math.min(100, total ? (direct / total) * 100 : 100) + "%",
          }}
        />
      </div>
      <div>
        Все прямые затраты <b>{money(direct)}</b>
      </div>
      <div>
        Предел при цели 30% <b>{money(limit)}</b>
      </div>
      <div>
        Валовая маржа{" "}
        <b>
          {money(gross)} · {total ? ((100 * gross) / total).toFixed(1) : "—"}%
        </b>
      </div>
      {direct > limit && (
        <p className="warn">Выше ориентира на {money(direct - limit)}</p>
      )}
      <small>До налогов и привлечения клиента</small>
    </section>
  );
}
export function Pricing({ job, send }: Props) {
  const [q, set] = useState<Quote>(job.defaults!);
  function amount(
    label: string,
    v: number,
    change: (v: number) => void,
    min = 0,
  ) {
    return (
      <label key={label}>
        {label}, ₽
        <input
          type="number"
          min={min / 100}
          max="100000000"
          step=".01"
          required
          defaultValue={v / 100}
          onChange={(e) => change(kopecks(e.target.value))}
        />
      </label>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send("estimate", q);
      }}
    >
      <h2>Расчёт проекта</h2>
      <div className="fields">
        <label>
          Пакет
          <select
            value={q.plan}
            onChange={(e) => {
              const plan = e.target.value as Quote["plan"];
              set({ ...q, plan, base: plans[plan].base });
            }}
          >
            {entries(plans).map(([k, v]) => (
              <option value={k} key={k}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <div key={q.plan}>
          {amount(
            "База",
            q.base,
            (base) => set({ ...q, base }),
            Math.max(100, plans[q.plan].base),
          )}
        </div>
      </div>
      <p>
        {plans[q.plan].scope} · Бюджет {money(job.budget!)}
      </p>
      <details>
        <summary>Дополнительные работы</summary>
        <div className="fields">
          {entries(extras).map(([k, label]) =>
            amount(label, q.add[k], (v) =>
              set({ ...q, add: { ...q.add, [k]: v } }),
            ),
          )}
        </div>
      </details>
      <label className="tick">
        <input
          type="checkbox"
          checked={q.checked}
          onChange={(e) => set({ ...q, checked: e.target.checked })}
        />
        Сервис и лицензии проверены
      </label>
      <h3>Прямые затраты</h3>
      <div className="fields">
        {amount("Исполнитель", q.fee, (fee) => set({ ...q, fee }), 1)}
        {amount("Проверка качества", q.qa, (qa) => set({ ...q, qa }))}
        {amount("Резерв", q.reserve, (reserve) => set({ ...q, reserve }))}
      </div>
      <h3>График этапов</h3>
      <div className="fields">
        {milestones.map((name, i) => (
          <label key={name}>
            {name}, %
            <input
              type="number"
              min="1"
              max="98"
              required
              value={q.split[i] || ""}
              onChange={(e) =>
                set({
                  ...q,
                  split: q.split.map((v, n) =>
                    n === i ? Number(e.target.value) : v,
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
      <Economics q={q} />
      <Button action="estimate" />
    </form>
  );
}

export function ActionForm({
  job: j,
  send,
  action: a,
}: { action: Action } & Props) {
  const [chosen, set] = useState(j.talent?.[0]?.id);
  const [note, setNote] = useState("");
  const talent = j.talent?.find((t) => t.id === chosen);
  if (a === "brief") return <BriefForm job={j} send={send} />;
  if (a === "estimate") return <Pricing job={j} send={send} />;
  if (a === "assign")
    return talent ? (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(a, { maker: chosen });
        }}
      >
        <h2>Закрытый список</h2>
        <label>
          Проверенные исполнители · 18+
          <select value={chosen} onChange={(e) => set(Number(e.target.value))}>
            {j.talent!.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          {talent.about} · Портфолио «{talent.portfolio}»
        </p>
        <p>
          Вознаграждение {money(j.quote!.fee)}. Работа начнётся только после
          согласия.
        </p>
        <Button action={a} />
      </form>
    ) : (
      <p>Нет доступных исполнителей</p>
    );
  if (a === "submit")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(a, Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <h2>Демо · версия {j.versions.length + 1}</h2>
        <p>Снимок Preview Studio для ревью. Только макет, без публикации.</p>
        <div className="fields">
          {choice(
            "Заголовок",
            "title",
            previewTitles,
            j.versions.at(-1)?.doc.title,
          )}
          <label>
            Цвет
            <select name="accent" defaultValue={j.versions.at(-1)?.doc.accent}>
              {palettes.map((v, i) => (
                <option key={v} value={v}>
                  {["Хвоя", "Вишня", "Кобальт", "Графит"][i]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Композиция
            <select name="layout" defaultValue={j.versions.at(-1)?.doc.format}>
              {(["catalog", "editorial", "services"] as const).map((f) => (
                <option key={f} value={f}>
                  {formats[f]}
                </option>
              ))}
            </select>
          </label>
          {choice(
            "Комментарий",
            "note",
            notes.submit,
            j.versions.length ? notes.submit[1] : undefined,
          )}
        </div>
        <Button action={a} />
      </form>
    );
  if (a === "deliver")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(a, { checks: checks.map(() => true) });
        }}
      >
        <h2>Проверка комплекта</h2>
        {checks.map((c) => (
          <label className="tick" key={c}>
            <input required type="checkbox" />
            {c}
          </label>
        ))}
        <Button action={a} />
      </form>
    );
  if (Object.hasOwn(notes, a)) {
    if (a === "change" && j.rounds >= j.brief!.rounds)
      return <p>Правки исчерпаны. Дефекты принимаются отдельно.</p>;
    return (
      <details>
        <summary>{actions[a]}</summary>
        <label>
          Комментарий
          <select value={note} onChange={(e) => setNote(e.target.value)}>
            <option value="">Выберите причину</option>
            {notes[a as keyof typeof notes].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <button
          className="btn line"
          disabled={!note}
          onClick={() => send(a, { note })}
        >
          {actions[a]}
        </button>
      </details>
    );
  }
  if (a === "close" && j.end! > Date.now())
    return <p>Закрытие доступно после окончания гарантии.</p>;
  const confirm = confirmations[a];
  if (confirm)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(a, { confirmed: true });
        }}
      >
        <label className="tick">
          <input type="checkbox" required />
          {confirm}
        </label>
        <Button action={a} />
      </form>
    );
  return (
    <button
      className={
        "btn " + (["skip", "edit", "decline"].includes(a) ? "line" : "black")
      }
      onClick={() => send(a)}
    >
      {actions[a]}
    </button>
  );
}
