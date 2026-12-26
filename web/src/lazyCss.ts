const pending = new Map<string, Promise<void>>();
let styles: Record<string, string> | undefined;

export function loadChunkCss(chunkName: string): Promise<void> {
  const existing = pending.get(chunkName);
  if (existing) return existing;
  if (typeof document === "undefined") return Promise.resolve();
  if (!styles) {
    const meta = document.head.querySelector<HTMLMetaElement>('meta[name="xorus-css"]');
    if (!meta) return Promise.resolve();
    try { styles = JSON.parse(meta.content); }
    catch { return Promise.resolve(); }
  }
  const href = styles?.[chunkName];
  if (typeof href !== "string") return Promise.resolve();
  const ready = new Promise<void>(resolve => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    const timeout = setTimeout(resolve, 2500);
    link.onload = link.onerror = () => {
      clearTimeout(timeout);
      resolve();
    };
    document.head.append(link);
  });
  pending.set(chunkName, ready);
  return ready;
}

export async function withChunkCss<T>(name: string, module: Promise<T>): Promise<T> {
  const [loaded] = await Promise.all([module, loadChunkCss(name)]);
  return loaded;
}
