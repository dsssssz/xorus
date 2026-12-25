import jsQR from "jsqr";
import { check } from "./kupol";
import { contactWarning, riskWarning, scamWarning } from "../../shared/listing";
import { resultLimit, resultTypes, deliveryHelp } from "../../shared/delivery";

const DANGEROUS_EXT = new Set([
  "exe", "bat", "cmd", "sh", "bash", "zsh", "ps1", "msi", "dll", "so", "dylib",
  "elf", "apk", "ipa", "jar", "war", "class", "js", "mjs", "cjs", "ts", "jsx",
  "tsx", "html", "htm", "xhtml", "svg", "svgz", "php", "phtml", "py", "rb",
  "pl", "scr", "vbs", "vbe", "com", "pif", "hta", "lnk", "reg", "inf", "wasm",
]);

export function rejectDangerousFilename(filename: unknown): string | null {
  if (filename == null || filename === "") return null;
  if (typeof filename !== "string") return "Некорректное имя файла";
  const clean = filename.trim();
  if (!clean) return null;
  if (clean.length > 200 || /[\x00-\x1f\\/:*?"<>|]/.test(clean)) return "Недопустимое имя файла";
  const parts = clean.toLowerCase().split(".").filter(Boolean);
  if (parts.length >= 2) {
    for (let i = 1; i < parts.length; i++) {
      if (DANGEROUS_EXT.has(parts[i])) {
        return "Загрузка исполняемых, скриптовых и веб-файлов запрещена";
      }
    }
  }
  return null;
}

function startsWithBytes(src: Uint8Array, sig: number[]) {
  if (src.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (src[i] !== sig[i]) return false;
  return true;
}

export function detectDangerousPayload(bytes: Uint8Array): string | null {
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) return "Обнаружен исполняемый файл ELF";
  if (startsWithBytes(bytes, [0x4d, 0x5a])) return "Обнаружен исполняемый файл PE/EXE";
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe])
  ) return "Обнаружен исполняемый файл Mach-O";
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) return "Архивы и APK/JAR запрещены в этом разделе";
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46])) return "PDF-файлы не поддерживаются для загрузки фото";
  if (startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d])) return "Загрузка WebAssembly запрещена";
  if (startsWithBytes(bytes, [0x23, 0x21])) return "Исполняемые скрипты запрещены";

  const headLen = Math.min(bytes.length, 4096);
  let head = "";
  for (let i = 0; i < headLen; i++) {
    const b = bytes[i];
    head += b >= 32 && b <= 126 ? String.fromCharCode(b) : " ";
  }
  if (/<\s*(?:svg|html|script|iframe|object|embed|!doctype\s+html)\b|<\?php|javascript\s*:/i.test(head)) {
    return "Обнаружен активный веб-контент или скрипт";
  }
  return null;
}

/**
 * Extracts printable text from JPEG APP1-APP15 and COM (0xFE) segments BEFORE metadata stripping
 * so Kupol and contact/link detectors inspect hidden EXIF, XMP, IPTC, and comment payloads.
 */
export function extractJpegMetadataText(src: Uint8Array): string {
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8 || src[2] !== 0xff) return "";
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const chunks: string[] = [];
  let i = 2;
  let guard = 0;
  while (i + 3 < src.length && guard++ < 512) {
    if (src[i] !== 0xff) break;
    let mk = src[i + 1];
    while (mk === 0xff && i + 2 < src.length) {
      i++;
      mk = src[i + 1];
    }
    if (mk === 0xd9 || mk === 0xda) break;
    if ((mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) {
      i += 2;
      continue;
    }
    const len = (src[i + 2] << 8) | src[i + 3];
    if (len < 2 || i + 2 + len > src.length) break;
    if ((mk >= 0xe1 && mk <= 0xef) || mk === 0xfe) {
      const payload = src.subarray(i + 4, i + 2 + len);
      const raw = decoder.decode(payload).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]+/g, " ").trim();
      if (raw.length >= 3) chunks.push(raw);
    }
    i += 2 + len;
  }
  return chunks.join(" ").slice(0, 16000);
}

/**
 * Detects polyglot payloads appended after JPEG EOI (FF D9).
 */
