import assert from "node:assert/strict";
import { test } from "node:test";
import { playlistAccess } from "../src/services/playlist-sharing.js";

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
