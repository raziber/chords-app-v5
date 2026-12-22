/**
 * Client-side cover image preparation for user-created songs.
 *
 * Uploads are center-cropped square, downscaled, and JPEG-compressed in the
 * browser so the stored data URL stays small enough for the song record.
 */

export const MAX_COVER_DATA_URL_LENGTH = 170 * 1024;
export const COVER_IMAGE_SIZE = 512;

/** Square center-crop rectangle for a source image of the given size. */
export function coverCropRect(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size };
}

/** True when a data URL is an accepted uploaded-cover image within the size cap. */
export function isCoverDataUrl(value: unknown): value is string {
  return typeof value === 'string'
    && value.length <= 180 * 1024
    && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

/** Reads, crops, and compresses an image file into a capped JPEG data URL. */
export async function prepareCoverImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file for the cover.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Cover images must be 12 MiB or smaller.');
  const bitmap = await createImageBitmap(file);
  try {
    const crop = coverCropRect(bitmap.width, bitmap.height);
    for (const size of [COVER_IMAGE_SIZE, 384, 256]) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not process that image.');
      context.drawImage(bitmap, crop.x, crop.y, crop.size, crop.size, 0, 0, size, size);
      for (const quality of [0.82, 0.7, 0.55]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_COVER_DATA_URL_LENGTH) return dataUrl;
      }
    }
    throw new Error('That image is too detailed to use as a cover.');
  } finally {
    bitmap.close();
  }
}
