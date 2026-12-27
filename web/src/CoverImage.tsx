import { useRef, useState } from 'react';

/** A keyed image cannot retain pixels from a different source while loading.
 * Keep its neutral backing visible until the current image has decoded.
 */
export function CoverImage({ src, onError, className = '', loading = 'lazy' }: {
  src: string;
  onError?: () => void;
  className?: string;
  loading?: 'lazy' | 'eager';
}) {
  return <DecodedCoverImage key={src} src={src} onError={onError} className={className} loading={loading} />;
}

function DecodedCoverImage({ src, onError, className, loading }: {
  src: string;
  onError?: () => void;
  className: string;
  loading: 'lazy' | 'eager';
}) {
  const [ready, setReady] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const reveal = async (element: HTMLImageElement) => {
    try { if (typeof element.decode === 'function') await element.decode(); }
    catch { if (image.current === element) onError?.(); return; }
    if (image.current === element && element.naturalWidth > 0) setReady(true);
  };
  return <img
    ref={image}
    className={className || undefined}
    src={src}
    alt=""
    loading={loading}
    decoding="async"
    referrerPolicy="no-referrer"
    style={{ visibility: ready ? 'visible' : 'hidden' }}
    onLoad={event => void reveal(event.currentTarget)}
    onError={() => onError?.()}
  />;
}