export function hasTrailingJpegPayload(src: Uint8Array): boolean {
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) return false;
  let i = 2;
  let guard = 0;
  while (i + 1 < src.length && guard++ < 4096) {
    if (src[i] !== 0xff) return false;
    let mk = src[i + 1];
    while (mk === 0xff && i + 2 < src.length) {
      i++;
      mk = src[i + 1];
    }
    if (mk === 0xd9) {
      const trailing = src.length - (i + 2);
      if (trailing <= 16) return false;
      for (let j = i + 2; j < src.length; j++) {
        if (src[j] !== 0x00 && src[j] !== 0xff && src[j] !== 0x20 && src[j] !== 0x0a && src[j] !== 0x0d) {
          return true;
        }
      }
      return false;
    }
    if ((mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) {
      i += 2;
      continue;
    }
    if (i + 3 >= src.length) return false;
    const len = (src[i + 2] << 8) | src[i + 3];
    if (len < 2 || i + 2 + len > src.length) return false;
    i += 2 + len;
    if (mk === 0xda) {
      while (i + 1 < src.length) {
        if (src[i] !== 0xff) {
          i++;
          continue;
        }
        const next = src[i + 1];
        if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
        i += 2;
      }
    }
  }
  return false;
}

// ---------- Compact pure-TS Baseline JPEG (SOF0) luminance decoder for server-side jsQR ----------
const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10,
  17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63,
];

const COS = Array.from({ length: 8 }, (_, u) =>
  Array.from({ length: 8 }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / 16))
);
const ALPHA = [1 / Math.SQRT2, 1, 1, 1, 1, 1, 1, 1];

type HuffTable = { codes: Map<number, number>; maxLen: number };

function buildHuff(counts: Uint8Array, syms: Uint8Array): HuffTable {
  const codes = new Map<number, number>();
  let code = 0;
  let k = 0;
  let maxLen = 0;
  for (let len = 1; len <= 16; len++) {
    const c = counts[len - 1];
    if (c > 0) maxLen = len;
    for (let j = 0; j < c; j++) {
      codes.set((len << 16) | code, syms[k++]);
      code++;
    }
    code <<= 1;
  }
  return { codes, maxLen };
}

function idct8x8(block: Int32Array, out: Uint8Array) {
  const tmp = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let s = 0;
      for (let u = 0; u < 8; u++) s += ALPHA[u] * block[y * 8 + u] * COS[u][x];
      tmp[y * 8 + x] = s * 0.5;
    }
  }
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let s = 0;
      for (let v = 0; v < 8; v++) s += ALPHA[v] * tmp[v * 8 + x] * COS[v][y];
      const val = Math.round(s * 0.5 + 128);
      out[y * 8 + x] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }
}

