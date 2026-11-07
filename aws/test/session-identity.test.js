import test from 'node:test';
import assert from 'node:assert/strict';
import { userIdOf } from '../src/handler.js';

const event = claims => ({ requestContext: { authorizer: { jwt: { claims } } } });

test('Cognito sessions preserve the verified Google library identity', () => {
  process.env.COGNITO_ISSUER = 'https://issuer.example/pool';
  const claims = { iss: process.env.COGNITO_ISSUER, sub: 'cognito-user', token_use: 'id', 'cognito:username': 'Google_123456789' };
  try {
    assert.equal(userIdOf(event(claims)), '123456789');
    assert.throws(() => userIdOf(event({ ...claims, 'cognito:username': 'local-user' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, 'cognito:username': 'Google_invalid' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, token_use: 'access' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, iss: 'https://attacker.example' })), /issuer/);
  } finally { delete process.env.COGNITO_ISSUER; }
});
