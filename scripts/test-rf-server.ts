import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openRfDatabase } from "../server/rf-server";
import { testRules } from "./test-feed";
import { snapshot } from "./rf-backup-verify";

const root = mkdtempSync(join(tmpdir(), "xorus-http-"));
const dataDir = join(root, "data"), backupDir = join(root, "kv");
const rules = join(root, "rules.json");
const origin = "https://xoruswork.ru";
let child: Bun.Subprocess | undefined;
let base = "";
async function until(check: () => boolean) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await Bun.sleep(20);
  }
  throw Error("Timeout: " + check);
}
async function start() {
  const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../server/rf-server.ts")], {
    env: { ISOLATED_TEST:"1", HOST:"127.0.0.1", PORT:"0", XORUS_DATA_DIR:dataDir, XORUS_BACKUP_DIR:backupDir,
      XORUS_KUPOL_RULES_FILE:rules, XORUS_ALARM_POLL_MS:"30", PAYMENTS_MODE:"test" },
    stdout:"pipe", stderr:"inherit",
  });
  child = proc;
  let output = "";
  void (async () => { for await (const part of proc.stdout) output += new TextDecoder().decode(part); })();
  await until(() => /RF listening \d+\n/.test(output) || proc.exitCode !== null);
  if (proc.exitCode !== null) {
    child = undefined;
    throw Error("RF server exited on startup with code " + proc.exitCode);
  }
  const match = output.match(/RF listening (\d+)/);
  assert(match, output);
  base = "http://127.0.0.1:" + match[1];
}
async function stop() {
  if (!child) return;
  const proc = child;
  proc.kill("SIGTERM");
  const timer = setTimeout(() => proc.kill("SIGKILL"), 5000);
  try { assert.equal(await proc.exited, 0); }
  finally { clearTimeout(timer); child = undefined; }
}
async function route(path: string, token = "", body?: unknown) {
  const res = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET", signal: AbortSignal.timeout(5000),
    headers: { Authorization:"Bearer " + token, "Content-Type":"application/json", Origin:origin },
    body: JSON.stringify(body),
  });
  const result = await res.json() as any;
  assert.equal(res.status, 200, path + " " + result.error);
  return result;
}
try {
  writeFileSync(rules, JSON.stringify(testRules));
  await start();
  const health = await route("health");
  assert.equal(health.ok, true);
  assert.equal(health.kupolRules, true);
  assert.equal(health.demoLogin, false);
  const account = { role:"customer", name:"Студия", login:"studio", password:"fixture-123", terms:true };
  const { token, user } = await route("auth/register", "", account);
  const key = (await route("push", token)).key;
  const title = "Монтаж ролика";
  const task = await route("tasks", token, {title, desc:"Смонтировать короткий ролик", cat:"Монтаж", price:1500, days:2});
  await stop();

  // Persist a due alarm offline. The restarted child must produce the snapshot itself.
  const a = await openRfDatabase({ dataDir, backupDir, env:{} });
  let expected;
  try {
    expected = snapshot(a.api);
    await a.storage.setAlarm(Date.now() + 200);
  } finally { await a.close(); }
  await start();
  assert.equal((await route("me", token)).user.id, user.id);
  assert.equal((await route("push", token)).key, key);
  const tasks = (await route("my/tasks", token)).tasks;
  assert(tasks.some((t:any) => t.id === task.id && t.title === title));
  const { ticket } = await route("live-ticket", token, {});
  const ws = new WebSocket(base.replace("http:", "ws:") + "/api/live", {
    protocols:["xorus",ticket], headers:{Origin:origin},
  });
  const messages: string[] = [];
  ws.onmessage = e => messages.push(String(e.data));
  await until(() => ws.readyState !== WebSocket.CONNECTING);
  assert.equal(ws.readyState, WebSocket.OPEN);
  assert.equal(ws.protocol, "xorus");
  await until(() => readdirSync(backupDir).some(f => f.endsWith(".kv") && Buffer.from(f.slice(0,-3),"base64url").toString().startsWith("cbk-manifest-")));
  const artist = await route("auth/register", "", {...account, role:"teen", ageBand:"18+", login:"artist", name:"Автор"});
  await route("tasks/" + task.id + "/respond", artist.token, {});
  await until(() => messages.includes("sync"));
  await route("auth/logout", token, {});
  await until(() => messages.includes("logout") && ws.readyState === WebSocket.CLOSED);
  await stop();
  const b = await openRfDatabase({ dataDir:join(root,"clean"), backupDir, env:{ISOLATED_TEST:"1"} });
  try {
    const { keys } = await b.kv.list({prefix:"cbk-manifest-"});
    assert.equal(keys.length, 1);
    await b.api.restoreChunked({backupId:keys[0].name.slice("cbk-manifest-".length)});
    assert.deepEqual(snapshot(b.api), expected);
  } finally { await b.close(); }
  console.log("RF HTTP, restart, VAPID, WebSocket sync/logout, scheduled backup and restore OK");
} finally {
  try { await stop(); } finally { rmSync(root, {recursive:true, force:true}); }
}
