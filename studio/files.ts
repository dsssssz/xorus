import type { XorusDB } from "../worker/src/index";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { ensure } from "./process";
import { HttpError } from "../worker/src/payments";
import { fileLimit, type Job, type Role, type Attachment } from "./contract";

const allowed = ["text/plain", "image/png", "image/jpeg"];
const columns = "id,version,mime,bytes,expires,revoked";
type FileRow = Attachment & { owner: number; payload: Uint8Array };
const extension = (mime: string) =>
  mime === "text/plain" ? "txt" : mime === "image/png" ? "png" : "jpg";
export function fileList(
  db: XorusDB,
  job: Job,
  role: Role,
  uid: number,
  now: number,
): Attachment[] {
  if (role === "admin") return [];
  const rows = db.q(
    "SELECT " +
      columns +
      ",owner FROM pilot_files WHERE project=? ORDER BY id DESC",
    job.id,
  );
  return rows
    .filter((row) => canRead(row, job, role, uid, now))
    .map(({ owner, ...data }) => data);
}
function canRead(row: FileRow, job: Job, role: Role, uid: number, now: number) {
  if (role === "manager") return true;
  if (role === "maker") return row.owner === uid;
  return (
    role === "client" &&
    row.version === job.versions.at(-1)?.n &&
    ["accepted", "delivered", "warranty", "closed"].includes(job.stage) &&
    !row.revoked &&
    row.expires > now
  );
}
async function normalize(raw: Uint8Array, mime: string) {
  ensure(
    raw.length && raw.length <= fileLimit,
    "Файл пуст или больше 2 МиБ",
    413,
  );
  if (mime === "text/plain") {
    let text = "";
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    } catch {
      throw new HttpError(415, "Нужен текст UTF-8");
    }
    ensure(
      text.trim() &&
        !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|^#!|^%PDF-|-----BEGIN .*PRIVATE KEY|(?:пароль|password|api[_-]?key|secret|token)\s*[:=]|https?:\/\/\S*[?@#]/iu.test(
          text,
        ),
      "Проверьте текст, разметку и секреты",
      415,
    );
    return Buffer.from(text, "utf8");
  }
  try {
    const input = sharp(raw, { failOn: "warning", limitInputPixels: 8000000 });
    const meta = await input.metadata();
    if ("image/" + meta.format !== mime || (meta.pages ?? 1) > 1) throw Error();
    // Decode and encode again. Embedded files, trailing data and metadata are not forwarded.
    const image = await (
      mime === "image/png"
        ? input.rotate().png()
        : input.rotate().jpeg({ quality: 90 })
    ).toBuffer();
    if (image.length > fileLimit) throw Error();
    return image;
  } catch {
    throw new HttpError(415, "Проверьте формат и размеры изображения");
  }
}

export async function prepareFile(req: Request, match: RegExpExecArray) {
  const project = Number(match[1]),
    id = Number(match[2] || 0);
  const action = match[3] || (id ? "download" : "upload");
  ensure(
    req.method === (action === "download" ? "GET" : "POST"),
    "Недоступный метод",
    405,
  );
  const key = req.headers.get("Idempotency-Key") || "";
  const rev = Number(req.headers.get("X-Revision") ?? -1);
  if (action !== "download")
    ensure(
      /^[a-zA-Z0-9-]{16,80}$/.test(key) &&
        Number.isSafeInteger(rev) &&
        rev >= 0,
    );
  const mime = req.headers.get("content-type") || "";
  let payload: Buffer | undefined;
  if (action === "upload") {
    ensure(allowed.includes(mime), "Только TXT, JPEG и PNG", 415);
    ensure(
      Number(req.headers.get("content-length")) <= fileLimit,
      "Файл больше 2 МиБ",
      413,
    );
    payload = await normalize(new Uint8Array(await req.arrayBuffer()), mime);
  }
  const ttl = Number(req.headers.get("X-Hours"));
  if (action === "release")
    ensure(
      Number.isInteger(ttl) && ttl >= 1 && ttl <= 168,
      "Срок от 1 до 168 часов",
    );
  const signature = JSON.stringify([
    "file",
    project,
    id,
    action,
    rev,
    ttl,
    mime,
    payload && createHash("sha256").update(payload).digest("hex"),
  ]);
  return { project, id, action, rev, key, mime, payload, ttl, signature };
}

export function transfer(
  db: XorusDB,
  job: Job,
  role: Role,
  uid: number,
  file: Awaited<ReturnType<typeof prepareFile>>,
  now: number,
) {
  const { id, action, rev, key, mime, payload, ttl, signature } = file;
  const missing = "Нет такого файла";
  ensure(role !== "admin", missing, 404);
  const audit = (object: number) =>
    db.run(
      "INSERT INTO pilot_audit(at,actor,project,action,object) VALUES(?,?,?,?,?)",
      now,
      uid,
      job.id,
      "file." + action,
      object,
    );
  const row: FileRow | undefined = id
    ? db.one(
        "SELECT " +
          columns +
          ",owner,payload FROM pilot_files WHERE project=? AND id=?",
        job.id,
        id,
      )
    : undefined;
  if (action === "download") {
    ensure(row && canRead(row, job, role, uid, now), missing, 404);
    audit(row.id);
    return new Response(new Uint8Array(row.payload), {
      headers: {
        "Content-Disposition":
          'attachment; filename="XORUS-' +
          job.id +
          "-" +
          id +
          "." +
          extension(row.mime) +
          '"',
        "Content-Type": "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  ensure(
    role === "manager" || (role === "maker" && action === "upload"),
    "Нет прав на файл",
    403,
  );
  const replay = db.one(
    "SELECT request FROM pilot_requests WHERE actor=? AND key=?",
    uid,
    key,
  );
  if (replay) {
    ensure(signature === replay.request, "Ключ уже использован", 409);
    return;
  }
  ensure(job.rev === rev, "Проект изменился. Обновите карточку", 409);
  if (action === "upload") {
    const maker = role === "maker" && ["work", "fix"].includes(job.stage);
    const manager =
      role === "manager" &&
      ["accepted", "delivered", "warranty"].includes(job.stage);
    ensure(maker || manager, "Загрузка недоступна на этом этапе", 403);
    ensure(
      db.one("SELECT count(*) n FROM pilot_files WHERE project=?", job.id).n <
        32,
      "Лимит в 32 файла на проект",
      413,
    );
    audit(
      db.run(
        "INSERT INTO pilot_files(project,owner,version,mime,bytes,payload) VALUES(?,?,?,?,?,?)",
        job.id,
        uid,
        job.versions.length + Number(maker),
        mime,
        payload!.length,
        payload!,
      ),
    );
  } else {
    ensure(row && !row.revoked, missing, 404);
    if (action === "release") {
      ensure(
        job.versions.at(-1)?.n === row.version &&
          ["accepted", "delivered", "warranty"].includes(job.stage),
        "Можно передать только принятую версию",
        409,
      );
      db.run(
        "UPDATE pilot_files SET expires=? WHERE id=?",
        now + ttl * 3600000,
        id,
      );
    } else db.run("UPDATE pilot_files SET expires=0,revoked=1 WHERE id=?", id);
    audit(id);
  }
  db.run("INSERT INTO pilot_requests VALUES(?,?,?)", uid, key, signature);
  job.rev++;
  db.run(
    "UPDATE pilot_jobs SET state=? WHERE id=?",
    JSON.stringify(job),
    job.id,
  );
}
