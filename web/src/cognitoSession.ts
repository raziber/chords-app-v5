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
    loadUserInfo: true,
  });
}

/** Loads Google profile fields Cognito keeps off the ID token. Uses the access token only for this read. */
export async function loadAccountClaims(): Promise<Record<string, unknown> | undefined> {
  if (!issuer) return undefined;
  const user = await sessionManager().getUser();
  if (!user?.access_token) return undefined;
  const discovery = await fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
  if (!discovery.ok) return undefined;
  const endpoint = (await discovery.json() as { userinfo_endpoint?: unknown }).userinfo_endpoint;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://')) return undefined;
  const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${user.access_token}` } });
  if (!response.ok) return undefined;
  const claims = await response.json() as unknown;
  return claims && typeof claims === 'object' && !Array.isArray(claims) ? claims as Record<string, unknown> : undefined;
}

const tokenSkewMs = 30_000;

export type StoredCognitoSession = { idToken: string; usable: boolean; refreshable: boolean };

/** Reads the saved Cognito user synchronously so startup can skip the sign-in screen. */
export function peekStoredCognitoSession(now = Date.now()): StoredCognitoSession | undefined {
  if (!cognitoEnabled || typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return undefined;
  const raw = localStorage.getItem(`oidc.user:${issuer}:${clientId}`);
  if (!raw) return undefined;
  try {
    const user = JSON.parse(raw) as { id_token?: unknown; refresh_token?: unknown; expires_at?: unknown };
    if (typeof user.id_token !== 'string' || !user.id_token) return undefined;
    const usable = typeof user.expires_at === 'number' && user.expires_at * 1000 > now + tokenSkewMs;
    return { idToken: user.id_token, usable, refreshable: typeof user.refresh_token === 'string' && user.refresh_token.length > 0 };
  } catch { return undefined; }
}

/** True while the browser is returning from the Cognito redirect and the code has not been exchanged. */
export function cognitoCallbackPending(): boolean {
  if (!cognitoEnabled || typeof window === 'undefined') return false;
  const query = new URLSearchParams(window.location.search);
  return query.has('code') && query.has('state');
}

/** Decides whether the first paint can enter the app, must wait to renew, or should ask for sign-in. */
export function openingSignIn(hasToken: boolean, now = Date.now()): { signedIn: boolean; settled: boolean } {
  if (!cognitoEnabled) return { signedIn: hasToken, settled: true };
  if (cognitoCallbackPending()) return { signedIn: false, settled: false };
  const stored = peekStoredCognitoSession(now);
  if (stored?.usable) return { signedIn: true, settled: true };
  if (stored?.refreshable) return { signedIn: false, settled: false };
  return { signedIn: false, settled: true };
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
