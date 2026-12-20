import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { useSlidingBubble } from "./discovery";

type Pose = { x: number; y: number; width: number; height: number; stretch: number; pinch: number };
export type SilverMemory = { pose: Pose; target: Pose; time: number } | null;
const duration = 380;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Pull the upper and lower edges inwards between two rounded ends.
// The same outline clips the silver rim and its slightly inset reflection.
function outline(width: number, height: number, pinch: number, inset: number) {
  const cy = height / 2;
  const r = cy - inset;
  const left = Math.min(cy, width / 2), right = width - left;
  const rx = left - inset;
  const dx = (right - left) / 4;
  const bend = r * pinch * .32;
  const bottom = height - inset;
  return `path("M ${left} ${inset} ` +
    `C ${left + dx} ${inset} ${left + dx} ${inset + bend} ${width / 2} ${inset + bend} S ${right - dx} ${inset} ${right} ${inset} ` +
    `A ${rx} ${r} 0 0 1 ${right} ${bottom} ` +
    `C ${right - dx} ${bottom} ${right - dx} ${bottom - bend} ${width / 2} ${bottom - bend} S ${left + dx} ${bottom} ${left} ${bottom} ` +
    `A ${rx} ${r} 0 0 1 ${left} ${inset} Z")`;
}

function silverTrack(track: HTMLElement, memory?: RefObject<SilverMemory>) {
  const bubble = track.querySelector<HTMLElement>(":scope > .sliding-bubble")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let pose: Pose | undefined;
  let target: Pose | undefined;
  // Tasks and Services remount the feed on navigation. Carry only the last
  // painted bounds across this handoff, never the filter or the selected tab.
  if (memory?.current && performance.now() - memory.current.time < duration) {
    ({ pose, target } = memory.current);
  }
  let frame = 0;
  let selected: HTMLElement | null = null;

  function draw(next: Pose) {
    pose = next;
    // Keep deformation separate from the button bounds so rapid taps cannot
    // accumulate extra stretch or progressively flatten the bubble.
    const width = next.width + next.stretch;
    const height = next.height * (1 - .2 * next.pinch);
    const x = next.x - next.stretch / 2;
    const y = next.y + (next.height - height) / 2;
    const style = bubble.style;
    style.translate = `${x}px ${y}px`;
    style.transform = "none";
    style.width = width + "px";
    style.height = height + "px";
    style.setProperty("--rim", outline(width, height, next.pinch, 0));
    style.setProperty("--surface", outline(width, height, next.pinch, 1.3));
    bubble.dataset.ready = "1";
  }

  function measure() {
    const button = track.querySelector<HTMLElement>(
      ':scope > :is(button,a,label):is([aria-pressed="true"],[aria-current="page"],.on)'
    );
    if (!button || !button.offsetWidth) {
      cancelAnimationFrame(frame);
      selected = null;
      pose = target = undefined;
      delete bubble.dataset.ready;
      return;
    }
    // Track-local coordinates stay valid as the outer category row scrolls.
    const dest = { x: button.offsetLeft, y: button.offsetTop,
      width: button.offsetWidth, height: button.offsetHeight, stretch: 0, pinch: 0 };
    if (selected === button && target && dest.x === target.x && dest.y === target.y &&
        dest.width === target.width && dest.height === target.height && !reduced.matches) return;
    cancelAnimationFrame(frame);
    const from = pose;
    const move = target && selected !== button && (dest.x !== target.x || dest.y !== target.y);
    selected = button;
    target = dest;
    if (!from || !move || reduced.matches) return draw(dest);
    if (!bubble.dataset.ready) draw(from);

    // Every interruption starts at the last painted shape, including its waist.
    const start = performance.now();
    const stretch = Math.min(42, Math.abs(dest.x - from.x) * .28);
    const tick = (now: number) => {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return draw(dest);
      const progress = t * t * (3 - 2 * t);
      const wave = Math.sin(Math.PI * t) ** 2;
      draw({
        x: mix(from.x, dest.x, progress),
        y: mix(from.y, dest.y, progress),
        width: mix(from.width, dest.width, progress),
        height: mix(from.height, dest.height, progress),
        stretch: mix(t < .5 ? from.stretch : 0, stretch, wave),
        pinch: mix(t < .5 ? from.pinch : 0, 1, wave),
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  track.dataset.silverTrack = "";
  bubble.dataset.silver = "";
  const observer = new ResizeObserver(measure);
  observer.observe(track);
  for (const item of track.children) if (item !== bubble) observer.observe(item);
  reduced.addEventListener("change", measure);
  measure();
  return {
    measure,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduced.removeEventListener("change", measure);
      if (memory && pose && target) memory.current = { pose, target, time: performance.now() };
      delete track.dataset.silverTrack;
      delete bubble.dataset.silver;
      bubble.style.removeProperty("translate");
      bubble.style.removeProperty("transform");
      bubble.style.removeProperty("--rim");
      bubble.style.removeProperty("--surface");
    },
  };
}

// The app switches from the mobile header to the desktop nav at 760px.
const desktopQuery = "(min-width: 760px)";
function subscribe(update: () => void) {
  const desktop = matchMedia(desktopQuery);
  desktop.addEventListener("change", update);
  return () => desktop.removeEventListener("change", update);
}
const isDesktop = () => matchMedia(desktopQuery).matches;

function useTrack(memory?: RefObject<SilverMemory>) {
  const controller = useRef<ReturnType<typeof silverTrack> | null>(null);
  const bind = useCallback((track: HTMLElement | null) => {
    if (!track) return;
    const current = silverTrack(track, memory);
    controller.current = current;
    return () => { current.dispose(); controller.current = null; };
  }, [memory]);
  useLayoutEffect(() => { controller.current?.measure(); });
  return bind;
}

// Existing switches keep their original mobile indicator and gesture logic.
export function useSilverBubble<T extends HTMLElement>(selector: string, deps: unknown[], memory?: RefObject<SilverMemory>) {
  const wide = useSyncExternalStore(subscribe, isDesktop);
  const original = useSlidingBubble<T>(selector, [wide, ...deps]);
  const bind = useTrack(memory);
  return wide ? { ref: bind, style: undefined } : original;
}

// For single-choice rows that previously had no sliding indicator.
export function SilverBubble() {
  const wide = useSyncExternalStore(subscribe, isDesktop);
  const bind = useTrack();
  const attach = useCallback((el: HTMLSpanElement | null) => bind(el?.parentElement ?? null), [bind]);
  return wide ? <span ref={attach} className="sliding-bubble" aria-hidden="true" /> : null;
}
