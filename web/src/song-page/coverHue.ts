/** Extracts a representative hue from cover art for the song page background. */
import { useEffect, useState } from "react";
import { validAlbumCoverUrl } from "../SongCover";

/** Finds the most prominent chromatic hue; transparent and nearly gray pixels are ignored. */
export function dominantCoverHue(pixels: Uint8ClampedArray): number | undefined {
  const weights = Array<number>(36).fill(0);
  const sums = Array<number>(36).fill(0);
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i] / 255,
      g = pixels[i + 1] / 255,
      b = pixels[i + 2] / 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      delta = max - min;
    if (pixels[i + 3] < 128 || max < 0.08 || delta < 0.08 || delta / max < 0.15) continue;
    let hue = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
    const bin = Math.floor(hue / 10);
    const weight = (delta / max) * (pixels[i + 3] / 255);
    weights[bin] += weight;
    sums[bin] += hue * weight;
  }
  const best = weights.indexOf(Math.max(...weights));
  return weights[best] ? Math.round(sums[best] / weights[best]) % 360 : undefined;
}

/** Loads only CORS-readable artwork; unreadable or missing covers use the red default. */
export function useCoverHue(url?: string): number {
  const [result, setResult] = useState<{ url: string; hue: number }>();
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
        const hue = dominantCoverHue(context.getImageData(0, 0, canvas.width, canvas.height).data);
        if (!cancelled) setResult({ url: coverUrl, hue: hue ?? 0 });
      } catch {
        if (!cancelled) setResult({ url: coverUrl, hue: 0 });
      }
    };
    image.onerror = () => {
      if (!cancelled) setResult({ url: coverUrl, hue: 0 });
    };
    image.src = coverUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [coverUrl]);
  return result && result.url === coverUrl ? result.hue : 0;
}
