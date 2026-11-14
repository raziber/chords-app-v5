/** Extracts a representative color from cover art for the song page background. */
import { useEffect, useState } from "react";
import { validAlbumCoverUrl } from "../../components/SongCover";

/** Averages the visible artwork pixels in RGB, preserving their actual color and saturation. */
export function averageCoverColor(pixels: Uint8ClampedArray): string | undefined {
  let red = 0,
    green = 0,
    blue = 0,
    total = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    red += pixels[i] * alpha;
    green += pixels[i + 1] * alpha;
    blue += pixels[i + 2] * alpha;
    total += alpha;
  }
  if (!total) return undefined;
  return `rgb(${Math.round(red / total)} ${Math.round(green / total)} ${Math.round(blue / total)})`;
}

/** Loads only CORS-readable artwork; unreadable or missing covers use a neutral background. */
export function useCoverColor(url?: string): string | undefined {
  const [result, setResult] = useState<{ url: string; color: string | undefined }>();
  const coverUrl = validAlbumCoverUrl(url);
  useEffect(() => {
    if (!coverUrl) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const color = averageCoverColor(
          context.getImageData(0, 0, canvas.width, canvas.height).data,
        );
        if (!cancelled) setResult({ url: coverUrl, color });
      } catch {
        if (!cancelled) setResult({ url: coverUrl, color: undefined });
      }
    };
    image.onerror = () => {
      if (!cancelled) setResult({ url: coverUrl, color: undefined });
    };
    image.src = coverUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [coverUrl]);
  return result && result.url === coverUrl ? result.color : undefined;
}
