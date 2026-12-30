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
