import { HttpError } from "./payments";

interface ImageResult {
  contentType(): string;
  response(): Response;
}
interface ImageTransformer {
  transform(options: {width:number;height:number;fit:"scale-down"}): ImageTransformer;
  output(options: {format:"image/webp";quality:number;anim:false}): Promise<ImageResult>;
}
export interface StudioImagesBinding {
  info(input: ReadableStream<Uint8Array>): Promise<{format:string;width?:number;height?:number}>;
  input(input: ReadableStream<Uint8Array>): ImageTransformer;
}

const formats = new Set(["image/png", "image/jpeg", "image/webp"]);

function stream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } });
}

function asBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return btoa(binary);
}

function sanitizedWebp(bytes: Uint8Array, limit: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nameAt = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 20 || bytes.length > limit || nameAt(0) !== "RIFF" ||
      nameAt(8) !== "WEBP" || view.getUint32(4, true) !== bytes.length - 8) {
    throw new HttpError(503, "Обработчик не вернул изображение. Попробуй позже.");
  }
  // Remove metadata explicitly instead of relying on the encoder's defaults.
  const clean = new Uint8Array(bytes.length);
  clean.set(bytes.subarray(0, 12));
  let write = 12;
  let raster = false;
  for (let read = 12; read < bytes.length; ) {
    if (read + 8 > bytes.length) throw new HttpError(503, "Получено повреждённое изображение.");
    const size = view.getUint32(read + 4, true);
    const end = read + 8 + size + size % 2;
    if (end > bytes.length) throw new HttpError(503, "Получено повреждённое изображение.");
    const name = nameAt(read);
    if (name === "ANIM" || name === "ANMF") throw new HttpError(400, "Загрузи статичное изображение.");
    if (name === "VP8 " || name === "VP8L") raster = true;
    if (name === "VP8X" || name === "VP8 " || name === "VP8L" || name === "ALPH") {
      clean.set(bytes.subarray(read, end), write);
      if (name === "VP8X" && size >= 10) clean[write + 8] &= ~0x2c;
      write += end - read;
    }
    read = end;
  }
  if (!raster) throw new HttpError(503, "Получено повреждённое изображение.");
  new DataView(clean.buffer).setUint32(4, write - 8, true);
  return asBase64(clean.subarray(0, write));
}

export async function cloudStudioImage(images: StudioImagesBinding, bytes: Uint8Array, mime: string) {
  if (!formats.has(mime) || bytes.length < 12 || bytes.length > 8 * 1024 * 1024) {
    throw new HttpError(400, "Проверь формат и размер фото.");
  }
  let info: Awaited<ReturnType<StudioImagesBinding["info"]>>;
  try {
    info = await images.info(stream(bytes));
  } catch (error) {
    if ((error as {code?:number})?.code !== 9412) throw new HttpError(503, "Обработка фото временно недоступна.");
    throw new HttpError(400, "Не удалось прочитать изображение.");
  }
  if (info.format !== mime || !("width" in info) ||
      !info.width || !info.height || info.width * info.height > 16_000_000 ||
      Math.max(info.width, info.height) > 10_000) {
    throw new HttpError(400, "Формат или размеры изображения не поддерживаются.");
  }
  async function render(size: number, limit: number) {
    try {
      const result = await images.input(stream(bytes)).transform({width:size,height:size,fit:"scale-down"})
        .output({format:"image/webp",quality:82,anim:false});
      if (result.contentType() !== "image/webp") throw new Error("Unexpected output");
      const data = new Uint8Array(await result.response().arrayBuffer());
      return sanitizedWebp(data, limit);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, "Обработка фото временно недоступна.");
    }
  }
  const [full, small] = await Promise.all([render(1600, 900000), render(560, 300000)]);
  return { full, small };
}

export function probeStudioImages(images: StudioImagesBinding) {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4e/cuAAUyApjDDfqPAAAAAElFTkSuQmCC";
  return cloudStudioImage(images, Uint8Array.from(atob(png), char => char.charCodeAt(0)), "image/png");
}
