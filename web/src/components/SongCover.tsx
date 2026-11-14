import { useState } from 'react';
import './SongCover.css';
import { placeholderGradient } from '../lib/preferences/placeholderGradient';

export function validAlbumCoverUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function SongCover({ title, artist = '', url }: { title: string; artist?: string; url?: string }) {
  const coverUrl = validAlbumCoverUrl(url);
  const [failedUrl, setFailedUrl] = useState<string>();
  const showImage = coverUrl && failedUrl !== coverUrl;

  return <div className={`cover${showImage ? '' : ' cover-placeholder'}`} style={showImage ? undefined : { background: placeholderGradient(`${artist}\n${title}`) }} aria-hidden="true">
    {showImage
      ? <img src={coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(coverUrl)} />
      : title.trim().slice(0, 1).toUpperCase()}
  </div>;
}
