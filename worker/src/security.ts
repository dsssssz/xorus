// Store a coarse description only. Neither IP nor the raw User-Agent is needed.
export function deviceName(req: Request) {
  const agent = req.headers.get("User-Agent") || "";
  const browser = [
    [/YaBrowser/, "Яндекс Браузер"], [/Edg/, "Edge"], [/Firefox|FxiOS/, "Firefox"],
    [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]
  ] as const;
  const os = [
    [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"],
    [/Windows/, "Windows"], [/Macintosh/, "macOS"], [/Linux/, "Linux"]
  ] as const;
  return [browser.find(([pattern]) => pattern.test(agent))?.[1],
    os.find(([pattern]) => pattern.test(agent))?.[1]].filter(Boolean).join(" · ") || "Устройство не определено";
}
