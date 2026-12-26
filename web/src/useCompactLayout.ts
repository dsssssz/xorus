import { useSyncExternalStore } from "react";

const compact = matchMedia("(max-width: 768px)");
function subscribe(update: () => void) {
  compact.addEventListener("change", update);
  return () => compact.removeEventListener("change", update);
}

export function useCompactLayout() {
  return useSyncExternalStore(subscribe, () => compact.matches);
}
