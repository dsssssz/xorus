const qsApi = new URLSearchParams(location.search).get("api");
export const API = (qsApi || "https://xorus-api.pitlane-taksimaga.workers.dev") + "/api";
const KEY = "xorus-token-v1";
export const auth = {
  get token() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } },
  set(t: string) { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {} },
};
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export async function call<T = any>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API + path, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", ...(auth.token ? { Authorization: "Bearer " + auth.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError(0, "Нет связи с сервером. Проверь интернет."); }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) { auth.set(""); window.dispatchEvent(new Event("xorus-logout")); } throw new ApiError(r.status, j.error || "Ошибка " + r.status); }
  return j as T;
}
