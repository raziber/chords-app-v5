import { QueryCommand } from "@aws-sdk/lib-dynamodb";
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

export async function getCatalogPlaylist(repository, playlistId) {
  const records = [];
  let cursor;
  do {
    const result = await repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.catalogPlaylists,
      KeyConditionExpression: "catalogPlaylistId = :playlistId",
      ExpressionAttributeValues: { ":playlistId": playlistId },
      ExclusiveStartKey: cursor,
    }));
    records.push(...(result.Items ?? []));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  const metadata = records.find((item) => item.catalogKey === metadataKey && item.entityType === "PLAYLIST");
  if (!metadata) throw Object.assign(new Error("catalog playlist not found"), { statusCode: 404 });
  const entries = records
    .filter((item) => item.entityType === "ITEM" && item.source_url)
    .sort((left, right) => (left.ordinal ?? 0) - (right.ordinal ?? 0));
  const songsByUrl = await batchGetSongsBySourceUrl(repository, entries.map((item) => item.source_url));
  return {
    playlist: playlistDto(metadata),
    songs: entries.map((entry) => songsByUrl.get(entry.source_url)).filter(Boolean).map(songDto),
  };
}
