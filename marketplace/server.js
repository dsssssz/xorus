import { pack, inspectBundle } from "./bundle.js";
import { library } from "./library.js";
import { mailbox } from "./mailbox.js";
import { matrix } from "./standard.js";
import { Database } from "bun:sqlite";
import { analyze, decode, analyzeBundle } from "./intake.js";
import { inspect, designs, hash } from "./fixtures.js";
import { accounts, migrate } from "./accounts.js";
import { join } from "node:path";
import { chmodSync, mkdirSync } from "node:fs";
process.umask(0o077);
const dir = process.env.PILOT_DIR || ".local";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const dbPath = process.env.PILOT_DIR
  ? join(dir, "pilot.sqlite")
  : "pilot.sqlite";
let fixtures = await inspect();
let running;
async function refreshFixtures() {
  if (Date.now() - Date.parse(fixtures[0].date) < 60000) return;
  running ??= inspect().finally(() => {
    running = null;
  });
  fixtures = await running;
}
const db = new Database(process.env.TEST_MEMORY === "1" ? ":memory:" : dbPath);
db.run("create table if not exists items(id integer primary key, data text)");
if (process.env.TEST_MEMORY !== "1") chmodSync(dbPath, 0o600);
migrate(db);
const insert = (x) =>
  Number(
    db.query("insert into items(data) values(?)").run(JSON.stringify(x))
      .lastInsertRowid,
  );
const read = (id) =>
  JSON.parse(
    db.query("select data from items where id=?").get(id)?.data || "null",
  );
const tickets = new Map();
db.run(
  "CREATE TABLE IF NOT EXISTS orders(oid TEXT PRIMARY KEY, listing INTEGER UNIQUE, buyer TEXT, contract TEXT, passport TEXT, bytes BLOB)",
);
db.run(
  "CREATE TABLE IF NOT EXISTS journal(event TEXT PRIMARY KEY, listing INTEGER, actor TEXT, action TEXT, prior TEXT, next TEXT, stamp TEXT, reason TEXT)",
);
function delivery(x) {
  if (!x.contract?.order) return payload(x);
  const record = db
    .query("SELECT * FROM orders WHERE oid=? AND buyer=? AND listing=?")
    .get(x.contract.order, x.buyer, x.contract.id);
  requireOk(
    record &&
      record.contract === JSON.stringify(x.contract) &&
      record.passport === JSON.stringify(x.reports.at(-1)),
  );
  return record.bytes;
}
const requireOk = (value) => {
  if (!value) throw Error("denied");
};
db.run(
  "create table if not exists attachments(key text primary key, owner text, version integer, sha text, payload blob, consent text)",
);
const shelf = library(db, dir, read, requireOk);
const mail = mailbox(db, read, requireOk);
const staticScope = "Static v1 · статический разбор HTML без запуска";
function attach(p, version, uid) {
  requireOk(p.rights === true);
  requireOk(
    db.query("SELECT count(*) n FROM attachments WHERE owner=?").get(uid).n <
      64,
  );
  const batch = Array.isArray(p.file) ? pack(p.file) : null;
  const bytes = batch?.bytes ?? decode(p.file);
  const { sha } = batch
    ? analyzeBundle(bytes, batch.manifestSha)
    : analyze(bytes);
  const key = crypto.randomUUID(),
    consent = new Date().toISOString();
  db.query("insert into attachments values(?,?,?,?,?,?)").run(
    key,
    uid,
    version,
    sha,
    bytes,
    consent,
  );
  return {
    key,
    sha,
    size: bytes.length,
    consent,
    ...(batch
      ? {
          manifest: batch.manifest,
          manifestSha: batch.manifestSha,
          total: batch.total,
        }
      : {}),
  };
}
function payload(x) {
  if (!x.upload) return fixtures[x.design].html;
  const row = db
    .query(
      "select payload from attachments where key=? and owner=? and version=? and sha=?",
    )
    .get(x.upload.key, x.owner, x.version, x.upload.sha);
  requireOk(row && hash(row.payload) === x.upload.sha);
  if (x.upload.manifest) {
    const b = inspectBundle(row.payload, x.upload.manifestSha);
    requireOk(JSON.stringify(b.manifest) === JSON.stringify(x.upload.manifest));
  }
  return row.payload;
}
const scope =
  "Standard v1 · HTML, контакты, ссылки, консоль, ширина 320–1366, маркеры debug/token";
