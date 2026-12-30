// The only constructor uses a disposable, process-local Worker fixture.
import { fixture } from "../scripts/test-feed";
import { HttpError } from "../worker/src/payments";
import { advance, ensure, exact, project } from "./process";
import {
  industries,
  type Role,
  type Talent,
  type Job,
  type View,
} from "./contract";

export async function createStand(clock = Date.now) {
  const db = await fixture(false);
  db.env.ISOLATED_TEST = "1";
  db.sql.exec(
    "CREATE TABLE pilot_jobs(id INTEGER PRIMARY KEY,manager INTEGER,client INTEGER,state TEXT)",
  );
  db.sql.exec(
    "CREATE TABLE pilot_requests(actor INTEGER,key TEXT,request TEXT,PRIMARY KEY(actor,key))",
  );
  const users = new Map<number, Role>();
  const tokens: Record<string, string> = {};
  function account(role: Role, login: string, name: string) {
    const type =
      role === "admin" ? "moderator" : role === "maker" ? "teen" : "customer";
    const uid = db.run(
      "INSERT INTO users(login,name,role,age_band,consent,age_verified_at,created_at) VALUES(?,?,?,'18+',1,?,?)",
      login,
      name,
      type,
      Date.now(),
      Date.now(),
    );
    users.set(uid, role);
    tokens[login] = db.startSession(
      new Request("http://localhost/studio"),
      uid,
      4 * 3600000,
    );
    return uid;
  }
  const owner = account("manager", "manager", "XORUS Studio");
  const admin = account("admin", "admin", "Контроль");
  db.run("UPDATE sessions SET confirmed=1 WHERE user_id=?", admin);
  const approved = [
    account("maker", "maker", "Север"),
    account("maker", "alternate", "Луч"),
  ];
  for (const [i, id] of approved.entries()) {
    db.run(
      "UPDATE users SET about=?,verified_by=? WHERE id=?",
      i ? "Формы и интеграции" : "Адаптив и каталоги",
      admin,
      id,
    );
    db.run(
      "INSERT INTO portfolio_items(user_id,title,voluntary,client_consent) VALUES(?,?,1,1)",
      id,
      i ? "Личная учебная панель" : "Каталог изделий",
    );
  }
  const talents = (): Talent[] =>
    db.q(
      `SELECT u.id,u.name,u.about,p.title AS portfolio FROM users u JOIN portfolio_items p ON p.user_id=u.id
 WHERE u.id IN (?,?) AND u.role='teen' AND u.status='active' AND u.age_band='18+' AND u.consent=1 AND u.age_verified_at>0 AND u.verified_by=? AND p.voluntary=1 AND p.client_consent=1 AND coalesce(u.locked_until,0)<=?`,
      ...approved,
      admin,
      Date.now(),
    );
  const companies = [
    ["Бюро «Контур»", "Казань", "Запросы на мебель теряются в переписке"],
    ["Школа «Высота»", "Томск", "Нужна запись на занятия"],
    ["Цех «Модуль»", "Пермь", "Покупатели не находят характеристики изделий"],
  ];
  for (const [i, [name, city, problem]] of companies.entries()) {
    const client = account(
      "client",
      i ? "client" + (i + 1) : "client",
      "Учебный клиент " + (i + 1),
    );
    const res = await db.fetch(
      new Request("http://localhost/api/radar/companies", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + tokens.manager,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          city,
          niche: industries[i],
          issues: problem,
          contactName: "demo-" + (i + 1) + "@example.invalid",
        }),
      }),
    );
    if (!res.ok)
      throw Error("Radar seed " + res.status + " " + (await res.text()));
    const { id } = (await res.json()) as { id: number };
    const job: Job = {
      id,
      title: name,
      sector: industries[i],
      rev: 0,
      rounds: 0,
      stage: "lead",
      events: [],
      versions: [],
    };
    db.run(
      "INSERT INTO pilot_jobs VALUES(?,?,?,?)",
      id,
      owner,
      client,
      JSON.stringify(job),
    );
  }
  function visible(uid: number, role: Role, talent: Talent[], id?: number) {
    const rows = db.q(
      `SELECT j.*,r.city,r.contact_name,r.issues FROM pilot_jobs j JOIN radar_companies r ON r.id=j.id AND r.user_id=j.manager WHERE (? IS NULL OR j.id=?)`,
      id ?? null,
      id ?? null,
    );
    return rows.flatMap((row) => {
      if (
        (role === "manager" && uid !== row.manager) ||
        (role === "client" && uid !== row.client)
      )
        return [];
      const job: Job = JSON.parse(row.state),
        view = project(job, role, uid, talent);
      if (!view) return [];
      if (role === "manager")
        view.company = {
          city: row.city,
          contact: row.contact_name,
          problem: JSON.parse(row.issues).join(" · "),
        };
      return [{ job, view }];
    });
  }
  async function handle(req: Request) {
    try {
      const path = new URL(req.url).pathname;
      const match = /^\/api\/studio\/(\d{1,9})$/.exec(path);
      const read = req.method === "GET" && path === "/api/studio";
      ensure(
        read || (req.method === "POST" && match),
        "Страница не найдена",
        404,
      );
      let body: unknown;
      if (!read) {
        ensure(req.headers.get("content-type") === "application/json");
        const raw = await req.text();
        ensure(raw.length < 8192);
        try {
          body = JSON.parse(raw);
        } catch {
          throw new HttpError(400, "Некорректный JSON");
        }
      }
      const me = db.auth(req),
        role = users.get(me.id);
      ensure(
        role &&
          me.status === "active" &&
          me.age_band === "18+" &&
          me.consent === 1 &&
          me.age_verified_at,
        "Нет доступа",
        403,
      );
      if (role === "admin") db.requireConfirmedStaff(me);
      return db.tx(() => {
        const talent = talents();
        if (!read) {
          const id = Number(match![1]);
          exact(body, ["action", "data", "rev", "key"]);
          const { action, data, rev, key } = body;
          ensure(
            typeof key === "string" &&
              /^[a-zA-Z0-9-]{16,80}$/.test(key) &&
              Number.isSafeInteger(rev) &&
              data &&
              typeof data === "object" &&
              !Array.isArray(data),
          );
          const serialized = JSON.stringify([id, action, rev, data]);
          const replay = db.one(
            "SELECT request FROM pilot_requests WHERE actor=? AND key=?",
            me.id,
            key,
          );
          if (replay)
            ensure(serialized === replay.request, "Ключ уже использован", 409);
          else {
            const job = visible(me.id, role, talent, id)[0]?.job;
            ensure(job, "Нет такого проекта", 404);
            ensure(job.rev === rev, "Есть изменения. Обновите проект", 409);
            advance(
              job,
              role,
              action,
              data as Record<string, unknown>,
              talent,
              clock(),
            );
            db.run(
              "UPDATE pilot_jobs SET state=? WHERE id=?",
              JSON.stringify(job),
              id,
            );
            db.run(
              "UPDATE radar_companies SET stage=?,updated_at=? WHERE id=? AND user_id=?",
              ["closed", "lost"].includes(job.stage) ? "closed" : "working",
              clock(),
              id,
              owner,
            );
            db.run(
              "INSERT INTO pilot_requests VALUES(?,?,?)",
              me.id,
              key,
              serialized,
            );
          }
        }
        return Response.json({
          role,
          jobs: visible(me.id, role, talent).map((x) => x.view),
        } satisfies View);
      });
    } catch (e) {
      if (e instanceof HttpError)
        return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Ошибка стенда" }, { status: 500 });
    }
  }
  return { handle, tokens, db };
}
