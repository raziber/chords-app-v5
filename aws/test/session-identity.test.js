import test from 'node:test';
import assert from 'node:assert/strict';
import { userIdOf } from '../src/handler.js';

const event = claims => ({ requestContext: { authorizer: { jwt: { claims } } } });

test('Cognito sessions preserve the verified Google library identity', () => {
  process.env.COGNITO_ISSUER = 'https://issuer.example/pool';
  const claims = { iss: process.env.COGNITO_ISSUER, sub: 'cognito-user', token_use: 'id', identities: JSON.stringify([{ providerName: 'Google', providerType: 'Google', userId: '123456789' }]) };
  try {
    assert.equal(userIdOf(event(claims)), '123456789');
    assert.throws(() => userIdOf(event({ ...claims, identities: '[]' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, identities: 'invalid' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, token_use: 'access' })), /Google identity/);
    assert.throws(() => userIdOf(event({ ...claims, iss: 'https://attacker.example' })), /issuer/);
  } finally { delete process.env.COGNITO_ISSUER; }
});
