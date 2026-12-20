const SCREENS = new Set([
  "feed", "task", "services", "sites", "radar", "chats", "chat", "deals", "deal",
  "profile", "parent", "safety", "mod", "login", "new", "appeal", "help", "terms", "privacy",
]);
const ERROR_KINDS = new Set(["TypeError", "RangeError", "SyntaxError", "ReferenceError", "Error"]);

export function clientLogScreen(hash: string) {
  const section = hash.replace(/^#\/?/, "").split(/[/?]/, 1)[0] || "feed";
  return SCREENS.has(section) ? section : "other";
}

export function clientLogKind(value: unknown) {
  return typeof value === "string" && ERROR_KINDS.has(value) ? value : "Error";
}

export function clientLogSummary(data: Record<string, unknown>) {
  const event = data.event === "promise" ? "promise" : "error";
  const kind = clientLogKind(data.kind);
  const screen = typeof data.screen === "string" && SCREENS.has(data.screen) ? data.screen : "other";
  const build = typeof data.build === "string" && /^\d{12}$/.test(data.build) ? data.build : "";
  const number = (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 1_000_000 ? value : null;
  const line = number(data.line);
  const column = number(data.column);
  return {
    message: [event, kind, line ? column ? line + ":" + column : String(line) : ""].filter(Boolean).join(" "),
    screen: build ? screen + " · " + build : screen,
  };
}
