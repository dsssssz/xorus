import { createContext, useContext, useState, type ReactNode } from "react";

type Panel = "income" | "history";
const Accordion = createContext<{ active: Panel | null; toggle: (id: Panel) => void } | null>(null);

export function WalletAccordion({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Panel | null>(null);
  return <Accordion.Provider value={{ active, toggle: id => setActive(prev => prev === id ? null : id) }}>
    {children}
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
      <b>{title}</b>{summary}
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="m4 7 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>
    <div className="wallet-details" inert={!expanded}><div>{children}</div></div>
  </>;
}
