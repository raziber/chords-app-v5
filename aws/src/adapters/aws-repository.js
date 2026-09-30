import { gzipSync, gunzipSync } from "node:zlib";
import {
  BatchGetCommand,
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  artistKey,
  canonicalSourceUrl,
  deterministicSongId,
  normalizeText,
  sourceAliasKey,
  stableHash,
  stableStringify,
} from "../domain/normalize.js";

const tables = {
  songs: process.env.SONGS_TABLE,
  aliases: process.env.SONG_ALIASES_TABLE,
  search: process.env.SONG_SEARCH_TABLE,
  shapes: process.env.CHORD_SHAPES_TABLE,
  library: process.env.USER_LIBRARY_TABLE,
  shares: process.env.PLAYLIST_SHARES_TABLE,
  catalogPlaylists: process.env.CATALOG_PLAYLISTS_TABLE,
  ingestion: process.env.INGESTION_STATE_TABLE,
  artists: process.env.ARTISTS_TABLE,
  corrections: process.env.SONG_CORRECTIONS_TABLE,
};

function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null));
}

async function bodyBytes(body) {
  if (typeof body?.transformToByteArray === "function") return body.transformToByteArray();
  const chunks = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export function createAwsRepository({
  documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }),
  s3 = new S3Client({}),
  contentBucket = process.env.CONTENT_BUCKET,
  tableNames = {},
} = {}) {
  const artistTable = tableNames.artists ?? tables.artists;
  async function getArtistProfile(artistKeyValue) {
    const result = await documentClient.send(new GetCommand({ TableName: artistTable, Key: { artistKey: artistKeyValue } }));
    if (result.Item && !result.Item.aliasOf) return withProviderUrls(result.Item);
    const alias = result.Item?.aliasOf ? result.Item : (await documentClient.send(new GetCommand({ TableName: artistTable, Key: { artistKey: `ALIAS#${artistKeyValue}` } }))).Item;
    if (!alias?.aliasOf) return null;
    const canonical = await documentClient.send(new GetCommand({ TableName: artistTable, Key: { artistKey: alias.aliasOf } }));
    return canonical.Item ? withProviderUrls(canonical.Item) : null;
  }

  function withProviderUrls(item) {
    return { ...item, providerUrls: { ...(item.providerUrls ?? {}), ...(item.ugUrl ? { ug: item.ugUrl } : {}), ...(item.tab4uUrl ? { tab4u: item.tab4uUrl } : {}) } };
  }

  async function upsertArtistProfile({ artistKey: key, name, aliases = [], ugUrl, tab4uUrl }) {
    const previous = await getArtistProfile(key);
    const canonicalKey = previous?.artistKey ?? key;
    const existing = previous ?? { artistKey: canonicalKey, name, aliases: [], providerUrls: {} };
    const allAliases = [...new Set([...(existing.aliases ?? []), ...aliases, name].filter(Boolean))].slice(0, 20);
    const providerUrls = { ...(existing.providerUrls ?? {}) };
    if (ugUrl) providerUrls.ug = ugUrl;
    if (tab4uUrl) providerUrls.tab4u = tab4uUrl;
    const item = { ...existing, artistKey: canonicalKey, name: existing.name || name, aliases: allAliases, providerUrls, updated_at: new Date().toISOString() };
    await documentClient.send(new PutCommand({ TableName: artistTable, Item: item }));
    const names = { "#updatedAt": "updated_at" };
    const values = { ":updatedAt": item.updated_at };
    const sets = ["#updatedAt = :updatedAt"];
    if (ugUrl) { names["#ugUrl"] = "ugUrl"; values[":ugUrl"] = ugUrl; sets.push("#ugUrl = :ugUrl"); }
    if (tab4uUrl) { names["#tab4uUrl"] = "tab4uUrl"; values[":tab4uUrl"] = tab4uUrl; sets.push("#tab4uUrl = :tab4uUrl"); }
    await documentClient.send(new UpdateCommand({
      TableName: artistTable,
      Key: { artistKey: canonicalKey },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    }));
    const aliasKeys = new Set([key, ...allAliases.map((alias) => normalizeText(alias))]);
    for (const aliasKey of aliasKeys) {
      if (!aliasKey || aliasKey === canonicalKey) continue;
      const pointerKey = `ALIAS#${aliasKey}`;
      const pointer = (await documentClient.send(new GetCommand({ TableName: artistTable, Key: { artistKey: pointerKey } }))).Item;
      if (pointer?.aliasOf && pointer.aliasOf !== canonicalKey) continue;
      await documentClient.send(new PutCommand({ TableName: artistTable, Item: { artistKey: pointerKey, aliasOf: canonicalKey } }));
    }
    return item;
  }
  async function getBySourceUrl(sourceUrl) {
    const alias = await documentClient.send(new GetCommand({
      TableName: tables.aliases,
      Key: { aliasKey: sourceAliasKey(sourceUrl) },
      ConsistentRead: true,
    }));
    if (!alias.Item) return null;
    const result = await documentClient.send(new GetCommand({
      TableName: tables.songs,
      Key: { songId: alias.Item.songId },
    }));
    if (!result.Item) return null;
    if (!result.Item.contentKey) return { metadata: result.Item, content: null };
    const object = await s3.send(new GetObjectCommand({ Bucket: contentBucket, Key: result.Item.contentKey }));
    const bytes = await bodyBytes(object.Body);
    return { metadata: result.Item, content: JSON.parse(gunzipSync(bytes).toString("utf8")) };
  }

  async function getById(songId) {
    const result = await documentClient.send(new GetCommand({ TableName: tables.songs, Key: { songId } }));
    if (!result.Item) return null;
    if (!result.Item.contentKey) return { metadata: result.Item, content: null };
    const object = await s3.send(new GetObjectCommand({ Bucket: contentBucket, Key: result.Item.contentKey }));
    const bytes = await bodyBytes(object.Body);
    return { metadata: result.Item, content: JSON.parse(gunzipSync(bytes).toString("utf8")) };
  }

  async function writeBatches(requests) {
    for (let offset = 0; offset < requests.length; offset += 25) {
      let pending = requests.slice(offset, offset + 25);
      const table = pending[0]?.table;
      for (let attempt = 0; pending.length > 0 && attempt < 8; attempt += 1) {
        const response = await documentClient.send(new BatchWriteCommand({
          RequestItems: { [table]: pending.map(({ request }) => request) },
        }));
        pending = (response.UnprocessedItems?.[table] ?? []).map((request) => ({ table, request }));
        if (pending.length > 0) await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
      }
      if (pending.length > 0) throw new Error(`DynamoDB left ${pending.length} writes unprocessed`);
    }
  }

  async function persist(plan) {
    const startedAt = new Date().toISOString();
    await documentClient.send(new PutCommand({
      TableName: tables.ingestion,
      Item: { ingestionKey: `SOURCE#${plan.aliases[0].aliasKey}`, status: "STARTED", songId: plan.metadata.songId, updated_at: startedAt },
    }));
    const encoded = Buffer.from(stableStringify(plan.content));
    const compressed = gzipSync(encoded, { level: 9, mtime: 0 });
    await s3.send(new PutObjectCommand({
      Bucket: contentBucket,
      Key: plan.metadata.contentKey,
      Body: compressed,
      ContentType: "application/json",
      ContentEncoding: "gzip",
      Metadata: { sha256: stableHash(encoded) },
    }));

    const transaction = [
      ...plan.aliases.map((alias) => ({
        Put: {
          TableName: tables.aliases,
          Item: alias,
          ConditionExpression: "attribute_not_exists(aliasKey) OR songId = :songId",
          ExpressionAttributeValues: { ":songId": plan.metadata.songId },
        },
      })),
      {
        Put: {
          TableName: tables.songs,
          Item: compact(plan.metadata),
        },
      },
    ];
    await documentClient.send(new TransactWriteCommand({ TransactItems: transaction }));
    await writeBatches(plan.searchRecords.map((record) => ({ table: tables.search, request: { PutRequest: { Item: compact(record) } } })));
    for (const shape of plan.chordShapes) {
      const names = {};
      const values = { ":one": 1, ":now": startedAt };
      const assignments = [];
      let index = 0;
      const { shapeId: _shapeId, ...shapeAttributes } = shape;
      for (const [name, value] of Object.entries(compact(shapeAttributes))) {
        names[`#n${index}`] = name;
        values[`:v${index}`] = value;
        assignments.push(`#n${index} = :v${index}`);
        index += 1;
      }
      await documentClient.send(new UpdateCommand({
        TableName: tables.shapes,
        Key: { shapeId: shape.shapeId },
        UpdateExpression: `SET ${assignments.join(", ")}, first_seen_at = if_not_exists(first_seen_at, :now), last_seen_at = :now ADD seen_count :one`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }));
    }
    const completedAt = new Date().toISOString();
    await documentClient.send(new TransactWriteCommand({ TransactItems: [
      { Update: {
        TableName: tables.songs,
        Key: { songId: plan.metadata.songId },
        UpdateExpression: "SET ingestion_complete = :true, updated_at = :now",
        ExpressionAttributeValues: { ":true": true, ":now": completedAt },
        ConditionExpression: "attribute_exists(songId)",
      } },
      { Put: {
        TableName: tables.ingestion,
        Item: { ingestionKey: `SOURCE#${plan.aliases[0].aliasKey}`, status: "COMPLETE", songId: plan.metadata.songId, updated_at: completedAt },
      } },
    ] }));
  }

  async function upsertStub({ source_url, title, artist }) {
    const sourceUrl = canonicalSourceUrl(source_url);
    const existing = await getBySourceUrl(sourceUrl);
    if (existing) return songDto(existing.metadata);
    const songId = deterministicSongId(sourceUrl);
    const now = new Date().toISOString();
    await documentClient.send(new TransactWriteCommand({ TransactItems: [
      { Put: {
        TableName: tables.aliases,
        Item: { aliasKey: sourceAliasKey(sourceUrl), aliasType: "source_url", aliasValue: sourceUrl, songId },
        ConditionExpression: "attribute_not_exists(aliasKey) OR songId = :songId",
        ExpressionAttributeValues: { ":songId": songId },
      } },
      { Update: {
        TableName: tables.songs,
        Key: { songId },
        UpdateExpression: "SET title = if_not_exists(title, :title), titleNormalized = if_not_exists(titleNormalized, :titleNormalized), artist = if_not_exists(artist, :artist), artistKey = if_not_exists(artistKey, :artistKey), artistSongKey = if_not_exists(artistSongKey, :artistSongKey), source_url = :url, hydrated = if_not_exists(hydrated, :false), created_at = if_not_exists(created_at, :now), updated_at = if_not_exists(updated_at, :now)",
        ExpressionAttributeValues: {
          ":title": title,
          ":titleNormalized": normalizeText(title),
          ":artist": artist,
          ":artistKey": artistKey(artist),
          ":artistSongKey": `${normalizeText(title)}#${songId}`,
          ":url": sourceUrl,
          ":false": false,
          ":now": now,
        },
      } },
    ] }));
    const result = await documentClient.send(new GetCommand({ TableName: tables.songs, Key: { songId } }));
    const searchRecords = [];
    for (const [field, value] of [["title", title], ["artist", artist]]) {
      const words = normalizeText(value).split(" ");
      for (let index = 0; index < words.length; index += 1) {
        const suffix = words.slice(index).join(" ");
        if (suffix.length < 2) continue;
        searchRecords.push({ bucket: suffix.slice(0, 2), searchKey: `${suffix}#${field}#${songId}`, songId, title, artist, type: "Chords", votes: 0, source_url: sourceUrl, content_version: null });
      }
    }
    await writeBatches(searchRecords.map((record) => ({ table: tables.search, request: { PutRequest: { Item: record } } })));
    return songDto(result.Item);
  }

  return { documentClient, s3, tables, contentBucket, getBySourceUrl, getById, getArtistProfile, upsertArtistProfile, persist, upsertStub };
}

