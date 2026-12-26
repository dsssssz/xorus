import { chatFileExtensions, chatFileLimit } from "../../shared/delivery";
import { inspectDealFile, inspectZipArchive } from "./deal-files";
import { inspectDeliveryAttachment, rejectDangerousFilename } from "./media-guard";

export function inspectChatFile(bytes: Uint8Array, name: unknown, mime: unknown, rules?: string) {
  const invalid = { ok: false as const, reason: "Проверь имя и формат файла" };
  if (typeof name !== "string" || name.length > 120 || rejectDangerousFilename(name) ||
      !/^[\p{L}\p{N}_()-][\p{L}\p{N} _().-]*\.[a-z0-9]+$/iu.test(name)) return invalid;
  const ext = name.slice(name.lastIndexOf(".")+1).toLowerCase();
  if (!chatFileExtensions.includes(ext)) return invalid;
  if (!bytes.length || bytes.length > chatFileLimit) return {ok:false as const, reason:"Выбери непустой файл до 1 МБ"};
  const guard = inspectDealFile(bytes, ext === "csv" ? name + ".txt" : name);
  if (!guard.ok) return guard;
  const expected = ext === "csv" ? "text/csv" : guard.mime.split(";")[0];
  if (mime !== expected) return invalid;
  const stem = name.slice(0,name.lastIndexOf("."));
  const filename = inspectDeliveryAttachment({ext:"txt", text:stem}, rules);
  if (!filename.ok) return filename;
  if (ext === "pdf") {
    const pdf = new TextDecoder("latin1").decode(bytes);
    if (!/%%EOF\s*$/.test(pdf) || /\/(?:JavaScript|JS|Launch|OpenAction|AA|RichMedia|EmbeddedFile|XFA)\b/i.test(
      pdf.replace(/#([a-f0-9]{2})/gi, (_,hex)=>String.fromCharCode(parseInt(hex,16))))) return invalid;
  }
  if (ext === "txt" || ext === "csv") {
    const text = new TextDecoder().decode(bytes);
    if (/<\s*(?:html|svg|script|iframe|object|embed)\b/i.test(text) ||
        (ext === "csv" && /(?:^|[,;\n])\s*"?[=+@-]/.test(text))) return invalid;
    const content = inspectDeliveryAttachment({ext:"txt", text}, rules);
    if (!content.ok) return content;
  }
  if (ext === "docx" || ext === "xlsx" || ext === "zip") {
    const zip = inspectZipArchive(bytes, ext !== "zip", true);
    if (!zip.ok) return zip;
    if (zip.entries.some(n => /\.(?:bin|zip|xlsm|docm|html?|svg|exe|js|sh)$/i.test(n)) ||
        (ext === "docx" && !zip.entries.includes("word/document.xml")) ||
        (ext === "xlsx" && !zip.entries.includes("xl/workbook.xml"))) return invalid;
  }
  return {ok:true as const, name, mime:expected};
}
