// Чанковое/потоковое резервное копирование БД и бинарных вложений (>48 МБ)
// с манифестом, проверкой SHA-256 каждого чанка и атомарным восстановлением.

export interface BackupChunkRef {
  id: string;
  kind: "table" | "attachment";
  table?: string;
  fileId?: number;
  chunkIndex: number;
  bytes: number;
  sha256: string;
  rows?: number;
  storageKey?: string;
}

export interface BackupFileMeta {
  id: number;
  size: number;
  mime: string;
  sha256: string;
  chunkCount: number;
}

export interface ChunkedBackupManifest {
  v: 3;
  format: "xorus-chunked-v3";
  backupId: string;
  schemaVersion: number;
  createdAt: number;
  chunkSizeLimit: number;
  totalBytes: number;
  dbBytes: number;
  attachmentBytes: number;
  tableCount: number;
  attachmentCount: number;
  chunks: BackupChunkRef[];
  filesMeta: BackupFileMeta[];
}

export interface ChunkedBackupBundle {
  manifest: ChunkedBackupManifest;
  chunks: Record<string, string>;
}

export interface ChunkedBackupDb {
  q(sql: string, ...args: unknown[]): any[];
  one(sql: string, ...args: unknown[]): any;
  tx<T>(fn: () => T): T;
  sql: { exec(sql: string, ...args: unknown[]): any };
  backupTables(): string[];
  attachmentsComplete(): boolean;
  recreateSchema(): void;
  freezeLegacyPreviews?(): void;
}

const DEFAULT_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB safe chunk size (no 48 MB total cap)
const MIN_CHUNK_BYTES = 4 * 1024;            // 4 KB minimum (useful for multi-chunk tests)
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;     // 4 MB per chunk
const FILE_CHUNK_DB_SLICE = 262_144;         // 256 KB per SQLite file_chunks row

async function sha256HexBytes(data: Uint8Array): Promise<string> {
  const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256HexText(text: string): Promise<string> {
  return sha256HexBytes(new TextEncoder().encode(text));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function makeBackupId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10).replace(/-/g, "");
  return `cbk-${day}-${hex}`;
}

