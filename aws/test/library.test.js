import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlaylist, deletePlaylist, deletePlaylistItem, getLibrary, putPlaylistItem, removeSavedArtist, reorderPlaylistItems, saveArtist, updatePlaylist } from '../src/services/library.js';

test('saved artists are scoped to the authenticated user library and can be removed', async () => {
  const commands = [];
  const repository = { tables: { library: 'Library' }, documentClient: { send: async command => { commands.push(command); return {}; } } };
  await saveArtist(repository, 'subject-1', { key: 'artist-key', name: 'Artist Name' });
  await removeSavedArtist(repository, 'subject-1', 'artist-key');
  assert.equal(commands[0].input.Item.userId, 'subject-1');
  assert.equal(commands[0].input.Item.libraryKey, 'ARTIST#artist-key');
  assert.equal(commands[0].input.Item.entityType, 'SAVED_ARTIST');
  assert.deepEqual(commands[1].input.Key, { userId: 'subject-1', libraryKey: 'ARTIST#artist-key' });
  await assert.rejects(saveArtist(repository, 'subject-1', { key: '', name: 'Artist Name' }), error => error.statusCode === 400);
});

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

test('library returns saved artists alongside playlist data', async () => {
  const repository = { tables: { library: 'Library', songs: 'Songs' }, documentClient: { send: async command => command.constructor.name === 'QueryCommand' ? { Items: [
    { entityType: 'SAVED_ARTIST', artistKey: 'artist-key', name: 'Artist Name' },
  ] } : { Responses: { Songs: [] } } } };
  assert.deepEqual((await getLibrary(repository, 'subject-1')).artists, [{ key: 'artist-key', name: 'Artist Name' }]);
});

test('library emits explicit deterministic membership order, including legacy unranked items', async () => {
  const repository = { tables: { library: 'Library', songs: 'Songs' }, documentClient: { send: async (command) => {
    if (command.constructor.name === 'QueryCommand') return { Items: [
      { entityType: 'PLAYLIST', playlistId: 'set', userId: 'account', name: 'Set', kind: 'user', song_order: ['two'] },
      { entityType: 'ITEM', playlistId: 'set', songId: 'one', added_at: '2025-01-01T00:00:00.000Z' },
      { entityType: 'ITEM', playlistId: 'set', songId: 'two', added_at: '2025-01-03T00:00:00.000Z' },
      { entityType: 'ITEM', playlistId: 'set', songId: 'three', added_at: '2025-01-02T00:00:00.000Z' },
    ] };
    return { Responses: { Songs: [] } };
  } } };
  const library = await getLibrary(repository, 'account');
  assert.deepEqual(library.items.map((item) => item.song_id), ['two', 'one', 'three']);
  assert.deepEqual(library.items.map((item) => item.order), [0, 1, 2]);
});

test('reorder requires every owned user-playlist member once and writes a revision-conditional update', async () => {
  const commands = [];
  const repository = { tables: { library: 'Library' }, documentClient: { send: async (command) => {
    commands.push(command);
    if (commands.length === 1) return { Item: { kind: 'user', revision: 2 } };
    if (commands.length === 2) return { Items: [{ songId: 'one' }, { songId: 'two' }] };
    return {};
  } } };
  const playlist = await reorderPlaylistItems(repository, 'account', 'set', { song_ids: ['two', 'one'], revision: 2 });
  assert.equal(playlist.revision, 3);
  assert.equal(commands[2].constructor.name, 'UpdateCommand');
  assert.deepEqual(commands[2].input.ExpressionAttributeValues[':songOrder'], ['two', 'one']);
  assert.equal(commands[2].input.ExpressionAttributeValues[':revision'], 2);
  assert.match(commands[2].input.ConditionExpression, /revision = :revision/);
  assert.equal(commands[1].input.ConsistentRead, true);
  await assert.rejects(reorderPlaylistItems(repository, 'account', 'set', { song_ids: ['one', 'one'] }), error => error.statusCode === 400);
});

test('membership changes atomically advance revision and delete stale order entries', async () => {
  const commands = [];
  const repository = { tables: { library: 'Library', songs: 'Songs' }, documentClient: { send: async (command) => {
    commands.push(command);
    if (command.constructor.name === 'GetCommand' && command.input.TableName === 'Songs') return { Item: { songId: 'three' } };
    if (command.constructor.name === 'GetCommand') return { Item: { kind: 'user', revision: 4, song_order: ['one', 'two'] } };
    return {};
  } } };
  await putPlaylistItem(repository, 'account', 'set', 'three');
  await deletePlaylistItem(repository, 'account', 'set', 'two');
  const add = commands.find(command => command.constructor.name === 'TransactWriteCommand').input.TransactItems[1].Update;
  const remove = commands.filter(command => command.constructor.name === 'TransactWriteCommand')[1].input.TransactItems[1].Update;
  assert.deepEqual(add.ExpressionAttributeValues[':songOrder'], ['one', 'two', 'three']);
  assert.equal(add.ExpressionAttributeValues[':nextRevision'], 5);
  assert.deepEqual(remove.ExpressionAttributeValues[':songOrder'], ['one']);
  assert.equal(remove.ExpressionAttributeValues[':nextRevision'], 5);
});

test('reorder accepts and writes playlists containing more than 24 songs', async () => {
  const songIds = Array.from({ length: 30 }, (_, index) => `song-${index}`);
  const commands = [];
  const repository = { tables: { library: 'Library' }, documentClient: { send: async (command) => {
    commands.push(command);
    if (command.constructor.name === 'GetCommand') return { Item: { kind: 'user', revision: 7 } };
    if (command.constructor.name === 'QueryCommand') return { Items: songIds.map((songId) => ({ songId })) };
    return {};
  } } };
  const playlist = await reorderPlaylistItems(repository, 'account', 'set', { song_ids: songIds, revision: 7 });
  assert.equal(playlist.revision, 8);
  assert.equal(commands[2].constructor.name, 'UpdateCommand');
  assert.deepEqual(commands[2].input.ExpressionAttributeValues[':songOrder'], songIds);
});

test('reorder rejects an oversized serialized order before reading DynamoDB', async () => {
  const repository = { documentClient: { send: () => { throw new Error('DynamoDB must not be called'); } } };
  await assert.rejects(
    reorderPlaylistItems(repository, 'account', 'set', { song_ids: ['🎵'.repeat(100 * 1024)] }),
    error => error.statusCode === 400,
  );
});

test('playlist deletion removes its private cover objects before deleting metadata', async () => {
  const deleted = [];
  const repository = { tables: { library: 'Library' }, s3: { send: async command => { deleted.push(command.input.Key); } }, documentClient: { send: async command => {
    if (command.input.ConsistentRead) return { Item: { kind: 'user', coverKey: 'current', coverCleanupKey: 'previous' } };
    if (command.input.KeyConditionExpression) return { Items: [] };
    return {};
  } } };
  await deletePlaylist(repository, 'owner', 'mine');
  assert.deepEqual(deleted, ['current', 'previous']);
});
