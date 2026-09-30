import assert from "node:assert/strict";
import test from "node:test";
import { playlistAccess } from "../src/services/playlist-sharing.js";

function repository(playlist) {
  return {
    tables: { library: "Library" },
    documentClient: { async send(command) {
      assert.equal(command.input.Key.userId, "owner");
      assert.equal(command.input.Key.libraryKey, "PLAYLIST#set");
      return { Item: playlist };
    } },
  };
}

const playlist = (overrides = {}) => ({ kind: "user", playlistId: "set", userId: "owner", visibility: "private", editPermission: "owner", ...overrides });

test("playlist visibility and editing permission are independent", async () => {
  await assert.rejects(
    playlistAccess(repository(playlist({ visibility: "private", editPermission: "anyone" })), "guest", "owner", "set", "share-key", "view"),
    error => error.statusCode === 404,
  );

  const publicReadOnly = await playlistAccess(repository(playlist({ visibility: "public", editPermission: "owner" })), "guest", "owner", "set", undefined, "view");
  assert.equal(publicReadOnly.canEdit, false);
  await assert.rejects(
    playlistAccess(repository(playlist({ visibility: "public", editPermission: "owner" })), "guest", "owner", "set", undefined, "edit"),
    error => error.statusCode === 404,
  );

  const publicEditable = await playlistAccess(repository(playlist({ visibility: "public", editPermission: "anyone" })), "guest", "owner", "set", undefined, "edit");
  assert.equal(publicEditable.canEdit, true);
});

test("link and whitelist edit permissions require the matching access grant", async () => {
  await assert.rejects(
    playlistAccess(repository(playlist({ visibility: "link", editPermission: "link" })), "guest", "owner", "set", "wrong-key", "edit"),
    error => error.statusCode === 404,
  );
  const linkEditor = await playlistAccess(repository(playlist({ visibility: "link", shareId: "share-key", editPermission: "link" })), "guest", "owner", "set", "share-key", "edit");
  assert.equal(linkEditor.canEdit, true);

  const listedEditor = await playlistAccess(repository(playlist({ visibility: "private", editPermission: "whitelist", editorIds: ["guest"] })), "guest", "owner", "set", undefined, "edit");
  assert.equal(listedEditor.canEdit, true);
});

test("only the owner passes the owner-only management check", async () => {
  const owner = await playlistAccess(repository(playlist()), "owner", "owner", "set", undefined, "owner");
  assert.equal(owner.isOwner, true);
  await assert.rejects(
    playlistAccess(repository(playlist()), "guest", "owner", "set", "share-key", "owner"),
    error => error.statusCode === 404,
  );
});
