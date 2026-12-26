import React, { useState } from "react";
import { call } from "./api";
import { Icon, plural, rub, toast } from "./ui";
const errText = (x: any) => (x && typeof x.message === "string" ? x.message : "Не удалось выполнить запрос");

export type AiSearchResult = {
  mode: string;
  filters: { category: string | null; minBudget?: number | null; maxBudget: number | null; maxDays: number | null; query: string };
  items: { id: number; title: string; cat: string; price: number; days: number }[];
  total: number;
};

export function AiSearchResultsPanel({res, onApply, onReset}: {
  res: AiSearchResult;
  onApply: (filters: AiSearchResult["filters"]) => void;
  onReset: () => void;
}) {
  const f = res.filters;
  return <section className="ai-bar" aria-label="Результаты ИИ-поиска">
    <div className="ai-chips">
      <span className="ai-chip">{res.mode === "ai" ? "✦ ИИ" : "Умный фильтр XORUS"}</span>
      {f?.category && <span className="ai-chip">{f.category}</span>}
      {f?.minBudget != null && <span className="ai-chip">От {rub(f.minBudget)}</span>}
      {f?.maxBudget != null && <span className="ai-chip">До {rub(f.maxBudget)}</span>}
      {f?.maxDays != null && <span className="ai-chip">До {f.maxDays} {plural(f.maxDays,"дня","дней","дней")}</span>}
      <span role="status">Найдено {res.total ?? res.items.length}</span>
      {f && <button type="button" className="btn black sm" onClick={()=>onApply(f)}>Применить к ленте</button>}
      <button type="button" className="ai-reset" onClick={onReset}>Сбросить ИИ <Icon n="x" s={14}/></button>
    </div>
    {res.items.length ? <div className="ai-results-list">
      {res.items.slice(0,4).map(t=>
        <a key={t.id} className="ai-result-item" href={"#/task/"+t.id}>
          <div><b>{t.title}</b><div className="mut">{t.cat} · {t.days} {plural(t.days,"день","дня","дней")}</div></div>
          <strong className="num">{rub(t.price)}</strong>
        </a>
      )}
    </div> : <p className="mut">Задач пока нет. Попробуй изменить запрос.</p>}
  </section>;
}

