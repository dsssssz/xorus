import { Database } from "bun:sqlite";
import { timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {rfMetrics} from "./rf-metrics";
import worker, { XorusDB, type Env, overloadResponse } from "../worker/src/index";
import { FileKV } from "./file-kv";

type Options = {
  guard?: (req: Request) => Response | undefined;
  env?: Record<string, string | undefined>;
  dataDir?: string; backupDir?: string; port?: number; host?: string;
};
type Peer = { uid: number; session: string; expires: number };
class Socket {
  ws?: Bun.ServerWebSocket<Socket>;
  private attachment!: Peer;
  serializeAttachment(peer: Peer) { this.attachment = peer; }
  deserializeAttachment() { return this.attachment; }
  send(message: string) { this.ws?.send(message); }
  close(code: number, reason: string) { this.ws?.close(code, reason); }
}

export async function openRfDatabase(opts: Options = {}) {
  const config = opts.env ?? process.env;
  const dir = opts.dataDir ?? config.XORUS_DATA_DIR ?? "./data";
  const kv = new FileKV(opts.backupDir ?? config.XORUS_BACKUP_DIR ?? "./backups", config.XORUS_KUPOL_RULES_FILE);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!("timingSafeEqual" in crypto.subtle)) Object.assign(crypto.subtle, { timingSafeEqual });
  const db = new Database(join(dir, "xorus.sqlite"), { create: true });
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
    // Keep runtime state outside the main schema enumerated and replaced by v3 restore.
    db.query("ATTACH DATABASE ? AS runtime").run(join(dir, "runtime.sqlite"));
    db.exec("CREATE TABLE IF NOT EXISTS runtime._rf_do_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const storage = {
      sql: { exec(sql: string, ...args: any[]) {
        const rows = db.query(sql).all(...args);
        return { toArray: () => rows };
      }},
      transactionSync: <T>(fn: () => T) => db.transaction(fn)(),
      async get(key: string) {
        const row = db.query("SELECT value FROM runtime._rf_do_meta WHERE key=?").get(key) as {value:string} | null;
        return row ? JSON.parse(row.value) : undefined;
      },
      async put(key: string, value: unknown) {
        db.query("INSERT OR REPLACE INTO runtime._rf_do_meta VALUES (?,?)").run(key, JSON.stringify(value));
      },
      async delete(key: string) {
        return db.query("DELETE FROM runtime._rf_do_meta WHERE key=?").run(key).changes > 0;
      },
      async getAlarm(): Promise<number | null> { return (await storage.get("alarm")) ?? null; },
      async setAlarm(at: number) { await storage.put("alarm", at); },
    };
    const sockets = new Map<Socket, string[]>();
    const pending = new Set<Promise<unknown>>();
    const state = {
      storage,
      blockConcurrencyWhile: (fn: () => Promise<void>) => fn(),
      waitUntil(p: Promise<unknown>) {
        pending.add(p);
        p.then(() => pending.delete(p), () => pending.delete(p));
      },
      acceptWebSocket(socket: Socket, tags: string[]) { sockets.set(socket, tags); },
      getWebSockets(tag: string) { return [...sockets.keys()].filter(s => sockets.get(s)!.includes(tag)); },
      upgradeWebSocket(req: Request, tag: string, peer: Peer) {
        const socket = new Socket();
        socket.serializeAttachment(peer);
        if (!server?.upgrade(req, { headers: { "Sec-WebSocket-Protocol": "xorus" }, data: socket }))
          return new Response(null, { status: 400 });
        state.acceptWebSocket(socket, [tag]);
        return new Response(null, { status: 101 });
      },
    };
    let server: Bun.Server<Socket> | undefined;
    const env: Env = { DEMO_LOGIN: "0", ...config, PRIV: kv,
      studioImage:config.XORUS_STUDIO==="1"?(await import("./studio-image")).studioImage:undefined,
      DB: { idFromName: (name: string) => name, get: () => api } };
    const api = new XorusDB(state, env);
    await api.ready;
    return {
      api, kv, storage, env, sockets,
      bind(s: Bun.Server<Socket>) { server = s; },
      async close() {
        await Promise.allSettled(pending);
        try { db.exec("PRAGMA main.wal_checkpoint(TRUNCATE)"); }
        finally { db.close(); }
      },
    };
  } catch (e) { db.close(); throw e; }
}

