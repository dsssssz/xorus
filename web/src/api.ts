// ?api= только для локальной разработки: иначе ссылка вида ?api=https://чужой-сервер увела бы пароль и вход
const qsRaw = new URLSearchParams(location.search).get("api");
const qsApi = qsRaw && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(qsRaw) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? qsRaw : null;
export const API = (qsApi || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const KEY = "xorus-token-v1";
export const auth = {
  get token() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } },
  set(t: string) { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); syncFileCache(t); } catch {} },
};
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export async function call<T = any>(path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = body === undefined ? setTimeout(() => controller.abort(), 15000) : undefined;
  try { return await requestJSON<T>(path, body, controller.signal); }
  finally { clearTimeout(timeout); }
}

async function requestJSON<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
  const reading = body === undefined;
  const isPublic = reading && (path === "/health" || path.startsWith("/public/"));
  // Avoid a CORS preflight on anonymous reads. Never send a session to public routes.
  const headers: Record<string,string> = {};
  if (!reading) headers["Content-Type"] = "application/json";
  if (!isPublic && auth.token) headers.Authorization = "Bearer " + auth.token;
  let r: Response, raw: string;
  try {
    r = await fetch(API + path, { signal, method: reading ? "GET" : "POST", headers, body: reading ? undefined : JSON.stringify(body) });
    raw = await r.text();
  } catch {
    throw new ApiError(0, navigator.onLine === false ? "Нет подключения к интернету." :
      signal.aborted ? "Сервер не ответил за 15 секунд." : "Не удалось связаться с сервером XORUS.");
  }
  let j: any = null; try { j = JSON.parse(raw); } catch {}
  if (!r.ok) {
    if (r.status === 401 && !isPublic) { auth.set(""); window.dispatchEvent(new Event("xorus-logout")); }
    if (r.status === 429) throw new ApiError(429, j?.error || "Слишком много запросов. Попробуй чуть позже.");
    if (r.status === 503 && j?.error?.startsWith?.("Проверка безопасности")) throw new ApiError(503,j.error);
    if (r.status >= 500) throw new ApiError(r.status, "Сервер XORUS временно недоступен (" + r.status + ").");
    if (j === null) throw new ApiError(r.status, "Не удалось выполнить запрос (" + r.status + ").");
    throw new ApiError(r.status, j.error || "Ошибка " + r.status);
  }
  if (j === null || typeof j !== "object") throw new ApiError(502, "Не удалось прочитать ответ сервера.");
  return j as T;
}

// A slow first connection can stall before the server sees the GET. Give a second
// read a chance while the first is still pending. Both share the original deadline.
export function readPublicFeed(signal: AbortSignal, retrying: () => void) {
  const requests = new AbortController();
  const cancel = () => requests.abort();
  signal.addEventListener("abort", cancel, {once:true});
  const deadline = setTimeout(cancel, 15000);
  let timer: ReturnType<typeof setTimeout>;
  const result = new Promise<any>((resolve,reject) => {
    let second = false, pending = 0;
    async function read() {
      pending++;
      try {
        const feed = await requestJSON<any>(second ? "/public/tasks?retry=1" : "/public/tasks", undefined, requests.signal);
        if (!Array.isArray(feed.tasks) || !feed.stats) throw new ApiError(502, "Не удалось загрузить список задач.");
        resolve(feed);
      } catch (error) {
        pending--;
        if (requests.signal.aborted || !navigator.onLine || !(error instanceof ApiError) ||
            (error.status !== 0 && error.status < 500)) return reject(error);
        if (!second) {
          clearTimeout(timer);
          timer = setTimeout(retry, 750);
        } else if (!pending) reject(error);
      }
    }
    function retry() {
      if (requests.signal.aborted || second) return;
      second = true;
      retrying();
      void read();
    }
    timer = setTimeout(retry, 4500);
    requests.signal.addEventListener("abort", () => reject(new ApiError(0,"Сервер не ответил за 15 секунд.")), {once:true});
    void read();
  });
  return result.finally(() => {
    clearTimeout(deadline);
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    cancel();
  });
}

const urlCache = new Map<number, Promise<string>>();
let fileSession = "";
function syncFileCache(token: string) {
  if (token === fileSession) return;
  fileSession = token;
  for (const pending of urlCache.values()) pending.then(url => URL.revokeObjectURL(url), () => {});
  urlCache.clear();
}
export function fileUrl(id: number): Promise<string> {
  const token = auth.token;
  syncFileCache(token);
  let p = urlCache.get(id);
  if (!p) {
    p = fetch(API + "/files/" + id, { headers: token ? { Authorization: "Bearer " + token } : {} })
      .then((r) => { if (!r.ok) throw new ApiError(r.status, "Фото недоступно"); return r.blob(); })
      .then((b) => URL.createObjectURL(b));
    p.catch(() => { if (urlCache.get(id) === p) urlCache.delete(id); });
    urlCache.set(id, p);
  }
  return p;
}
// Сжатие на телефоне: любое фото (jpeg/png/webp/heic) перерисовывается в canvas → JPEG до 1 МБ. Перерисовка убирает EXIF и GPS; сервер вычищает ещё раз.
export async function compressImage(f: File): Promise<string> {
  if (!/^image\//.test(f.type) && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)) throw new ApiError(400, "Можно загрузить только фото");
  let src: any;
  try { src = await createImageBitmap(f, { imageOrientation: "from-image" } as any); }
  catch {
    src = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new ApiError(400, "Не получилось открыть фото. Попробуй JPEG или PNG")); i.src = URL.createObjectURL(f); });
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  for (const [max, q] of [[1600, 0.82], [1280, 0.75], [1024, 0.7], [800, 0.62]]) {
    const k = Math.min(1, max / Math.max(w0, h0)); const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    const ctx = cv.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(src, 0, 0, cv.width, cv.height);
    const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new ApiError(400, "Не получилось сжать фото"))), "image/jpeg", q));
    if (blob.size <= 1_000_000) { const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
  }
  throw new ApiError(400, "Фото слишком большое");
}
/** QR-код на фото: проверка на телефоне перед отправкой (jsQR). Сервер ей не доверяет вслепую, но по ней фото уходит модератору */
async function hasQr(data: string): Promise<boolean> {
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = data.startsWith("data:") ? data : "data:image/jpeg;base64," + data; });
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)); const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const ctx = cv.getContext("2d")!; ctx.drawImage(img, 0, 0, w, h);
    const { default: jsQR } = await import("jsqr");
    return !!jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" });
  } catch { return false; }
}
export async function uploadPhoto(f: File, kind: "chat" | "deal" | "evidence" | "appeal" | "avatar", refId?: number, text?: string) {
  const data = await compressImage(f);
  const qr = kind === "evidence" || kind === "appeal" ? false : await hasQr(data);
  return call<any>("/files", { kind, refId, data, text, ...(qr ? { qr: true } : {}) });
}
