/** A published sign-in target: the API the browser calls, and the Cognito client that mints its ID tokens. */
export type SessionTarget = { apiBaseUrl: string; cognitoClientId: string };

/** The JWT authorizer that must accept those ID tokens. */
export type SessionAuthorizer = { apiBaseUrl: string; audience: string };

const normalizeUrl = (url: string) => url.trim().replace(/\/$/, '');

/**
 * Cognito ID tokens are valid for one user-pool client. API Gateway rejects any
 * other client with 401 before the Lambda runs. The app treats that 401 as an
 * expired session, so a mismatched pair loops on every sign-in.
 */
export function signInRejectedAsExpired(app: SessionTarget, authorizer: SessionAuthorizer): boolean {
  return normalizeUrl(app.apiBaseUrl) === normalizeUrl(authorizer.apiBaseUrl) && app.cognitoClientId !== authorizer.audience;
}
