/** Renders a song's album artwork or a deterministic generative cover with a centered initial. */
import { useMemo, useState } from 'react';
import {
  coverInitial,
  DEFAULT_COVER_SIZE,
  LARGE_COVER_SIZE,
  songCoverSeed,
} from './generativeCover';
import { useGenerativeCover } from './useGenerativeCover';
import './SongCover.css';

export function validAlbumCoverUrl(value?: string): string | undefined {
  if (!value) return undefined;
  // Uploaded covers for user-created songs are stored as capped image data URLs.
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length <= 180 * 1024) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function SongCover({
  id,
  title,
  artist = '',
  album,
  url,
  size = 'row',
}: {
  id?: string;
  title: string;
  artist?: string;
  album?: string;
  url?: string;
  size?: 'row' | 'large';
}) {
  const coverUrl = validAlbumCoverUrl(url);
  const [failedUrl, setFailedUrl] = useState<string>();
  const showImage = Boolean(coverUrl && failedUrl !== coverUrl);
  const seed = useMemo(
    () => songCoverSeed({ id, title, artist, album }),
    [id, title, artist, album],
  );
  const { ref, dataUrl, fallbackGradient } = useGenerativeCover<HTMLDivElement>(seed, {
    size: size === 'large' ? LARGE_COVER_SIZE : DEFAULT_COVER_SIZE,
    enabled: !showImage,
  });
  const letter = coverInitial(title);

  return (
    <div
      ref={ref}
      className={`cover${showImage ? '' : ' cover-placeholder cover-generative'}`}
      style={showImage ? undefined : { background: fallbackGradient }}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={coverUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(coverUrl)}
        />
      ) : (
        <>
          {dataUrl && <img className="cover-art" src={dataUrl} alt="" decoding="async" />}
          {letter && <span className="cover-letter">{letter}</span>}
        </>
      )}
    </div>
  );
}
