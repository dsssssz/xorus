import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const dest = process.argv[2];
if (!dest) throw new Error("Provide the preview page directory");
await mkdir(dest, { recursive: true });
const out = await Bun.build({
  entrypoints: [join(import.meta.dir, "page.tsx")],
  outdir: dest,
  minify: true,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
if (!out.success) throw new Error("Email preview build failed");
await writeFile(join(dest, "index.html"), `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'">
  <link rel="stylesheet" href="page.css">
  <title>Подтверждение почты · XORUS</title>
</head>
<body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>`);
