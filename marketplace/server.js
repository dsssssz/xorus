import { matrix } from "./standard.js";
import { Database } from "bun:sqlite";
import { analyze, decode } from "./intake.js";
import { inspect, designs, hash } from "./fixtures.js";
let fixtures = await inspect();
const db = new Database(
  process.env.TEST_MEMORY === "1" ? ":memory:" : "pilot.sqlite",
);
db.run("create table if not exists items(id integer primary key, data text)");
const insert = (x) =>
  Number(
    db.query("insert into items(data) values(?)").run(JSON.stringify(x))
      .lastInsertRowid,
  );
const read = (id) =>
  JSON.parse(
    db.query("select data from items where id=?").get(id)?.data || "null",
  );
const roles = ["buyer", "seller", "reviewer", "admin"];
const tokens = new Map(roles.map((role) => [crypto.randomUUID(), role]));
const tickets = new Map();
const requireOk = (value) => {
  if (!value) throw Error("denied");
};
db.run(
  "create table if not exists attachments(key text primary key, owner text, version integer, sha text, payload blob, consent text)",
);
const staticScope = "Static v1 · статический разбор HTML без запуска";
function attach(p, version) {
  requireOk(p.rights === true);
  const bytes = decode(p.file);
  const { sha } = analyze(bytes);
  const key = crypto.randomUUID(),
    consent = new Date().toISOString();
  db.query("insert into attachments values(?,?,?,?,?,?)").run(
    key,
    "seller",
    version,
    sha,
    bytes,
    consent,
  );
  return { key, sha, size: bytes.length, consent };
}
function payload(x) {
  if (!x.upload) return fixtures[x.design].html;
  const row = db
    .query(
      "select payload from attachments where key=? and owner=? and version=? and sha=?",
    )
    .get(x.upload.key, x.owner, x.version, x.upload.sha);
  requireOk(row && hash(row.payload) === x.upload.sha);
  return row.payload;
}
const scope =
  "Standard v1 · HTML, контакты, ссылки, консоль, ширина 320–1366, маркеры debug/token";
