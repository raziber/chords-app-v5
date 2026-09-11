import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { batchGetSongs } from "../adapters/aws-repository.js";
import { normalizeText, searchBucket } from "../domain/normalize.js";

function decodeCursor(value) {
  if (!value) return undefined;
  try { return JSON.parse(Buffer.from(value, "base64url").toString("utf8")); }
  catch { throw Object.assign(new Error("invalid next_token"), { statusCode: 400 }); }
}

function encodeCursor(value) {
  return value ? Buffer.from(JSON.stringify(value)).toString("base64url") : null;
}

export async function searchSongs(repository, { query, page = 1, next_token, limit = 20 }) {
  const normalized = normalizeText(query);
  if (!normalized) return { results: [], hasMore: false, has_more: false, next_token: null };
  const bucket = searchBucket(normalized);
  if (!bucket) return { results: [], hasMore: false, has_more: false, next_token: null };
  const pageSize = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const cursor = next_token ? decodeCursor(next_token) : undefined;
  // `page` is accepted for the Android contract. DynamoDB pagination is cursor based;
  // page > 1 without next_token intentionally returns an empty terminal page.
  if (Number(page) > 1 && !cursor) return { results: [], hasMore: false, has_more: false, next_token: null };
  const result = await repository.documentClient.send(new QueryCommand({
    TableName: repository.tables.search,
    // `bucket` is a DynamoDB reserved word, so it must be aliased in the
    // key condition even though it is the table partition-key attribute.
    KeyConditionExpression: "#bucket = :bucket AND begins_with(searchKey, :prefix)",
    ExpressionAttributeNames: { "#bucket": "bucket" },
    ExpressionAttributeValues: { ":bucket": bucket, ":prefix": normalized },
    ExclusiveStartKey: cursor,
    Limit: pageSize,
  }));
  const songs = new Map();
  for (const item of result.Items ?? []) if (!songs.has(item.songId)) songs.set(item.songId, item);
  // Historical search records predate artist artwork. Enrich only this small
  // result page from canonical Song metadata instead of bulk-rewriting the index.
  const metadataBySongId = new Map((await batchGetSongs(repository, [...songs.keys()]))
    .map((item) => [item.songId, item]));
  const results = [...songs.values()].map((item) => ({
    id: item.songId,
    title: item.title,
    artist: item.artist,
    type: item.type || "Chords",
    rating: 0,
    votes: item.votes ?? 0,
    tab_url: item.source_url,
    content_version: item.content_version ?? null,
    album_cover_url: item.album_cover_url ?? null,
    artist_cover_url: metadataBySongId.get(item.songId)?.artist_cover_url ?? item.artist_cover_url ?? null,
  }));
  const token = encodeCursor(result.LastEvaluatedKey);
  return { results, hasMore: Boolean(token), has_more: Boolean(token), next_token: token };
}
