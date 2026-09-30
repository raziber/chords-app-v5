import assert from "node:assert/strict";
import { test } from "node:test";
import { getSharedPlaylist, playlistAccess } from "../src/services/playlist-sharing.js";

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
  const repository = {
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

  const result = await getSharedPlaylist(repository, "visitor", "share-token");

  assert.equal(result.playlist.id, "rehearsal-set");
  assert.equal(result.playlist.can_edit, false);
  assert.deepEqual(result.items.map(({ playlist_id, song_id }) => ({ playlist_id, song_id })), [
    { playlist_id: "rehearsal-set", song_id: "song-1" },
  ]);
  assert.equal(commands.some(input => input.Key?.libraryKey === "PLAYLIST#another-playlist"), false);

  playlist.visibility = "private";
  await assert.rejects(getSharedPlaylist(repository, "visitor", "share-token"), error => error.statusCode === 404);
});

test("a share identifier cannot grant access to a different playlist", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { return { Item: { playlistId: "set", userId: "owner", kind: "user", shareId: "actual-token", visibility: "link", editPermission: "owner" } }; } },
  };

  await assert.rejects(playlistAccess(repository, "visitor", "owner", "set", "other-token"), error => error.statusCode === 404);
});