const matrixVersion = "2026.12-pilot-2";
function scopeFor(x) {
  return (
    (x.upload?.manifest
      ? "Static пакет v1 / страницы и локальные ссылки"
      : x.upload
        ? staticScope
        : scope) +
    (x.extended ? (x.sensitive ? " / Sensitive v1" : " / Extended v1") : "")
  );
}
function report(x, manual = false, decision = {}) {
  const input = x.upload?.manifest
    ? analyzeBundle(payload(x), x.upload.manifestSha)
    : x.upload
      ? analyze(payload(x))
      : fixtures[x.design];
  const controls = x.upload ? input.controls : matrix(input.issues, manual);
  if (x.upload)
    controls.push({
      id: "M1",
      label: "Состав и статический отчёт",
      applicable: true,
      profile: "Static",
      version: 1,
      method: "manual",
      importance: "Высокая",
      result: manual ? "passed" : "not tested",
      evidence: manual
        ? "Рецензент сверил метаданные и отчёт"
        : "Нет подтверждения",
    });
  const issues = [
    ...(input.issues ||
      controls
        .filter((c) => c.result === "failed")
        .map((c) => ({
          severity: c.importance,
          message: c.label + " · " + c.evidence,
        }))),
  ];
  if (manual && decision.outcome && decision.outcome !== "clear") {
    const { outcome, severity, evidence } = decision;
    requireOk(
      ["failed", "na"].includes(outcome) &&
        ["Средняя", "Высокая", "Блокирует"].includes(severity) &&
        typeof evidence === "string" &&
        /^[\p{L}\d .,!?()№-]{10,240}$/u.test(evidence.trim()),
    );
    const na = outcome === "na";
    if (na)
      requireOk(
        controls.find((c) => c.id === "S3").result === "not applicable",
      );
    const note = evidence
      .trim()
      .replace(
        /(token|key|secret|пароль|password|bearer)\s+\S+/gi,
        "$1 [скрыто]",
      );
    controls.push({
      id: "M2",
      label: na ? "Функциональная проверка формы" : "Замечание рецензента",
      profile: x.upload ? "Static" : "Standard",
      version: 1,
      method: "manual",
      applicable: !na,
      importance: severity,
      result: na ? "not applicable" : "failed",
      evidence: note,
    });
    if (!na) issues.push({ severity, message: note });
  }
  if (x.extended) {
    for (const [id, label, evidence] of [
      [
        "E1",
        "Вход и выход",
        "Нужны раздельные аккаунты и протокол отзыва сессии",
      ],
      [
        "E2",
        "Изоляция данных",
        "Нужно подтверждение доступа только к собственным записям",
      ],
      [
        "E3",
        "Расчёты и возвраты",
        "Нужны тестовые условия и квитанции без списаний",
      ],
      ["E4", "Восстановление", "Нужна сверка резервной копии с оригиналом"],
    ])
      controls.push({
        id,
        label,
        evidence,
        profile: "Extended",
        method: "manual",
        version: 1,
        applicable: true,
        importance: "Высокая",
        result: "not tested",
      });
  }
  if (x.sensitive)
    for (const [id, label, evidence] of [
      [
        "P2",
        "Данные и согласие",
        "Проверить минимизацию, журнал доступа и удаление на синтетике",
      ],
      [
        "P3",
        "Расчёты и сверка",
        "Сверить сумму, повторы, возврат с журналом тестового провайдера",
      ],
      [
        "P4",
        "Восстановление прав",
        "Сверить отзыв доступа после восстановления резервной копии",
      ],
    ])
      controls.push({
        id,
        label,
        evidence,
        profile: "Sensitive",
        version: 1,
        method: "manual",
        applicable: true,
        importance: "Блокирует",
        result: "not tested",
      });
  const required = controls.filter(
    (c) =>
      !["D1", "P1", "L1", "S2", "A2", "S3"].includes(c.id) &&
      !(x.upload && ["R1", "F2"].includes(c.id)) &&
      c.applicable,
  );
  for (const c of controls) {
    c.required = required.includes(c);
    c.date =
      c.method === "manual"
        ? manual && ["passed", "failed", "not applicable"].includes(c.result)
          ? new Date().toISOString()
          : null
        : input.date;
    c.source =
      c.result === "not tested"
        ? "Нет данных"
        : c.method === "manual"
          ? "Решение рецензента"
          : x.upload
            ? "Статический парсер"
            : "Локальный Chromium и статические признаки";
  }
  const passed = required.filter((c) => c.result === "passed").length;
  return {
    sha: input.sha,
    ...(x.upload?.manifest
      ? { manifestSha: x.upload.manifestSha, manifest: x.upload.manifest }
      : {}),
    date: input.date,
    matrixVersion,
    expires: Date.parse(input.date) + 30 * 86400000,
    issues,
    scope: scopeFor(x),
    extended: !!x.extended,
    version: x.version,
    controls,
    manual,
    coverage: passed + "/" + required.length,
    complete: passed === required.length && !issues.length,
    reviewed: manual ? new Date().toISOString() : null,
  };
}
function fresh(x) {
  const r = x.reports.at(-1);
  return (
    r &&
    !x.withdrawn &&
    r.matrixVersion === matrixVersion &&
    r.expires > Date.now() &&
    r.sha === hash(payload(x)) &&
    r.version === x.version &&
    r.scope === scopeFor(x)
  );
}
function item(name, price, design, external = false, license = "Один проект") {
  return {
    name,
    price,
    design,
    external,
    license,
    owner: "seller",
    version: 1,
    rev: 0,
    state: "draft",
    reports: [],
    history: [],
  };
}
if (!read(1))
  for (let i = 0; i < 3; i++) {
    const x = item(designs[i][0], [9800, 14500, 7200][i], i);
    x.reports.push(report(x, false));
    if (!x.reports[0].issues.length) x.state = "live";
    insert(x);
  }
