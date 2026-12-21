import { randomUUID } from "node:crypto";
import { BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { batchGetSongs, songDto } from "../adapters/aws-repository.js";
import { getSharedPlaylist } from "./playlist-sharing.js";
import { userSongKey, userSongSummaryDto } from "./user-songs.js";

const playlistKey = (id) => `PLAYLIST#${id}`;
const itemPrefix = (playlistId) => `ITEM#${playlistId}#`;
const itemKey = (playlistId, songId) => `${itemPrefix(playlistId)}${songId}`;
const savedArtistKey = (artistKey) => `ARTIST#${artistKey}`;
const MAX_DESCRIPTION_LENGTH = 500;
// DynamoDB items are limited to 400 KiB; reserve headroom for playlist metadata.
const MAX_PLAYLIST_ORDER_BYTES = 300 * 1024;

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
    cover_content_type: item.coverContentType ?? null,
    cover_revision: item.coverRevision ?? null,
    kind: item.kind,
    created_at: item.created_at,
    updated_at: item.updated_at,
    revision: item.revision ?? 0,
    share_id: item.shareId ?? null,
    owner_id: item.userId,
    visibility: item.visibility ?? "private",
    edit_permission: item.editPermission ?? "owner",
    editor_ids: item.editorIds ?? [],
    can_edit: true,
    is_owner: true,
  };
}

function libraryItemDto(item) {
  return { playlist_id: item.playlistId, song_id: item.songId, added_at: item.added_at, order: item.order ?? 0 };
}

function itemOrder(items, playlists) {
  const orders = new Map(playlists.map((playlist) => [playlist.playlistId, new Map((playlist.song_order ?? []).map((songId, index) => [songId, index]))]));
  const next = new Map();
  return items.sort((left, right) => {
    const leftRank = orders.get(left.playlist_id)?.get(left.song_id);
    const rightRank = orders.get(right.playlist_id)?.get(right.song_id);
    return left.playlist_id.localeCompare(right.playlist_id)
      || (leftRank ?? Number.MAX_SAFE_INTEGER) - (rightRank ?? Number.MAX_SAFE_INTEGER)
      || String(left.added_at ?? '').localeCompare(String(right.added_at ?? ''))
      || left.song_id.localeCompare(right.song_id);
  }).map((item) => {
    const order = next.get(item.playlist_id) ?? 0;
    next.set(item.playlist_id, order + 1);
    return { ...item, order };
  });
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
  const ownedPlaylists = records.filter((item) => item.entityType === "PLAYLIST");
  const playlists = ownedPlaylists.map(playlistDto);
  const artists = records.filter((item) => item.entityType === "SAVED_ARTIST").map((item) => ({ key: item.artistKey, name: item.name }));
  const userSongs = records
    .filter((item) => item.entityType === "USER_SONG")
    .sort((left, right) => String(right.updated_at ?? right.created_at ?? "").localeCompare(String(left.updated_at ?? left.created_at ?? "")) || String(left.songId ?? "").localeCompare(String(right.songId ?? "")))
    .map(userSongSummaryDto);
  const userSongIds = new Set(userSongs.map((song) => song.id));
  const items = itemOrder(records.filter((item) => item.entityType === "ITEM").map(libraryItemDto), ownedPlaylists);
  const catalogSongIds = items.map((item) => item.song_id).filter((songId) => !userSongIds.has(songId));
  const songs = (await batchGetSongs(repository, catalogSongIds)).map(songDto);
  for (const song of userSongs) {
    if (!songs.some((existing) => existing.id === song.id)) songs.push(song);
  }
  const saved = records.filter((item) => item.entityType === "SAVED_PLAYLIST");
  for (const reference of saved) {
    try {
      const shared = await getSharedPlaylist(repository, userId, reference.shareId);
      playlists.push({ ...shared.playlist, kind: "saved" });
      items.push(...shared.items);
      for (const song of shared.songs) if (!songs.some((existing) => existing.id === song.id)) songs.push(song);
    } catch (error) {
      if (error.statusCode !== 404) throw error;
      playlists.push({ id: reference.playlistId, owner_id: reference.ownerId, share_id: reference.shareId,
        name: reference.snapshot?.name ?? "Unavailable playlist", description: reference.snapshot?.description ?? "",
        kind: "saved", visibility: "private", edit_permission: "owner", can_edit: false, is_owner: false });
    }
  }
  return { playlists, items, songs, artists };
}

