import { readFile } from 'node:fs/promises';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, DeleteCommand, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const [responsePath, tableName] = process.argv.slice(2);
if (!responsePath || !tableName) throw new Error('Usage: node scripts/repair-liked-playlist.mjs <library-response.json> <table-name>');
const snapshot = JSON.parse(await readFile(responsePath, 'utf8'));
const canonical = snapshot.playlists.filter(item => item.id === 'liked' && item.kind === 'liked');
const legacy = snapshot.playlists.filter(item => item.kind === 'liked' && item.id !== 'liked');
if (canonical.length !== 1 || legacy.length !== 1) throw new Error('Expected exactly one canonical and one legacy liked playlist');
const userId = canonical[0].user_id;
if (!userId || legacy[0].user_id !== userId || snapshot.playlists.some(item => item.user_id !== userId)) {
  throw new Error('Library response has mixed or missing owners');
}
const legacyId = legacy[0].id;
const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION || 'eu-north-1' }));

async function allForUser() {
  const records = [];
  let cursor;
  do {
    const page = await client.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: { ':userId': userId },
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
    }));
    records.push(...(page.Items || []));
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return records;
}

const current = await allForUser();
const oldPlaylist = current.find(item => item.libraryKey === `PLAYLIST#${legacyId}`);
const newPlaylist = current.find(item => item.libraryKey === 'PLAYLIST#liked');
if (!oldPlaylist || oldPlaylist.kind !== 'liked' || oldPlaylist.playlistId !== legacyId ||
    !newPlaylist || newPlaylist.kind !== 'liked' || newPlaylist.playlistId !== 'liked') {
  throw new Error('Live playlist records do not match the repair target');
}
const oldItems = current.filter(item => item.libraryKey?.startsWith(`ITEM#${legacyId}#`));
if (oldItems.some(item => item.entityType !== 'ITEM' || item.playlistId !== legacyId || !item.songId)) {
  throw new Error('Legacy playlist has malformed items');
}
const expected = new Set(snapshot.items.filter(item => item.playlist_id === legacyId).map(item => item.song_id));
const actual = new Set(oldItems.map(item => item.songId));
if (expected.size !== actual.size || [...expected].some(id => !actual.has(id))) {
  throw new Error('Legacy songs changed since the response was captured; inspect a fresh response');
}

for (const item of oldItems) {
  await client.send(new UpdateCommand({
    TableName: tableName,
    Key: { userId, libraryKey: `ITEM#liked#${item.songId}` },
    UpdateExpression: 'SET entityType = if_not_exists(entityType, :type), playlistId = if_not_exists(playlistId, :playlistId), songId = if_not_exists(songId, :songId), added_at = if_not_exists(added_at, :added)',
    ExpressionAttributeValues: { ':type': 'ITEM', ':playlistId': 'liked', ':songId': item.songId, ':added': item.added_at },
  }));
}

for (const item of oldItems) {
  const copied = await client.send(new GetCommand({ TableName: tableName, Key: { userId, libraryKey: `ITEM#liked#${item.songId}` }, ConsistentRead: true }));
  if (copied.Item?.songId !== item.songId || copied.Item?.playlistId !== 'liked') throw new Error('Copy verification failed');
}

for (const item of oldItems) {
  await client.send(new DeleteCommand({
    TableName: tableName,
    Key: { userId, libraryKey: item.libraryKey },
    ConditionExpression: 'songId = :songId AND playlistId = :playlistId',
    ExpressionAttributeValues: { ':songId': item.songId, ':playlistId': legacyId },
  }));
}
const remaining = (await allForUser()).filter(item => item.libraryKey?.startsWith(`ITEM#${legacyId}#`));
if (remaining.length) throw new Error('Legacy items remain; playlist record was retained');
await client.send(new DeleteCommand({
  TableName: tableName,
  Key: { userId, libraryKey: `PLAYLIST#${legacyId}` },
  ConditionExpression: '#kind = :kind AND playlistId = :playlistId',
  ExpressionAttributeNames: { '#kind': 'kind' },
  ExpressionAttributeValues: { ':kind': 'liked', ':playlistId': legacyId },
}));
const final = await allForUser();
if (final.some(item => item.libraryKey === `PLAYLIST#${legacyId}` || item.libraryKey?.startsWith(`ITEM#${legacyId}#`)) ||
    oldItems.some(item => !final.some(newItem => newItem.libraryKey === `ITEM#liked#${item.songId}`))) {
  throw new Error('Final verification failed');
}
process.stdout.write(`Merged ${oldItems.length} legacy liked songs into the canonical playlist and verified the old record is gone.\n`);