/* ---------- Scenario 2: Client Task Draft Assistant (POST /api/ai/task-draft) ---------- */
export function AiTaskDraftHelper(p: {
  onApplyDraft: (draft: { title: string; cat: string; desc: string; price: string; days: string; deliveryFormat: string }) => void;
}) {
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [kupolRes, setKupolRes] = useState<any>(null);
  const [checkingKupol, setCheckingKupol] = useState(false);

  const generate = async () => {
    if (idea.trim().length < 4 || busy) return;
    setBusy(true);
    setKupolRes(null);
    try {
      const r: any = await call("/ai/task-draft", { idea: idea.trim() });
      setRes(r);
    } catch (x) {
      toast(errText(x));
    } finally {
      setBusy(false);
    }
  };

  const runKupolCheck = async () => {
    const text = res?.draft ? res.draft.title + "\n" + res.draft.desc : idea.trim();
    if (!text || checkingKupol) return;
    setCheckingKupol(true);
    try {
      const r: any = await call("/ai/kupol-check", { text, enqueue: false });
      setKupolRes(r);
    } catch (x) {
      toast(errText(x));
    } finally {
      setCheckingKupol(false);
    }
  };

  return (
    <section className="ai-panel" aria-label="Помощник составления ТЗ">
      <div className="ai-panel-head">
        <h3>Помощник составления ТЗ</h3>
        <span className="ai-badge">Черновик · без автопубликации</span>
      </div>
      <p className="mut" style={{ margin: "0 0 10px", fontSize: 13.5 }}>
        Опиши идею своими словами — помощник задаст уточняющие вопросы и соберёт редактируемый черновик. Задача публикуется только после твоего подтверждения.
      </p>
      <textarea
        className="input"
        rows={3}
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        placeholder="Например: нужно сделать 3 коротких ролика для YouTube Shorts с субтитрами, бюджет до 2000 ₽ за 2 дня"
        aria-label="Идея задачи для помощника ТЗ"
      />
      <div className="ai-actions-row">
        <button type="button" className="xbtn xbtn-silver sm" disabled={busy || idea.trim().length < 4} onClick={generate}>
          {busy ? "Собираем черновик…" : "Собрать черновик ТЗ"}
        </button>
        {(res?.draft || idea.trim().length >= 8) && (
          <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={checkingKupol} onClick={runKupolCheck}>
            {checkingKupol ? "Проверяем…" : "Проверить Куполом"}
          </button>
        )}
      </div>

      {kupolRes && (
        <div className="note" style={{ marginTop: 10 }}>
          <b>Купол:</b> {kupolRes.explanation}
        </div>
      )}

      {res?.questions?.length > 0 && (
        <div className="ai-questions">
          <b>Что стоит уточнить в ТЗ:</b>
          <ul>
            {res.questions.map((q: string, i: number) => <li key={i}>{q}</li>)}
          </ul>
        </div>
      )}

      {res?.draft && (
        <div className="ai-draft-box">
          <div style={{ fontWeight: 700, fontSize: 15 }}>{res.draft.title}</div>
          <div className="ai-draft-meta">
            <span>{res.draft.cat}</span>
            <span>·</span>
            <strong className="num">{rub(res.draft.price)}</strong>
            <span>·</span>
            <span>{res.draft.days} {plural(res.draft.days, "день", "дня", "дней")}</span>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, whiteSpace: "pre-wrap", color: "#2b303a" }}>{res.draft.desc}</p>
          <div className="ai-actions-row">
            <button
              type="button"
              className="btn deal-positive sm"
              style={{ minHeight: 44 }}
              onClick={() => {
                p.onApplyDraft({
                  title: res.draft.title,
                  cat: res.draft.cat,
                  desc: res.draft.desc,
                  price: String(res.draft.price),
                  days: String(res.draft.days),
                  deliveryFormat: res.draft.deliveryFormat || "text",
                });
                toast("Черновик подставлен в форму — проверь и отредактируй перед публикацией");
              }}
            >
              Подставить в форму
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- Scenario 3: Support Assistant (POST /api/ai/support) ---------- */
export function AiSupportHelper(p: { onOpenTicket?: () => void }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const r: any = await call("/ai/support", { question: question.trim() });
      setRes(r);
    } catch (x) {
      toast(errText(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ai-panel" aria-label="Помощник поддержки по правилам XORUS">
      <div className="ai-panel-head">
        <h3>Помощник по правилам XORUS</h3>
        <span className="ai-badge">Строго по правилам</span>
      </div>
      <form onSubmit={ask} className="ai-bar-row">
        <input
          className="ai-bar-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Спроси про возраст, согласие, Сейф, 72ч, доработки или квитанции"
          aria-label="Вопрос помощнику поддержки"
        />
        <button type="submit" className="xbtn xbtn-silver sm" disabled={busy || question.trim().length < 3}>
          {busy ? "Ищем ответ…" : "Спросить"}
        </button>
      </form>
      {res && (
        <div className="ai-draft-box">
          {res.matchedRules?.length > 0 && (
            <div className="ai-chips" style={{ marginTop: 0, marginBottom: 8 }}>
              {res.matchedRules.map((r: string, i: number) => <span key={i} className="ai-chip">{r}</span>)}
            </div>
          )}
          <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{res.answer}</p>
          {res.suggestLiveSupport && (
            <div className="ai-actions-row">
              <button
                type="button"
                className="xbtn xbtn-silver sm"
                onClick={() => p.onOpenTicket?.()}
              >
                Создать обращение в живую поддержку
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- Scenario 5: AI Arbitration Assistant for Moderator (POST /api/ai/arbitration/:dealId) ---------- */
export function AiArbitrationPanel(p: {
  dealId: number;
  onPrefillDecision?: (rec: { action: string; teenPercent?: number; rationale: string }) => void;
  onRequestEvidence?: (note: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState<any>(null);
  const [dismissed, setDismissed] = useState(false);

  const runAnalysis = async () => {
    if (busy) return;
    setBusy(true);
    setDismissed(false);
    try {
      const r: any = await call("/ai/arbitration/" + p.dealId, {});
      setAnalysis(r);
    } catch (x) {
      toast(errText(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ai-arb-card" aria-label="ИИ-помощник арбитража">
      <div className="ai-panel-head">
        <div>
          <h3>ИИ-помощник арбитража</h3>
          <div className="mut" style={{ fontSize: 12.5 }}>
            Анализирует оффер, сданный результат, файлы, хронологию и ответы сторон
          </div>
        </div>
        <button type="button" className="xbtn xbtn-silver sm" disabled={busy} onClick={runAnalysis}>
          <Icon n="shield" s={16} /> {busy ? "Анализируем материалы…" : analysis ? "Обновить ИИ-разбор" : "Запустить ИИ-разбор"}
        </button>
      </div>
      {analysis && !dismissed && (
        <>
          <div className="ai-arb-grid">
            <div className="ai-arb-col">
              <h4>Подтверждённые факты</h4>
              <ul>
                {(analysis.confirmedFacts || []).map((f: any, i: number) => (
                  <li key={i}>
                    {f.text}
                    {f.ref && <span className="ai-arb-ref">{f.ref}</span>}
                  </li>
                ))}
              </ul>
            </div>

            <div className="ai-arb-col">
              <h4>Противоречия</h4>
              {analysis.contradictions?.length ? (
                <ul>
                  {analysis.contradictions.map((c: any, i: number) => (
                    <li key={i}>
                      {c.text}
                      {c.ref && <span className="ai-arb-ref">{c.ref}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mut" style={{ fontSize: 13 }}>Явных противоречий не выявлено.</div>
              )}
            </div>

            <div className="ai-arb-col">
              <h4>Недостающие доказательства</h4>
              {analysis.missingEvidence?.length ? (
                <ul>
                  {analysis.missingEvidence.map((m: string, i: number) => <li key={i}>{m}</li>)}
                </ul>
              ) : (
                <div className="mut" style={{ fontSize: 13 }}>Основной комплект материалов собран.</div>
              )}
            </div>
          </div>

          {analysis.recommendation && (
            <div className="ai-arb-rec">
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                Рекомендация ИИ: {analysis.recommendation.label}
                {analysis.recommendation.action === "split_custom" && analysis.recommendation.teenPercent != null
                  ? " (" + analysis.recommendation.teenPercent + "% исполнителю)"
                  : ""}
              </div>
              <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.45 }}>
                {analysis.recommendation.rationale}
              </p>
              {analysis.recommendation.refs?.length > 0 && (
                <div className="ai-chips" style={{ marginTop: 8 }}>
                  {analysis.recommendation.refs.map((ref: string, i: number) => (
                    <span key={i} className="ai-chip">{ref}</span>
                  ))}
                </div>
              )}
              <div className="ai-arb-guard">
                ИИ не выбирает автоматически выплату, не закрывает спор и не распоряжается деньгами. Окончательное решение подтверждает модератор.
              </div>
              <div className="ai-actions-row">
                {p.onPrefillDecision && analysis.recommendation.action !== "request_evidence" && (
                  <button
                    type="button"
                    className="btn deal-positive sm"
                    style={{ minHeight: 44 }}
                    onClick={() => p.onPrefillDecision!(analysis.recommendation)}
                  >
                    Подставить в форму решения
                  </button>
                )}
                {p.onRequestEvidence && (
                  <button
                    type="button"
                    className="xbtn xbtn-silver sm"
                    onClick={() => p.onRequestEvidence!(analysis.missingEvidence?.join("; ") || "Приложите недостающие доказательства по критериям оффера")}
                  >
                    Запросить доказательства
                  </button>
                )}
                <button
                  type="button"
                  className="btn deal-negative sm"
                  style={{ minHeight: 44 }}
                  onClick={() => { setDismissed(true); toast("Рекомендация ИИ отклонена"); }}
                >
                  Отклонить рекомендацию
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
