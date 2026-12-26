import { call } from "./api";

/* ---------------- Sync helper (cross-device favorites/interests/settings/drafts) ---------------- */
const syncTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function pushUserSync(uid: number, patch: { favorites?: number[]; interests?: string[]; settings?: Record<string, unknown>; drafts?: Record<string, unknown> }) {
  if (!uid) return;
  const key = "sync:" + uid + ":" + Object.keys(patch).sort().join(",");
  const prev = syncTimers.get(key);
  if (prev) clearTimeout(prev);
  syncTimers.set(key, setTimeout(() => {
    syncTimers.delete(key);
    call("/me/sync", patch).catch(() => {});
  }, 450));
}

export async function pullUserSync(uid: number) {
  if (!uid) return null;
  try {
    return await call<{ favorites: number[]; interests: string[]; settings: Record<string, unknown>; drafts: Record<string, unknown>; updatedAt: number }>("/me/sync");
  } catch {
    return null;
  }
}
