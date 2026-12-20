import { describe, expect, it } from 'vitest';
import { accountIdentity, accountInitial } from './accountIdentity';

function token(payload: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return `header.${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}.sig`;
}

describe('account identity', () => {
  it('reads a name, email, and https photo from the token', () => {
    const identity = accountIdentity(token({ name: 'Razi Berg', email: 'razi@example.com', picture: 'https://example.com/photo.jpg' }));
    expect(identity).toEqual({ name: 'Razi Berg', email: 'razi@example.com', picture: 'https://example.com/photo.jpg' });
    expect(accountInitial(identity)).toBe('R');
  });

  it('ignores a photo that is not a web address and falls back to the email initial', () => {
    const identity = accountIdentity(token({ email: 'razi@example.com', picture: 'javascript:alert(1)' }));
    expect(identity.picture).toBeUndefined();
    expect(accountInitial(identity)).toBe('R');
  });

  it('builds a name from the given and family names when the full name is absent', () => {
    expect(accountIdentity(token({ given_name: 'Razi', family_name: 'Berg' })).name).toBe('Razi Berg');
  });

  it('keeps a non-latin name', () => {
    expect(accountIdentity(token({ name: 'רזי' })).name).toBe('רזי');
  });

  it('returns nothing for a token that cannot be read', () => {
    expect(accountIdentity('not-a-token')).toEqual({});
    expect(accountInitial({})).toBe('');
  });

  it('fills the name and photo from user info when the token only has an email', () => {
    const identity = accountIdentity(token({ email: 'razi@example.com' }), {
      name: 'Razi Berg',
      picture: 'https://example.com/photo.jpg',
    });
    expect(identity).toEqual({ name: 'Razi Berg', email: 'razi@example.com', picture: 'https://example.com/photo.jpg' });
  });
});
