import { describe, expect, it } from 'vitest';
import { shouldPromptGoogleOneTap, showSignInGate } from './authLayout';

describe('Google One Tap layout', () => {
  it('uses the contained sign-in button instead of One Tap on narrow screens', () => {
    expect(shouldPromptGoogleOneTap(false, 390)).toBe(false);
    expect(shouldPromptGoogleOneTap(false, 599)).toBe(false);
    expect(shouldPromptGoogleOneTap(false, 600)).toBe(true);
  });

  it('does not prompt when a session already exists', () => {
    expect(shouldPromptGoogleOneTap(true, 1024)).toBe(false);
  });
});

describe('sign-in gate', () => {
  it('stays hidden while a saved session is still opening', () => {
    expect(showSignInGate({ demo: false, signedIn: false, sessionPending: true, view: 'home' })).toBe(false);
    expect(showSignInGate({ demo: false, signedIn: true, sessionPending: false, view: 'home' })).toBe(false);
  });

  it('appears only when startup has confirmed there is no session', () => {
    expect(showSignInGate({ demo: false, signedIn: false, sessionPending: false, view: 'home' })).toBe(true);
    expect(showSignInGate({ demo: true, signedIn: false, sessionPending: false, view: 'home' })).toBe(false);
    expect(showSignInGate({ demo: false, signedIn: false, sessionPending: false, view: 'settings' })).toBe(false);
    expect(showSignInGate({ demo: false, signedIn: false, sessionPending: false, view: 'create' })).toBe(false);
  });
});
