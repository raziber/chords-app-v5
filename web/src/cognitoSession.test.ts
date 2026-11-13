import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const methods = vi.hoisted(() => ({ getUser: vi.fn(), signinSilent: vi.fn(), signinRedirect: vi.fn(), signinRedirectCallback: vi.fn(), revokeTokens: vi.fn(), removeUser: vi.fn() }));
vi.mock('oidc-client-ts', () => ({ UserManager: vi.fn(function () { return methods; }), WebStorageStateStore: vi.fn(function () {}) }));

describe('renewable sign-in sessions', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_COGNITO_ISSUER', 'https://issuer.example');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client');
    vi.stubGlobal('window', { location: { origin: 'https://app.example', search: '', pathname: '/', hash: '' }, localStorage: {}, history: { state: {}, replaceState: vi.fn() } });
    vi.clearAllMocks();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('opens a usable saved session immediately and waits only when it must renew', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
    const session = await import('./cognitoSession');
    const key = 'oidc.user:https://issuer.example:client';
    const now = 1_700_000_000_000;
    store.set(key, JSON.stringify({ id_token: 'still-good', refresh_token: 'refresh', expires_at: Math.floor(now / 1000) + 3600 }));
    expect(session.openingSignIn(false, now)).toEqual({ signedIn: true, settled: true });
    store.set(key, JSON.stringify({ id_token: 'old', refresh_token: 'refresh', expires_at: Math.floor(now / 1000) - 60 }));
    expect(session.openingSignIn(false, now)).toEqual({ signedIn: false, settled: false });
    store.delete(key);
    expect(session.openingSignIn(false, now)).toEqual({ signedIn: false, settled: true });
    window.location.search = '?code=temporary&state=verified';
    expect(session.openingSignIn(false, now)).toEqual({ signedIn: false, settled: false });
  });

  it('restores an existing session and renews an expired session', async () => {
    const session = await import('./cognitoSession');
    methods.getUser.mockResolvedValueOnce({ expired: false, id_token: 'active' }).mockResolvedValueOnce({ expired: true });
    methods.signinSilent.mockResolvedValue({ id_token: 'renewed' });
    await expect(session.restoreCognitoSession()).resolves.toBe('active');
    await expect(session.restoreCognitoSession()).resolves.toBe('renewed');
    expect(methods.signinSilent).toHaveBeenCalledOnce();
  });

  it('clears the local session even if revocation fails', async () => {
    const session = await import('./cognitoSession');
    methods.revokeTokens.mockRejectedValue(new Error('offline'));
    await expect(session.clearCognitoSession()).rejects.toThrow('offline');
    expect(methods.removeUser).toHaveBeenCalledOnce();
  });

  it('completes a redirect and removes the authorization code from the address', async () => {
    window.location.search = '?code=temporary&state=verified';
    methods.signinRedirectCallback.mockResolvedValue({ id_token: 'new-token' });
    const session = await import('./cognitoSession');
    await expect(session.restoreCognitoSession()).resolves.toBe('new-token');
    expect(methods.signinRedirectCallback).toHaveBeenCalledOnce();
    expect(window.history.replaceState).toHaveBeenCalledOnce();
  });
});
