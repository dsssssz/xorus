import { test, expect } from "bun:test";
import { mockCodes } from "./resend-mock.js";
const a = "pilot1@example.invalid",
  b = "pilot2@example.invalid",
  ip = "127.0.0.1";
test("no transport by default, one retry on 429, replay, expiry, budget", async () => {
  let clock = 0,
    calls = [];
  const x = mockCodes({
    now: () => clock,
    budget: 3,
    mock: async (p) => {
      calls.push(p);
      return calls.length === 1 ? 429 : 200;
    },
  });
  const response = await mockCodes().request(a, ip, 1);
  expect(await x.request(a, ip, 1)).toBe(response);
  expect(await x.request("unknown@example.invalid", ip, 1)).toBe(response);
  await x.request(a, ip, 1);
  expect(calls.length).toBe(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(x.consume(a, calls[0].code)).toBe(true);
  expect(x.consume(a, calls[0].code)).toBe(false);
  await x.request(a, ip, 2);
  await x.request(a, ip, 3);
  expect(calls.length).toBe(3);
  clock += 300000;
  expect(x.consume(a, calls[2].code)).toBe(false);
  await x.request(b, ip, 4);
  await x.request(a, ip, 5);
  expect(calls.length).toBe(4);
  for (let i = 0; i < 5; i++) expect(x.consume(b, "bad")).toBe(false);
  expect(x.consume(b, calls[3].code)).toBe(false);
});
test("timeout, provider failure and per-IP cap fail closed", async () => {
  let n = 0;
  const x = mockCodes({
    timeout: 5,
    mock: async () => {
      n++;
      if (n === 1) return new Promise(() => {});
      throw Error("unavailable");
    },
  });
  for (let i = 0; i < 7; i++)
    await x.request("pilot" + i + "@example.invalid", ip, i);
  expect(n).toBe(5);
});

import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { explain } from "./standard.js";
test("SQLite writer exits before commit, no partial order or bytes on restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "local-crash-"));
  try {
    const file = join(root, "pilot.sqlite");
    const db = new Database(file);
    db.run("CREATE TABLE orders(id INTEGER PRIMARY KEY,bytes BLOB)");
    db.close();
    const child = Bun.spawn(
      [
        process.execPath,
        "-e",
        `import {Database} from "bun:sqlite";const db=new Database(process.env.SYNTHETIC_DB);db.run("BEGIN IMMEDIATE");db.run("INSERT INTO orders VALUES(1,zeroblob(4000000))");console.log("pending");setInterval(()=>{},1000)`,
      ],
      { env: { SYNTHETIC_DB: file }, stdout: "pipe" },
    );
    const ready = await child.stdout.getReader().read();
    child.kill(9);
    await child.exited;
    expect(new TextDecoder().decode(ready.value).trim()).toBe("pending");
    const reopened = new Database(file);
    expect(reopened.query("SELECT count(*) n FROM orders").get().n).toBe(0);
    expect(reopened.query("pragma integrity_check").get().integrity_check).toBe(
      "ok",
    );
    reopened.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("an unavailable optional explainer leaves evidence unchanged", async () => {
  const row = Object.freeze({ id: "F1", version: 1, result: "failed" });
  expect(
    await explain(row, {
      explain() {
        throw Error("offline");
      },
    }),
  ).toBe(null);
  expect(row.result).toBe("failed");
});
