import { createHash } from "node:crypto";
const sha = (b) => createHash("sha256").update(b).digest("hex");
export const pages = [
  "index.html",
  "about.html",
  "catalog.html",
  "contact.html",
];
function check(ok) {
  if (!ok) throw Error("Unsupported static package");
}
export function pack(files) {
  check(
    Array.isArray(files) && files.length >= 2 && files.length <= pages.length,
  );
  const entries = new Map();
  let total = 0;
  for (const f of files) {
    check(
      f &&
        Object.keys(f).sort().join(",") === "bytes,name,type" &&
        pages.includes(f.name) &&
        !entries.has(f.name) &&
        f.type === "text/html",
    );
    check(typeof f.bytes === "string" && f.bytes.length <= 21848);
    const body = Buffer.from(f.bytes, "base64");
    total += body.length;
    check(
      body.length > 0 &&
        body.length <= 16384 &&
        total <= 32768 &&
        body.toString("base64") === f.bytes,
    );
    new TextDecoder("utf-8", { fatal: true }).decode(body);
    entries.set(f.name, body);
  }
  check(entries.has("index.html"));
  const names = pages.filter((n) => entries.has(n));
  const manifest = {
    format: "xorus.static.v1",
    files: names.map((name) => ({
      name,
      size: entries.get(name).length,
      sha256: sha(entries.get(name)),
    })),
  };
  const sources = names.map((n) => entries.get(n).toString("base64"));
  const bytes = Buffer.from(JSON.stringify({ manifest, sources }));
  return {
    manifest,
    manifestSha: sha(JSON.stringify(manifest)),
    bytes,
    entries,
    total,
  };
}
// Rebuild the exact wire representation. No archive reader, paths or disk writes.
export function inspectBundle(bytes, expected) {
  check(bytes.length <= 46000);
  const { manifest, sources } = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  check(
    Array.isArray(manifest.files) &&
      manifest.files.length <= 4 &&
      Array.isArray(sources),
  );
  const b = pack(
    manifest.files.map(({ name }, i) => ({
      name,
      bytes: sources[i],
      type: "text/html",
    })),
  );
  check(b.bytes.equals(Buffer.from(bytes)) && b.manifestSha === expected);
  return b;
}
