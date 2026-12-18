import {photoContact} from "../../shared/safety";
// ?api= только для локальной разработки: иначе ссылка вида ?api=https://чужой-сервер увела бы пароль и вход
const qsRaw = new URLSearchParams(location.search).get("api");
const qsApi = qsRaw && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(qsRaw) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? qsRaw : null;
export const API = (qsApi || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const KEY = "xorus-token-v1";
export const auth = {
  get token() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } },
  set(t: string) {
    if(t!==auth.token)writes.clear();
    try{if(t!==auth.token)for(const k of Object.keys(sessionStorage))if(k.startsWith("xorus-draft:"))sessionStorage.removeItem(k);}catch{}
    try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); syncFileCache(t); } catch {} },
};
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
// A failed connection may hide a successful write. Reuse its nonce on explicit retry.
// Never retry POST automatically or retain credentials or bodies on disk.
const writes=new Map<string,{id:string;promise?:Promise<any>}>();
export function call<T = any>(path:string,body?:unknown):Promise<T>{
  const protectedWrite=body!==undefined&&/^\/(tasks|chats\/\d+\/(messages|offers))$/.test(path);
  const key=protectedWrite?JSON.stringify([path,body]):"";
  const entry=writes.get(key)??{id:protectedWrite?crypto.randomUUID():""};
  if(entry.promise)return entry.promise;
  const controller=new AbortController();
  const timeout=body===undefined||protectedWrite||path==="/preferences"?setTimeout(()=>controller.abort(),15000):undefined;
  const request=requestJSON<T>(path,protectedWrite?{...body as object,requestId:entry.id}:body,controller.signal)
    .then(result=>{if(writes.get(key)===entry)writes.delete(key);return result;})
    .catch(error=>{
      if(writes.get(key)===entry){
        if(error instanceof ApiError&&error.status>0&&error.status<500)writes.delete(key);
        else setTimeout(()=>{if(writes.get(key)===entry&&!entry.promise)writes.delete(key);},300000);
      }
      throw error;
    }).finally(()=>{clearTimeout(timeout);entry.promise=undefined;});
  if(protectedWrite){entry.promise=request;writes.set(key,entry);}
  return request;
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
export function readFeed(signal: AbortSignal, retrying: () => void, guest:boolean) {
  const path=guest?"/public/tasks":"/tasks";
  const token=auth.token;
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
        const feed = await requestJSON<any>(second ? path+"?retry=1" : path, undefined, requests.signal);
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
      if(!guest&&auth.token!==token){cancel();return;}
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
    if(photoContact(result.data.text))throw new ApiError(400,"Похоже, на фото есть телефон, ссылка или ник. Закрой контакты перед отправкой.");
  } finally {await worker.terminate();}
}
let scanning=false;
export async function uploadPhoto(f: File, kind: "chat" | "deal" | "evidence" | "appeal" | "avatar", refId?: number, text?: string) {
  const token=auth.token;
  const data=await compressImage(f);
  if(kind!=="evidence" && kind!=="appeal"){
    if(scanning)throw new ApiError(409,"Дождись проверки предыдущего фото.");
    scanning=true;
    const timeoutError=new ApiError(503,"Не удалось проверить фото. Оно не отправлено. Проверь подключение и повтори.");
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
  return call<any>("/files",{kind,refId,data,text});
}
