/** Stable abstract artwork: each identity varies the shape and strength of the shared accent. */
export function placeholderGradient(identity: string): string {
  let hash = 2166136261;
  for (const char of identity.normalize('NFKC').toLowerCase()) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0;
  const angle = (hash >>> 4) % 360;
  const x = 20 + ((hash >>> 13) % 61);
  const y = 20 + ((hash >>> 20) % 61);
  const strength = 40 + ((hash >>> 8) % 36);
  const shade = `color-mix(in srgb, var(--accent) ${strength}%, #111)`;
  const dark = '#181818';
  switch (hash % 3) {
    case 0: return `linear-gradient(${angle}deg, ${dark}, ${shade}, var(--accent))`;
    case 1: return `radial-gradient(circle at ${x}% ${y}%, var(--accent), ${shade} 40%, ${dark} 100%)`;
    default: return `conic-gradient(from ${angle}deg at ${x}% ${y}%, ${dark}, ${shade}, var(--accent), ${shade}, ${dark})`;
  }
}
