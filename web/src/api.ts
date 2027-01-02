import {chatFileLimit} from "../../shared/delivery";
import {photoContact} from "../../shared/safety";
// ?api= только для локальной разработки: иначе ссылка вида ?api=https://чужой-сервер увела бы пароль и вход
const qsRaw = new URLSearchParams(location.search).get("api");
const qsApi = qsRaw && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(qsRaw) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? qsRaw : null;
export const API = (qsApi || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const KEY = "xorus-token-v1";
let sessionToken = "";
try {
  sessionToken = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? "";
  if (sessionToken) sessionStorage.setItem(KEY, sessionToken);
} catch { /* Storage might be unavailable. */ }
try { localStorage.removeItem(KEY); } catch { /* No persistent storage to clear. */ }

export const auth = {
  get token() { return sessionToken; },
  set(t: string) {
    const changed = t !== sessionToken;
    sessionToken = t;
    try {
      if (changed) for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith("xorus-search-cats:") || k.startsWith("xorus-draft:") || (!t && k.startsWith("xorus-filters:"))) sessionStorage.removeItem(k);
      }
      if (t) sessionStorage.setItem(KEY, t);
      else sessionStorage.removeItem(KEY);
    } catch { /* This session still works in memory. */ }
    syncFileCache(t);
  },
};
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export function previewUrl(token: string) {
  const base = API.replace(/\/api$/, "");
  return (base || location.origin) + "/preview/" + encodeURIComponent(token);
}

export async function call<T = any>(path: string, body?: unknown, method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"): Promise<T> {
  const controller = new AbortController();
  const timed = path.includes("/studio") || path === "/ai/consult" || (method ?? (body === undefined ? "GET" : "POST")) === "GET";
  const timeout = timed ? setTimeout(() => controller.abort(), 15000) : undefined;
  try { return await requestJSON<T>(path, body, controller.signal, method); }
  finally { clearTimeout(timeout); }
}

