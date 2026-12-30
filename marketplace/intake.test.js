import { test, expect } from "bun:test";
import { analyze, decode } from "./intake.js";
const html =
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Дом</title></head><body><main><h1>Дом</h1>CONTENT</main></body></html>';
const inspect = (body) =>
  analyze(Buffer.from(html.replace("CONTENT", body))).controls;
test("reject active, network, malformed, wrong encoding and oversize", () => {
  for (const s of [
    "<script>void 0</script>",
    '<img src="https://example.invalid/">',
    "<style>p{}</style>",
    '<a href="https://example.invalid/">Go</a>',
    '<p onclick="void 0">Click</p>',
    "<p>",
    "<iframe></iframe>",
    '<input type="text">',
    '<meta http-equiv="refresh">',
  ])
    expect(() => inspect(s)).toThrow();
  expect(() => analyze(Buffer.from([255]))).toThrow();
  const file = {
    name: "demo.html",
    type: "text/html",
    bytes: Buffer.alloc(32769).toString("base64"),
  };
  for (const f of [
    file,
    { ...file, name: "x.zip", bytes: "AA==" },
    { ...file, type: "text/plain", bytes: "AA==" },
  ])
    expect(() => decode(f)).toThrow();
});
test("structure, link, field, debug and redacted findings", () => {
  const rows = inspect(
    '<a href="#lost">Test</a><form><input type="text" disabled></form><p>token=EXAMPLE_ONLY debug=true</p>',
  );
  expect(rows.filter((c) => c.result === "failed").map((c) => c.id)).toEqual([
    "F3",
    "A3",
    "S1",
    "S4",
  ]);
  expect(JSON.stringify(rows)).not.toContain("EXAMPLE_ONLY");
  expect(
    inspect(
      '<form><label for="n">Имя</label><input id="n" name="n" type="text" disabled></form>',
    ).find((c) => c.id === "S3").result,
  ).toBe("not tested");
});

import { pack, inspectBundle } from "./bundle.js";
import { analyzeBundle } from "./intake.js";
const page = (name, body) => ({
  name,
  type: "text/html",
  bytes: Buffer.from(html.replace("CONTENT", body)).toString("base64"),
});
const first = page("index.html", '<a href="about.html#team">Команда</a>');
const second = page("about.html", '<p id="team">Группа</p>');
const analyzeSet = (files) => {
  const b = pack(files);
  return analyzeBundle(b.bytes, b.manifestSha).controls;
};
test("static set: canonical order, per-file identity and exact manifest", () => {
  const b = pack([first, second]);
  expect(pack([second, first]).bytes.equals(b.bytes)).toBe(true);
  expect(inspectBundle(b.bytes, b.manifestSha).manifest.files.length).toBe(2);
  expect(() => inspectBundle(b.bytes, "wrong")).toThrow();
  for (const change of [
    (o) => o.sources.reverse(),
    (o) => o.manifest.files[0].size++,
    (o) => o.sources.push("AA=="),
    (o) => (o.manifest.format = "other"),
  ]) {
    const doc = JSON.parse(b.bytes);
    change(doc);
    expect(() =>
      inspectBundle(Buffer.from(JSON.stringify(doc)), b.manifestSha),
    ).toThrow();
  }
  const max = (name, n) => ({
    name,
    type: "text/html",
    bytes: Buffer.alloc(n, 65).toString("base64"),
  });
  for (const pair of [
    [first],
    [second, page("catalog.html", "")],
    [first, first],
    [first, second, second, second, second],
    [first, { ...second, name: "../about.html" }],
    [first, { ...second, type: "image/png" }],
    [first, { ...second, bytes: "/w==" }],
    [first, { ...second, name: "a.zip" }],
    [first, max("about.html", 16385)],
    [
      max("index.html", 16384),
      max("about.html", 16384),
      max("catalog.html", 1),
    ],
  ])
    expect(() => pack(pair)).toThrow();
  for (const body of [
    '<a href="//example.invalid">x</a>',
    '<a href="../contact.html">x</a>',
    '<a href="contact.html?a">x</a>',
    "<script>void 0</script>",
    "<p>",
  ])
    expect(() => analyzeSet([first, page("about.html", body)])).toThrow();
});
test("static set: internal links, unreachable pages and redacted findings", () => {
  const rows = analyzeSet([first, second]);
  expect(rows.find((r) => r.id === "F3").result).toBe("passed");
  expect(rows.find((r) => r.id === "R1").result).toBe("not tested");
  expect(rows.find((r) => r.id === "F2").result).toBe("not tested");
  const issues = analyzeSet([
    first,
    page("about.html", "<p>secret=EXAMPLE_ONLY</p>"),
    page("catalog.html", ""),
  ]);
  expect(issues.filter((c) => c.result === "failed").map((c) => c.id)).toEqual([
    "F3",
    "S1",
    "B1",
  ]);
  expect(JSON.stringify(issues)).not.toContain("EXAMPLE_ONLY");
  expect(
    analyzeSet([
      page("index.html", '<a href="catalog.html">Каталог</a>'),
      second,
    ]).find((c) => c.id === "F3").result,
  ).toBe("failed");
});
