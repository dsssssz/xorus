import {publicCategories} from "../shared/task-categories";
// Сборка сайта в docs/ (GitHub Pages). Версия ставится в имя файлов, <meta> и version.json.
import { rmSync, mkdirSync, writeFileSync, readdirSync, copyFileSync, existsSync } from "node:fs";
const root = import.meta.dir + "/..";
const BUILD = process.env.BUILD || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const TODAY = new Date().toISOString().slice(0, 10);
rmSync(root + "/docs/assets", { recursive: true, force: true }); mkdirSync(root + "/docs/assets", { recursive: true });
mkdirSync(root + "/docs/fonts", { recursive: true });
for (const f of readdirSync(root + "/web/fonts")) copyFileSync(root + "/web/fonts/" + f, root + "/docs/fonts/" + f);
// Keep Tesseract defaults local even when no explicit worker path is supplied.
const localOCR: Bun.BunPlugin = {
  name: "local-ocr",
  setup(build) {
    build.onLoad({ filter: /tesseract\.js\/src\/worker\/browser\/defaultOptions\.js$/ }, async ({path}) => ({
      contents: (await Bun.file(path).text()).replace(/workerPath: [^,]+,/, 'workerPath: "assets/ocr/worker.min.js",'),
      loader: "js"
    }));
  }
};
const browser = {
  external: ["../fonts/*"],
  entrypoints: [root + "/web/src/main.tsx"],
  format: "esm",
  minify: true,
  naming: { entry: "[name]-[hash].[ext]", chunk: "chunk-[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
  define: { BUILD: JSON.stringify(BUILD), "process.env.NODE_ENV": '"production"' },
  target: "browser",
} satisfies Bun.BuildConfig;

// Bun also includes dynamic imports' CSS in main.css. Emit the entry stylesheet
// from the static graph and keep the split build's JS and per-screen styles.
const staticOnly: Bun.BunPlugin = {
  name: "static-imports-only",
  setup(build) {
    build.onResolve({ filter: /.*/ }, args => {
      if (args.kind === "dynamic-import") return { path: args.path, external: true };
    });
  }
};
const [out, entry] = await Promise.all([
  Bun.build({ ...browser, plugins: [localOCR], splitting: true }),
  Bun.build({ ...browser, plugins: [staticOnly] }),
]);
if (!out.success || !entry.success) {
  console.error(...out.logs, ...entry.logs);
  process.exit(1);
}
const isEntryCss = (file: Bun.BuildArtifact) => /^\.\/main-[^/]+\.css$/.test(file.path);
const entryCss = entry.outputs.find(isEntryCss);
if (!entryCss) throw new Error("Missing static entry stylesheet");
for (const file of out.outputs) {
  const asset = isEntryCss(file) ? entryCss : file;
  await Bun.write(root + "/docs/assets/" + asset.path, asset);
}
const files = readdirSync(root + "/docs/assets");
const chunkCss: Record<string, string> = {};
for (const file of files) {
  const match = /^chunk-(.+)-[^-]+\.css$/.exec(file);
  if (match) chunkCss[match[1]] = "assets/" + file;
}
const cssContent = JSON.stringify(chunkCss).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const js = files.find((f) => f.startsWith("main-") && f.endsWith(".js"));
const css = files.find((f) => f.startsWith("main-") && f.endsWith(".css"));
if (!js || !css) { console.error("нет js/css", files); process.exit(1); }
writeFileSync(root + "/docs/assets/theme-init.js", `(()=>{try{localStorage.removeItem("xorus_theme")}catch{}const r=document.documentElement;r.removeAttribute("data-theme");r.style.colorScheme="light";document.querySelector('meta[name="theme-color"]')?.setAttribute("content","#ffffff")})();`);
const origin = "https://dsssssz.github.io/xorus/";
const ogImage = origin + "og-image.png";
const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<meta name="build" content="${BUILD}">
<meta name="xorus-css" content="${cssContent}">
<link rel="preload" as="font" type="font/woff2" href="fonts/onest-cyrillic-wght-normal.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="fonts/onest-latin-wght-normal.woff2" crossorigin>
<meta name="robots" content="index, follow">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://xorus-api.pitlane-taksimaga.workers.dev; font-src 'self'; connect-src 'self' https://xorus-api.pitlane-taksimaga.workers.dev wss://xorus-api.pitlane-taksimaga.workers.dev${process.env.DEV_CSP === "1" ? " http://127.0.0.1:3497 ws://127.0.0.1:3497" : ""}; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'">
<meta name="description" content="XORUS — безопасные сделки, онлайн-задачи и услуги под защитой Купол. Монтаж, дизайн, ТГ-боты, тексты и разработка.">
<link rel="canonical" href="${origin}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="XORUS">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="format-detection" content="telephone=no">
<meta property="og:type" content="website">
<meta property="og:locale" content="ru_RU">
<meta property="og:site_name" content="XORUS">
<meta property="og:url" content="${origin}">
<meta property="og:title" content="XORUS — Безопасные сделки, задачи и услуги">
<meta property="og:description" content="Безопасные сделки · Задачи и услуги · Защита Купол. Онлайн-задачи, исполнители и эскроу.">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="XORUS — Безопасные сделки, задачи и услуги, защита Купол">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="XORUS — Безопасные сделки, задачи и услуги">
<meta name="twitter:description" content="Безопасные сделки · Задачи и услуги · Защита Купол. Онлайн-задачи, исполнители и эскроу.">
<meta name="twitter:image" content="${ogImage}">
<script src="assets/theme-init.js"></script>
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="icons/apple-touch-icon.png">
<title>XORUS — Безопасные сделки, задачи и услуги</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"XORUS","url":"https://dsssssz.github.io/xorus/","logo":"https://dsssssz.github.io/xorus/icons/icon-512.png"},{"@type":"WebSite","name":"XORUS","url":"https://dsssssz.github.io/xorus/","inLanguage":"ru-RU","potentialAction":{"@type":"SearchAction","target":"https://dsssssz.github.io/xorus/#/?q={search_term_string}","query-input":"required name=search_term_string"}}]}</script>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='57 179 862 625'%3E%3Cpolygon points='57,804 265,804 890,179 682,179'/%3E%3Cpolygon points='57,179 265,179 427,340 322,444'/%3E%3Cpolygon points='531,624 635,521 919,804 711,804'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://xorus-api.pitlane-taksimaga.workers.dev" crossorigin>
<link rel="stylesheet" href="assets/${css}">
</head>
<body>
<div id="root"></div>
<noscript><p>Категории задач XORUS</p><ul>${publicCategories.map(([slug,label])=>`<li><a href="categories/${slug}/">${label}</a></li>`).join("")}</ul></noscript>
<script type="module" src="assets/${js}"></script>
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
writeFileSync(root + "/docs/robots.txt", "User-agent: *\nAllow: /\nSitemap: https://dsssssz.github.io/xorus/sitemap.xml\n");
if (existsSync(root + "/web/og-image.png")) copyFileSync(root + "/web/og-image.png", root + "/docs/og-image.png");
for (const [slug,label,description] of publicCategories) {
  const folder=root+"/docs/categories/"+slug;
  const url=origin+"categories/"+slug+"/";
  mkdirSync(folder,{recursive:true});
  writeFileSync(folder+"/index.html",`<!doctype html><html lang="ru"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1,viewport-fit=cover"><title>${label} · XORUS</title>
  <meta name="description" content="${description} Безопасные сделки под защитой Купол.">
  <meta property="og:type" content="website"><meta property="og:site_name" content="XORUS"><meta property="og:locale" content="ru_RU">
  <meta property="og:url" content="${url}"><meta property="og:title" content="${label} · XORUS"><meta property="og:description" content="${description}">
  <meta property="og:image" content="${ogImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${label} · XORUS"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${ogImage}">
  <link rel="canonical" href="${url}">
  <style>
    @font-face{font-family:Onest;src:url("../../fonts/onest-latin-wght-normal.woff2") format("woff2");font-weight:100 900;font-display:swap}
    @font-face{font-family:Onest;src:url("../../fonts/onest-cyrillic-wght-normal.woff2") format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}
    body{margin:0;background:#f6f7f9;color:#0e1014;font:16px/1.5 Onest,system-ui,sans-serif;padding:max(24px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(32px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
    main{max-width:40rem;margin:6vh auto;background:#ffffff;border-radius:28px;padding:clamp(24px,6vw,64px)}
    a{display:inline-flex;align-items:center;gap:10px;color:inherit;text-decoration:none;font-weight:700}
    h1{font-size:clamp(32px,6vw,58px);letter-spacing:-.045em;line-height:1.08;margin:1.25em 0 .4em;overflow-wrap:anywhere}
    p{color:#525866;margin:12px 0}
    h1+p{font-size:1.2rem}
    .cta{margin-top:20px;padding:14px 22px;background:#0e1014;color:#ffffff;border-radius:999px;font-weight:600;text-align:center}
    .cta:hover{background:#525866}
  </style></head>
  <body><main><a href="../../"><svg aria-hidden="true" width="32" height="24" viewBox="57 179 862 625" fill="currentColor"><polygon points="57,804 265,804 890,179 682,179"/><polygon points="57,179 265,179 427,340 322,444"/><polygon points="531,624 635,521 919,804 711,804"/></svg>XORUS</a>
  <h1>${label}</h1><p>${description}</p>
  <p>Безопасные сделки под защитой Купол</p><a class="cta" href="../../?category=${encodeURIComponent(label)}#/">Открыть ленту этой категории</a></main></body></html>`);
}
const pages=[origin,...publicCategories.map(([slug])=>origin+"categories/"+slug+"/")];
writeFileSync(root+"/docs/sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(url=>`<url><loc>${url}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}
</urlset>
`);
mkdirSync(root + "/docs/icons", { recursive: true });
for (const f of readdirSync(root + "/web/icons")) copyFileSync(root + "/web/icons/" + f, root + "/docs/icons/" + f);
mkdirSync(root + "/docs/img", { recursive: true });
for (const f of readdirSync(root + "/web/img")) copyFileSync(root + "/web/img/" + f, root + "/docs/img/" + f);
writeFileSync(root + "/docs/manifest.webmanifest", JSON.stringify({
  name: "XORUS — Безопасные сделки",
  short_name: "XORUS",
  description: "Безопасные сделки · Задачи и услуги · Защита Купол. Онлайн-задачи и исполнители.",
  start_url: "./",
  scope: "./",
  display: "standalone",
  orientation: "portrait",
  background_color: "#ffffff",
  theme_color: "#ffffff",
  lang: "ru",
  icons: [
    { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
  ]
}));
writeFileSync(root + "/docs/404.html", '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff"><script src="assets/theme-init.js"></script><meta http-equiv="refresh" content="0;url=/xorus/"><title>XORUS</title></head><body style="font-family:-apple-system,system-ui,sans-serif;padding:32px"><p>Такой страницы нет. <a href="/xorus/">Открыть XORUS</a></p></body></html>');
const chunks = files.filter((f) => f.startsWith("chunk-") && f.endsWith(".js"));
console.log("build", BUILD, js, css, "chunks:", chunks.length);

// Same-origin OCR assets. Loaded only when a public photo is selected.
const ocr=root+"/docs/assets/ocr";
mkdirSync(ocr,{recursive:true});
for(const [src,dest] of [
  ["tesseract.js/dist/worker.min.js","worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js","core.js"],

  ["tesseract.js/dist/worker.min.js.LICENSE.txt","worker.min.js.LICENSE.txt"],
  ...["eng","rus"].map(lang=>["@tesseract.js-data/"+lang+"/4.0.0_best_int/"+lang+".traineddata.gz",lang+".traineddata.gz"])
]) {
  const source = root + "/node_modules/" + src;
  if (dest !== "worker.min.js") { copyFileSync(source, ocr + "/" + dest); continue; }
  // The pinned worker embeds remote fallback paths for both language data and core.
  const worker = (await Bun.file(source).text())
    .replace(/"https:[^"]+\/@tesseract\.js-data\/"\.concat\([^)]+\)/, '"."')
    .replace(/"https:[^"]+\/tesseract\.js-core@v"\.concat\(\w+\.substring\(1\)\)/, '"./core.js"');
  if (worker.includes("https://cdn.")) throw new Error("Unexpected OCR worker CDN fallback");
  writeFileSync(ocr + "/" + dest, worker);
}
writeFileSync(ocr+"/LICENSE.txt",(await Bun.file(root+"/node_modules/tesseract.js-core/LICENSE").text()).trimEnd()+"\n");
writeFileSync(ocr+"/NOTICE.txt","Tesseract.js, Tesseract.js Core and Tesseract English and Russian language data (tessdata_fast). Apache License 2.0. https://github.com/naptha/tesseract.js and https://github.com/tesseract-ocr/tessdata_fast\n");
