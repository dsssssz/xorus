import { matrix } from "./standard.js";
import { Database } from "bun:sqlite";
import { inspect, designs } from "./fixtures.js";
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
const scope =
  "Standard v1 · HTML, контакты, ссылки, консоль, ширина 320–1366, маркеры debug/token";
function report(x, manual = true) {
  const { sha, issues, date } = fixtures[x.design];
  return {
    sha,
    issues,
    date,
    scope,
    version: x.version,
    controls: matrix(issues, manual),
    manual,
    reviewed: new Date().toISOString(),
  };
}
function fresh(x) {
  const r = x.reports.at(-1);
  return (
    r &&
    r.sha === fixtures[x.design].sha &&
    r.version === x.version &&
    r.scope === scope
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
  const { reports, history, ...rest } = x;
  const current = fresh(x) && reports.at(-1);
  const verified =
    current && !current.issues.length && !["draft", "queue"].includes(x.state);
  return {
    id,
    ...rest,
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
            : "Замечания",
    summary: verified
      ? { date: current.date, scope, sha: current.sha, manual: current.manual }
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
const designOk = (i) => Number.isInteger(i) && i >= 0 && i < fixtures.length;
const mutate = db.transaction((role, p) => {
  const { action, id, rev, design } = p;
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
      x.state = "draft";
      break;
    case "submit":
      x.state = "queue";
      break;
    case "review": {
      requireOk(role !== x.owner && p.checked === true);
      const r = report(x);
      x.reports.push(r);
      x.state = r.issues.length
        ? "issues"
        : x.external
          ? "checked"
          : "approved";
      break;
    }
    case "publish":
    case "reserve":
      requireOk(!x.external && fresh(x) && !x.reports.at(-1).issues.length);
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
  maxRequestBodySize: 4096,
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
      const p = await req.json();
      requireOk(
        typeof p.action === "string" &&
          (["list", "create"].includes(p.action) || Number.isSafeInteger(p.id)),
      );
      if (p.action === "list")
        return json({
          role,
          designs: designs.map((d) => d.slice(0, 2)),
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
        return new Response(fixtures[x.design].html, {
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
