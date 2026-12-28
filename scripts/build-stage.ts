// Take only the built application, never CNAME, SEO pages, source files or secrets.
import {cpSync, readFileSync, writeFileSync, mkdirSync, rmSync} from "node:fs";
import {origin} from "../deploy/staging/origin";
const url = origin();
const dest = ".wbuild/stage-web";
rmSync(dest, {recursive:true, force:true});
mkdirSync(dest, {recursive:true});
for (const name of ["assets","img","fonts","icons","index.html","manifest.webmanifest","version.json","sw.js","og-image.png"])
  cpSync("docs/"+name,dest+"/"+name,{recursive:true});
let found = false;
for (const file of new Bun.Glob("**/*.{html,js,webmanifest}").scanSync(dest)) {
  const path = dest+"/"+file;
  const raw = readFileSync(path,"utf8");
  const api = "xorus-api.pitlane-taksimaga.workers.dev";
  if (file.endsWith(".js") && raw.includes(api)) found = true;
  const body = raw.replaceAll(api,url.slice(8)).replaceAll("https://xoruswork.ru",url);
  if (/workers\.dev|xoruswork\.ru|http:\/\/127\.0\.0\.1:3497/.test(body)) throw Error("Unsafe stage asset "+file);
  if (body !== raw) writeFileSync(path,body);
}
if (!found) throw Error("Expected API origin missing from build");
writeFileSync(dest+"/stage-origin.txt",url);