export function songDto(item) {
  if (!item) return null;
  return {
    id: item.songId,
    title: item.title,
    artist: item.artist,
    raw_content: null,
    parsed_content: null,
    ug_tab_id: item.ug_tab_id ?? null,
    tonality: item.tonality ?? null,
    capo: item.capo ?? null,
    tuning: item.tuning ?? null,
    difficulty: item.difficulty ?? null,
    bpm: item.bpm ?? null,
    album_cover_url: item.album_cover_url ?? null,
    artist_cover_url: item.artist_cover_url ?? null,
    votes: item.votes ?? 0,
    chord_shapes: null,
    other_versions: null,
    song_stats: null,
    source_url: item.source_url,
    content_version: item.content_version ?? null,
    created_at: item.created_at,
  };
}

export async function batchGetSongs(repository, songIds) {
  const unique = [...new Set(songIds)].filter(Boolean);
  const items = [];
  for (let offset = 0; offset < unique.length; offset += 100) {
    let keys = unique.slice(offset, offset + 100).map((songId) => ({ songId }));
    for (let attempt = 0; keys.length > 0 && attempt < 8; attempt += 1) {
      const result = await repository.documentClient.send(new BatchGetCommand({ RequestItems: { [repository.tables.songs]: { Keys: keys } } }));
      items.push(...(result.Responses?.[repository.tables.songs] ?? []));
      keys = result.UnprocessedKeys?.[repository.tables.songs]?.Keys ?? [];
      if (keys.length > 0) await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
    }
    if (keys.length > 0) throw new Error(`DynamoDB left ${keys.length} reads unprocessed`);
  }
  return items;
}

