// Synthetic, single-file private repository. No network, Git remotes, user-provided
// source, credentials or archives. The only producer is the approved Studio renderer.
import { createHash } from "node:crypto";
import { clientPage } from "../shared/studio-render";
import { photoIds, validateDoc } from "../shared/studio";
import type { XorusDB } from "../worker/src/index";
import type { Job, Role, Repository, SourceAction } from "./contract";
import { ensure, exact } from "./process";

type RecordRow = Repository & {
  manager: number;
  client: number;
  source: string;
  downloaded: number;
};
const sha = (source: string) =>
  createHash("sha256").update(source).digest("hex");
const active = (r: RecordRow, now: number) => !!r.accepted || r.expires > now;
const missing = "Нет доступной версии исходников";
function current(db: XorusDB, job: Job): RecordRow | undefined {
  const version = job.versions.at(-1);
  if (!version?.approved) return;
  return db.one(
    `SELECT r.* FROM pilot_repositories r JOIN pilot_jobs j ON j.id=r.project
 WHERE r.project=? AND r.version=? AND r.manager=j.manager AND r.client=j.client`,
    job.id,
    version.n,
  );
}
function valid(row: RecordRow) {
  ensure(row.digest === sha(row.source), "Контрольная сумма не совпадает", 409);
}
function render(job: Job) {
  const version = job.versions.at(-1);
  ensure(
    version?.approved && version.n === job.versions.length,
    "Сначала примите версию",
    409,
  );
  const doc = validateDoc(structuredClone(version.doc), 0);
  ensure(
    !photoIds(doc).length && !doc.contacts,
    "Внешние ресурсы и контакты запрещены",
    409,
  );
  const source = clientPage(doc, "").replace(
    '<meta charset="utf-8">',
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`,
  );
  ensure(
    source.includes('http-equiv="Content-Security-Policy"') &&
      Buffer.byteLength(source) <= 256 * 1024 &&
      !/<(?:script|iframe|object|embed|form|base|link)\b|\s(?:src|on\w+)=|href="(?!#)/i.test(
        source,
      ),
    "Допускается только автономный макет",
    409,
  );
  return source;
}
export function repositoryView(
  db: XorusDB,
  job: Job,
  role: Role,
  now: number,
): Repository | undefined {
  if (role !== "manager" && role !== "client") return;
  const r = current(db, job);
  if (!r || !active(r, now)) return;
  return {
    version: r.version,
    digest: r.digest,
    expires: r.expires,
    accepted: r.accepted,
  };
}
export function downloadSource(
  db: XorusDB,
  job: Job,
  uid: number,
  role: Role,
  digest: string,
  now: number,
) {
  const row = current(db, job);
  ensure(
    row &&
      role === "client" &&
      row.client === uid &&
      row.digest === digest &&
      active(row, now),
    missing,
    404,
  );
  valid(row);
  db.run(
    "UPDATE pilot_repositories SET downloaded=? WHERE project=? AND version=?",
    now,
    job.id,
    row.version,
  );
  db.run(
    "INSERT INTO pilot_audit(at,actor,project,action,object) VALUES(?,?,?,?,?)",
    now,
    uid,
    job.id,
    "source.download",
    row.version,
  );
  return new Response(row.source, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="index.html"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

export function moveSource(
  db: XorusDB,
  job: Job,
  uid: number,
  role: Role,
  action: SourceAction,
  data: unknown,
  now: number,
) {
  ensure(
    (job.stage === "accepted" || job.stage === "delivered") &&
      role === (action === "claimSource" ? "client" : "manager"),
    "Действие недоступно",
    403,
  );
  const row = current(db, job);
  const n = job.versions.length;
  if (action === "offerSource") {
    exact(data, ["confirmed"]);
    ensure(data.confirmed === true);
    ensure(!row || !active(row, now), "Передача уже оформлена", 409);
    const source = render(job);
    db.run(
      `INSERT INTO pilot_repositories(project,version,manager,client,digest,source,expires)
 SELECT id,?,manager,client,?,?,? FROM pilot_jobs WHERE id=? AND manager=?
 ON CONFLICT(project,version) DO UPDATE SET expires=excluded.expires,downloaded=0
 WHERE pilot_repositories.accepted=0 AND pilot_repositories.digest=excluded.digest
 AND pilot_repositories.client=excluded.client AND pilot_repositories.manager=excluded.manager`,
      n,
      sha(source),
      source,
      now + 72 * 3600000,
      job.id,
      uid,
    );
    const offered = current(db, job);
    ensure(
      offered && active(offered, now) && !offered.accepted,
      "Не удалось зафиксировать ревизию",
      409,
    );
    valid(offered);
  } else {
    exact(data, ["confirmed", "digest"]);
    ensure(
      row &&
        active(row, now) &&
        !row.accepted &&
        row.digest === data.digest &&
        data.confirmed === true,
      "Приглашение недействительно",
      409,
    );
    if (action === "claimSource") {
      ensure(
        row.client === uid && row.downloaded > 0,
        "Сначала скачайте исходники",
        409,
      );
      valid(row);
      db.run(
        "UPDATE pilot_repositories SET accepted=?,expires=0 WHERE project=? AND version=?",
        now,
        job.id,
        n,
      );
    } else {
      ensure(
        action === "revokeSource" && row.manager === uid,
        "Нет доступа",
        403,
      );
      db.run(
        "UPDATE pilot_repositories SET expires=0,downloaded=0 WHERE project=? AND version=?",
        job.id,
        n,
      );
    }
  }
  job.rev++;
  job.events.push({ action, role, at: now, version: n });
}
