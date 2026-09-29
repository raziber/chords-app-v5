import { randomUUID } from "node:crypto";
import { BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { batchGetSongs, songDto } from "../adapters/aws-repository.js";

const playlistKey = (id) => `PLAYLIST#${id}`;
const itemPrefix = (playlistId) => `ITEM#${playlistId}#`;
const itemKey = (playlistId, songId) => `${itemPrefix(playlistId)}${songId}`;
const MAX_DESCRIPTION_LENGTH = 500;

function descriptionOf(value) {
  if (value == null) return "";
  if (typeof value !== "string") throw Object.assign(new Error("playlist description must be text"), { statusCode: 400 });
  const description = value.trim();
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw Object.assign(new Error(`playlist description must be at most ${MAX_DESCRIPTION_LENGTH} characters`), { statusCode: 400 });
  }
  return description;
}

function playlistDto(item) {
  return {
    id: item.playlistId,
    user_id: item.userId,
    name: item.name,
    description: item.description ?? "",
    kind: item.kind,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

function libraryItemDto(item) {
  return { playlist_id: item.playlistId, song_id: item.songId, added_at: item.added_at };
}

async function requirePlaylist(repository, userId, playlistId) {
  const result = await repository.documentClient.send(new GetCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: playlistKey(playlistId) },
    ConsistentRead: true,
  }));
  if (!result.Item) {
    const error = new Error("playlist not found");
    error.statusCode = 404;
    throw error;
  }
  return result.Item;
}

export async function getLibrary(repository, userId) {
  const records = [];
  let cursor;
  do {
    const result = await repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.library,
      KeyConditionExpression: "userId = :userId",
      ExpressionAttributeValues: { ":userId": userId },
      ExclusiveStartKey: cursor,
    }));
    records.push(...(result.Items ?? []));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  const playlists = records.filter((item) => item.entityType === "PLAYLIST").map(playlistDto);
  const items = records.filter((item) => item.entityType === "ITEM").map(libraryItemDto);
  const songs = await batchGetSongs(repository, items.map((item) => item.song_id));
  return { playlists, items, songs: songs.map(songDto) };
}

export async function createPlaylist(repository, userId, input) {
  const kind = input.kind === "liked" ? "liked" : "user";
  const playlistId = kind === "liked" ? "liked" : (input.id || randomUUID());
  if (kind === "user" && playlistId === "liked") {
    throw Object.assign(new Error("liked is a reserved playlist id"), { statusCode: 400 });
  }
  const now = new Date().toISOString();
  const item = { userId, libraryKey: playlistKey(playlistId), entityType: "PLAYLIST", playlistId, name: input.name?.trim() || (kind === "liked" ? "Liked Songs" : "Untitled"), description: descriptionOf(input.description), kind, created_at: now, updated_at: now };
  if (kind === "liked") {
    const result = await repository.documentClient.send(new UpdateCommand({
      TableName: repository.tables.library,
      Key: { userId, libraryKey: playlistKey(playlistId) },
      UpdateExpression: "SET entityType = if_not_exists(entityType, :entityType), playlistId = if_not_exists(playlistId, :playlistId), #name = if_not_exists(#name, :name), description = if_not_exists(description, :description), #kind = if_not_exists(#kind, :kind), created_at = if_not_exists(created_at, :now), updated_at = if_not_exists(updated_at, :now)",
      ExpressionAttributeNames: { "#name": "name", "#kind": "kind" },
      ExpressionAttributeValues: { ":entityType": "PLAYLIST", ":playlistId": playlistId, ":name": item.name, ":description": item.description, ":kind": kind, ":now": now },
      ReturnValues: "ALL_NEW",
    }));
    return playlistDto(result.Attributes);
  }
  await repository.documentClient.send(new PutCommand({
    TableName: repository.tables.library,
    Item: item,
    ConditionExpression: "attribute_not_exists(libraryKey)",
  }));
  return playlistDto(item);
}

export async function updatePlaylist(repository, userId, playlistId, input) {
  const existing = await requirePlaylist(repository, userId, playlistId);
  if (existing.kind === "liked") throw Object.assign(new Error("Liked Songs cannot be edited"), { statusCode: 400 });
  const updates = [];
  const names = {};
  const values = { ":now": new Date().toISOString() };
  if (Object.hasOwn(input, "name")) {
    updates.push("#name = :name");
    names["#name"] = "name";
    values[":name"] = String(input.name ?? "").trim();
  }
  if (Object.hasOwn(input, "description")) {
    updates.push("description = :description");
    values[":description"] = descriptionOf(input.description);
  }
  if (updates.length === 0) throw Object.assign(new Error("playlist name or description is required"), { statusCode: 400 });
  const result = await repository.documentClient.send(new UpdateCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: playlistKey(playlistId) },
    UpdateExpression: `SET ${updates.join(", ")}, updated_at = :now`,
    ...(Object.keys(names).length > 0 ? { ExpressionAttributeNames: names } : {}),
    ExpressionAttributeValues: values,
    ConditionExpression: "attribute_exists(libraryKey)",
    ReturnValues: "ALL_NEW",
  }));
  return playlistDto(result.Attributes);
}

export async function deletePlaylist(repository, userId, playlistId) {
  const existing = await requirePlaylist(repository, userId, playlistId);
  if (existing.kind === "liked") throw Object.assign(new Error("Liked Songs cannot be deleted"), { statusCode: 400 });
  let cursor;
  do {
    const page = await repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.library,
      KeyConditionExpression: "userId = :userId AND begins_with(libraryKey, :prefix)",
      ExpressionAttributeValues: { ":userId": userId, ":prefix": itemPrefix(playlistId) },
      ExclusiveStartKey: cursor,
    }));
    const requests = (page.Items ?? []).map((item) => ({ DeleteRequest: { Key: { userId, libraryKey: item.libraryKey } } }));
    for (let offset = 0; offset < requests.length; offset += 25) {
      let pending = requests.slice(offset, offset + 25);
      for (let attempt = 0; pending.length > 0 && attempt < 8; attempt += 1) {
        const write = await repository.documentClient.send(new BatchWriteCommand({ RequestItems: { [repository.tables.library]: pending } }));
        pending = write.UnprocessedItems?.[repository.tables.library] ?? [];
        if (pending.length > 0) await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
      }
      if (pending.length > 0) throw new Error(`DynamoDB left ${pending.length} playlist deletes unprocessed`);
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  await repository.documentClient.send(new DeleteCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) } }));
}

export async function putPlaylistItem(repository, userId, playlistId, songId) {
  await requirePlaylist(repository, userId, playlistId);
  const song = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.songs, Key: { songId } }));
  if (!song.Item) throw Object.assign(new Error("song not found"), { statusCode: 404 });
  const now = new Date().toISOString();
  const item = { userId, libraryKey: itemKey(playlistId, songId), entityType: "ITEM", playlistId, songId, added_at: now };
  await repository.documentClient.send(new PutCommand({ TableName: repository.tables.library, Item: item }));
  await repository.documentClient.send(new UpdateCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) }, UpdateExpression: "SET updated_at = :now", ExpressionAttributeValues: { ":now": now } }));
  return libraryItemDto(item);
}

export async function deletePlaylistItem(repository, userId, playlistId, songId) {
  await requirePlaylist(repository, userId, playlistId);
  await repository.documentClient.send(new DeleteCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: itemKey(playlistId, songId) } }));
  await repository.documentClient.send(new UpdateCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) }, UpdateExpression: "SET updated_at = :now", ExpressionAttributeValues: { ":now": new Date().toISOString() } }));
}
