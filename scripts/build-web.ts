// Сборка сайта в docs/ (GitHub Pages). Версия ставится в имя файлов, <meta> и version.json.
import { rmSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
const root = import.meta.dir + "/..";
const BUILD = process.env.BUILD || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
rmSync(root + "/docs/assets", { recursive: true, force: true }); mkdirSync(root + "/docs/assets", { recursive: true });
const out = await Bun.build({ entrypoints: [root + "/web/src/main.tsx"], outdir: root + "/docs/assets", minify: true, naming: "[name]-[hash].[ext]", define: { BUILD: JSON.stringify(BUILD), "process.env.NODE_ENV": '"production"' }, target: "browser" });
if (!out.success) { console.error(out.logs); process.exit(1); }
const files = readdirSync(root + "/docs/assets");
const js = files.find((f) => f.endsWith(".js")); const css = files.find((f) => f.endsWith(".css"));
if (!js || !css) { console.error("нет js/css", files); process.exit(1); }
const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<meta name="build" content="${BUILD}">
<meta name="robots" content="noindex">
<title>XORUS — закрытый тест</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='57 179 862 625'%3E%3Cpolygon points='57,804 265,804 890,179 682,179'/%3E%3Cpolygon points='57,179 265,179 427,340 322,444'/%3E%3Cpolygon points='531,624 635,521 919,804 711,804'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://xorus-api.pitlane-taksimaga.workers.dev" crossorigin>
<link rel="stylesheet" href="assets/${css}">
</head>
<body>
<div id="root"></div>
<noscript>Для XORUS нужен JavaScript.</noscript>
<script type="module" src="assets/${js}"></script>
<script>if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("sw.js").catch(function(){});</script>
</body>
</html>
`;
if (!html.includes(BUILD)) process.exit(1);
const sw = (await Bun.file(root + "/web/sw.js").text()).replaceAll("__BUILD__", BUILD).replace("__JS__", "./assets/" + js).replace("__CSS__", "./assets/" + css);
if (!sw.includes('const BUILD = "' + BUILD + '"')) { console.error("нет версии в sw"); process.exit(1); }
writeFileSync(root + "/docs/sw.js", sw);
writeFileSync(root + "/docs/index.html", html);
writeFileSync(root + "/docs/version.json", JSON.stringify({ build: BUILD }));
writeFileSync(root + "/docs/.nojekyll", "");
console.log("build", BUILD, js, css);
