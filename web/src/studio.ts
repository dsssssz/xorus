import { useLayoutEffect, useRef, type PointerEvent } from "react";

export function useStudioDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return ref;
}

function tilt(e: PointerEvent<HTMLDivElement>) {
  if (!e.isPrimary || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const x = clamp((e.clientX-rect.left)/rect.width);
  const y = clamp((e.clientY-rect.top)/rect.height);
  el.style.setProperty("--rx", (10-20*y)+"deg");
  el.style.setProperty("--ry", (28*x-14)+"deg");
  el.style.setProperty("--px", x*100+"%");
  el.style.setProperty("--py", y*100+"%");
}

function reset(e: PointerEvent<HTMLDivElement>) {
  for (const key of ["--rx","--ry","--px","--py"]) e.currentTarget.style.removeProperty(key);
}

export const studioTilt = {
  onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId);
    tilt(e);
  },
  onPointerMove: tilt,
  onPointerLeave: reset,
  onLostPointerCapture: reset,
};