function report(x, manual = false, decision = {}) {
  const input = x.upload ? analyze(payload(x)) : fixtures[x.design];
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
  const required = controls.filter(
    (c) =>
      !["D1", "P1", "L1", "S2", "A2", "S3"].includes(c.id) &&
      !(x.upload && ["R1", "F2"].includes(c.id)) &&
      c.applicable,
  );
  const passed = required.filter((c) => c.result === "passed").length;
  return {
    sha: input.sha,
    date: input.date,
    issues,
    scope: x.upload ? staticScope : scope,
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
    r.sha === hash(payload(x)) &&
    r.version === x.version &&
    r.scope === (x.upload ? staticScope : scope)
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
const deal = ["reserved", "sent", "revision", "dispute", "done"];
function visible(x, role) {
  return (
    role === x.owner ||
    (role === "reviewer" && x.state === "queue") ||
    (role === "admin" &&
      (["approved", "dispute"].includes(x.state) || x.flagged)) ||
    (role === "buyer" && (x.state === "live" || deal.includes(x.state)))
  );
}
function view(id, x, role) {
  const { reports, history, upload, ...rest } = x;
  const current = fresh(x) && reports.at(-1);
  const verified =
    current && current.complete && !["draft", "queue"].includes(x.state);
  return {
    id,
    ...rest,
    upload: upload
      ? { sha: upload.sha, size: upload.size, quarantine: !verified }
      : undefined,
    history: x.state === "live" ? [] : history,
    candidate: role === "reviewer" ? report(x, false) : undefined,
    reports: role === x.owner || role === "reviewer" ? reports : undefined,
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
      (current && !current.issues.length && x.state === "live" && !upload)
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
  dispute: ["buyer", "sent"],
  return: ["admin", "dispute"],
  accept: ["buyer", "sent"],
  help: ["buyer", "sent reserved revision dispute"],
};
const designOk = (i) => Number.isInteger(i) && i >= 0 && i <= fixtures.length;
const mutate = db.transaction((role, p) => {
  const { action, id, rev, design } = p;
  if (["create", "edit"].includes(action))
    requireOk((design === 4) === !!p.file);
  if (action === "create") {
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
    const existing = db
      .query("select id from items where json_extract(data,'$.key')=?")
      .get(p.key);
    if (existing) return existing.id;
    requireOk(typeof p.key === "string" && /^[a-f0-9-]{36}$/.test(p.key));
    return insert({
      ...item(p.name.trim(), p.price, design, p.external, p.license),
      key: p.key,
      upload: design === 4 ? attach(p, 1) : null,
    });
  }
  const x = read(id),
    rule = Object.hasOwn(rules, action) && rules[action];
  requireOk(
    x &&
      rule &&
      rule[0] === role &&
      rule[1].split(" ").includes(x.state) &&
      x.rev === rev,
  );
  switch (action) {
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
      requireOk(designOk(design));
      x.design = design;
      x.version++;
      x.upload = design === 4 ? attach(p, x.version) : null;
      x.state = "draft";
      break;
    case "submit":
      x.state = "queue";
      break;
    case "review": {
      requireOk(role !== x.owner && p.checked === true);
      const r = report(x, true, p);
      x.reports.push(r);
      x.state = !r.complete ? "issues" : x.external ? "checked" : "approved";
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
      x.state = action === "publish" ? "live" : "reserved";
      break;
    case "send":
      x.state = "sent";
      x.downloaded = false;
      break;
    case "fix":
    case "return":
      x.state = "revision";
      break;
    case "dispute":
      x.state = "dispute";
      break;
    case "accept":
      requireOk(x.downloaded && p.checked === true);
      x.state = "done";
      break;
    case "help":
      x.help = true;
      break;
  }
  save(id, x, action, role);
  return id;
});
function save(id, x, action, role) {
  x.rev++;
  x.history.push({ action, role, time: new Date().toISOString() });
  db.query("update items set data=? where id=?").run(JSON.stringify(x), id);
}
const port = Number(process.env.PORT || 3811),
  origin = "http://127.0.0.1:" + port;
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const json = (data) => Response.json(data, { headers });
Bun.serve({
  hostname: "127.0.0.1",
  port,
  maxRequestBodySize: 49152,
  async fetch(req) {
    try {
      requireOk(req.headers.get("host") === origin.slice(7));
      const path = new URL(req.url).pathname;
      if (req.method === "GET") {
        if (["/", "/app.js", "/app.css"].includes(path))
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
      const role = tokens.get(req.headers.get("authorization"));
      requireOk(
        role &&
          path === "/api" &&
          req.method === "POST" &&
          req.headers.get("origin") === origin &&
          req.headers.get("content-type") === "application/json",
      );
      const body = await req.bytes();
      const p = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(body),
      );
      requireOk(
        body.length <= 4096 ||
          (role === "seller" &&
            p.design === 4 &&
            ["create", "edit"].includes(p.action)),
      );
      requireOk(
        typeof p.action === "string" &&
          (["list", "create"].includes(p.action) || Number.isSafeInteger(p.id)),
      );
      if (p.action === "list")
        return json({
          role,
          designs: [
            ...designs.map((d) => d.slice(0, 2)),
            ["Свой HTML", "Статика"],
          ],
          items: db
            .query("select * from items order by id desc")
            .all()
            .flatMap(({ id, data }) => {
              const x = JSON.parse(data);
              if (!visible(x, role)) return [];
              const v = view(id, x, role);
              delete v.key;
              return [v];
            }),
        });
      if (["ticket", "download"].includes(p.action)) {
        const x = read(p.id);
        requireOk(role === "buyer" && x.state === "sent" && fresh(x));
        if (p.action === "ticket") {
          for (const [k, t] of tickets)
            if (t.end < Date.now() || t.id === p.id) tickets.delete(k);
          const key = crypto.randomUUID();
          tickets.set(key, { id: p.id, rev: x.rev, end: Date.now() + 60000 });
          return json({ key });
        }
        const t = tickets.get(p.key);
        requireOk(t && t.id === p.id && t.rev === x.rev && Date.now() < t.end);
        tickets.delete(p.key);
        x.downloaded = true;
        save(p.id, x, "download", role);
        return new Response(payload(x), {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="index.html"',
          },
        });
      }
      if (
        p.action === "submit" &&
        role === "seller" &&
        !read(p.id)?.upload &&
        read(p.id)?.rev === p.rev
      )
        fixtures = await inspect();
      return json({ id: mutate.immediate(role, p) });
    } catch {
      return new Response("Недоступно. Обновите список и проверьте поля.", {
        status: 403,
        headers,
      });
    }
  },
});
for (const [token, role] of tokens) console.log(role, origin + "/#" + token);
