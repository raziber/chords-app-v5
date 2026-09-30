import assert from "node:assert/strict";
import { test } from "node:test";
import { getSharedPlaylist, playlistAccess } from "../src/services/playlist-sharing.js";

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