const deal = [
  "reserved",
  "sent",
  "revision",
  "dispute",
  "done",
  "cancelled",
  "refunded",
];
const windowMs = 72 * 3600000;
function quote(id, x) {
  const report = x.reports.at(-1);
  const terms = {
    id,
    owner: x.owner,
    rev: x.rev,
    version: x.version,
    sha: report?.sha,
    scope: report?.scope,
    coverage: report?.coverage || "архив",
    reviewed: report?.reviewed,
    price: x.price,
    totalKopecks: x.price * 100,
    feeKopecks: 0,
    currency: "RUB",
    exclusive: false,
    artifact: x.version + "-" + report?.sha,
    checkedAt: report?.date,
    complete: !!report?.complete,
    fee: 0,
    total: x.price,
    license: x.license,
    delivery: x.upload?.manifest ? "site.json" : "index.html",
    ...(x.upload?.manifest
      ? { manifest: x.upload.manifest, manifestSha: x.upload.manifestSha }
      : {}),
    support: "Без поддержки",
    hours: 72,
  };
  return { ...terms, digest: hash(JSON.stringify(terms)) };
}
function validDelivery(x) {
  return (
    x.contract?.sha &&
    x.contract.sha === hash(delivery(x)) &&
    x.contract.version === x.version &&
    x.contract.price === x.price
  );
}
function reason(p) {
  requireOk(
    typeof p.reason === "string" &&
      /^[\p{L}\d ,.?!()-]{5,350}$/u.test(p.reason.trim()),
  );
  return p.reason.trim();
}
// Legacy transfers retain their recorded artifact. Do not claim a new confirmation.
db.transaction(() => {
  for (const { id, data } of db.query("SELECT * FROM items").all()) {
    const x = JSON.parse(data);
    if (!x.buyer || x.contract) continue;
    x.contract = { ...quote(id, x), legacy: true };
    if (x.state === "sent")
      x.due =
        Date.parse(x.history.findLast((e) => e.action === "send")?.time || 0) +
        windowMs;
    if (x.help === true)
      x.help = { question: "Запрос из предыдущей версии", status: "open" };
    db.query("UPDATE items SET data=? WHERE id=?").run(JSON.stringify(x), id);
  }
}).immediate();