export async function buildChunkedBackup(
  db: ChunkedBackupDb,
  opts: { schemaVersion: number; chunkSizeBytes?: number }
): Promise<ChunkedBackupBundle> {
  const chunkSizeLimit = Math.max(
    MIN_CHUNK_BYTES,
    Math.min(MAX_CHUNK_BYTES, Math.floor(opts.chunkSizeBytes || DEFAULT_CHUNK_BYTES))
  );
  const backupId = makeBackupId();
  const createdAt = Date.now();
  const encoder = new TextEncoder();

  // Collect consistent snapshot inside a single read transaction (no 48 MB cap!)
  const rawTableChunks: { table: string; index: number; body: string; rows: number }[] = [];
  const rawAttachments: { id: number; size: number; mime: string; bytes: Uint8Array }[] = [];
  let tableCount = 0;

  db.tx(() => {
    if (!db.attachmentsComplete()) {
      throw new Error("Чанковый снимок отменён: целостность вложений в базе нарушена");
    }
    const tables = db.backupTables().filter((t) => t !== "file_chunks");
    tableCount = tables.length;

    for (const table of tables) {
      let batch: string[] = [];
      let size = 2; // "[]"
      let chunkIdx = 0;
      let rowid: number | null = null;

      const flush = () => {
        if (!batch.length && chunkIdx > 0) return;
        rawTableChunks.push({
          table,
          index: chunkIdx++,
          body: "[" + batch.join(",") + "]",
          rows: batch.length,
        });
        batch = [];
        size = 2;
      };

      for (;;) {
        const from = "SELECT rowid AS _cbk_rowid,* FROM " + table;
        const rows: any[] =
          rowid === null
            ? db.q(from + " ORDER BY rowid LIMIT 50")
            : db.q(from + " WHERE rowid>? ORDER BY rowid LIMIT 50", rowid);
        if (!rows.length) break;
        for (const row of rows) {
          rowid = row._cbk_rowid;
          delete row._cbk_rowid;
          const encoded = JSON.stringify(row);
          const len = encoder.encode(encoded).length + 1;
          if (batch.length > 0 && size + len > chunkSizeLimit) {
            flush();
          }
          batch.push(encoded);
          size += len;
        }
      }
      flush();
    }

    // Export binary attachments separately, file by file, from files + file_chunks
    const files = db.q("SELECT id, size, mime FROM files ORDER BY id");
    for (const f of files) {
      const fChunks = db.q("SELECT data FROM file_chunks WHERE file_id=? ORDER BY idx ASC", f.id);
      const total = fChunks.reduce((acc: number, c: any) => acc + new Uint8Array(c.data).byteLength, 0);
      const combined = new Uint8Array(total);
      let off = 0;
      for (const c of fChunks) {
        const u8 = new Uint8Array(c.data);
        combined.set(u8, off);
        off += u8.byteLength;
      }
      rawAttachments.push({
        id: Number(f.id),
        size: Number(f.size),
        mime: String(f.mime || "application/octet-stream"),
        bytes: combined,
      });
    }
  });

  // Hash & package chunks asynchronously outside the SQLite tx
  const chunksMap: Record<string, string> = {};
  const chunkRefs: BackupChunkRef[] = [];
  const filesMeta: BackupFileMeta[] = [];
  let dbBytes = 0;
  let attachmentBytes = 0;

  for (const part of rawTableChunks) {
    const id = `tbl-${part.table}-${part.index}`;
    const byteLen = encoder.encode(part.body).length;
    const sha256 = await sha256HexText(part.body);
    chunksMap[id] = part.body;
    chunkRefs.push({
      id,
      kind: "table",
      table: part.table,
      chunkIndex: part.index,
      bytes: byteLen,
      sha256,
      rows: part.rows,
    });
    dbBytes += byteLen;
  }

  for (const att of rawAttachments) {
    const fileSha = await sha256HexBytes(att.bytes);
    const totalParts = Math.max(1, Math.ceil(att.bytes.byteLength / chunkSizeLimit));
    for (let idx = 0; idx < totalParts; idx++) {
      const start = idx * chunkSizeLimit;
      const slice = att.bytes.subarray(start, Math.min(att.bytes.byteLength, start + chunkSizeLimit));
      const payload = bytesToBase64(slice);
      const id = `att-${att.id}-${idx}`;
      const sha256 = await sha256HexText(payload);
      chunksMap[id] = payload;
      chunkRefs.push({
        id,
        kind: "attachment",
        fileId: att.id,
        chunkIndex: idx,
        bytes: slice.byteLength,
        sha256,
      });
      attachmentBytes += slice.byteLength;
    }
    filesMeta.push({
      id: att.id,
      size: att.size,
      mime: att.mime,
      sha256: fileSha,
      chunkCount: totalParts,
    });
  }

  const manifest: ChunkedBackupManifest = {
    v: 3,
    format: "xorus-chunked-v3",
    backupId,
    schemaVersion: opts.schemaVersion,
    createdAt,
    chunkSizeLimit,
    totalBytes: dbBytes + attachmentBytes,
    dbBytes,
    attachmentBytes,
    tableCount,
    attachmentCount: filesMeta.length,
    chunks: chunkRefs,
    filesMeta,
  };

  return { manifest, chunks: chunksMap };
}

export async function saveChunkedBackupToKV(
  kv: any,
  bundle: ChunkedBackupBundle,
  ttlSeconds = 14 * 86400
): Promise<ChunkedBackupManifest> {
  const { manifest, chunks } = bundle;
  const savedRefs: BackupChunkRef[] = [];
  for (const ref of manifest.chunks) {
    const storageKey = `cbk-chunk-${manifest.backupId}-${ref.id}`;
    const body = chunks[ref.id];
    if (typeof body !== "string") throw new Error("Отсутствует тело чанка: " + ref.id);
    await kv.put(storageKey, body, { expirationTtl: ttlSeconds + 3600 });
    savedRefs.push({ ...ref, storageKey });
  }
  const savedManifest: ChunkedBackupManifest = { ...manifest, chunks: savedRefs };
  await kv.put(`cbk-manifest-${manifest.backupId}`, JSON.stringify(savedManifest), {
    expirationTtl: ttlSeconds,
    metadata: {
      backupId: manifest.backupId,
      createdAt: manifest.createdAt,
      totalBytes: manifest.totalBytes,
      dbBytes: manifest.dbBytes,
      attachmentBytes: manifest.attachmentBytes,
      chunksCount: manifest.chunks.length,
      attachmentCount: manifest.attachmentCount,
      schemaVersion: manifest.schemaVersion,
    },
  });
  return savedManifest;
}

