// Серверная проверка файлов сделок (исходники и версии результатов):
// изображения, видео, документы и безопасные ZIP-архивы.
import { rejectDangerousFilename, hasTrailingJpegPayload, detectDangerousPayload } from "./media-guard";

function hasTrailingPngPayload(bytes: Uint8Array): boolean {
  // Walk PNG chunks starting at byte 8 (after 8-byte signature) until IEND.
  let off = 8;
  while (off + 12 <= bytes.length) {
    const len = ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    const next = off + 12 + len;
    if (next > bytes.length) return false;
    if (type === "IEND") {
      return bytes.length - next > 16;
    }
    off = next;
  }
  return false;
}

function hasDangerousPdfAction(bytes: Uint8Array): boolean {
  const sample = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 262144)));
  return /\/(?:JavaScript|JS|Launch|OpenAction|AA|RichMedia|EmbeddedFile|XFA)\b/i.test(sample);
}

function startsWithBytes(src: Uint8Array, sig: number[]) {
  if (src.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (src[i] !== sig[i]) return false;
  return true;
}

export const DEAL_FILE_MIMES: Record<string, { mime: string; maxBytes: number; previewable: boolean }> = {
  png:  { mime: "image/png", maxBytes: 15 * 1024 * 1024, previewable: true },
  jpg:  { mime: "image/jpeg", maxBytes: 15 * 1024 * 1024, previewable: true },
  jpeg: { mime: "image/jpeg", maxBytes: 15 * 1024 * 1024, previewable: true },
  webp: { mime: "image/webp", maxBytes: 15 * 1024 * 1024, previewable: true },
  mp4:  { mime: "video/mp4", maxBytes: 25 * 1024 * 1024, previewable: true },
  webm: { mime: "video/webm", maxBytes: 25 * 1024 * 1024, previewable: true },
  mov:  { mime: "video/quicktime", maxBytes: 25 * 1024 * 1024, previewable: true },
  pdf:  { mime: "application/pdf", maxBytes: 15 * 1024 * 1024, previewable: true },
  txt:  { mime: "text/plain; charset=utf-8", maxBytes: 5 * 1024 * 1024, previewable: false },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", maxBytes: 15 * 1024 * 1024, previewable: false },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", maxBytes: 15 * 1024 * 1024, previewable: false },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", maxBytes: 15 * 1024 * 1024, previewable: false },
  zip:  { mime: "application/zip", maxBytes: 15 * 1024 * 1024, previewable: false },
};

function readU16LE(b: Uint8Array, off: number) { return b[off] | (b[off + 1] << 8); }
function readU32LE(b: Uint8Array, off: number) { return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0; }

