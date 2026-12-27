import { closeSync, mkdirSync, openSync, readSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Options = { metadata?: unknown; expirationTtl?: number };
const seconds = () => Math.floor(Date.now() / 1000);
function read(path: string) {
  try { return readFileSync(path, "utf8"); }
  catch (e: any) { if (e.code !== "ENOENT") throw e; return null; }
}

// Listing backups should not read gigabytes of attachment payloads.
function readHeader(path: string) {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.allocUnsafe(1024);
    const bytes = readSync(fd, buf, 0, buf.length, 0);
    const end = buf.subarray(0, bytes).indexOf(10);
    return end < 0 ? read(path) : buf.toString("utf8", 0, end + 1);
  } finally { closeSync(fd); }
}

// One writer per directory. The first line holds metadata, the rest is the exact KV string.
export class FileKV {
  constructor(private dir: string, private rulesFile?: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  path(key: string) {
    return join(this.dir, Buffer.from(key).toString("base64url") + ".kv");
  }
  private entry(key: string, headerOnly = false) {
    const raw = headerOnly ? readHeader(this.path(key)) : read(this.path(key));
    if (raw === null) return null;
    const end = raw.indexOf("\n");
    if (end < 0) throw Error("Invalid KV header");
    const { expiration, metadata } = JSON.parse(raw.slice(0, end));
    if (expiration != null && expiration <= seconds()) {
      rmSync(this.path(key), { force: true });
      return null;
    }
    return { expiration, metadata, value: raw.slice(end + 1) };
  }
  async get(key: string) {
    if (key === "kupol-rules" && this.rulesFile) {
      const rules = read(this.rulesFile);
      if (rules !== null) return rules;
    }
    return this.entry(key)?.value ?? null;
  }
  async put(key: string, value: string, opts: Options = {}) {
    const expiration = opts.expirationTtl == null ? undefined : seconds() + opts.expirationTtl;
    const path = this.path(key);
    const tmp = path + "." + crypto.randomUUID() + ".tmp";
    try {
      await writeFile(tmp, JSON.stringify({ expiration, metadata: opts.metadata }) + "\n" + value, { mode: 0o600 });
      await rename(tmp, path);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }
  async delete(key: string) { rmSync(this.path(key), { force: true }); }
  async list({ prefix = "" } = {}) {
    const keys = [];
    for (const file of readdirSync(this.dir)) {
      if (!file.endsWith(".kv")) continue;
      const name = Buffer.from(file.slice(0, -3), "base64url").toString();
      if (!name.startsWith(prefix) || this.path(name) !== join(this.dir, file)) continue;
      const entry = this.entry(name, true);
      if (entry) keys.push({ name, expiration: entry.expiration, metadata: entry.metadata });
    }
    return { keys, list_complete: true };
  }
}
