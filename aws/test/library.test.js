import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlaylist, updatePlaylist } from '../src/services/library.js';

test('a user playlist cannot claim the reserved liked id', async () => {
  const repository = { documentClient: { send: () => { throw new Error('DynamoDB must not be called'); } } };
  await assert.rejects(createPlaylist(repository, 'account', { id: 'liked', kind: 'user', name: 'Mine' }),
    error => error.statusCode === 400);
});

test('playlist descriptions default to empty text and are returned in playlist metadata', async () => {
  const commands = [];
  const repository = { tables: { library: 'Library' }, documentClient: { send: async (command) => { commands.push(command); return {}; } } };
  const playlist = await createPlaylist(repository, 'account', { id: 'practice', name: 'Practice' });
  assert.equal(playlist.description, '');
  assert.equal(commands[0].input.Item.description, '');
});

test('playlist metadata patch can update a description without changing its name', async () => {
  const commands = [];
  const repository = {
    tables: { library: 'Library' },
    documentClient: { send: async (command) => {
      commands.push(command);
      if (commands.length === 1) return { Item: { kind: 'user' } };
      return { Attributes: { playlistId: 'practice', userId: 'account', name: 'Practice', description: 'Warm-ups', kind: 'user' } };
    } },
  };
  const playlist = await updatePlaylist(repository, 'account', 'practice', { description: 'Warm-ups' });
  assert.equal(playlist.name, 'Practice');
  assert.equal(playlist.description, 'Warm-ups');
  assert.match(commands[1].input.UpdateExpression, /description = :description/);
  assert.doesNotMatch(commands[1].input.UpdateExpression, /#name/);
});

test('playlist descriptions are bounded and may be cleared', async () => {
  const repository = { tables: { library: 'Library' }, documentClient: { send: async (command) => {
    if (command.input.ConsistentRead) return { Item: { kind: 'user' } };
    return { Attributes: { playlistId: 'practice', userId: 'account', name: 'Practice', description: '' } };
  } } };
  await assert.rejects(createPlaylist(repository, 'account', { name: 'Practice', description: 'x'.repeat(501) }), error => error.statusCode === 400);
  await expectDescriptionClear(repository);
});

async function expectDescriptionClear(repository) {
  const playlist = await updatePlaylist(repository, 'account', 'practice', { description: '   ' });
  assert.equal(playlist.description, '');
}
