/** Prepare the UI typography before the first React commit. A slow or missing
 * font uses one stable system-font stack for this navigation; never swap a
 * mounted shell underneath the reader. The next navigation can use cached faces.
 */
export async function prepareStartupFonts(
  fonts: Pick<FontFaceSet, 'load'> | undefined,
  timeoutMs = 180,
): Promise<boolean> {
  if (!fonts) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const requests = [
      fonts.load('400 16px Inter', 'Chords'),
      fonts.load('700 26px Inter', 'Find'),
      fonts.load('400 16px Assistant', 'שיר'),
      fonts.load('700 16px Assistant', 'שיר'),
      fonts.load('600 12px "JetBrains Mono"', '0.53.6'),
    ];
    return await Promise.race([
      Promise.all(requests).then(results => results.every(loaded => loaded.length > 0)).catch(() => false),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
