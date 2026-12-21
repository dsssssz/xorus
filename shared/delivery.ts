export const TASK_MIN = 500;
export const resultTypes = ["txt", "srt", "vtt", "md", "json"];
export const resultLimit = 64 * 1024;
export const deliveryHelp = "Сдача внутри сделки — текст, фото JPG или до 5 файлов TXT, SRT, VTT, MD, JSON по 64 КБ. Видео, архивы и программы пока передать нельзя.";
// Only explicit file requirements, never infer a delivery format from a category.
export function unsupportedResult(text: string) {
  return /(?:^|[\s.(,«])(schem(?:atic)?|mp4|mov|avi|mkv|webm|mp3|wav|psd|zip|rar|7z|exe|apk|pdf|docx?|pptx?|xlsx?|png|svg)(?=$|[\s.,;:!?)»])/i.test(text);
}

export const taskDeliveryFormats = ["text", "jpg", ...resultTypes] as const;
export type TaskDeliveryFormat = typeof taskDeliveryFormats[number];

export function isTaskDeliveryFormat(value: unknown): value is TaskDeliveryFormat {
  return typeof value === "string" && taskDeliveryFormats.some(format => format === value);
}
export function taskDeliveryLabel(format: TaskDeliveryFormat) {
  return format === "text" ? "Текст в сделке" : format.toUpperCase();
}