export async function loadChunkedBackupFromKV(
  kv: any,
  backupId: string
): Promise<ChunkedBackupBundle | null> {
  if (!/^cbk-\d{8}-[a-f0-9]{24}$/.test(backupId)) return null;
  const raw = await kv.get(`cbk-manifest-${backupId}`);
  if (!raw) return null;
  const manifest = JSON.parse(raw) as ChunkedBackupManifest;
  const chunks: Record<string, string> = {};
  for (const ref of manifest.chunks || []) {
    const key = ref.storageKey || `cbk-chunk-${backupId}-${ref.id}`;
    const body = await kv.get(key);
    if (typeof body === "string") chunks[ref.id] = body;
  }
  return { manifest, chunks };
}

export class BackupIntegrityError extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}

export async function restoreChunkedBackup(
  db: ChunkedBackupDb,
  bundle: ChunkedBackupBundle,
  expectedSchemaVersion: number
): Promise<{
  ok: true;
  backupId: string;
  restoredRows: number;
  restoredFiles: number;
  verifiedChunks: number;
  totalBytes: number;
}> {
  const { manifest, chunks } = bundle;
  if (
    !manifest ||
    manifest.v !== 3 ||
    manifest.format !== "xorus-chunked-v3" ||
    !Array.isArray(manifest.chunks) ||
    !Array.isArray(manifest.filesMeta)
  ) {
    throw new BackupIntegrityError("Некорректный формат манифеста чанкового бэкапа", 400);
  }
  if (manifest.schemaVersion !== expectedSchemaVersion) {
    throw new BackupIntegrityError(
      `Несовместимая версия схемы бэкапа (${manifest.schemaVersion}, ожидалась ${expectedSchemaVersion})`,
      422
    );
  }

  const allowedTables = new Set(db.backupTables().filter((t) => t !== "file_chunks"));
  const seenChunkIds = new Set<string>();
  const parsedTableParts: { table: string; rows: Record<string, unknown>[] }[] = [];
  const attachmentParts = new Map<number, { index: number; bytes: Uint8Array }[]>();

  // Phase 1: Full verification BEFORE mutating any database state.
  for (const ref of manifest.chunks) {
    if (!ref || typeof ref.id !== "string" || seenChunkIds.has(ref.id)) {
      throw new BackupIntegrityError("Дубликат или некорректный идентификатор чанка в манифесте", 422);
    }
    seenChunkIds.add(ref.id);
    if (!/^[a-f0-9]{64}$/.test(ref.sha256 || "")) {
      throw new BackupIntegrityError(`Некорректная контрольная сумма в манифесте для ${ref.id}`, 422);
    }
    const payload = chunks[ref.id];
    if (typeof payload !== "string") {
      throw new BackupIntegrityError(`Отсутствует чанк ${ref.id}`, 422);
    }
    const actualSha = await sha256HexText(payload);
    if (actualSha !== ref.sha256) {
      throw new BackupIntegrityError(
        `Повреждён чанк ${ref.id}: контрольная сумма SHA-256 не совпадает`,
        422
      );
    }

    if (ref.kind === "table") {
      if (!ref.table || !allowedTables.has(ref.table)) {
        throw new BackupIntegrityError(`Недопустимая таблица в бэкапе: ${String(ref.table)}`, 422);
      }
      let rows: unknown;
      try {
        rows = JSON.parse(payload);
      } catch {
        throw new BackupIntegrityError(`Повреждён JSON в чанке ${ref.id}`, 422);
      }
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
        throw new BackupIntegrityError(`Некорректная структура строк в чанке ${ref.id}`, 422);
      }
      parsedTableParts.push({ table: ref.table, rows: rows as Record<string, unknown>[] });
    } else if (ref.kind === "attachment") {
      if (typeof ref.fileId !== "number" || !Number.isInteger(ref.fileId) || ref.fileId < 1) {
        throw new BackupIntegrityError(`Некорректный fileId в чанке ${ref.id}`, 422);
      }
      let bytes: Uint8Array;
      try {
        bytes = base64ToBytes(payload);
      } catch {
        throw new BackupIntegrityError(`Повреждённые бинарные данные в чанке ${ref.id}`, 422);
      }
      if (bytes.byteLength !== ref.bytes) {
        throw new BackupIntegrityError(`Размер чанка ${ref.id} не совпадает с манифестом`, 422);
      }
      const list = attachmentParts.get(ref.fileId) || [];
      list.push({ index: ref.chunkIndex, bytes });
      attachmentParts.set(ref.fileId, list);
    } else {
      throw new BackupIntegrityError(`Неизвестный тип чанка: ${String((ref as any).kind)}`, 422);
    }
  }

  // Reassemble and verify SHA-256 of every binary attachment before touching DB
  const verifiedFiles: { id: number; bytes: Uint8Array }[] = [];
  for (const fm of manifest.filesMeta) {
    const parts = (attachmentParts.get(fm.id) || []).sort((a, b) => a.index - b.index);
    if (parts.length !== fm.chunkCount) {
      throw new BackupIntegrityError(`Неполный набор чанков для файла #${fm.id}`, 422);
    }
    const totalLen = parts.reduce((acc, p) => acc + p.bytes.byteLength, 0);
    if (totalLen !== fm.size) {
      throw new BackupIntegrityError(`Размер восстановленного файла #${fm.id} не совпадает`, 422);
    }
    const full = new Uint8Array(totalLen);
    let off = 0;
    for (const p of parts) {
      full.set(p.bytes, off);
      off += p.bytes.byteLength;
    }
    const fileSha = await sha256HexBytes(full);
    if (fileSha !== fm.sha256) {
      throw new BackupIntegrityError(`SHA-256 файла #${fm.id} не совпадает после сборки`, 422);
    }
    verifiedFiles.push({ id: fm.id, bytes: full });
  }

  // Phase 2: Atomic replacement inside a single SQLite transaction
  const restoredRows = db.tx(() => {
    db.recreateSchema();
    let count = 0;

    for (const part of parsedTableParts) {
      // Older snapshots can contain personal consultant queries.
      if (part.table === "consult_profiles") continue;
      const allowedCols = new Set(db.q("PRAGMA table_info(" + part.table + ")").map((c: any) => String(c.name)));
      for (const row of part.rows) {
        const cols = Object.keys(row);
        if (cols.some((col) => !allowedCols.has(col) || !/^[a-z_0-9]+$/.test(col))) {
          throw new BackupIntegrityError(`Колонки таблицы ${part.table} не совпадают со схемой`, 422);
        }
        const values = cols.map((col) => row[col]);
        db.sql.exec(
          "INSERT INTO " + part.table + "(" + cols.join(",") + ") VALUES(" + cols.map(() => "?").join(",") + ")",
          ...values
        );
        count++;
      }
    }

    db.freezeLegacyPreviews?.();
    for (const vf of verifiedFiles) {
      let idx = 0;
      for (let off = 0; off < vf.bytes.byteLength; off += FILE_CHUNK_DB_SLICE) {
        const slice = vf.bytes.slice(off, Math.min(vf.bytes.byteLength, off + FILE_CHUNK_DB_SLICE));
        db.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)", vf.id, idx++, slice.buffer);
      }
      if (vf.bytes.byteLength === 0) {
        db.sql.exec("INSERT INTO file_chunks(file_id,idx,data) VALUES(?,?,?)", vf.id, 0, new ArrayBuffer(0));
      }
    }

    if (!db.attachmentsComplete()) {
      throw new BackupIntegrityError("Проверка целостности вложений после восстановления не пройдена", 422);
    }
    return count;
  });

  return {
    ok: true,
    backupId: manifest.backupId,
    restoredRows,
    restoredFiles: verifiedFiles.length,
    verifiedChunks: manifest.chunks.length,
    totalBytes: manifest.totalBytes,
  };
}
