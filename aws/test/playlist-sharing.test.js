import assert from "node:assert/strict";
import { test } from "node:test";
import { getLibrary } from "../src/services/library.js";
import { removeSavedPlaylist, saveSharedPlaylist } from "../src/services/playlist-sharing.js";

const sharedPlaylist = { userId: "owner", playlistId: "set", name: "Current name", description: "Current description", kind: "user", shareId: "share-1", visibility: "link", editPermission: "owner", song_order: ["song-1"] };

test("saving a shared playlist stores only a viewer-owned reference after access succeeds", async () => {
  const commands = [];
  const repository = { tables: { library: "Library", shares: "Shares", songs: "Songs" }, documentClient: { async send(command) {
    commands.push(command);
    if (command.constructor.name === "GetCommand" && command.input.TableName === "Shares") return { Item: { ownerId: "owner", playlistId: "set" } };
    if (command.constructor.name === "GetCommand" && command.input.TableName === "Library") return { Item: sharedPlaylist };
    if (command.constructor.name === "QueryCommand") return { Items: [] };
    if (command.constructor.name === "BatchGetCommand") return { Responses: { Songs: [] } };
    return {};
  } } };
  await assert.deepEqual(await saveSharedPlaylist(repository, "viewer", "share-1"), { saved: true });
  const write = commands.find(command => command.constructor.name === "PutCommand");
  assert.equal(write.input.Item.userId, "viewer");
  assert.equal(write.input.Item.entityType, "SAVED_PLAYLIST");
  assert.equal(write.input.Item.shareId, "share-1");
  assert.equal(write.input.Item.playlistId, "set");
  assert.equal(write.input.ConditionExpression, "attribute_not_exists(libraryKey)");
});

test("saving rejects inaccessible playlists before writing a library reference", async () => {
  const repository = { tables: { library: "Library", shares: "Shares" }, documentClient: { async send(command) {
    if (command.constructor.name === "GetCommand" && command.input.TableName === "Shares") return { Item: { ownerId: "owner", playlistId: "set" } };
    if (command.constructor.name === "GetCommand") return { Item: { ...sharedPlaylist, visibility: "private" } };
    throw new Error("A denied playlist must not be written");
  } } };
  await assert.rejects(saveSharedPlaylist(repository, "viewer", "share-1"), error => error.statusCode === 404);
});

test("library resolves saved references to the source's current playlist and songs", async () => {
  const repository = { tables: { library: "Library", shares: "Shares", songs: "Songs" }, documentClient: { async send(command) {
    const { TableName } = command.input;
    if (command.constructor.name === "QueryCommand" && command.input.ExpressionAttributeValues[":userId"] === "viewer") {
      return { Items: [{ entityType: "SAVED_PLAYLIST", shareId: "share-1", ownerId: "owner", playlistId: "set", snapshot: { name: "Old name" } }] };
    }
    if (command.constructor.name === "GetCommand" && TableName === "Shares") return { Item: { ownerId: "owner", playlistId: "set" } };
    if (command.constructor.name === "GetCommand" && TableName === "Library") return { Item: sharedPlaylist };
    if (command.constructor.name === "QueryCommand" && command.input.ExpressionAttributeValues[":owner"] === "owner") return { Items: [{ songId: "song-1", added_at: "2026-01-01" }] };
    if (command.constructor.name === "BatchGetCommand") return { Responses: { Songs: [{ songId: "song-1", title: "Current song", artist: "Artist" }] } };
    throw new Error(`Unexpected ${command.constructor.name} for ${TableName}`);
  } } };
  const library = await getLibrary(repository, "viewer");
  assert.equal(library.playlists[0].kind, "saved");
  assert.equal(library.playlists[0].name, "Current name");
  assert.deepEqual(library.items.map(item => item.song_id), ["song-1"]);
  assert.equal(library.songs[0].title, "Current song");
});

test("library retains a removable saved entry after its source becomes unavailable", async () => {
  const repository = { tables: { library: "Library", shares: "Shares", songs: "Songs" }, documentClient: { async send(command) {
    if (command.constructor.name === "QueryCommand" && command.input.ExpressionAttributeValues[":userId"] === "viewer") return { Items: [
      { entityType: "SAVED_PLAYLIST", shareId: "share-1", ownerId: "owner", playlistId: "set", snapshot: { name: "Saved name", description: "Saved description" } },
    ] };
    if (command.constructor.name === "GetCommand") return {};
    throw new Error("An inaccessible saved playlist has no source item reads");
  } } };
  const library = await getLibrary(repository, "viewer");
  assert.deepEqual(library.playlists[0], {
    id: "set", owner_id: "owner", share_id: "share-1", name: "Saved name", description: "Saved description",
    kind: "saved", visibility: "private", edit_permission: "owner", can_edit: false, is_owner: false,
  });
  assert.deepEqual(library.items, []);
  assert.deepEqual(library.songs, []);
});

test("removing a saved playlist deletes only the viewer's saved reference", async () => {
  let deleted;
  const repository = { tables: { library: "Library" }, documentClient: { async send(command) { deleted = command.input; return {}; } } };
  await removeSavedPlaylist(repository, "viewer", "share-1");
  assert.deepEqual(deleted.Key, { userId: "viewer", libraryKey: "SAVED#share-1" });
  assert.equal(deleted.ConditionExpression, "attribute_exists(libraryKey)");
});
