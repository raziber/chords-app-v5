/** Renders an artist photo or a deterministic generative cover seeded by the artist name. */
import { useMemo, useState } from 'react';
import { validAlbumCoverUrl } from './SongCover';
import { artistCoverSeed, coverInitial, DEFAULT_COVER_SIZE } from './generativeCover';
import { useGenerativeCover } from './useGenerativeCover';
import './SongCover.css';

export function ArtistCover({
  artist,
  url,
  className = '',
  size = DEFAULT_COVER_SIZE,
}: {
  artist: string;
  url?: string | null;
  className?: string;
  size?: number;
}) {
  const photoUrl = validAlbumCoverUrl(url ?? undefined);
  const [failedUrl, setFailedUrl] = useState<string>();
  const showImage = Boolean(photoUrl && failedUrl !== photoUrl);
  const seed = useMemo(() => artistCoverSeed(artist), [artist]);
  const { ref, dataUrl, fallbackGradient } = useGenerativeCover<HTMLSpanElement>(seed, {
    size,
    enabled: !showImage,
  });
  const letter = coverInitial(artist) || '♪';
  const classes = ['artist-cover', className, showImage ? '' : 'cover-generative']
    .filter(Boolean)
    .join(' ');

  return (
    <span
      ref={ref}
      className={classes}
      style={showImage ? undefined : { background: fallbackGradient }}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={photoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(photoUrl)}
        />
      ) : (
        <>
          {dataUrl && <img className="cover-art" src={dataUrl} alt="" decoding="async" />}
          <span className="cover-letter">{letter}</span>
        </>
      )}
    </span>
  );
}
