// XORUS is light-only. Purge any stored dark preference and pin the light theme.
try { localStorage.removeItem("xorus_theme"); } catch { /* storage blocked */ }
const root = document.documentElement;
root.removeAttribute("data-theme");
root.style.colorScheme = "light";
export {};