export function inspectZipArchive(bytes: Uint8Array, requireOfficeContentTypes = false, strict = false): { ok: true; entries: string[] } | { ok: false; reason: string; rule: string } {
  if (bytes.length < 22) return { ok: false, reason: "Повреждённый ZIP-архив", rule: "zip_malformed" };
  const isLocal = startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]);
  const isEmpty = startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]);
  if (!isLocal && !isEmpty) return { ok: false, reason: "Файл не является корректным ZIP-архивом", rule: "zip_magic" };

  const minPos = Math.max(0, bytes.length - 65557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: "Не найден заголовок каталога ZIP-архива", rule: "zip_no_eocd" };

  const totalEntries = readU16LE(bytes, eocd + 10);
  const cdSize = readU32LE(bytes, eocd + 12);
  const cdOffset = readU32LE(bytes, eocd + 16);

  if (totalEntries > 500) return { ok: false, reason: "В архиве слишком много файлов (максимум 500)", rule: "zip_too_many_entries" };
  if (cdOffset + cdSize > eocd) return { ok: false, reason: "Повреждённая структура ZIP-архива", rule: "zip_bad_cd" };

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: string[] = [];
  let totalUncompressed = 0;
  let pos = cdOffset;
  let seenContentTypes = false;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (pos + 46 > cdOffset + cdSize) return { ok: false, reason: "Повреждённая запись в ZIP-архиве", rule: "zip_truncated_cd" };
    if (readU32LE(bytes, pos) !== 0x02014b50) return { ok: false, reason: "Некорректная подпись записи ZIP", rule: "zip_bad_entry_sig" };
    const compSize = readU32LE(bytes, pos + 20);
    const uncompSize = readU32LE(bytes, pos + 24);
    const nameLen = readU16LE(bytes, pos + 28);
    const extraLen = readU16LE(bytes, pos + 30);
    const commentLen = readU16LE(bytes, pos + 32);
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > cdOffset + cdSize) return { ok: false, reason: "Выход за границы каталога ZIP", rule: "zip_entry_oob" };

    if (strict) {
      const local = readU32LE(bytes, pos + 42);
      const flags = readU16LE(bytes,pos+8);
      const method = readU16LE(bytes,pos+10);
      if (local + 30 + nameLen > cdOffset || readU32LE(bytes,local) !== 0x04034b50 ||
          (flags & 1) || flags !== readU16LE(bytes,local+6) || ![0,8].includes(method) ||
          method !== readU16LE(bytes,local+8) || nameLen !== readU16LE(bytes,local+26) ||
          local + 30 + nameLen + readU16LE(bytes,local+28) + compSize > cdOffset ||
          bytes.subarray(nameStart,nameEnd).some((value,i)=>value!==bytes[local+30+i]))
        return {ok:false,reason:"Проверь структуру архива и убери пароль",rule:"zip_invalid_local"};
    }
    const entryName = decoder.decode(bytes.subarray(nameStart, nameEnd));
    if (!entryName || /[\x00-\x1f]/.test(entryName) || entryName.startsWith("/") || entryName.startsWith("\\") || /^[a-zA-Z]:/.test(entryName)) {
      return { ok: false, reason: "Архив содержит недопустимый путь файла", rule: "zip_path_traversal" };
    }
    const segs = entryName.split(/[\\/]+/);
    if (segs.some(s => s === "..")) {
      return { ok: false, reason: "Архив содержит опасный путь (path traversal)", rule: "zip_path_traversal" };
    }
    if (!entryName.endsWith("/")) {
      const base = segs[segs.length - 1] || "";
      if (base === "[Content_Types].xml") seenContentTypes = true;
      const badName = rejectDangerousFilename(base);
      if (badName) {
        return { ok: false, reason: "Архив содержит запрещённый файл: " + base, rule: "zip_dangerous_entry" };
      }
    }

    totalUncompressed += uncompSize;
    if (totalUncompressed > 100 * 1024 * 1024) {
      return { ok: false, reason: "Распакованный размер архива превышает 100 МБ", rule: "zip_bomb_size" };
    }
    if (uncompSize > 1024 * 1024 && (compSize === 0 || uncompSize / compSize > 100)) {
      return { ok: false, reason: "Подозрительная степень сжатия архива", rule: "zip_bomb_ratio" };
    }

    entries.push(entryName);
    pos = nameEnd + extraLen + commentLen;
  }

  if (requireOfficeContentTypes && !seenContentTypes) {
    return { ok: false, reason: "Документ Office повреждён или подделан", rule: "office_invalid" };
  }
  return { ok: true, entries };
}

export type DealFileGuardResult =
  | { ok: true; ext: string; mime: string; previewable: boolean; safeName: string }
  | { ok: false; reason: string; rule: string };

