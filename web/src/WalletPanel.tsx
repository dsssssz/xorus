import {NumberFlip} from "./NumberFlip";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

type Panel = "income" | "history";
const Accordion = createContext<{ active: Panel | null; toggle: (id: Panel) => void } | null>(null);

export function WalletAccordion({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Panel | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  function toggle(id: Panel) {
    const next = active === id ? null : id;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setActive(next);

    // Measure only at the two endpoints. Animate the grid change on the compositor.
    const panels = Array.from(grid.current!.querySelectorAll<HTMLElement>(":scope > section"));
    const before = panels.map(panel => panel.getBoundingClientRect());
    flushSync(() => setActive(next));
    const after = panels.map(panel => panel.getBoundingClientRect());
    panels.forEach((panel, i) => {
      const a = before[i], b = after[i];
      const transform = `translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`;
      panel.animate([{ transform }, { transform: "none" }], {
        duration: 400, easing: "cubic-bezier(.22,1,.36,1)"
      });
    });
  }

  return <Accordion.Provider value={{ active, toggle }}>
    <div className="wallet-grid" ref={grid}>{children}</div>
  </Accordion.Provider>;
}

export function WalletPanel({ id, title, summary, header, children }: {
  id: Panel; title: string; summary: ReactNode; header: ReactNode; children: ReactNode;
}) {
  const accordion = useContext(Accordion);
  if (!accordion) return <>{header}{children}</>;
  const expanded = accordion.active === id;
  return <>
    <button className="wallet-toggle" type="button" aria-expanded={expanded} onClick={() => accordion.toggle(id)}>
      <b>{!expanded && id === "history" ? "История" : title}</b>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d={expanded ? "m4 11 5-5 5 5" : "M5 13 13 5M5 5h8v8"} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      {!expanded && <span className="wallet-preview">{summary}</span>}
    </button>
    <div className="wallet-details" hidden={!expanded} inert={!expanded}>{children}</div>
  </>;
}

export function WalletAmount({ value }: { value: string }) {
  return <strong style={{ fontSize: `min(30px, 20cqi, ${155 / value.length}cqi)` }}><NumberFlip value={value}/></strong>;
}
