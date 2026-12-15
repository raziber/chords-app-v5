import buildLive from '../scripts/build-live.ps1?raw';
import productionDeploy from '../../scripts/deploy-production.ps1?raw';
import { describe, expect, it } from 'vitest';
import { signInRejectedAsExpired } from './liveSessionTarget';

describe('live sign-in target', () => {
  it('treats a fresh token as expired when the app calls an API that trusts a different Cognito client', () => {
    const devApi = { apiBaseUrl: 'https://dev-api.example/', audience: 'dev-client' };
    expect(signInRejectedAsExpired({ apiBaseUrl: 'https://dev-api.example', cognitoClientId: 'prod-client' }, devApi)).toBe(true);
    expect(signInRejectedAsExpired({ apiBaseUrl: 'https://prod-api.example', cognitoClientId: 'prod-client' }, { apiBaseUrl: 'https://prod-api.example', audience: 'prod-client' })).toBe(false);
  });

  it('publishes production with the chords-app API paired to that stack Cognito client', () => {
    const build = productionDeploy.slice(productionDeploy.indexOf('Building the GitHub Pages release'));
    const invocation = build.slice(build.indexOf('build-live.ps1'));
    expect(build).toContain('OutputKey==`ApiUrl`');
    expect(invocation).toContain('-ApiBaseUrl $productionApiUrl');
    expect(invocation).toContain('-CognitoIssuer "$issuer"');
    expect(invocation).toContain('-CognitoClientId "$client"');
  });

  it('refuses to attach Cognito sign-in to the API URL stored in local.properties', () => {
    expect(buildLive).toContain('Cognito sign-in must be paired with -ApiBaseUrl from the same stack.');
  });
});
