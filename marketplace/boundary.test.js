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
