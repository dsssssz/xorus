import {appendFile, mkdir} from "node:fs/promises";

// Each suite starts its own disposable SQLite database, with synthetic rules and no deploy credentials.
const groups = [
  ["Два режима и допуски", "handoff"],
  ["Студия и доступ к снимкам", "studio"],
  ["Проверки доступа", "stage1-security"],
  ["Сделки", "stage2-deals-finance"],
  ["Профили и чаты", "stage3-profiles-chats"],
  ["Радар и сайты", "stage5-radar-sites"],
  ["Сценарии приёмки", "stage6-acceptance"],
  ["Доверие", "trust-12345"],
  ["Вход через Telegram", "tg-login"],
  ["Кабинет владельца", "owner-dashboard"],
  ["Платёжный фундамент и сверка", "payment-foundation"],
  ["Сверка тестовой сделки без сети", "yookassa"],
  ["Готовность к запуску", "stage1-launch"],
  ["Метрики, поддержка и роли", "stage2-launch"],
  ["ИИ-консультант и защита", "ai-consult"],
  ["ИИ и визуальные сценарии", "stage4-ai-visual"],
  ["Регистрация и лента", "feed"],
  ["От поиска до выплаты", "market"],
  ["Купол и обращения", "kupol"],
  ["Сеансы и восстановление копии", "safety-release"],
  ["Финансы и настройки", "platform"],
  ["Поиск", "search"],
  ["Уровни карт", "card-tiers"],
  ["Центр безопасности", "security-center"],
  ["Postbox и одноразовые коды", "postbox"],
  ["Каталог, почта и предзапуск", "product-pilot"],
  ["Аудит безопасности (13 классов)", "security-13"],
  ["Глубокий аудит безопасности", "security-deep"],
  ["IDOR-изоляция и TOTP 2FA", "idor-isolation"],
];

export async function checkRelease() {
  const suites:string[] = [];
  const failures:string[] = [];
  for (const [label, name] of groups) {
    const child = Bun.spawn([process.execPath, import.meta.dir + "/test-" + name + ".ts"], {
      env:{PATH:process.env.PATH}, stdout:"inherit", stderr:"inherit"
    });
    if (await child.exited === 0) suites.push(label);
    else failures.push(label);
  }
  const revision = process.env.GITHUB_SHA || Bun.spawnSync(["git","rev-parse","HEAD"]).stdout.toString().trim();
  const report={at:Date.now(), suites, revision:revision.slice(0,8)};
  const summary=[
    "## XORUS · "+report.revision+" · "+suites.length+" из "+groups.length,
    "Одноразовая тестовая база · "+new Date(report.at).toISOString(), "",
    ...groups.map(([label])=>"- "+(suites.includes(label)?"Пройдено":"Ошибка")+" — "+label), ""
  ].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,summary);
  if (import.meta.main) {
    await mkdir(".wbuild",{recursive:true});
    await Bun.write(".wbuild/release.md",summary);
    await Bun.write(".wbuild/release.json",JSON.stringify({...report,failures}));
  }
  if (failures.length) throw Error("Публикация остановлена. Ошибки в проверках — "+failures.join(", "));
  return report;
}

if (import.meta.main) console.log(await checkRelease());
