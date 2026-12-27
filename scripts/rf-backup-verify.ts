import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openRfDatabase } from "../server/rf-server";
import type { XorusDB } from "../worker/src/index";

export function snapshot(api: XorusDB) {
  return Object.fromEntries(api.backupTables().map(table =>
    [table, api.q("SELECT * FROM " + table + " ORDER BY rowid")]));
}

if (import.meta.main) {
  const root = mkdtempSync(join(tmpdir(), "xorus-dr-"));
  const options = { backupDir: join(root, "kv"), env: { ISOLATED_TEST: "1", PAYMENTS_MODE: "test" } };
  try {
    const a = await openRfDatabase({ ...options, dataDir: join(root, "a") });
    let expected, backupId, count;
    try {
      const { api, kv } = a;
      const probe = "../проверка/ключ";
      await kv.put(probe, "строка\n2", { metadata: { revision: 1 }, expirationTtl: 60 });
      assert.equal(await kv.get(probe), "строка\n2");
      assert.deepEqual((await kv.list({prefix:"../"})).keys[0].metadata, { revision: 1 });
      await kv.put(probe, "expired", { expirationTtl: 0 });
      assert.equal(await kv.get(probe), null);
      await kv.put(probe, "delete");
      await kv.delete(probe);
      assert.equal(await kv.get(probe), null);

      const user = api.run("INSERT INTO users(login,name,role,consent,created_at) VALUES('studio','Студия','customer',1,?)", Date.now());
      api.run("INSERT INTO users(login,name,role,consent,created_at) VALUES('artist','Автор','teen',1,?)", Date.now());
      api.run("INSERT INTO tasks(customer_id,title,descr,cat,price,days,created_at) VALUES(?,'Монтаж ролика','Монтаж короткого видео','Монтаж',1500,3,?)", user, Date.now());
      api.ledgerAdd(user, null, "topup", 2500, "Резерв");
      const bytes = randomBytes(13000);
      const file = api.run("INSERT INTO files(owner_id,kind,ref_id,mime,size,created_at) VALUES(?,'avatar',?,'image/png',?,?)", user,user,bytes.length,Date.now());
      api.run("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,0,?)", file, bytes);
      expected = snapshot(api);
      const { manifest } = await api.exportChunkedBackup(4096);
      backupId = manifest.backupId;
      count = manifest.chunks.length;
      const disk = (key: string) => {
        const raw = readFileSync(kv.path(key), "utf8");
        return raw.slice(raw.indexOf("\n") + 1);
      };
      assert.equal(manifest.v, 3);
      assert.equal(manifest.format, "xorus-chunked-v3");
      assert.deepEqual(JSON.parse(disk("cbk-manifest-" + backupId)), manifest);
      assert.equal((await kv.list({prefix:"cbk-manifest-"})).keys[0].metadata.backupId, backupId);
      assert(manifest.chunks.filter(c => c.kind === "attachment").length > 1);
      for (const ref of manifest.chunks) {
        assert.equal(ref.storageKey, "cbk-chunk-" + backupId + "-" + ref.id);
        const payload = disk(ref.storageKey!);
        assert.equal(createHash("sha256").update(payload).digest("hex"), ref.sha256);
      }
    } finally { await a.close(); }
    const b = await openRfDatabase({ ...options, dataDir: join(root, "b") });
    try {
      assert(!b.api.one("SELECT 1 FROM users"));
      assert.equal(await b.storage.get("backup-status"), undefined);
      assert((await b.storage.getAlarm())! > 0);
      const pub = await b.api.live.publicKey();
      const result = await b.api.restoreChunked({ backupId });
      assert.equal(result.verifiedChunks, count);
      assert.equal((await b.storage.get("webpush-v1")).pub, pub);
      assert.deepEqual(snapshot(b.api), expected);
      console.log("Block 8 OK", result);
    } finally { await b.close(); }
  } finally { rmSync(root, { recursive: true, force: true }); }
}
