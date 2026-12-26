type Insets = { top?: number; bottom?: number };
type Listener = () => void;

interface TelegramWebApp {
  initData?: string;
  platform?: string;
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  onEvent?(event: string, listener: Listener): void;
  offEvent?(event: string, listener: Listener): void;
  BackButton?: {
    show(): void;
    hide(): void;
    onClick(listener: Listener): void;
    offClick(listener: Listener): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

function webApp() {
  const tg = window.Telegram?.WebApp;
  return tg?.initData || tg?.platform ? tg : undefined;
}

export function initTelegramWebApp() {
  const tg = webApp();
  if (!tg) return;

  const root = document.documentElement;
  const events = ["safeAreaChanged", "contentSafeAreaChanged", "fullscreenChanged", "viewportChanged"];
  const syncInsets = () => {
    for (const edge of ["top", "bottom"] as const) {
      const device = tg.safeAreaInset?.[edge] ?? 0;
      const content = tg.contentSafeAreaInset?.[edge] ?? 0;
      root.style.setProperty("--tg-safe-" + edge, (device + content) + "px");
    }
  };
  root.classList.add("is-tg-webapp");
  syncInsets();
  for (const event of events) tg.onEvent?.(event, syncInsets);
  tg.ready();
  tg.expand();
  // Older clients can reject custom header colors.
  try { tg.setHeaderColor?.("#ffffff"); } catch {}
  try { tg.setBackgroundColor?.("#ffffff"); } catch {}

  return () => {
    for (const event of events) tg.offEvent?.(event, syncInsets);
    root.classList.remove("is-tg-webapp");
    root.style.removeProperty("--tg-safe-top");
    root.style.removeProperty("--tg-safe-bottom");
  };
}

export function syncTelegramBackButton(route: string) {
  const button = webApp()?.BackButton;
  if (!button) return;
  if (route === "/") {
    button.hide();
    return;
  }
  const back = () => { window.location.hash = "#/"; };
  button.onClick(back);
  button.show();
  return () => {
    button.offClick(back);
    button.hide();
  };
}