/** Stores a canonical artist reference in the authenticated user's library. */
export async function saveArtist(repository, userId, input) {
  const key = String(input?.key ?? "").trim();
  const name = String(input?.name ?? "").trim();
  if (!key || key.length > 200 || !name || name.length > 200) throw Object.assign(new Error("artist key and name are required"), { statusCode: 400 });
  const item = { userId, libraryKey: savedArtistKey(key), entityType: "SAVED_ARTIST", artistKey: key, name, added_at: new Date().toISOString() };
  await repository.documentClient.send(new PutCommand({ TableName: repository.tables.library, Item: item }));
  return { key, name };
}

/** Removes one saved artist from the authenticated user's library. */
export async function removeSavedArtist(repository, userId, artistKey) {
  const key = String(artistKey ?? "").trim();
  if (!key || key.length > 200) throw Object.assign(new Error("artist key is invalid"), { statusCode: 400 });
  await repository.documentClient.send(new DeleteCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: savedArtistKey(key) } }));
}
export async function createPlaylist(repository, userId, input) {
  const kind = input.kind === "liked" ? "liked" : "user";
  const playlistId = kind === "liked" ? "liked" : (input.id || randomUUID());
  if (kind === "user" && playlistId === "liked") {
    throw Object.assign(new Error("liked is a reserved playlist id"), { statusCode: 400 });
  }
  const now = new Date().toISOString();
  const item = { userId, libraryKey: playlistKey(playlistId), entityType: "PLAYLIST", playlistId, name: input.name?.trim() || (kind === "liked" ? "Liked Songs" : "Untitled"), description: descriptionOf(input.description), kind, revision: 0, created_at: now, updated_at: now };
  if (kind === "liked") {
    const result = await repository.documentClient.send(new UpdateCommand({
      TableName: repository.tables.library,
      Key: { userId, libraryKey: playlistKey(playlistId) },
      UpdateExpression: "SET entityType = if_not_exists(entityType, :entityType), playlistId = if_not_exists(playlistId, :playlistId), #name = if_not_exists(#name, :name), description = if_not_exists(description, :description), #kind = if_not_exists(#kind, :kind), revision = if_not_exists(revision, :zero), created_at = if_not_exists(created_at, :now), updated_at = if_not_exists(updated_at, :now)",
      ExpressionAttributeNames: { "#name": "name", "#kind": "kind" },
      ExpressionAttributeValues: { ":entityType": "PLAYLIST", ":playlistId": playlistId, ":name": item.name, ":description": item.description, ":kind": kind, ":zero": 0, ":now": now },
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
  for (const key of [existing.coverKey, existing.coverCleanupKey].filter(Boolean)) {
    await repository.s3.send(new DeleteObjectCommand({ Bucket: repository.contentBucket, Key: key }));
  }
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
  if (existing.shareId) {
    await repository.documentClient.send(new TransactWriteCommand({ TransactItems: [
      { Delete: { TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) }, ConditionExpression: "shareId = :shareId", ExpressionAttributeValues: { ":shareId": existing.shareId } } },
      { Delete: { TableName: repository.tables.shares, Key: { shareId: existing.shareId }, ConditionExpression: "ownerId = :ownerId AND playlistId = :playlistId", ExpressionAttributeValues: { ":ownerId": userId, ":playlistId": playlistId } } },
    ] }));
  } else {
    await repository.documentClient.send(new DeleteCommand({ TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) } }));
  }
}