export function decodeBaselineJpegGrayscale(src: Uint8Array): { data: Uint8ClampedArray; width: number; height: number } | null {
  try {
    if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) return null;
    const quant: (Uint16Array | undefined)[] = [];
    const huffDC: (HuffTable | undefined)[] = [];
    const huffAC: (HuffTable | undefined)[] = [];
    let width = 0, height = 0;
    let restartInterval = 0;
    const comps: { id: number; h: number; v: number; q: number; dcT: number; acT: number }[] = [];
    let maxH = 1, maxV = 1;
    let scanStart = -1;

    let i = 2;
    while (i + 3 < src.length) {
      if (src[i] !== 0xff) return null;
      let mk = src[i + 1];
      while (mk === 0xff && i + 2 < src.length) { i++; mk = src[i + 1]; }
      if (mk === 0xd9) break;
      if ((mk >= 0xd0 && mk <= 0xd7) || mk === 0x01) { i += 2; continue; }
      const len = (src[i + 2] << 8) | src[i + 3];
      if (len < 2 || i + 2 + len > src.length) return null;
      const segStart = i + 4;
      const segEnd = i + 2 + len;

      if (mk === 0xdb) {
        let p = segStart;
        while (p < segEnd) {
          const info = src[p++];
          const prec = info >> 4;
          const id = info & 0x0f;
          const qt = new Uint16Array(64);
          for (let k = 0; k < 64; k++) {
            qt[k] = prec ? (src[p++] << 8) | src[p++] : src[p++];
          }
          quant[id] = qt;
        }
      } else if (mk === 0xc4) {
        let p = segStart;
        while (p < segEnd) {
          const info = src[p++];
          const tc = info >> 4;
          const th = info & 0x0f;
          const counts = src.subarray(p, p + 16);
          p += 16;
          let total = 0;
          for (let k = 0; k < 16; k++) total += counts[k];
          const syms = src.subarray(p, p + total);
          p += total;
          const table = buildHuff(counts, syms);
          if (tc === 0) huffDC[th] = table;
          else huffAC[th] = table;
        }
      } else if (mk === 0xdd) {
        restartInterval = (src[segStart] << 8) | src[segStart + 1];
      } else if (mk === 0xc0) {
        if (src[segStart] !== 8) return null;
        height = (src[segStart + 1] << 8) | src[segStart + 2];
        width = (src[segStart + 3] << 8) | src[segStart + 4];
        if (!width || !height || width > 1600 || height > 1600 || width * height > 1600000) return null;
        const nComp = src[segStart + 5];
        let p = segStart + 6;
        for (let c = 0; c < nComp; c++) {
          const id = src[p++];
          const hv = src[p++];
          const q = src[p++];
          const h = hv >> 4, v = hv & 0x0f;
          if (!h || !v) return null;
          if (h > maxH) maxH = h;
          if (v > maxV) maxV = v;
          comps.push({ id, h, v, q, dcT: 0, acT: 0 });
        }
      } else if (mk === 0xc2) {
        return null; // Progressive JPEG: skip pixel decode safely
      } else if (mk === 0xda) {
        const ns = src[segStart];
        let p = segStart + 1;
        for (let s = 0; s < ns; s++) {
          const cid = src[p++];
          const tdta = src[p++];
          const comp = comps.find(c => c.id === cid);
          if (comp) {
            comp.dcT = tdta >> 4;
            comp.acT = tdta & 0x0f;
          }
        }
        scanStart = segEnd;
        break;
      }
      i = segEnd;
    }

    if (scanStart < 0 || !width || !height || !comps.length) return null;

    let bytePos = scanStart;
    let bitBuf = 0;
    let bitCount = 0;

    const readBit = (): number => {
      if (bitCount === 0) {
        if (bytePos >= src.length) return 0;
        let b = src[bytePos++];
        if (b === 0xff) {
          const next = src[bytePos];
          if (next === 0x00) bytePos++;
          else if (next >= 0xd0 && next <= 0xd7) {
            bytePos++;
            b = src[bytePos++] ?? 0;
          }
        }
        bitBuf = b;
        bitCount = 8;
      }
      bitCount--;
      return (bitBuf >> bitCount) & 1;
    };

    const readBits = (n: number): number => {
      let v = 0;
      for (let k = 0; k < n; k++) v = (v << 1) | readBit();
      return v;
    };

    const receiveExtend = (len: number): number => {
      if (len === 0) return 0;
      const v = readBits(len);
      return v < (1 << (len - 1)) ? v - ((1 << len) - 1) : v;
    };

    const decodeHuff = (table: HuffTable | undefined): number => {
      if (!table) return 0;
      let code = 0;
      for (let len = 1; len <= table.maxLen; len++) {
        code = (code << 1) | readBit();
        const sym = table.codes.get((len << 16) | code);
        if (sym !== undefined) return sym;
      }
      return 0;
    };

    const rgba = new Uint8ClampedArray(width * height * 4);
    const mcuW = maxH * 8;
    const mcuH = maxV * 8;
    const mcusX = Math.ceil(width / mcuW);
    const mcusY = Math.ceil(height / mcuH);
    const pred = new Int32Array(comps.length);
    const block = new Int32Array(64);
    const pixels = new Uint8Array(64);
    let mcuCount = 0;

    for (let my = 0; my < mcusY; my++) {
      for (let mx = 0; mx < mcusX; mx++) {
        if (restartInterval > 0 && mcuCount > 0 && mcuCount % restartInterval === 0) {
          pred.fill(0);
          bitCount = 0;
          if (bytePos + 1 < src.length && src[bytePos] === 0xff && src[bytePos + 1] >= 0xd0 && src[bytePos + 1] <= 0xd7) {
            bytePos += 2;
          }
        }
        mcuCount++;
        for (let ci = 0; ci < comps.length; ci++) {
          const c = comps[ci];
          const qt = quant[c.q];
          const dcTable = huffDC[c.dcT];
          const acTable = huffAC[c.acT];
          const isLuma = ci === 0;
          for (let bv = 0; bv < c.v; bv++) {
            for (let bh = 0; bh < c.h; bh++) {
              block.fill(0);
              const t = decodeHuff(dcTable);
              pred[ci] += receiveExtend(t);
              if (isLuma && qt) block[0] = pred[ci] * qt[0];
              let k = 1;
              while (k < 64) {
                const rs = decodeHuff(acTable);
                if (rs === 0) break;
                const r = rs >> 4;
                const s = rs & 0x0f;
                if (s === 0) {
                  if (r === 15) k += 16;
                  else break;
                } else {
                  k += r;
                  const val = receiveExtend(s);
                  if (k < 64 && isLuma && qt) block[ZIGZAG[k]] = val * qt[k];
                  k++;
                }
              }
              if (isLuma && qt) {
                idct8x8(block, pixels);
                const scaleX = maxH / c.h;
                const scaleY = maxV / c.v;
                const baseX = mx * mcuW + bh * 8 * scaleX;
                const baseY = my * mcuH + bv * 8 * scaleY;
                for (let py = 0; py < 8; py++) {
                  const dy = baseY + py * scaleY;
                  if (dy >= height) continue;
                  for (let px = 0; px < 8; px++) {
                    const dx = baseX + px * scaleX;
                    if (dx >= width) continue;
                    const lum = pixels[py * 8 + px];
                    const off = (dy * width + dx) * 4;
                    rgba[off] = lum;
                    rgba[off + 1] = lum;
                    rgba[off + 2] = lum;
                    rgba[off + 3] = 255;
                  }
                }
              }
            }
          }
        }
      }
    }
    return { data: rgba, width, height };
  } catch {
    return null;
  }
}

