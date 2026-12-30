import { repositoryView, moveSource, downloadSource } from "./repository";
import { sourceActions, type SourceAction } from "./contract";
import { prepareFile, transfer, fileList } from "./files";
import { openStorage } from "./storage";
import { authorize, login } from "./auth";
import { HttpError } from "../worker/src/payments";
import { advance, ensure, exact, project } from "./process";
import { type Role, type Talent, type Job, type View } from "./contract";

export async function createStand(dir: string, clock = Date.now) {
  const runtime = await openStorage(dir);
  const db = runtime.api;
  const talents = (): Talent[] =>
    db.q(
      `SELECT u.id,u.name,u.about,min(p.title) AS portfolio FROM users u
 JOIN pilot_members m ON m.uid=u.id AND m.role='maker' AND m.active=1
 JOIN pilot_members reviewer ON reviewer.uid=u.verified_by AND reviewer.role='admin' AND reviewer.active=1
 JOIN portfolio_items p ON p.user_id=u.id AND p.voluntary=1 AND p.client_consent=1
 WHERE u.role='teen' AND u.demo=0 AND u.status='active' AND u.age_band='18+' AND u.consent=1 AND u.age_verified_at>0 AND length(u.verified_email)>0 AND coalesce(u.locked_until,0)<=?
 GROUP BY u.id ORDER BY u.id`,
      Date.now(),
    );
  function visible(uid: number, role: Role, talent: Talent[], id?: number) {
    const rows = db.q(
      `SELECT j.*,(SELECT name FROM users WHERE id=j.client) AS recipient,r.city,r.contact_name,r.issues FROM pilot_jobs j JOIN radar_companies r ON r.id=j.id AND r.user_id=j.manager WHERE (? IS NULL OR j.id=?)`,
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
          recipient: row.recipient,
          city: row.city,
          contact: row.contact_name,
          problem: JSON.parse(row.issues).join(" · "),
        };
      if (role !== "admin") view.files = fileList(db, job, role, uid, clock());
      view.repository = repositoryView(db, job, role, clock());
      return [{ job, view }];
    });
  }
  async function handle(req: Request) {
    try {
      const path = new URL(req.url).pathname;
      const sourceMatch =
        /^\/api\/studio\/([1-9]\d{0,8})\/source\/([a-f0-9]{64})$/.exec(path);
      if (sourceMatch && req.method === "GET")
        return db.tx(() => {
          const { me, role } = authorize(db, req);
          const job = visible(me.id, role, talents(), Number(sourceMatch[1]))[0]
            ?.job;
          ensure(job, "Нет такого проекта", 404);
          return downloadSource(db, job, me.id, role, sourceMatch[2], clock());
        });
      const fileMatch =
        /^\/api\/studio\/([1-9]\d{0,8})\/files(?:\/([1-9]\d{0,8})(?:\/(release|revoke))?)?$/.exec(
          path,
        );
      if (fileMatch) {
        // Check membership before decoding; recheck session and project after asynchronous work.
        const { me, role } = authorize(db, req);
        const job = visible(me.id, role, talents(), Number(fileMatch[1]))[0]
          ?.job;
        ensure(job && role !== "admin", "Нет такого проекта", 404);
        if (!fileMatch[2])
          ensure(
            role === "manager" || role === "maker",
            "Загрузка запрещена",
            403,
          );
        const file = await prepareFile(req, fileMatch);
        return db.tx(() => {
          const { me, role } = authorize(db, req);
          const talent = talents();
          const active = visible(me.id, role, talent, file.project)[0]?.job;
          ensure(active, "Нет такого проекта", 404);
          return (
            transfer(db, active, role, me.id, file, clock()) ??
            Response.json({
              role,
              jobs: visible(me.id, role, talent).map((x) => x.view),
            } satisfies View)
          );
        });
      }
      const match = /^\/api\/studio\/(\d{1,9})$/.exec(path);
      const signIn = req.method === "POST" && path === "/api/studio/login";
      if (req.method === "POST" && path === "/api/studio/logout") {
        return await db.fetch(
          new Request("http://localhost/api/auth/logout", {
            method: "POST",
            headers: { Authorization: req.headers.get("Authorization") || "" },
            body: "{}",
          }),
        );
      }
      const read = req.method === "GET" && path === "/api/studio";
      ensure(
        read || signIn || (req.method === "POST" && match),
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
      if (signIn) return await login(db, body);
      return db.tx(() => {
        const { me, role } = authorize(db, req);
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
          const job = visible(me.id, role, talent, id)[0]?.job;
          ensure(job, "Нет такого проекта", 404);
          const replay = db.one(
            "SELECT request FROM pilot_requests WHERE actor=? AND key=?",
            me.id,
            key,
          );
          if (replay)
            ensure(serialized === replay.request, "Ключ уже использован", 409);
          else {
            ensure(job.rev === rev, "Есть изменения. Обновите проект", 409);
            if (
              typeof action === "string" &&
              Object.hasOwn(sourceActions, action)
            )
              moveSource(
                db,
                job,
                me.id,
                role,
                action as SourceAction,
                data,
                clock(),
              );
            else
              advance(
                job,
                role,
                action,
                data as Record<string, unknown>,
                talent,
                clock(),
              );
            if (action === "deliver" || action === "receipt") {
              ensure(
                repositoryView(db, job, "client", clock())?.accepted,
                "Клиент должен принять владение исходниками",
                409,
              );
              ensure(
                fileList(db, job, "client", 0, clock()).length > 0,
                "Передайте хотя бы один файл с действующим доступом",
                409,
              );
            }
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
              db.one("SELECT manager FROM pilot_jobs WHERE id=?", id).manager,
            );
            db.run(
              "INSERT INTO pilot_audit(at,actor,project,action,object) VALUES(?,?,?,?,?)",
              clock(),
              me.id,
              id,
              action,
              job.rev,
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
  return { handle, db, close: runtime.close };
}
