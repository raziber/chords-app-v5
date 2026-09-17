import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { batchGetSongsBySourceUrl, songDto } from "../adapters/aws-repository.js";

const metadataKey = "META";

const playlistDto = (item) => ({
  id: item.catalogPlaylistId,
  name: item.name || item.catalogPlaylistId,
});

export async function listCatalogPlaylists(repository) {
  const result = await repository.documentClient.send(new QueryCommand({
    TableName: repository.tables.catalogPlaylists,
    IndexName: "EntityTypeIndex",
    KeyConditionExpression: "entityType = :entityType",
    ExpressionAttributeValues: { ":entityType": "PLAYLIST" },
  }));
  return {
    playlists: (result.Items ?? [])
      .filter((item) => item.catalogKey === metadataKey)
      .map(playlistDto)
      .sort((left, right) => left.name.localeCompare(right.name)),
  };
}

export async function getCatalogPlaylist(repository, playlistId, query = {}) {
  let cursor;
  try {
    cursor = query.next_token ? JSON.parse(Buffer.from(query.next_token, "base64url").toString("utf8")) : undefined;
  } catch {
    throw Object.assign(new Error("invalid next_token"), { statusCode: 400 });
  }
  const metadataResult = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.catalogPlaylists,
    Key: { catalogPlaylistId: playlistId, catalogKey: metadataKey },
  }));
  const metadata = metadataResult.Item;
  if (!metadata) throw Object.assign(new Error("catalog playlist not found"), { statusCode: 404 });
  const result = await repository.documentClient.send(new QueryCommand({
    TableName: repository.tables.catalogPlaylists,
    KeyConditionExpression: "catalogPlaylistId = :playlistId AND begins_with(catalogKey, :itemPrefix)",
    ExpressionAttributeValues: { ":playlistId": playlistId, ":itemPrefix": "ITEM#" },
    ExclusiveStartKey: cursor,
    Limit: 50,
  }));
  const entries = (result.Items ?? [])
    .filter((item) => item.source_url)
    .sort((left, right) => (left.ordinal ?? 0) - (right.ordinal ?? 0));
  const songsByUrl = await batchGetSongsBySourceUrl(repository, entries.map((item) => item.source_url));
  return {
    playlist: playlistDto(metadata),
    songs: entries.map((entry) => songsByUrl.get(entry.source_url)).filter(Boolean).map(songDto),
    next_token: result.LastEvaluatedKey ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64url") : null,
  };
}
