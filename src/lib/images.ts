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

// Bilddaten bleiben im Browser. Das Zeichnen in Canvas entfernt die Original-Metadaten.
export async function compressPhoto(file: File): Promise<Blob> {
  if (file.size > INPUT_PHOTO_LIMIT) throw new Error('Das Originalfoto ist größer als 30 MiB. Wähle bitte eine kleinere Datei.');
  if (file.type && !file.type.startsWith('image/')) throw new Error('Bitte wähle eine Bilddatei.');
  const url = URL.createObjectURL(file);
  try {
    const image = await openImage(url);
    const ratio = Math.min(1, PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Der Browser kann das Foto nicht komprimieren.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, PHOTO_MIME, 0.8));
    if (!blob || blob.type !== PHOTO_MIME) throw new Error('Dieser Browser kann kein WebP erzeugen. Nutze einen aktuellen Browser.');
    if (blob.size > STORED_PHOTO_LIMIT) throw new Error('Das komprimierte Bild ist zu groß. Wähle bitte ein kleineres Foto.');
    return blob;
  } finally { URL.revokeObjectURL(url); }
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
