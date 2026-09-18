const ONE_TAP_MIN_WIDTH = 600;

export function shouldPromptGoogleOneTap(hasToken: boolean, viewportWidth: number): boolean {
  return !hasToken && viewportWidth >= ONE_TAP_MIN_WIDTH;
}
