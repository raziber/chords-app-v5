/** Resolves playlist access from authenticated identity and persisted sharing rules. */
import { randomUUID } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { batchGetSongs, songDto } from "../adapters/aws-repository.js";

const missing = () => Object.assign(new Error("playlist not found"), { statusCode: 404 });
const invalid = (message) => Object.assign(new Error(message), { statusCode: 400 });
const key = (id) => `PLAYLIST#${id}`;
const savedKey = (shareId) => `SAVED#${shareId}`;

export async function playlistAccess(repository, viewerId, ownerId, playlistId, shareId, action = "view") {
  const result = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.library, Key: { userId: ownerId, libraryKey: key(playlistId) }, ConsistentRead: true }));
  const playlist = result.Item;
  if (!playlist || !["user", "liked"].includes(playlist.kind)) throw missing();
  const isOwner = ownerId === viewerId;
  if (playlist.kind === "liked" && !isOwner) throw missing();
  const listed = playlist.editPermission === "whitelist" && Array.isArray(playlist.editorIds) && playlist.editorIds.includes(viewerId);
  const link = Boolean(shareId && playlist.shareId && shareId === playlist.shareId);
  const canView = isOwner || (playlist.kind === "user" && (listed || playlist.visibility === "public" || (link && playlist.visibility === "link")));
  const canEdit = canView && (isOwner || (playlist.kind === "user" && (listed || (link && playlist.editPermission === "link") || playlist.editPermission === "anyone")));
  if (action === "owner" ? !isOwner : action === "edit" ? !canEdit : !canView) throw missing();
  return { playlist, isOwner, canEdit };
}

export async function setPlaylistSharing(repository, viewerId, playlistId, input) {
  const { playlist } = await playlistAccess(repository, viewerId, viewerId, playlistId);
  if (playlist.kind === "liked") throw invalid("Liked Songs cannot be shared");
  if (!["private", "link", "public"].includes(input.visibility)) throw invalid("invalid playlist visibility");
  if (!["owner", "whitelist", "link", "anyone"].includes(input.edit_permission)) throw invalid("invalid playlist editing permission");
  if (input.editor_ids != null && (!Array.isArray(input.editor_ids) || input.editor_ids.length > 100 || input.editor_ids.some((id) => typeof id !== "string" || !id || id.length > 255))) throw invalid("editor_ids must be Google subject IDs");
  const editorIds = [...new Set(input.editor_ids ?? [])];
  const shareId = playlist.shareId ?? randomUUID();
  const update = { TableName: repository.tables.library, Key: { userId: viewerId, libraryKey: key(playlistId) }, UpdateExpression: "SET shareId = :share, visibility = :visibility, editPermission = :permission, editorIds = :editors, updated_at = :now", ConditionExpression: "attribute_exists(libraryKey) AND (attribute_not_exists(shareId) OR shareId = :share)", ExpressionAttributeValues: { ":share": shareId, ":visibility": input.visibility, ":permission": input.edit_permission, ":editors": editorIds, ":now": new Date().toISOString() } };
  if (playlist.shareId) {
    const updated = await repository.documentClient.send(new UpdateCommand({ ...update, ReturnValues: "ALL_NEW" }));
    return sharingDto(updated.Attributes, viewerId, true);
  }
  await repository.documentClient.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: repository.tables.shares, Item: { shareId, ownerId: viewerId, playlistId }, ConditionExpression: "attribute_not_exists(shareId)" } },
    { Update: update },
  ] }));
  const current = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.library, Key: { userId: viewerId, libraryKey: key(playlistId) }, ConsistentRead: true }));
  return sharingDto(current.Item, viewerId, true);
}

export function sharingDto(item, viewerId, canEdit) {
  return { id: item.playlistId, user_id: item.userId, owner_id: item.userId, name: item.name, description: item.description ?? "", kind: item.kind, created_at: item.created_at, updated_at: item.updated_at, revision: item.revision ?? 0, cover_content_type: item.coverContentType ?? null, cover_revision: item.coverRevision ?? null, share_id: item.shareId ?? null, visibility: item.visibility ?? "private", edit_permission: item.editPermission ?? "owner", editor_ids: item.userId === viewerId ? item.editorIds ?? [] : undefined, can_edit: canEdit, is_owner: item.userId === viewerId };
}

export async function getSharedPlaylist(repository, viewerId, shareId) {
  const share = await repository.documentClient.send(new GetCommand({ TableName: repository.tables.shares, Key: { shareId } }));
  if (!share.Item) throw missing();
  const { ownerId, playlistId } = share.Item;
  const { playlist, canEdit } = await playlistAccess(repository, viewerId, ownerId, playlistId, shareId);
  const records = [];
  let cursor;
  do {
    const page = await repository.documentClient.send(new QueryCommand({ TableName: repository.tables.library, KeyConditionExpression: "userId = :owner AND begins_with(libraryKey, :prefix)", ExpressionAttributeValues: { ":owner": ownerId, ":prefix": `ITEM#${playlistId}#` }, ExclusiveStartKey: cursor }));
    records.push(...(page.Items ?? [])); cursor = page.LastEvaluatedKey;
  } while (cursor);
  const ranks = new Map((playlist.song_order ?? []).map((id, index) => [id, index]));
  records.sort((a, b) => (ranks.get(a.songId) ?? Number.MAX_SAFE_INTEGER) - (ranks.get(b.songId) ?? Number.MAX_SAFE_INTEGER) || String(a.added_at ?? "").localeCompare(String(b.added_at ?? "")) || a.songId.localeCompare(b.songId));
  const items = records.map((item, order) => ({ playlist_id: playlistId, song_id: item.songId, added_at: item.added_at, order }));
  const songs = await batchGetSongs(repository, items.map((item) => item.song_id));
  return { playlist: sharingDto(playlist, viewerId, canEdit), items, songs: songs.map(songDto) };
}

/** Saves a live reference to a playlist after verifying the viewer can access it. */
export async function saveSharedPlaylist(repository, viewerId, shareId) {
  if (typeof shareId !== "string" || !shareId.trim()) throw invalid("share_id is required");
  const shared = await getSharedPlaylist(repository, viewerId, shareId);
  if (shared.playlist.is_owner) throw invalid("You already own this playlist");
  const libraryKey = savedKey(shareId);
  const saved = { userId: viewerId, libraryKey, entityType: "SAVED_PLAYLIST", shareId,
    ownerId: shared.playlist.owner_id, playlistId: shared.playlist.id,
    snapshot: { name: shared.playlist.name, description: shared.playlist.description ?? "" },
    created_at: new Date().toISOString() };
  try {
    await repository.documentClient.send(new PutCommand({ TableName: repository.tables.library, Item: saved, ConditionExpression: "attribute_not_exists(libraryKey)" }));
  } catch (error) {
    if (error.name !== "ConditionalCheckFailedException") throw error;
  }
  return { saved: true };
}

/** Removes only the viewer's reference; the source playlist remains untouched. */
export async function removeSavedPlaylist(repository, viewerId, shareId) {
  if (typeof shareId !== "string" || !shareId.trim()) throw invalid("share_id is required");
  await repository.documentClient.send(new DeleteCommand({ TableName: repository.tables.library,
    Key: { userId: viewerId, libraryKey: savedKey(shareId) },
    ConditionExpression: "attribute_exists(libraryKey)" }));
}
