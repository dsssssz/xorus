import { useLayoutEffect, useRef } from "react";
import { useSlidingBubble } from "./discovery";

type Pose = { x: number; y: number; width: number; height: number; stretch: number; pinch: number };
const duration = 380;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Pull the upper and lower edges inwards between two rounded ends.
// The same outline clips the silver rim and its slightly inset reflection.
function outline(width: number, height: number, pinch: number, inset: number) {
  const cy = height / 2;
  const r = cy - inset;
  const left = cy, right = width - cy;
  const dx = (right - left) / 4;
  const bend = r * pinch * .32;
  const bottom = height - inset;
  return `path("M ${left} ${inset} ` +
    `C ${left + dx} ${inset} ${left + dx} ${inset + bend} ${width / 2} ${inset + bend} S ${right - dx} ${inset} ${right} ${inset} ` +
    `A ${r} ${r} 0 0 1 ${right} ${bottom} ` +
    `C ${right - dx} ${bottom} ${right - dx} ${bottom - bend} ${width / 2} ${bottom - bend} S ${left + dx} ${bottom} ${left} ${bottom} ` +
    `A ${r} ${r} 0 0 1 ${left} ${inset} Z")`;
}

function silverTrack(track: HTMLElement) {
  const bubble = track.querySelector<HTMLElement>(":scope > .sliding-bubble")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let pose: Pose | undefined;
  let target: Pose | undefined;
  let frame = 0;

  function draw(next: Pose) {
    pose = next;
    // Keep deformation separate from the button bounds so rapid taps cannot
    // accumulate extra stretch or progressively flatten the bubble.
    const width = next.width + next.stretch;
    const height = next.height * (1 - .2 * next.pinch);
    const x = next.x - next.stretch / 2;
    const y = next.y + (next.height - height) / 2;
    const style = bubble.style;
    style.transform = `translate3d(${x}px,${y}px,0)`;
    style.width = width + "px";
    style.height = height + "px";
    style.setProperty("--rim", outline(width, height, next.pinch, 0));
    style.setProperty("--surface", outline(width, height, next.pinch, 1.3));
    bubble.dataset.ready = "1";
  }

  function measure() {
    const button = track.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (!button || !button.offsetWidth) return;
    // Track-local coordinates stay valid as the outer category row scrolls.
    const dest = { x: button.offsetLeft, y: button.offsetTop,
      width: button.offsetWidth, height: button.offsetHeight, stretch: 0, pinch: 0 };
    if (target && dest.x === target.x && dest.y === target.y &&
        dest.width === target.width && dest.height === target.height && !reduced.matches) return;
    cancelAnimationFrame(frame);
    const from = pose;
    const move = target && dest.x !== target.x;
    target = dest;
    if (!from || !move || reduced.matches) return draw(dest);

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

  bubble.dataset.silver = "";
  const observer = new ResizeObserver(measure);
  observer.observe(track);
  for (const button of track.querySelectorAll("button")) observer.observe(button);
  reduced.addEventListener("change", measure);
  measure();
  return {
    measure,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduced.removeEventListener("change", measure);
      delete bubble.dataset.silver;
      bubble.style.removeProperty("--rim");
      bubble.style.removeProperty("--surface");
    },
  };
}

export function useFeedBubble(desktop: boolean, selector: string, deps: unknown[]) {
  const original = useSlidingBubble<HTMLDivElement>(selector, [desktop, ...deps]);
  const ref = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof silverTrack> | null>(null);
  useLayoutEffect(() => {
    if (!desktop || !ref.current) return;
    const current = silverTrack(ref.current);
    controller.current = current;
    return () => { current.dispose(); controller.current = null; };
  }, [desktop]);
  useLayoutEffect(() => { controller.current?.measure(); }, deps);
  return desktop ? {ref, style: undefined} : original;
}
