import React, { useEffect, useState } from "react";

export type MoodId = "chrome" | "lunar" | "sapphire" | "aurora";

export const MOODS: { id: MoodId; name: string; sphere: string; ring: string; dark: boolean; themeColor: string }[] = [
  {
    id: "chrome",
    name: "Матовый хром",
    sphere: "radial-gradient(circle at 32% 28%, #FFFFFF 0%, #D9E0EA 55%, #A7B2C4 100%)",
    ring: "rgba(10,11,15,.26)",
    dark: false,
    themeColor: "#EDF0F5",
  },
  {
    id: "lunar",
    name: "Лунный обсидиан",
    sphere: "radial-gradient(circle at 32% 28%, #475066 0%, #151822 48%, #050608 100%)",
    ring: "rgba(226,236,255,.45)",
    dark: true,
    themeColor: "#06070A",
  },
  {
    id: "sapphire",
    name: "Полуночный сапфир",
    sphere: "radial-gradient(circle at 32% 28%, #7DB4FF 0%, #193A7A 52%, #050B1D 100%)",
    ring: "rgba(154,198,255,.46)",
    dark: true,
    themeColor: "#050A18",
  },
  {
    id: "aurora",
    name: "Жидкое стекло",
    sphere: "radial-gradient(circle at 30% 25%, #FFFFFF 0%, #D4E6FF 52%, #DFD4FF 100%)",
    ring: "rgba(130,158,214,.42)",
    dark: false,
    themeColor: "#FAFBFE",
  },
];

const KEY = "xorus-mood";

function readMood(): MoodId {
  try {
    const v = localStorage.getItem(KEY) as MoodId | null;
    if (v && MOODS.some((m) => m.id === v)) return v;
  } catch {}
  return "chrome";
}

export function applyMood(id: MoodId) {
  const m = MOODS.find((x) => x.id === id) || MOODS[0];
  document.documentElement.dataset.mood = m.id;
  document.documentElement.dataset.theme = m.dark ? "dark" : "light";
  document.documentElement.classList.remove("dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", m.themeColor);
  try { localStorage.setItem(KEY, m.id); } catch {}
}

applyMood(readMood());

export function MoodSwitcher({ compact }: { compact?: boolean }) {
  const [mood, setMood] = useState<MoodId>(readMood);

  useEffect(() => {
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<MoodId>).detail;
      if (next) setMood(next);
    };
    window.addEventListener("xorus-mood-change", onSync);
    return () => window.removeEventListener("xorus-mood-change", onSync);
  }, []);

  const pick = (id: MoodId) => {
    applyMood(id);
    setMood(id);
    window.dispatchEvent(new CustomEvent("xorus-mood-change", { detail: id }));
  };

  return (
    <div className={"mood-switcher" + (compact ? " compact" : "")} role="group" aria-label="Атмосфера сайта">
      {MOODS.map((m) => {
        const active = mood === m.id;
        return (
          <button
            key={m.id}
            type="button"
            className={"mood-dot" + (active ? " on" : "")}
            aria-label={m.name}
            title={m.name}
            aria-pressed={active}
            onClick={() => pick(m.id)}
            style={{ "--dot": m.sphere, "--dot-ring": m.ring } as React.CSSProperties}
          />
        );
      })}
    </div>
  );
}