export async function putPlaylistItem(repository, userId, playlistId, songId) {
  const playlist = await requirePlaylist(repository, userId, playlistId);
  const song = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.songs, Key: { songId } }));
  if (!song.Item) {
    const userSong = await repository.documentClient.send(new GetCommand({
      TableName: repository.tables.library,
      Key: { userId, libraryKey: userSongKey(songId) },
      ConsistentRead: true,
    }));
    if (!userSong.Item) throw Object.assign(new Error("song not found"), { statusCode: 404 });
  }
  const now = new Date().toISOString();
  const item = { userId, libraryKey: itemKey(playlistId, songId), entityType: "ITEM", playlistId, songId, added_at: now };
  const revision = playlist.revision ?? 0;
  const songOrder = [...(playlist.song_order ?? []).filter((id) => id !== songId), songId];
  await repository.documentClient.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: repository.tables.library, Item: item } },
    { Update: { TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) }, UpdateExpression: "SET song_order = :songOrder, revision = :nextRevision, updated_at = :now", ConditionExpression: "revision = :revision OR attribute_not_exists(revision)", ExpressionAttributeValues: { ":songOrder": songOrder, ":revision": revision, ":nextRevision": revision + 1, ":now": now } } },
  ] }));
  return libraryItemDto(item);
}

export async function deletePlaylistItem(repository, userId, playlistId, songId) {
  const playlist = await requirePlaylist(repository, userId, playlistId);
  const revision = playlist.revision ?? 0;
  const now = new Date().toISOString();
  await repository.documentClient.send(new TransactWriteCommand({ TransactItems: [
    { Delete: { TableName: repository.tables.library, Key: { userId, libraryKey: itemKey(playlistId, songId) }, ConditionExpression: "attribute_exists(libraryKey)" } },
    { Update: { TableName: repository.tables.library, Key: { userId, libraryKey: playlistKey(playlistId) }, UpdateExpression: "SET song_order = :songOrder, revision = :nextRevision, updated_at = :now", ConditionExpression: "revision = :revision OR attribute_not_exists(revision)", ExpressionAttributeValues: { ":songOrder": (playlist.song_order ?? []).filter((id) => id !== songId), ":revision": revision, ":nextRevision": revision + 1, ":now": now } } },
  ] }));
}

/** Replaces a user's complete playlist order after verifying every membership. */
export async function reorderPlaylistItems(repository, userId, playlistId, input) {
  const songIds = input.song_ids;
  if (!Array.isArray(songIds) || songIds.some((songId) => typeof songId !== "string" || !songId)) {
    throw Object.assign(new Error("song_ids must be an array of song ids"), { statusCode: 400 });
  }
  if (new Set(songIds).size !== songIds.length) throw Object.assign(new Error("song_ids must not contain duplicates"), { statusCode: 400 });
  if (Buffer.byteLength(JSON.stringify(songIds), "utf8") > MAX_PLAYLIST_ORDER_BYTES) {
    throw Object.assign(new Error("song_ids are too large"), { statusCode: 400 });
  }
  const playlist = await requirePlaylist(repository, userId, playlistId);
  if (playlist.kind !== "user") throw Object.assign(new Error("Only user playlists can be reordered"), { statusCode: 400 });
  const records = [];
  let cursor;
  do {
    const page = await repository.documentClient.send(new QueryCommand({
      TableName: repository.tables.library,
      KeyConditionExpression: "userId = :userId AND begins_with(libraryKey, :prefix)",
      ExpressionAttributeValues: { ":userId": userId, ":prefix": itemPrefix(playlistId) },
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
    }));
    records.push(...(page.Items ?? [])); cursor = page.LastEvaluatedKey;
  } while (cursor);
  const members = new Set(records.map((item) => item.songId));
  if (members.size !== songIds.length || songIds.some((songId) => !members.has(songId))) {
    throw Object.assign(new Error("song_ids must contain every playlist song exactly once"), { statusCode: 400 });
  }
  const revision = playlist.revision ?? 0;
  if (input.revision != null && (!Number.isInteger(input.revision) || input.revision !== revision)) {
    throw Object.assign(new Error("playlist changed; refresh and try again"), { statusCode: 409 });
  }
  const now = new Date().toISOString();
  await repository.documentClient.send(new UpdateCommand({
    TableName: repository.tables.library,
    Key: { userId, libraryKey: playlistKey(playlistId) },
    UpdateExpression: "SET song_order = :songOrder, revision = :nextRevision, updated_at = :now",
    ExpressionAttributeValues: { ":songOrder": songIds, ":nextRevision": revision + 1, ":revision": revision, ":now": now },
    ConditionExpression: "revision = :revision OR attribute_not_exists(revision)",
  }));
  return { ...playlistDto(playlist), revision: revision + 1, updated_at: now };
}