export async function batchGetSongsBySourceUrl(repository, sourceUrls) {
  const uniqueUrls = [...new Set(sourceUrls)].filter(Boolean);
  const aliases = [];
  for (let offset = 0; offset < uniqueUrls.length; offset += 100) {
    let keys = uniqueUrls.slice(offset, offset + 100).map((sourceUrl) => ({ aliasKey: sourceAliasKey(sourceUrl) }));
    for (let attempt = 0; keys.length > 0 && attempt < 8; attempt += 1) {
      const result = await repository.documentClient.send(new BatchGetCommand({ RequestItems: { [repository.tables.aliases]: { Keys: keys } } }));
      aliases.push(...(result.Responses?.[repository.tables.aliases] ?? []));
      keys = result.UnprocessedKeys?.[repository.tables.aliases]?.Keys ?? [];
      if (keys.length > 0) await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
    }
    if (keys.length > 0) throw new Error(`DynamoDB left ${keys.length} alias reads unprocessed`);
  }
  const songs = await batchGetSongs(repository, aliases.map((alias) => alias.songId));
  const songsById = new Map(songs.map((song) => [song.songId, song]));
  const aliasByKey = new Map(aliases.map((alias) => [alias.aliasKey, alias]));
  return new Map(uniqueUrls.map((sourceUrl) => [sourceUrl, songsById.get(aliasByKey.get(sourceAliasKey(sourceUrl))?.songId)]).filter(([, song]) => song));
}

export { BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand };
