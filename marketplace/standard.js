export function matrix(issues, manual = false) {
  const rows = [];
  function row(
    id,
    label,
    pattern,
    evidence,
    importance = "Высокая",
    method = "auto",
    result,
  ) {
    const errors = issues.filter((x) => pattern?.test(x.message));
    rows.push({
      id,
      label,
      version: 1,
      profile: "Standard",
      applicable: result !== "not applicable",
      method,
      importance,
      result: result || (errors.length ? "failed" : "passed"),
      evidence: errors.length
        ? errors.map((e) => e.message).join(" · ")
        : evidence,
    });
  }
  row(
    "F1",
    "Навигация",
    /раздел|Ссылка/,
    "#contacts найден, все цели меню существуют",
  );
  row("A1", "Название вкладки", /title/, "document.title заполнен", "Средняя");
  row(
    "R1",
    "Ширина",
    /прокрутка/,
    "scrollWidth ≤ innerWidth на 320, 375, 390, 430, 1366",
  );
  row("F2", "Консоль", /Ошибка/, "Нет pageerror и console.error при открытии");
  row(
    "S1",
    "Исходник",
    /ключ|Отладка|Запрос/,
    "Нет token=, debug=true и внешних запросов",
    "Блокирует",
  );
  row(
    "M1",
    "Состав и макет",
    null,
    manual ? "Рецензент подтвердил снимки и состав" : "Нет подтверждения",
    "Высокая",
    "manual",
    manual ? "passed" : "not tested",
  );
  for (const [id, label, why] of [
    ["D1", "Зависимости", "Нет манифеста и локальной базы"],
    ["P1", "Скорость", "Нет замеров"],
    ["L1", "Права и лицензии", "Только декларация"],
    ["S2", "Персональные данные", "Нет экспертизы"],
    ["A2", "Клавиатура и контраст", "Нет аудита"],
    ["S3", "Авторизация и формы", "Отсутствуют в демо"],
  ])
    row(
      id,
      label,
      null,
      why,
      "Высокая",
      "manual",
      id === "S3" ? "not applicable" : "not tested",
    );
  return rows;
}
// A provider can explain a finding, never write back into evidence.
export async function explain(control, provider = null) {
  if (!provider || control.result !== "failed") return null;
  try {
    return await provider.explain({ id: control.id, version: control.version });
  } catch {
    return null;
  }
}
