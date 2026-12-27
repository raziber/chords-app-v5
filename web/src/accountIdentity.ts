/** Profile fields shown on the account button. Display only; never used for authorization. */

export type AccountIdentity = { name?: string; email?: string; picture?: string };

function textClaim(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function pictureClaim(value: unknown): string | undefined {
  const picture = textClaim(value);
  if (!picture) return undefined;
  try {
    const url = new URL(picture);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* A non-URL picture claim is not shown. */ }
  return undefined;
}

function identityFromClaims(payload: Record<string, unknown>): AccountIdentity {
  const given = textClaim(payload.given_name);
  const family = textClaim(payload.family_name);
  const name = textClaim(payload.name) ?? (given || family ? [given, family].filter(Boolean).join(' ') : undefined);
  return { name, email: textClaim(payload.email), picture: pictureClaim(payload.picture) };
}

function tokenClaims(token: string): Record<string, unknown> {
  const encoded = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
  if (!encoded) return {};
  const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)))) as Record<string, unknown>;
}

/** Reads name, email, and photo. User-info claims fill gaps the ID token leaves out. */
export function accountIdentity(token: string, claims?: Record<string, unknown>): AccountIdentity {
  try {
    return identityFromClaims({ ...tokenClaims(token), ...claims });
  } catch { return claims ? identityFromClaims(claims) : {}; }
}

/** One letter for the account button when the token has no photo. */
export function accountInitial(identity: AccountIdentity): string {
  const name = identity.name?.trim();
  if (name) return name[0]!.toUpperCase();
  const email = identity.email?.trim();
  if (email) return email[0]!.toUpperCase();
  return '';
}
