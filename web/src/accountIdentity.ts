/** Profile fields shown on the account button. Read from the signed-in token only. */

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

/** Reads name, email, and photo claims from an ID token without trusting them for authorization. */
export function accountIdentity(token: string): AccountIdentity {
  try {
    const encoded = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    if (!encoded) return {};
    const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='));
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)))) as Record<string, unknown>;
    const given = textClaim(payload.given_name);
    const family = textClaim(payload.family_name);
    const name = textClaim(payload.name) ?? (given || family ? [given, family].filter(Boolean).join(' ') : undefined);
    return { name, email: textClaim(payload.email), picture: pictureClaim(payload.picture) };
  } catch { return {}; }
}

/** One letter for the account button when the token has no photo. */
export function accountInitial(identity: AccountIdentity): string {
  const name = identity.name?.trim();
  if (name) return name[0]!.toUpperCase();
  const email = identity.email?.trim();
  if (email) return email[0]!.toUpperCase();
  return '';
}