async function requestJSON<T>(path: string, body: unknown, signal: AbortSignal, explicitMethod?: string): Promise<T> {
  const method = explicitMethod || (body === undefined ? "GET" : "POST");
  const reading = method === "GET" || (method === "DELETE" && body === undefined);
  const isPublic = path === "/auth/owner-login" || (reading && path === "/health") || path.startsWith("/public/");
  // Avoid a CORS preflight on anonymous reads. Never send a session to public routes.
  const headers: Record<string,string> = {};
  if (!reading) headers["Content-Type"] = "application/json";
  if (!isPublic && auth.token) headers.Authorization = "Bearer " + auth.token;
  let r: Response, raw: string;
  try {
    r = await fetch(API + path, { signal, method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    raw = await r.text();
  } catch {
    throw new ApiError(0, navigator.onLine === false ? "Нет подключения к интернету." :
      signal.aborted ? "Сервер не ответил за 15 секунд." : "Не удалось связаться с сервером XORUS.");
  }
  let j: any = null; try { j = JSON.parse(raw); } catch {}
  if (!r.ok) {
    if (r.status === 401 && auth.token && headers.Authorization === "Bearer " + auth.token) { auth.set(""); window.dispatchEvent(new Event("xorus-logout")); }
    if (r.status===503 && r.headers.get("X-Xorus-Busy")==="1") throw new ApiError(503,"Сервер занят. Попробуй ещё раз через несколько секунд.");
    if (r.status === 429) throw new ApiError(429, j?.error || "Слишком много запросов. Попробуй чуть позже.");
    if (r.status === 503 && j?.error && (path === "/auth/owner-login" || j?.error?.startsWith?.("Проверка безопасности") || j?.error?.startsWith?.("Новые сделки временно на паузе"))) throw new ApiError(503,j.error);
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
// The image and recognized text stay on this device until preflight succeeds.
async function scanPhoto(data:string){
  const img=new Image();
  img.src="data:image/jpeg;base64,"+data;
  await img.decode();
  const cv=document.createElement("canvas");
  cv.width=img.naturalWidth; cv.height=img.naturalHeight;
  const ctx=cv.getContext("2d")!;
  ctx.drawImage(img,0,0);
  const {default:jsQR}=await import("jsqr");
  if(jsQR(ctx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height,{inversionAttempts:"attemptBoth"}))
    throw new ApiError(400,"На фото найден QR-код. Закрой его и выбери фото ещё раз.");
  const {createWorker,OEM,PSM}=await import("tesseract.js");
  const root=new URL("assets/ocr/",document.baseURI).href;
  const worker=await createWorker(["rus","eng"],OEM.LSTM_ONLY,{
    workerPath:root+"worker.min.js",workerBlobURL:false,corePath:root+"core.js",
    langPath:root.slice(0,-1),cachePath:"xorus-ocr-v1",errorHandler:()=>{}
  });
  try {
    await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
    const result=await worker.recognize(cv);
    if(photoContact(result.data.text))throw new ApiError(400,"Возможные контакты на фото. Скрой телефон, ссылку или ник.");
  } finally {await worker.terminate();}
}
let scanning=false;
export async function uploadPhoto(f: File, kind: "chat" | "deal" | "evidence" | "appeal" | "avatar", refId?: number, text?: string) {
  const token=auth.token;
  const data=await compressImage(f);
  if(kind!=="evidence" && kind!=="appeal"){
    if(scanning)throw new ApiError(409,"Дождись проверки предыдущего фото.");
    scanning=true;
    const timeoutError=new ApiError(503,"Ошибка проверки. Фото не отправлено.");
    let timeout:number|undefined;
    window.dispatchEvent(new CustomEvent("xorus-scan",{detail:true}));
    try{
      await Promise.race([scanPhoto(data),new Promise<never>((_,reject)=>{timeout=window.setTimeout(()=>reject(timeoutError),45000);})]);
    }catch(e){throw e instanceof ApiError?e:timeoutError;}
    finally{
      clearTimeout(timeout); scanning=false;
      window.dispatchEvent(new CustomEvent("xorus-scan",{detail:false}));
    }
  }
  if(auth.token!==token)throw new ApiError(400,"Аккаунт изменился. Выбери фото ещё раз.");
  return call<any>("/files",{kind,refId,data,text,...(kind==="chat" ? {filename:"photo.jpg",mime:"image/jpeg"} : {})});
}

export async function uploadChatAttachment(f: File, refId: number) {
  if (/\.(jpe?g|png|heic|heif|webp)$/i.test(f.name) && (!f.type || /^image\/(jpeg|png|heic|heif|webp)$/i.test(f.type)))
    return uploadPhoto(f, "chat", refId);
  if (!f.size || f.size > chatFileLimit) throw new ApiError(400,"Выбери непустой файл до 1 МБ");
  const token = auth.token;
  const bytes = new Uint8Array(await f.arrayBuffer());
  let binary = "";
  for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  if (auth.token !== token) throw new ApiError(400,"Аккаунт изменился. Выбери файл ещё раз.");
  return call("/files",{kind:"chat",refId,document:true,filename:f.name,mime:f.type,data:btoa(binary)});
}

export type PublicUser = {
  id: number; name: string; bio: string; verified: boolean; badges: string[]; cardTier: string;
  rating: number | null; reviewsCount: number; completedDeals: number; repeatDealsCount: number; repeatDeals?: number;
  portfolio: {title: string; description: string}[];
  reviews: {name: string; rating: number; comment: string; date: number}[];
};
export const publicUser = (id: number) => call<PublicUser>("/public/users/" + id);
export const profileUrl = (id: number) => API.replace(/\/api$/, "") + "/u/" + id;

export type Task = {
  id: number; title: string; desc: string; price: number; days: number;
  responsesCount: number; responsesLimit: number; responsesFull: boolean;
  customerPaidDeals: number; customerAvgReplyMin: number | null;
};
export type ResponseStatus = "new" | "viewed" | "shortlisted" | "declined";
export type TermsInput = { scope: string; price: number; days: number; revisions: number };
export type DealTerms = TermsInput & {
  proposedBy: number; proposedAt: number; confirmedBy: number | null; confirmedAt: number | null;
};
export type Deal = { id: number; stage: string; amount: number; days: number; terms: DealTerms | null };
export type Chat = {
  id: number; responseStatus: ResponseStatus | "closed" | null;
  pairCompletedDeals: number; isRepeatPair: boolean; withdrawn: boolean;
  responseSample: string | null; responseQuestion: string | null;
  responsePlan: string | null; responseExperience: string | null;
  terms: DealTerms | null; deal: Deal | null; previousDeals: number; repeatClient: boolean;
};
export type TaskResponse = {
  text?: string; amount?: number; days?: number; question?: boolean | string; sample?: string; clarifyingQuestion?: string; plan?: string; experience?: string;
};
export const respondToTask = (id: number, body: TaskResponse) =>
  call<{chatId: number}>(`/tasks/${id}/respond`, body);
export const setResponseStatus = (id: number, status: ResponseStatus) =>
  call<{ok: true; responseStatus: ResponseStatus}>(`/chats/${id}/response-status`, {status});
export const proposeTerms = (id: number, body: TermsInput | {result:string; amount:number; days:number; revisions:number}) =>
  call<{ok: true; terms: DealTerms}>(`/chats/${id}/terms`, body);
export const confirmTerms = (id: number) =>
  call<{ok: true; terms: DealTerms}>(`/chats/${id}/terms/confirm`, {});

export async function exportMyData() {
  const data = await call("/me/export");
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "xorus-my-data.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
