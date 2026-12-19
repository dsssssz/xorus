// Сборка сайта в docs/ (GitHub Pages). Версия ставится в имя файлов, <meta> и version.json.
import { rmSync, mkdirSync, writeFileSync, readdirSync, copyFileSync } from "node:fs";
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
<meta name="theme-color" content="#ECE9E2">
<meta name="build" content="${BUILD}">
<meta name="robots" content="noindex">
<meta name="description" content="XORUS — площадка, где подростки 14–17 берут оплачиваемые онлайн-задачи. Тестовый режим.">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="XORUS">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="format-detection" content="telephone=no">
<meta property="og:title" content="XORUS">
<meta property="og:description" content="Безопасная сделка для подростков 14–17 и их первых заказчиков. Тестовый режим.">
<meta property="og:type" content="website">
<meta property="og:image" content="https://dsssssz.github.io/xorus/icons/icon-512.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<title>XORUS — тестовый режим</title>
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
mkdirSync(root + "/docs/icons", { recursive: true });
for (const f of readdirSync(root + "/web/icons")) copyFileSync(root + "/web/icons/" + f, root + "/docs/icons/" + f);
writeFileSync(root + "/docs/manifest.webmanifest", JSON.stringify({ name: "XORUS", short_name: "XORUS", description: "Безопасные онлайн-задачи для подростков 14–17. Тестовый режим.", start_url: "./#/", scope: "./", display: "standalone", orientation: "portrait", background_color: "#ffffff", theme_color: "#ffffff", lang: "ru", icons: [{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] }));
writeFileSync(root + "/docs/404.html", '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=./"><title>XORUS</title></head><body style="font-family:-apple-system,system-ui,sans-serif;padding:32px"><p>Такой страницы нет. <a href="./">Открыть XORUS</a></p></body></html>');
console.log("build", BUILD, js, css);

// Same-origin OCR assets. Loaded only when a public photo is selected.
const ocr=root+"/docs/assets/ocr";
mkdirSync(ocr,{recursive:true});
for(const [src,dest] of [
  ["tesseract.js/dist/worker.min.js","worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js","core.js"],

  ["tesseract.js/dist/worker.min.js.LICENSE.txt","worker.min.js.LICENSE.txt"],
  ...["eng","rus"].map(lang=>["@tesseract.js-data/"+lang+"/4.0.0_best_int/"+lang+".traineddata.gz",lang+".traineddata.gz"])
])copyFileSync(root+"/node_modules/"+src,ocr+"/"+dest);
writeFileSync(ocr+"/LICENSE.txt",(await Bun.file(root+"/node_modules/tesseract.js-core/LICENSE").text()).trimEnd()+"\n");
writeFileSync(ocr+"/NOTICE.txt","Tesseract.js, Tesseract.js Core and Tesseract English and Russian language data (tessdata_fast). Apache License 2.0. https://github.com/naptha/tesseract.js and https://github.com/tesseract-ocr/tessdata_fast\n");