export type ImageGuardResult =
  | { ok: true; qrChecked: boolean }
  | { ok: false; reason: string; rule: string };

export function inspectImageUpload(
  bytes: Uint8Array,
  filename: unknown,
  rules: string | undefined,
  strictQrAndContacts: boolean
): ImageGuardResult {
  const badName = rejectDangerousFilename(filename);
  if (badName) return { ok: false, reason: badName, rule: "dangerous_filename" };

  const badPayload = detectDangerousPayload(bytes);
  if (badPayload) return { ok: false, reason: badPayload, rule: "dangerous_payload" };

  if (hasTrailingJpegPayload(bytes)) {
    return { ok: false, reason: "Файл содержит скрытые данные после изображения и отклонён сервером.", rule: "jpeg_polyglot" };
  }

  const meta = extractJpegMetadataText(bytes);
  if (meta && strictQrAndContacts) {
    const kv = check(meta, rules);
    const hasContact = !!contactWarning(meta) || !!riskWarning(meta) || !!scamWarning(meta);
    if (kv.severity || hasContact) {
      return { ok: false, reason: "В метаданных фото обнаружены контакты, ссылки или запрещённый текст.", rule: "meta_contact" };
    }
  }

  let qrChecked = false;
  if (strictQrAndContacts) {
    const decoded = decodeBaselineJpegGrayscale(bytes);
    if (decoded) {
      qrChecked = true;
      const qr = jsQR(decoded.data, decoded.width, decoded.height, { inversionAttempts: "attemptBoth" });
      if (qr && qr.data) {
        return { ok: false, reason: "Сервер обнаружил QR-код на изображении. Закрой QR-код перед загрузкой.", rule: "server_qr" };
      }
    }
  }

  return { ok: true, qrChecked };
}

export function inspectDeliveryAttachment(
  file: { name?: unknown; ext?: unknown; text?: unknown },
  rules: string | undefined
): { ok: true; ext: string; bytes: Uint8Array } | { ok: false; reason: string } {
  const badName = rejectDangerousFilename(file?.name);
  if (badName) return { ok: false, reason: badName };
  const ext = typeof file?.ext === "string" ? file.ext.toLowerCase() : "";
  if (!resultTypes.includes(ext) || typeof file?.text !== "string") {
    return { ok: false, reason: deliveryHelp };
  }
  const bytes = new TextEncoder().encode(file.text);
  if (!file.text.trim() || bytes.length > resultLimit || /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(file.text)) {
    return { ok: false, reason: "Нужен непустой текст UTF-8 до 64 КБ" };
  }
  const badPayload = detectDangerousPayload(bytes);
  if (badPayload) return { ok: false, reason: badPayload };
  if (ext === "json") {
    try { JSON.parse(file.text); } catch { return { ok: false, reason: "Проверь формат JSON" }; }
  }
  const content = /^(srt|vtt)$/.test(ext)
    ? file.text.replace(/^(?:\d{1,5}\r?\n)?(?:\d{2}:)?\d{2}:\d{2}[.,]\d{3} --> (?:\d{2}:)?\d{2}:\d{2}[.,]\d{3}\r?$/gm, " ")
    : file.text;
  const kv = check(content, rules);
  if (kv.severity || contactWarning(content) || riskWarning(content) || scamWarning(content)) {
    return { ok: false, reason: "Файл не прошёл проверку Купола. Убери контакты, ссылки и личные данные." };
  }
  return { ok: true, ext, bytes };
}
