import assert from "node:assert/strict";
import { test } from "node:test";
import { getLibrary } from "../src/services/library.js";
import { getSharedPlaylist, playlistAccess, removeSavedPlaylist, saveSharedPlaylist } from "../src/services/playlist-sharing.js";

function repository(playlist) {
  return {
    tables: { library: "Library" },
    documentClient: { send: async () => ({ Item: playlist }) },
  };
}

const base = {
  kind: "user",
  visibility: "private",
  editPermission: "whitelist",
  editorIds: ["editor"],
  shareId: "share-token",
};

test("private visibility blocks whitelisted editors from viewing without a public link", async () => {
  const repo = repository(base);

  await assert.rejects(playlistAccess(repo, "editor", "owner", "set", undefined), error => error.statusCode === 404);
  await assert.rejects(playlistAccess(repo, "editor", "owner", "set", "share-token", "edit"), error => error.statusCode === 404);
  await assert.doesNotReject(playlistAccess(repo, "owner", "owner", "set", undefined));
});

test("public visibility grants viewing without granting owner-only editing", async () => {
  const repo = repository({ ...base, visibility: "public", editPermission: "owner" });

  const access = await playlistAccess(repo, "reader", "owner", "set", undefined);
  assert.equal(access.canEdit, false);
  await assert.rejects(playlistAccess(repo, "reader", "owner", "set", undefined, "edit"), error => error.statusCode === 404);
});

test("link visibility requires its matching share token and keeps view and edit rights separate", async () => {
  const repo = repository({ ...base, visibility: "link", editPermission: "owner" });

  await assert.rejects(playlistAccess(repo, "reader", "owner", "set", undefined), error => error.statusCode === 404);
  const access = await playlistAccess(repo, "reader", "owner", "set", "share-token");
  assert.equal(access.canEdit, false);
  await assert.rejects(playlistAccess(repo, "reader", "owner", "set", "other-token"), error => error.statusCode === 404);
});

test("a shared URL resolves to its exact playlist and current permissions control access", async () => {
  const playlist = {
    playlistId: "rehearsal-set",
    userId: "owner",
    name: "Rehearsal set",
    kind: "user",
    shareId: "share-token",
    visibility: "link",
    editPermission: "owner",
    song_order: ["song-1"],
  };
  const commands = [];
  const repo = {
    tables: { library: "Library", shares: "Shares", songs: "Songs" },
    documentClient: { async send(command) {
      commands.push(command.input);
      if (command.input.TableName === "Shares") return { Item: { ownerId: "owner", playlistId: "rehearsal-set" } };
      if (command.input.Key?.libraryKey === "PLAYLIST#rehearsal-set") return { Item: playlist };
      if (command.input.KeyConditionExpression) return { Items: [{ songId: "song-1", added_at: "2026-01-01" }] };
      if (command.input.RequestItems) return { Responses: { Songs: [{ songId: "song-1", title: "Practice song", artist: "Band" }] } };
      throw new Error("Unexpected database command");
    } },
  };

  const result = await getSharedPlaylist(repo, "visitor", "share-token");

  assert.equal(result.playlist.id, "rehearsal-set");
  assert.equal(result.playlist.can_edit, false);
  assert.deepEqual(result.items.map(({ playlist_id, song_id }) => ({ playlist_id, song_id })), [
    { playlist_id: "rehearsal-set", song_id: "song-1" },
  ]);
  assert.equal(commands.some(input => input.Key?.libraryKey === "PLAYLIST#another-playlist"), false);

  playlist.visibility = "private";
  await assert.rejects(getSharedPlaylist(repo, "visitor", "share-token"), error => error.statusCode === 404);
});

test("a share identifier cannot grant access to a different playlist", async () => {
  const repo = {
    tables: { library: "Library" },
    documentClient: { async send() { return { Item: { playlistId: "set", userId: "owner", kind: "user", shareId: "actual-token", visibility: "link", editPermission: "owner" } }; } },
  };

  await assert.rejects(playlistAccess(repo, "visitor", "owner", "set", "other-token"), error => error.statusCode === 404);
});

test("playlist visibility and editing permission are independent", async () => {
  const repoFor = playlist => ({
    tables: { library: "Library" },
    documentClient: { async send(command) {
      assert.equal(command.input.Key.userId, "owner");
      assert.equal(command.input.Key.libraryKey, "PLAYLIST#set");
      return { Item: playlist };
    } },
  });
  const playlistWith = overrides => ({ kind: "user", playlistId: "set", userId: "owner", visibility: "private", editPermission: "owner", ...overrides });

  await assert.rejects(
    playlistAccess(repoFor(playlistWith({ visibility: "private", editPermission: "anyone" })), "guest", "owner", "set", "share-key", "view"),
    error => error.statusCode === 404,
  );

  const publicReadOnly = await playlistAccess(repoFor(playlistWith({ visibility: "public", editPermission: "owner" })), "guest", "owner", "set", undefined, "view");
  assert.equal(publicReadOnly.canEdit, false);
  await assert.rejects(
    playlistAccess(repoFor(playlistWith({ visibility: "public", editPermission: "owner" })), "guest", "owner", "set", undefined, "edit"),
    error => error.statusCode === 404,
  );

  const publicEditable = await playlistAccess(repoFor(playlistWith({ visibility: "public", editPermission: "anyone" })), "guest", "owner", "set", undefined, "edit");
  assert.equal(publicEditable.canEdit, true);

  await assert.rejects(
    playlistAccess(repoFor(playlistWith({ visibility: "link", editPermission: "link" })), "guest", "owner", "set", "wrong-key", "edit"),
    error => error.statusCode === 404,
  );
  const linkEditor = await playlistAccess(repoFor(playlistWith({ visibility: "link", shareId: "share-key", editPermission: "link" })), "guest", "owner", "set", "share-key", "edit");
  assert.equal(linkEditor.canEdit, true);

  const listedEditor = await playlistAccess(repoFor(playlistWith({ visibility: "private", editPermission: "whitelist", editorIds: ["guest"] })), "guest", "owner", "set", undefined, "edit");
  assert.equal(listedEditor.canEdit, true);

  const owner = await playlistAccess(repoFor(playlistWith({})), "owner", "owner", "set", undefined, "owner");
  assert.equal(owner.isOwner, true);
  await assert.rejects(
    playlistAccess(repoFor(playlistWith({})), "guest", "owner", "set", "share-key", "owner"),
    error => error.statusCode === 404,
  );
});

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