export function inspectDealFile(bytes: Uint8Array, filename: unknown): DealFileGuardResult {
  if (typeof filename !== "string" || !filename.trim()) {
    return { ok: false, reason: "Укажи имя файла", rule: "missing_name" };
  }
  const cleanName = filename.replace(/[\x00-\x1f\x7f]+/g, "").trim().replace(/[\\/:*?"<>|]+/g, "_");
  const badName = rejectDangerousFilename(cleanName);
  if (badName) return { ok: false, reason: badName, rule: "dangerous_filename" };

  const dot = cleanName.lastIndexOf(".");
  const ext = dot > 0 ? cleanName.slice(dot + 1).toLowerCase() : "";
  const spec = DEAL_FILE_MIMES[ext];
  if (!spec) {
    return {
      ok: false,
      reason: "Неподдерживаемый формат. Разрешены: MP4, WebM, MOV, PNG, JPG, WebP, PDF, TXT, DOCX, XLSX, PPTX и безопасный ZIP.",
      rule: "unsupported_ext",
    };
  }
  if (!bytes || bytes.length === 0) return { ok: false, reason: "Пустой файл", rule: "empty" };
  if (bytes.length > spec.maxBytes) {
    return { ok: false, reason: "Файл слишком большой (максимум " + Math.round(spec.maxBytes / (1024 * 1024)) + " МБ)", rule: "too_large" };
  }

  if (
    startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46]) ||
    startsWithBytes(bytes, [0x4d, 0x5a]) ||
    startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d]) ||
    startsWithBytes(bytes, [0x23, 0x21]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe])
  ) {
    return { ok: false, reason: "Загрузка исполняемых файлов и скриптов запрещена", rule: "executable_magic" };
  }

  if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp") {
    const dangerPayload = detectDangerousPayload(bytes);
    if (dangerPayload) {
      return { ok: false, reason: dangerPayload, rule: "dangerous_payload" };
    }
  }

  if (ext === "png") {
    if (!startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { ok: false, reason: "Файл не является корректным PNG", rule: "bad_png_magic" };
    }
    if (hasTrailingPngPayload(bytes)) {
      return { ok: false, reason: "PNG повреждён или содержит скрытые данные после изображения", rule: "png_polyglot" };
    }
  } else if (ext === "jpg" || ext === "jpeg") {
    if (!startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
      return { ok: false, reason: "Файл не является корректным JPEG", rule: "bad_jpg_magic" };
    }
    if (hasTrailingJpegPayload(bytes)) {
      return { ok: false, reason: "Файл содержит скрытые данные после изображения и отклонён", rule: "jpeg_polyglot" };
    }
  } else if (ext === "webp") {
    if (bytes.length < 12 || !startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) || bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50) {
      return { ok: false, reason: "Файл не является корректным WebP", rule: "bad_webp_magic" };
    }
  } else if (ext === "mp4" || ext === "mov") {
    const boxType = bytes.length >= 8 ? String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) : "";
    const validBox = ext === "mp4" ? boxType === "ftyp" : ["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(boxType);
    if (!validBox) {
      return { ok: false, reason: "Файл не является корректным видео " + ext.toUpperCase(), rule: "bad_video_magic" };
    }
  } else if (ext === "webm") {
    if (!startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
      return { ok: false, reason: "Файл не является корректным видео WebM", rule: "bad_webm_magic" };
    }
  } else if (ext === "pdf") {
    if (!startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      return { ok: false, reason: "Файл не является корректным PDF", rule: "bad_pdf_magic" };
    }
    if (hasDangerousPdfAction(bytes)) {
      return { ok: false, reason: "PDF содержит активные скрипты или автозапуск и отклонён", rule: "pdf_active_content" };
    }
  } else if (ext === "txt") {
    const txt = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(txt)) {
      return { ok: false, reason: "Текстовый файл содержит бинарные или недопустимые символы", rule: "bad_txt" };
    }
    if (/<\s*(?:script|html|svg|iframe|object|embed|!doctype\s+html)\b|<\?php|javascript\s*:/i.test(txt.slice(0, 8192))) {
      return { ok: false, reason: "Текстовый файл содержит активный веб-код или скрипт", rule: "txt_script" };
    }
  } else if (ext === "zip" || ext === "docx" || ext === "xlsx" || ext === "pptx") {
    const z = inspectZipArchive(bytes, ext !== "zip");
    if (!z.ok) return z;
  }

  return { ok: true, ext, mime: spec.mime, previewable: spec.previewable, safeName: cleanName.slice(0, 120) };
}
