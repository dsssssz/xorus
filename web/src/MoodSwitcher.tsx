import React, { useEffect, useState } from "react";

export type MoodId = "obsidian" | "lacquer" | "jade" | "noir";

export const MOODS: { id: MoodId; name: string; dot: string; ring: string; themeColor: string }[] = [
  { id: "obsidian", name: "Обсидиан + Кляйн", dot: "#0038FF", ring: "rgba(0,56,255,.28)", themeColor: "#FFFFFF" },
  { id: "lacquer", name: "Швейцарский лак", dot: "#E11D2E", ring: "rgba(225,29,46,.28)", themeColor: "#FFFFFF" },
  { id: "jade", name: "Цифровой нефрит", dot: "#00B865", ring: "rgba(0,184,101,.28)", themeColor: "#FFFFFF" },
  { id: "noir", name: "OLED Ночь", dot: "#090B0E", ring: "rgba(56,242,160,.45)", themeColor: "#050507" },
];

const KEY = "xorus-mood";

function readMood(): MoodId {
  try {
    const v = localStorage.getItem(KEY) as MoodId | null;
    if (v && MOODS.some((m) => m.id === v)) return v;
  } catch {}
  return "obsidian";
}

export function applyMood(id: MoodId) {
  const m = MOODS.find((x) => x.id === id) || MOODS[0];
  document.documentElement.dataset.mood = m.id;
  document.documentElement.dataset.theme = m.id === "noir" ? "dark" : "light";
  document.documentElement.classList.remove("dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", m.themeColor);
  try { localStorage.setItem(KEY, m.id); } catch {}
}

// Apply immediately on boot so there is zero flash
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
    <div className={"mood-switcher" + (compact ? " compact" : "")} role="group" aria-label="Цветовая тема">
      {MOODS.map((m) => {
        const active = mood === m.id;
        return (
          <button
            key={m.id}
            type="button"
            className={"mood-dot" + (active ? " on" : "") + (m.id === "noir" ? " is-noir" : "")}
            aria-label={m.name}
            title={m.name}
            aria-pressed={active}
            onClick={() => pick(m.id)}
            style={{ "--dot": m.dot, "--dot-ring": m.ring } as React.CSSProperties}
          />
        );
      })}
    </div>
  );
}
