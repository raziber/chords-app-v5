import { describe, expect, it } from 'vitest';
import { shouldPromptGoogleOneTap } from './authLayout';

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