function offered(x, uid) {
  return (
    x.state === "live" &&
    (!x.recipient || (x.recipient === uid && Date.now() < x.inviteUntil))
  );
}
function visible(x, role, uid) {
  return (
    (role === "seller" && uid === x.owner) ||
    (role === "reviewer" && x.state === "queue") ||
    (role === "admin" &&
      (x.complaint?.open ||
        ["approved", "dispute"].includes(x.state) ||
        x.flagged ||
        x.help?.status === "open")) ||
    (role === "buyer" &&
      uid !== x.owner &&
      (offered(x, uid) ||
        (x.state === "invited" &&
          x.recipient === uid &&
          Date.now() < x.inviteUntil) ||
        (x.buyer === uid && deal.includes(x.state))))
  );
}
function view(id, x, role) {
  const { reports, history, upload, ...rest } = x;
  const current =
    (x.contract ? x.contract.sha === reports.at(-1)?.sha : fresh(x)) &&
    reports.at(-1);
  const verified =
    current &&
    current.complete &&
    !["draft", "queue", "issues", "archived", "hold"].includes(x.state);
  return {
    id,
    ...rest,
    offer:
      x.state === "live" && role === "buyer" && current
        ? quote(id, x)
        : undefined,
    rejection: role === "seller" ? x.rejection : undefined,
    history:
      role === "seller"
        ? history
        : x.state === "live"
          ? []
          : history.filter((h) => !h.reason || h.action !== "reject"),
    upload: upload
      ? {
          sha: upload.sha,
          size: upload.size,
          quarantine: !verified,
          manifest: upload.manifest,
          manifestSha: upload.manifestSha,
          total: upload.total,
        }
      : undefined,

    candidate: role === "reviewer" ? report(x, false) : undefined,
    reports: role === "seller" || role === "reviewer" ? reports : undefined,
    status:
      x.state === "queue"
        ? "В проверке"
        : !current
          ? reports.length
            ? "Проверка устарела"
            : "Не проверен"
          : verified
            ? "Проверен в указанном объёме"
            : current.issues.length
              ? "Замечания"
              : "Неполная проверка",
    summary:
      verified ||
      (current &&
        !current.issues.length &&
        (x.state === "live" || !!x.contract) &&
        !upload)
        ? {
            date: current.date,
            verified,
            coverage: current.coverage || "5/6",
            scope: current.scope,
            sha: current.sha,
            manual: current.manual,
          }
        : null,
  };
}
const rules = {
  join: ["buyer", "invited"],
  revokeOffer: ["seller", "invited live"],
  complain: ["buyer", "live"],
  withdraw: ["admin", "hold"],
  rate: ["buyer", "done"],
  flag: ["seller", "done"],
  moderate: ["admin", "done"],
  edit: ["seller", "draft issues checked approved live queue"],
  submit: ["seller", "draft issues checked live approved"],
  review: ["reviewer", "queue"],
  publish: ["admin", "approved"],
  reserve: ["buyer", "live"],
  send: ["seller", "reserved revision"],
  fix: ["buyer", "sent"],
  dispute: ["buyer", "sent reserved revision"],
  return: ["admin", "dispute"],
  accept: ["buyer", "sent"],
  help: ["buyer", "reserved sent revision dispute done cancelled refunded"],
  received: ["buyer", "sent"],
  resolve: ["admin", "reserved sent revision dispute done cancelled refunded"],
  cancel: ["buyer", "reserved"],
  refund: ["admin", "dispute"],
  archive: ["seller", "draft queue issues checked approved live"],
  restore: ["seller", "archived"],
  reject: ["admin", "approved"],
};
const designOk = (i) => Number.isInteger(i) && i >= 0 && i <= fixtures.length;
const mutate = db.transaction((user, p) => {
  const { uid, kind } = user;
  const role =
    kind === "member"
      ? p.action === "create" || read(p.id)?.owner === uid
        ? "seller"
        : "buyer"
      : kind;
  const { action, id, rev, design } = p;
  if (["create", "edit"].includes(action))
    requireOk((design === 4) === !!p.file);
  if (action === "submit" || action === "edit")
    requireOk(read(id)?.owner === uid);
  if (action === "create") {
    if (p.recipient)
      requireOk(
        !p.external &&
          typeof p.recipient === "string" &&
          p.recipient !== uid &&
          db
            .query(
              "SELECT uid FROM accounts WHERE uid=? AND active=1 AND kind='member'",
            )
            .get(p.recipient),
      );
    requireOk(
      !p.exclusive &&
        ["sensitive", "extended", "base", undefined].includes(p.profile),
    );
    requireOk(
      role === "seller" &&
        designOk(design) &&
        p.rights === true &&
        typeof p.name === "string" &&
        /^[\p{L}\d .-]{2,45}$/u.test(p.name.trim()) &&
        Number.isSafeInteger(p.price) &&
        p.price > 0 &&
        p.price <= 1000000 &&
        ["Один проект", "Свободная адаптация"].includes(p.license) &&
        typeof p.external === "boolean",
    );
    requireOk(typeof p.key === "string" && /^[a-f0-9-]{36}$/.test(p.key));
    const fingerprint = hash(
      JSON.stringify([
        p.name.trim(),
        p.price,
        design,
        p.external,
        p.license,
        p.profile || "base",
        p.recipient || null,
        Array.isArray(p.file) ? hash(pack(p.file).bytes) : p.file?.bytes,
      ]),
    );
    const existing = db
      .query(
        "select id,json_extract(data,'$.fingerprint') as fingerprint from items where json_extract(data,'$.key')=? AND json_extract(data,'$.owner')=?",
      )
      .get(p.key, uid);
    if (existing) {
      requireOk(existing.fingerprint === fingerprint);
      return existing.id;
    }
    requireOk(
      db
        .query(
          "SELECT count(*) AS n FROM items WHERE json_extract(data,'$.owner')=?",
        )
        .get(uid).n < 30,
    );
    return insert({
      ...item(p.name.trim(), p.price, design, p.external, p.license),
      owner: uid,
      recipient: p.recipient || null,
      extended: p.external && ["extended", "sensitive"].includes(p.profile),
      sensitive: p.external && p.profile === "sensitive",
      key: p.key,
      fingerprint,
      upload: design === 4 ? attach(p, 1, uid) : null,
    });
  }
  const x = read(id),
    rule = Object.hasOwn(rules, action) && rules[action];
  requireOk(
    x &&
      rule &&
      (rule[0] === role || (action === "help" && role === "seller")) &&
      (role !== "buyer" ||
        ["reserve", "complain", "join"].includes(action) ||
        x.buyer === uid) &&
      rule[1].split(" ").includes(x.state) &&
      x.rev === rev,
  );
  if (x.recipient && x.state === "live" && role === "seller")
    requireOk(action === "revokeOffer");
  switch (action) {
    case "join":
      requireOk(x.recipient === uid && Date.now() < x.inviteUntil && fresh(x));
      x.state = "live";
      x.inviteUntil = Date.now() + windowMs;
      break;
    case "revokeOffer":
      requireOk(x.recipient && !x.buyer);
      x.state = "draft";
      delete x.inviteUntil;
      break;
    case "complain":
      requireOk(visible(x, "buyer", uid));
      x.complaint = { open: true, reason: reason(p) };
      x.state = "hold";
      break;
    case "withdraw":
      x.complaint.open = false;
      x.withdrawn = true;
      x.rejection = reason(p);
      x.state = "issues";
      break;
    case "archive":
      x.state = "archived";
      break;
    case "restore":
      x.state = "draft";
      break;
    case "reject":
      x.rejection = reason(p);
      x.state = "issues";
      break;
    case "cancel":
      x.state = "cancelled";
      break;
    case "refund":
      x.state = "refunded";
      x.refund = { amount: x.contract.total, reason: reason(p), test: true };
      break;
    case "resolve":
      requireOk(x.help?.status === "open");
      x.help.status = "answered";
      x.help.answer = reason(p);
      x.help.answered = new Date().toISOString();
      break;
    case "rate":
      requireOk(
        !x.rating &&
          Number.isInteger(p.score) &&
          p.score >= 1 &&
          p.score <= 5 &&
          typeof p.text === "string" &&
          /^[\p{L}\d .,!-]{2,160}$/u.test(p.text.trim()),
      );
      x.rating = { score: p.score, text: p.text.trim() };
      break;
    case "flag":
      requireOk(x.rating && !x.flagged && !x.resolved);
      x.flagged = true;
      break;
    case "moderate":
      requireOk(x.flagged);
      x.flagged = false;
      x.resolved = true;
      break;
    case "edit":
      requireOk(designOk(design) && x.version < 32);
      if (p.title !== undefined) {
        requireOk(
          typeof p.title === "string" &&
            /^[\p{L}\d .-]{2,45}$/u.test(p.title.trim()) &&
            Number.isSafeInteger(p.amount) &&
            p.amount > 0 &&
            p.amount <= 1000000 &&
            ["Один проект", "Свободная адаптация"].includes(p.license),
        );
        x.name = p.title.trim();
        x.price = p.amount;
        x.license = p.license;
      }
      delete x.rejection;
      x.design = design;
      x.version++;
      x.upload = design === 4 ? attach(p, x.version, uid) : null;
      x.state = "draft";
      break;
    case "submit":
      requireOk(x.reports.length < 64);
      delete x.rejection;
      x.state = "queue";
      break;
    case "review": {
      requireOk(
        uid !== x.owner &&
          p.checked === true &&
          p.report === undefined &&
          p.controls === undefined,
      );
      const r = report(x, true, p);
      delete x.withdrawn;
      x.reports.push(r);
      x.state = r.issues.length
        ? "issues"
        : x.external
          ? "checked"
          : r.complete
            ? "approved"
            : "issues";
      break;
    }
    case "publish":
    case "reserve":
      const last = x.reports.at(-1);
      const demo = action === "reserve" && !x.upload && !x.key && !last.manual;
      requireOk(
        !x.external &&
          fresh(x) &&
          !last.issues.length &&
          (last.complete || demo),
      );
      if (action === "reserve") {
        requireOk(offered(x, uid));
        const terms = quote(id, x);
        requireOk(p.agreed === true && p.digest === terms.digest && !x.buyer);
        requireOk(
          p.price === undefined &&
            p.total === undefined &&
            p.fee === undefined &&
            p.buyer === undefined,
        );
        x.contract = {
          ...terms,
          order: crypto.randomUUID(),
          accepted: new Date().toISOString(),
        };
        x.buyer = uid;
        x.deadline = Date.now() + windowMs;
        db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(
          x.contract.order,
          id,
          uid,
          JSON.stringify(x.contract),
          JSON.stringify(last),
          Buffer.from(payload(x)),
        );
      }
      x.state =
        action === "publish" ? (x.recipient ? "invited" : "live") : "reserved";
      if (x.state === "invited") x.inviteUntil = Date.now() + 1800000;
      break;
    case "send":
      requireOk(validDelivery(x) && (!x.deadline || Date.now() <= x.deadline));
      delete x.deadline;
      delete x.sentNonce;
      x.due = Date.now() + windowMs;
      x.state = "sent";
      x.downloaded = false;
      break;
    case "fix":
    case "return":
      x.deadline = Date.now() + windowMs;
      x.state = "revision";
      break;
    case "dispute":
      x.deadline = Date.now() + windowMs;
      x.state = "dispute";
      break;
    case "accept":
      requireOk(
        x.downloaded &&
          p.checked === true &&
          validDelivery(x) &&
          Date.now() <= x.due &&
          Array.isArray(p.checks) &&
          p.checks.length === 5 &&
          p.checks.every((c) => c === true),
      );
      x.acceptance = { checks: p.checks, stamp: new Date().toISOString() };
      x.state = "done";
      shelf.freeze(id, x, delivery(x));
      break;
    case "received":
      requireOk(
        !x.downloaded &&
          Date.now() <= x.due &&
          validDelivery(x) &&
          p.sha === x.contract.sha &&
          x.sentNonce &&
          x.sentNonce === hash(p.receipt || ""),
      );
      x.downloaded = true;
      delete x.sentNonce;
      break;
    case "help":
      requireOk(!x.help || x.help.status === "answered");
      if (x.help) (x.pastHelp ??= []).push(x.help);
      x.help = {
        question: reason(p),
        status: "open",
        stamp: new Date().toISOString(),
      };
      break;
  }
  const event = crypto.randomUUID();
  db.query("INSERT INTO journal VALUES(?,?,?,?,?,?,?,?)").run(
    event,
    id,
    uid,
    action,
    read(id).state,
    x.state,
    new Date().toISOString(),
    ["reject", "refund", "return", "complain", "withdraw"].includes(action)
      ? reason(p)
      : null,
  );
  save(id, x, action === "received" ? "download" : action, role);
  return id;
});
function save(id, x, action, role) {
  x.rev++;
  mail.notify(id, x, action);
  x.history.push({
    action,
    role,
    time: new Date().toISOString(),
    version: x.version,
    reason: action === "reject" ? x.rejection : undefined,
  });
  db.query("update items set data=? where id=?").run(JSON.stringify(x), id);
}
const port = Number(process.env.PORT || 3811),
  origin = "http://127.0.0.1:" + port;
