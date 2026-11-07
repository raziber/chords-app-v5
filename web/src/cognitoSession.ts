/** Manages the browser's renewable Cognito session through authorization code and PKCE. */
import { UserManager, WebStorageStateStore } from 'oidc-client-ts';

const issuer = import.meta.env.VITE_COGNITO_ISSUER;
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
export const cognitoEnabled = Boolean(issuer && clientId);

let manager: UserManager | undefined;
function sessionManager(): UserManager {
  if (!issuer || !clientId) throw new Error('Sign-in is not configured.');
  return manager ??= new UserManager({
    authority: issuer,
    client_id: clientId,
    redirect_uri: new URL(import.meta.env.BASE_URL, window.location.origin).href,
    response_type: 'code',
    scope: 'openid email profile',
    userStore: new WebStorageStateStore({ store: window.localStorage }),
    automaticSilentRenew: false,
  });
}

/** Completes a redirect or restores the saved session, refreshing expired credentials. */
export async function restoreCognitoSession(): Promise<string | undefined> {
  const manager = sessionManager();
  const query = new URLSearchParams(window.location.search);
  if (query.has('code') && query.has('state')) {
    try { return (await manager.signinRedirectCallback()).id_token; }
    finally { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash); }
  }
  const user = await manager.getUser();
  if (!user) return undefined;
  if (!user.expired) return user.id_token;
  return (await manager.signinSilent())?.id_token;
}

export async function refreshCognitoSession(): Promise<string | undefined> {
  return (await sessionManager().signinSilent())?.id_token;
}

export async function startCognitoSignIn(): Promise<void> {
  await sessionManager().signinRedirect({ extraQueryParams: { identity_provider: 'Google' } });
}

export async function clearCognitoSession(): Promise<void> {
  const manager = sessionManager();
  try { await manager.revokeTokens(['refresh_token']); } finally { await manager.removeUser(); }
}
