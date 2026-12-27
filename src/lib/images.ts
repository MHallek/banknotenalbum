import { cropSize, detectBanknote, warpCrop } from './crop.ts';
import type { Quad } from './crop.ts';

export const PHOTO_EDGE = 1000;
export const INPUT_PHOTO_LIMIT = 30 * 1024 * 1024;
export const STORED_PHOTO_LIMIT = 2 * 1024 * 1024;
export const PHOTO_MIME = 'image/webp';

async function openImage(url: string) {
  const image = new Image();
  image.src = url;
  try { await image.decode(); }
  catch { throw new Error('Das Bild ist nicht lesbar. Versuche es mit einem JPG-, PNG- oder WebP-Foto.'); }
  return image;
}

function surface(width: number, height: number, read = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: read });
  if (!ctx) throw new Error('Der Browser kann das Foto nicht bearbeiten.');
  return { canvas, ctx };
}
function fit(width: number, height: number, limit: number) {
  const scale = Math.min(1, limit / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))] as const;
}

// Vorschau und Export greifen auf dieselben, vom Browser orientierten Pixel zu.
export async function openPhotoForCrop(file: Blob) {
  if (file.size > INPUT_PHOTO_LIMIT) throw new Error('Das Originalfoto ist größer als 30 MiB. Wähle bitte eine kleinere Datei.');
  if (file.type && !file.type.startsWith('image/')) throw new Error('Bitte wähle eine Bilddatei.');
  const url = URL.createObjectURL(file);
  try {
    const image = await openImage(url);
    const [w, h] = fit(image.naturalWidth, image.naturalHeight, 2200);
    const { canvas, ctx } = surface(w, h, true);
    // Transparente Bereiche bekommen eine neutrale Fläche, wie bei einem Kamerafoto.
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, w, h);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
export function suggestCrop(source: HTMLCanvasElement) {
  const [w, h] = fit(source.width, source.height, 420);
  const { ctx } = surface(w, h, true);
  ctx.drawImage(source, 0, 0, w, h);
  return detectBanknote(ctx.getImageData(0, 0, w, h));
}
export function turnPhoto(source: HTMLCanvasElement) {
  const { canvas, ctx } = surface(source.height, source.width, true);
  ctx.translate(source.height, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return canvas;
}
export async function makeCroppedPhoto(source: HTMLCanvasElement, crop?: Quad): Promise<Blob> {
  const [w, h] = fit(source.width, source.height, PHOTO_EDGE);
  const size = crop && cropSize(crop, source.width, source.height, PHOTO_EDGE);
  const { canvas, ctx } = surface(size?.width ?? w, size?.height ?? h);
  if (crop) {
    const original = source.getContext('2d');
    if (!original) throw new Error('Das Foto konnte nicht gelesen werden.');
    const result = ctx.createImageData(canvas.width, canvas.height);
    warpCrop(original.getImageData(0, 0, source.width, source.height), result, crop);
    ctx.putImageData(result, 0, 0);
  } else {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, PHOTO_MIME, 0.8));
  if (!blob || blob.type !== PHOTO_MIME) throw new Error('Dieser Browser kann kein WebP erzeugen. Nutze einen aktuellen Browser.');
  if (blob.size > STORED_PHOTO_LIMIT) throw new Error('Das komprimierte Bild ist zu groß. Wähle bitte ein kleineres Foto.');
  return blob;
}

export async function verifyBackupPhoto(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = await openImage(url);
    if (Math.max(image.naturalWidth, image.naturalHeight) > PHOTO_EDGE) {
      throw new Error(`Ein Backup-Foto überschreitet ${PHOTO_EDGE} px.`);
    }
  } finally { URL.revokeObjectURL(url); }
}