const auth = accounts(db, origin, dir);
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
let errors = 0;
const json = (data) => Response.json(data, { headers });
Bun.serve({
  hostname: "127.0.0.1",
  port,
  maxRequestBodySize: 49152,
  async fetch(req) {
    try {
      requireOk(req.headers.get("host") === origin.slice(7));
      const path = new URL(req.url).pathname;
      if (req.method === "GET" && path === "/health") {
        db.query("SELECT uid FROM accounts LIMIT 1").get();
        return json({ ok: true });
      }
      if (req.method === "GET") {
        if (["/", "/app.js", "/app.css", "/Onest.ttf"].includes(path))
          return new Response(
            Bun.file(path === "/" ? "index.html" : path.slice(1)),
            { headers },
          );
        if (/^\/inter-(latin|cyrillic)-wght-normal.woff2$/.test(path))
          return new Response(Bun.file("../docs/fonts" + path), { headers });
        const img = path.match(/^\/shot\/([0-3])\/(390|1366)$/);
        if (img)
          return new Response(fixtures[img[1]].images[img[2]], {
            headers: { ...headers, "Content-Type": "image/png" },
          });
      }

      requireOk(
        path === "/api" &&
          req.method === "POST" &&
          req.headers.get("origin") === origin &&
          req.headers.get("content-type") === "application/json",
      );
      const credential = req.headers.get("authorization");
      const body = await req.bytes();
      const p = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(body),
      );
      if (p.action === "login")
        return json(auth.authenticate(credential, true, p.profile));
      const user = auth.authenticate(credential, false),
        { uid, kind } = user;
      if (p.action === "diagnostics") {
        requireOk(kind === "admin");
        return json({
          errors,
          events: db
            .query(
              "SELECT event,actor,listing,action,prior,next,stamp FROM journal ORDER BY rowid DESC LIMIT 50",
            )
            .all(),
        });
      }
      if (p.action === "logout") {
        auth.revoke(user.key);
        return json({ ok: true });
      }
      const role =
        kind === "member"
          ? p.mode === "seller" || (!p.mode && uid === "seller")
            ? "seller"
            : "buyer"
          : kind;
      requireOk(
        body.length <= 4096 ||
          (p.action === "message" && body.length <= 16384) ||
          (kind === "member" &&
            p.design === 4 &&
            ["create", "edit"].includes(p.action)),
      );
      requireOk(
        typeof p.action === "string" &&
          (["list", "create", "seen", "mail"].includes(p.action) ||
            Number.isSafeInteger(p.id)),
      );
      if (["message", "seen"].includes(p.action))
        return json(mail.act.immediate(user, p));
      if (p.action === "note")
        return new Response(mail.download(uid, p.id), {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="note.txt"',
          },
        });
      if (p.action === "older") return json(mail.list(uid, p.id));
      if (p.action === "mail")
        return json({ messages: mail.list(uid), unread: mail.unread(uid) });
      if (p.action === "list")
        return json({
          role,
          mail: mail.list(uid),
          unread: mail.unread(uid),
          me: { uid, name: user.name, member: kind === "member" },
          profiles: db
            .query("SELECT uid,name FROM accounts WHERE kind='member'")
            .all()
            .map((m) => ({
              ...m,
              sales: db
                .query(
                  "SELECT id,json_extract(data,'$.name') AS name,json_extract(data,'$.rating.score') AS score,json_extract(data,'$.rating.text') AS text FROM items WHERE json_extract(data,'$.owner')=? AND json_extract(data,'$.state')='done' AND json_extract(data,'$.recipient') IS NULL",
                )
                .all(m.uid)
                .map((s) => (s.score ? s : {})),
            })),
          designs: [
            ...designs.map((d) => d.slice(0, 2)),
            ["Свой HTML", "Статика"],
          ],
          items: db
            .query("select * from items order by id desc")
            .all()
            .flatMap(({ id, data }) => {
              const x = JSON.parse(data);
              if (!visible(x, role, uid)) return [];
              if (role === "buyer" && x.state === "invited")
                return [
                  {
                    id,
                    name: "Приватное приглашение",
                    owner: x.owner,
                    recipient: uid,
                    rev: x.rev,
                    state: x.state,
                    inviteUntil: x.inviteUntil,
                    design: x.design,
                  },
                ];
              const v = view(id, x, role);
              if (role === "reviewer") delete v.recipient;
              if (role === "buyer" && x.state === "done")
                v.owned = shelf.has(id);
              if (role !== "admin") delete v.complaint;
              delete v.sentNonce;
              delete v.key;
              delete v.fingerprint;
              return [v];
            }),
        });
      if (p.action === "drive") {
        const x = read(p.id);
        requireOk(
          kind === "member" &&
            visible(x, "buyer", uid) &&
            x.state === "live" &&
            !x.upload &&
            x.design < 3 &&
            x.rev === p.rev &&
            fresh(x) &&
            !x.reports.at(-1).issues.length,
        );
        const frames = fixtures[x.design].images;
        return json({
          sha: x.reports.at(-1).sha,
          version: x.version,
          frames: Object.fromEntries(
            ["390full", "390contact", "1366full", "1366contact"].map((k) => [
              k,
              frames[k].toString("base64"),
            ]),
          ),
        });
      }
      if (["copyTicket", "copyFile", "proof"].includes(p.action)) {
        const value = shelf.access(user, p);
        if (p.action !== "copyFile") return json(value);
        return new Response(value, {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": read(p.id).contract.manifest
              ? 'attachment; filename="site.json"'
              : 'attachment; filename="index.html"',
          },
        });
      }
      if (["ticket", "download"].includes(p.action)) {
        const x = read(p.id);
        requireOk(
          kind === "member" &&
            x.buyer === uid &&
            x.state === "sent" &&
            validDelivery(x) &&
            Date.now() <= x.due,
        );
        if (p.action === "ticket") {
          for (const [k, t] of tickets)
            if (t.end < Date.now() || t.id === p.id) tickets.delete(k);
          const key = crypto.randomUUID();
          tickets.set(key, {
            session: user.key,
            id: p.id,
            rev: x.rev,
            end: Date.now() + 60000,
          });
          return json({ key });
        }
        const t = tickets.get(p.key);
        requireOk(
          t &&
            t.session === user.key &&
            t.id === p.id &&
            t.rev === x.rev &&
            Date.now() < t.end,
        );
        tickets.delete(p.key);
        const receipt = crypto.randomUUID();
        db.transaction(() => {
          const locked = read(p.id);
          requireOk(
            locked.rev === x.rev &&
              locked.state === "sent" &&
              Date.now() <= locked.due,
          );
          if (locked.downloaded) return;
          locked.sentNonce = hash(receipt);
          db.query("UPDATE items SET data=? WHERE id=?").run(
            JSON.stringify(locked),
            p.id,
          );
        }).immediate();
        return new Response(delivery(x), {
          headers: {
            ...headers,
            "X-Receipt": receipt,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": read(p.id).contract.manifest
              ? 'attachment; filename="site.json"'
              : 'attachment; filename="index.html"',
          },
        });
      }
      if (
        p.action === "submit" &&
        read(p.id)?.owner === uid &&
        !read(p.id)?.upload &&
        rules.submit[1].split(" ").includes(read(p.id)?.state) &&
        read(p.id)?.rev === p.rev
      )
        await refreshFixtures();
      requireOk(auth.active(user.key));
      return json({ id: mutate.immediate(user, p) });
    } catch {
      errors++;
      return new Response("Недоступно. Обновите список и проверьте поля.", {
        status: 403,
        headers,
      });
    }
  },
});
console.log(
  "Local pilot ready. Use bun operator.js issue buyer in a private terminal.",
);
