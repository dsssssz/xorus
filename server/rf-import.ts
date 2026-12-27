// Offline only. Accept an authenticated owner export on stdin, never an HTTP restore endpoint.
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { openRfDatabase } from "./rf-server";
import type { ChunkedBackupBundle } from "../worker/src/backup-chunks";

const dataDir = process.env.XORUS_DATA_DIR ?? "./data";
const backupDir = process.env.XORUS_BACKUP_DIR ?? "./backups";
const bundle: ChunkedBackupBundle = await Bun.stdin.json();
mkdirSync(dataDir, { recursive:true, mode:0o700 });
// Exclusive creation also guards against a concurrent startup on an existing volume.
closeSync(openSync(join(dataDir, "xorus.sqlite"), "wx", 0o600));
const runtime = await openRfDatabase({ dataDir, backupDir, env: { ISOLATED_TEST:"1" } });
try {
  const result = await runtime.api.restoreChunked(bundle);
  if (runtime.api.one("PRAGMA integrity_check").integrity_check !== "ok") throw Error("SQLite integrity check failed");
  const { manifest } = await runtime.api.exportChunkedBackup();
  console.log({ ...result, localBackupId: manifest.backupId });
} finally { await runtime.close(); }
