import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlaylist } from '../src/services/library.js';

test('a user playlist cannot claim the reserved liked id', async () => {
  const repository = { documentClient: { send: () => { throw new Error('DynamoDB must not be called'); } } };
  await assert.rejects(createPlaylist(repository, 'account', { id: 'liked', kind: 'user', name: 'Mine' }),
    error => error.statusCode === 400);
});
