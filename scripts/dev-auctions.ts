// Local auction preview with a disposable SQLite database.
import { join } from "node:path";
import { fixture } from "./test-feed";

const db = await fixture();
db.env.SITE_AUCTIONS = "test";
const root = join(import.meta.dir, "../.wbuild/docs");
const index = Bun.file(join(root, "index.html"));
if (!(await index.exists())) throw new Error("Сначала выполни sh scripts/review-build.sh");
const demoApi = "https://xorus-api.pitlane-taksimaga.workers.dev";
const preview = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.AUCTION_PREVIEW_PORT || 3672),
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) return db.fetch(request);
    if (request.method !== "GET") return new Response(null, {status: 405});
    if (path === "/") {
      const html = (await index.text()).replace(/<link rel="preconnect"[^>]+>/g, "")
        .replaceAll(" " + demoApi, "").replaceAll(" " + demoApi.replace("https:", "wss:"), "");
      return new Response(html, {headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"}});
    }
    if (!/^\/(?:assets\/[\w.-]+\.(?:js|css)|(?:fonts|img|icons)\/[\w.-]+|manifest\.webmanifest|version\.json)$/.test(path)) {
      return new Response(null, {status: 404});
    }
    const file = Bun.file(join(root, path));
    if (!(await file.exists())) return new Response(null, {status: 404});
    if (path.startsWith("/assets/") && path.endsWith(".js")) {
      return new Response((await file.text()).replaceAll(demoApi, ""), {headers: {"Content-Type": "text/javascript; charset=utf-8"}});
    }
    return new Response(file);
  },
});
console.log("Аукционы · " + preview.url + "#/sites/auctions");
