import { OszFiles } from '../core/osz/read-osz';

/** Thumbnails are scaled down to at most this width (enough for a full-width card on a high-DPI screen). */
const MAX_WIDTH = 1280;
const JPEG_QUALITY = 0.82;

/**
 * Makes a JPEG thumbnail of a set's background image, for the library.
 * Uses the first difficulty that names a background found in the archive.
 * Returns null when there is none or the browser cannot decode or encode it (e.g. in tests).
 */
export async function makeBackgroundThumbnail(
  files: OszFiles,
  backgroundFiles: readonly (string | null)[],
): Promise<Blob | null> {
  const path = backgroundFiles.find((p): p is string => !!p && !!files[p]);
  if (!path || typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
    return null;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(new Blob([files[path] as Uint8Array<ArrayBuffer>]));
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) {
      return null;
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
