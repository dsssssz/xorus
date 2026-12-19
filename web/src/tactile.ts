// Specular cursor light + tactile surface tracker (desktop fine pointer only, 0% CPU at rest)
const TACTILE_SEL = [
  ".btn",
  ".filters-button",
  ".xwallet-swatch",
  ".xwallet-flip-btn",
  ".sort-reset",
  ".tcard-cta",
  ".feed .market-switch a",
  ".feed .discovery-tabs button",
  ".category-scroll .chip",
  ".sort-pill",
  ".market-tabs button",
  ".seg button",
].join(",");

let initialized = false;

export function initTactileSurface() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let activeEl: HTMLElement | null = null;
  let pendingX = 0;
  let pendingY = 0;
  let raf = 0;

  const clearActive = () => {
    if (activeEl) {
      activeEl.removeAttribute("data-tactile-hot");
      activeEl = null;
    }
  };

  const flush = () => {
    raf = 0;
    if (!activeEl || !activeEl.isConnected) {
      activeEl = null;
      return;
    }
    const r = activeEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const x = Math.max(0, Math.min(r.width, pendingX - r.left));
    const y = Math.max(0, Math.min(r.height, pendingY - r.top));
    activeEl.style.setProperty("--btn-mx", x.toFixed(1) + "px");
    activeEl.style.setProperty("--btn-my", y.toFixed(1) + "px");
  };

  document.addEventListener(
    "pointermove",
    (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !fineHover.matches || reduced.matches) {
        clearActive();
        return;
      }
      const target = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(TACTILE_SEL) ?? null;
      if (target !== activeEl) {
        if (activeEl) activeEl.removeAttribute("data-tactile-hot");
        activeEl = target;
        if (activeEl) activeEl.setAttribute("data-tactile-hot", "1");
      }
      if (!activeEl) return;
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (!raf) raf = requestAnimationFrame(flush);
    },
    { passive: true }
  );

  document.addEventListener("pointerleave", clearActive, { passive: true });
  window.addEventListener("blur", clearActive, { passive: true });
}
