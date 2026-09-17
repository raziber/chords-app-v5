import assert from 'node:assert/strict';
import test from 'node:test';
import { BatchGetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getCatalogPlaylist, listCatalogPlaylists } from '../src/services/catalog-playlists.js';

test('catalog playlist summaries use the metadata index and sort by name', async () => {
  const repository = {
    tables: { catalogPlaylists: 'Catalog', aliases: 'Aliases', songs: 'Songs' },
    documentClient: { async send(command) {
      assert.ok(command instanceof QueryCommand);
      if (!command.input.IndexName) return { Items: [] };
      assert.equal(command.input.IndexName, 'EntityTypeIndex');
      return { Items: [
        { catalogPlaylistId: 'drop', catalogKey: 'META', entityType: 'PLAYLIST', name: 'Drop D chords' },
        { catalogPlaylistId: 'old', catalogKey: 'META', entityType: 'PLAYLIST', name: '1960s chords' },
        { catalogPlaylistId: 'new', catalogKey: 'META', entityType: 'PLAYLIST', name: '2020s chords' },
        { catalogPlaylistId: 'top', catalogKey: 'META', entityType: 'PLAYLIST', name: 'UG top songs of today' },
        { catalogPlaylistId: 'all', catalogKey: 'META', entityType: 'PLAYLIST', name: 'UG Most popular of all time' },
      ] };
    } },
  };
  assert.deepEqual((await listCatalogPlaylists(repository)).playlists.map(({ id }) => id), ['all', 'top', 'new', 'old', 'drop']);
});

test('catalog playlist detail preserves curated order and omits unavailable songs', async () => {
  const repository = {
    tables: { catalogPlaylists: 'Catalog', aliases: 'Aliases', songs: 'Songs' },
    documentClient: { async send(command) {
      if (command.input.Key?.catalogKey === 'META') return { Item: { catalogPlaylistId: 'mix', catalogKey: 'META', entityType: 'PLAYLIST', name: 'Mix' } };
      if (command instanceof QueryCommand) return { Items: [
        { catalogPlaylistId: 'mix', catalogKey: 'ITEM#2', entityType: 'ITEM', source_url: 'https://tabs.ultimate-guitar.com/tab/a/two-2', ordinal: 2 },
        { catalogPlaylistId: 'mix', catalogKey: 'ITEM#1', entityType: 'ITEM', source_url: 'https://tabs.ultimate-guitar.com/tab/a/one-1', ordinal: 1 },
      ], LastEvaluatedKey: { catalogPlaylistId: 'mix', catalogKey: 'ITEM#2' } };
      assert.ok(command instanceof BatchGetCommand);
      if (command.input.RequestItems.Aliases) return { Responses: { Aliases: [{ aliasKey: command.input.RequestItems.Aliases.Keys[0].aliasKey, songId: 'one' }] } };
      return { Responses: { Songs: [{ songId: 'one', title: 'One', artist: 'Artist', source_url: 'https://tabs.ultimate-guitar.com/tab/a/one-1' }] } };
    } },
  };
  const result = await getCatalogPlaylist(repository, 'mix');
  assert.deepEqual(result.playlist, { id: 'mix', name: 'Mix' });
  assert.deepEqual(result.songs.map((song) => song.id), ['one']);
  assert.ok(result.next_token);
});
