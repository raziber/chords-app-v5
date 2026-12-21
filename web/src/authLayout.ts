const ONE_TAP_MIN_WIDTH = 600;

export function shouldPromptGoogleOneTap(hasToken: boolean, viewportWidth: number): boolean {
  return !hasToken && viewportWidth >= ONE_TAP_MIN_WIDTH;
}

/** Shows the sign-in screen only after startup knows there is no session to restore. */
export function showSignInGate({ demo, signedIn, sessionPending, view }: { demo: boolean; signedIn: boolean; sessionPending: boolean; view: string }): boolean {
  return !demo && !signedIn && !sessionPending && view !== 'settings' && view !== 'create';
}
