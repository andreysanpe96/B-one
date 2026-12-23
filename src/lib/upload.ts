import { must, supabase } from "./supabase";

/** Redibuja la imagen antes de subirla: reduce peso, elimina metadatos (GPS) y descarta archivos que no son imágenes. */
export async function uploadImage(file: File, folder: "marcas" | "productos" | "portada", max = 1600): Promise<string> {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) throw { code: "P0001", message: "Usa una imagen JPG, PNG, WebP o AVIF." };
  if (file.size > 20 * 1024 * 1024) throw { code: "P0001", message: "La imagen supera 20 MB." };
  const bitmap = await createImageBitmap(file).catch(() => { throw { code: "P0001", message: "No pudimos leer esa imagen." }; });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85)); // Safari puede devolver PNG
  if (!blob) throw { code: "P0001", message: "No pudimos procesar esa imagen." };
  const path = `${folder}/${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "png"}`;
  await must(supabase.storage.from("catalogo").upload(path, blob, { contentType: blob.type, cacheControl: "31536000" }));
  return path;
}

export const removeImage = (path: string) => supabase.storage.from("catalogo").remove([path]);
