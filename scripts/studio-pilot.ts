import { createStand } from "../studio/stand";
import { PREVIEW_SEC_HEADERS } from "../worker/src/radar-sites";

const built = await Bun.build({
  entrypoints: ["web/src/studio-pilot/pilot.tsx"],
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"', BUILD: '"pilot"' },
});
if (!built.success) throw new AggregateError(built.logs);
const files = new Map(
  built.outputs.map((f) => ["/" + f.path.split("/").pop(), f]),
);
const page = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>XORUS Studio · Закрытый стенд</title><link rel="stylesheet" href="/pilot.css"></head><body><div id="root"></div><script type="module" src="/pilot.js"></script></body></html>`;
const { tokens, handle } = await createStand();
const headers = {
  ...PREVIEW_SEC_HEADERS,
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-src 'self' about:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const codes = new Map<string, string>();
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  maxRequestBodySize: 16384,
  async fetch(req) {
    const { pathname } = new URL(req.url);
    if (
      req.headers.get("host") !== server.url.host ||
      (req.method === "POST" && req.headers.get("origin") !== server.url.origin)
    )
      return new Response(null, { status: 403, headers });
    if (req.method === "GET" && pathname === "/studio")
      return new Response(page, {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    if (req.method === "GET" && files.has(pathname))
      return new Response(files.get(pathname), {
        headers: { ...headers, "Content-Type": files.get(pathname)!.type },
      });
    if (req.method === "POST" && pathname === "/enter") {
      const code = await req.text(),
        token = codes.get(code);
      codes.delete(code);
      return Response.json(
        token ? { token } : { error: "Ссылка уже использована или устарела" },
        { headers, status: token ? 200 : 401 },
      );
    }
    if (pathname.startsWith("/api/studio")) {
      const result = await handle(req);
      for (const [k, v] of Object.entries(headers)) result.headers.set(k, v);
      return result;
    }
    return new Response(null, { headers, status: 404 });
  },
});
console.log(
  "Локальная симуляция · откройте нужные роли в отдельных вкладках. Одноразовые ссылки на 4 часа. Не пересылайте.",
);
for (const [login, token] of Object.entries(tokens)) {
  const code = crypto.randomUUID();
  codes.set(code, token);
  console.log(login, server.url.origin + "/studio#" + code);
}
console.log("READY");
