export const TASK_MIN = 500;
export const resultTypes = ["txt", "srt", "vtt", "md", "json"];
export const resultLimit = 64 * 1024;
export const deliveryHelp = "Файлы сделки передаются внутри XORUS: текст, изображения JPG, PNG, WEBP, видео MP4, MOV, WEBM, документы PDF, DOCX, XLSX, PPTX, TXT, SRT, VTT, MD, JSON и безопасные ZIP-архивы. Программы и исполняемые файлы передать нельзя.";
// Only explicit file requirements, never infer a delivery format from a category.
export function unsupportedResult(text: string) {
  return /(?:^|[\s.(,«])(schem(?:atic)?|avi|mkv|mp3|wav|psd|rar|7z|exe|apk|svg|docx?(?![x])|pptx?(?![x])|xlsx?(?![x]))(?=$|[\s.,;:!?)»])/i.test(text);
}

export const taskDeliveryFormats = ["text", "jpg", ...resultTypes] as const;
export type TaskDeliveryFormat = typeof taskDeliveryFormats[number];

export function isTaskDeliveryFormat(value: unknown): value is TaskDeliveryFormat {
  return typeof value === "string" && taskDeliveryFormats.some(format => format === value);
}
export function taskDeliveryLabel(format: TaskDeliveryFormat) {
  return format === "text" ? "Текст в сделке" : format.toUpperCase();
}

export const chatFileLimit = 1024 * 1024;
export const chatFileExtensions = ["pdf", "txt", "csv", "docx", "xlsx", "zip"];
