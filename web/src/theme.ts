import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
const key = "xorus_theme";
const changed = "xorus-theme-change";

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "dark") root.dataset.theme = theme;
  else root.removeAttribute("data-theme");
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0B0B0C" : "#FFFFFF");
  window.dispatchEvent(new CustomEvent(changed, { detail: theme }));
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(key, theme); } catch { /* Session-only when storage is blocked. */ }
  applyTheme(theme);
}

export function toggleTheme() {
  setTheme(getTheme() === "dark" ? "light" : "dark");
}

// Keep the document in sync even when the profile and palette are closed.
window.addEventListener("storage", event => {
  if (event.key === key || event.key === null) applyTheme(event.newValue === "dark" ? "dark" : "light");
});

function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  return () => window.removeEventListener(changed, update);
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme);
}