export async function startRfServer(opts: Options = {}) {
  const config = opts.env ?? process.env;
  const poll = Number(config.XORUS_ALARM_POLL_MS ?? 15000);
  if (!Number.isInteger(poll) || poll < 1 || poll > 2147483647) throw Error("Invalid XORUS_ALARM_POLL_MS");
  const runtime = await openRfDatabase(opts);
  const { api, env, storage, sockets, kv } = runtime;
  const metrics=rfMetrics();
  const hostname=opts.host ?? config.HOST ?? "0.0.0.0";
  function snapshot(){
    let healthy=false;
    try { healthy=!!api.one("SELECT EXISTS(SELECT 1 FROM users) AS populated") && api.rulesFresh; } catch {}
    return {...metrics.snapshot(healthy),alarmJobErrors:api.alarmJobErrors};
  }
  let server: Bun.Server<Socket>;
  try {
    server = Bun.serve<Socket>({
      hostname,
      port: opts.port ?? Number(config.PORT ?? 8787),
      async fetch(req, srv) {
        const path=new URL(req.url).pathname;
        if (path==="/_rf/ready" || path==="/_rf/metrics") {
          // Only a local probe on an explicitly loopback-bound listener. No proxy forwarding.
          if (hostname!=="127.0.0.1" || srv.requestIP(req)?.address!=="127.0.0.1" ||
              req.method!=="GET" || req.headers.has("Origin") || req.headers.has("X-Forwarded-For") ||
              req.headers.get("host")!=="127.0.0.1:"+srv.port) return new Response(null,{status:404});
          const status=snapshot(),probe=path==="/_rf/ready";
          return Response.json(probe?{ready:status.ready}:status,{status:probe&&!status.ready?503:200,
            headers:{"Cache-Control":"no-store"}});
        }
        const denied = opts.guard?.(req);
        if (denied) return denied;
        if (config.XORUS_TRUST_PROXY !== "1")
          req.headers.set("CF-Connecting-IP", srv.requestIP(req)?.address ?? "?");
        const length = req.headers.get("content-length");
        const large = req.method!=="GET" && req.method!=="OPTIONS" && (length===null || Number(length)>1024*1024);
        const done=metrics.enter(large);
        if (!done) return overloadResponse(req,env);
        let status=500;
        try {
          const response = await worker.fetch(req, env);
          status=response.status;
          if (status !== 101) return response;
        } finally { done(status); }
      },
      websocket: {
        open(ws) { ws.data.ws = ws; },
        message(ws) { api.webSocketMessage(ws as unknown as WebSocket); },
        close(ws) { sockets.delete(ws.data); },
        maxPayloadLength: 1024,
      },
    });
    runtime.bind(server);
  } catch (e) { await runtime.close(); throw e; }

  let running: Promise<void> | undefined;
  async function tick() {
    const at = await storage.getAlarm();
    if (at == null) await api.scheduleAlarm();
    else if (at <= Date.now()) {
      await api.alarm();
      await kv.list(); // collect expired entries, including unreferenced chunks
    }
  }
  function pollAlarm() {
    running ??= tick().then(()=>metrics.alarm(true),()=>metrics.alarm(false)).finally(() => { running = undefined; });
  }
  const log = () => process.stdout.write(JSON.stringify(snapshot())+"\n");
  const monitor=setInterval(log,30000);
  const timer = setInterval(pollAlarm, poll);
  pollAlarm();
  let stopping: Promise<void> | undefined;
  async function shutdown() {
    clearInterval(monitor);
    clearInterval(timer);
    for (const socket of sockets.keys()) socket.close(1001, "shutdown");
    await server.stop(false);
    await running;
    log();
    await runtime.close();
  }
  return { server, api, kv, stop: () => stopping ??= shutdown() };
}

if (import.meta.main) {
  const { server, stop } = await startRfServer();
  const shutdown = () => void stop().catch(() => { console.error("RF shutdown failed"); process.exitCode = 1; });
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log("RF listening", server.port);
}
