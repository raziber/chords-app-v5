import assert from "node:assert/strict";
import test from "node:test";
import { putPlaylistCover, removePlaylistCover } from "../src/services/playlist-covers.js";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");

function repository(playlist = { kind: "user", playlistId: "mine", userId: "owner", name: "Mine" }) {
  const commands = [];
  return { tables: { library: "Library" }, contentBucket: "private", commands, s3: { send: async command => { commands.push(command); return {}; } }, documentClient: { send: async command => { commands.push(command); return command.constructor.name === "GetCommand" ? { Item: playlist } : { Attributes: { ...playlist, coverContentType: "image/png" } }; } } };
}

test("cover upload validates the declared image format before writing private S3 data", async () => {
  const repo = repository();
  await putPlaylistCover(repo, "owner", "mine", { content_type: "image/png", data: png });
  const put = repo.commands.find(command => command.constructor.name === "PutObjectCommand");
  assert.equal(put.input.Bucket, "private");
  assert.match(put.input.Key, /^playlist-covers\/owner\/mine\//);
  assert.equal(put.input.ContentType, "image/png");
  await assert.rejects(putPlaylistCover(repository(), "owner", "mine", { content_type: "image/jpeg", data: png }), error => error.statusCode === 400);
});

test("only a user playlist owner may change or remove a cover", async () => {
  await assert.rejects(putPlaylistCover(repository({ kind: "liked" }), "owner", "liked", { content_type: "image/png", data: png }), error => error.statusCode === 400);
  const repo = repository({ kind: "user", playlistId: "mine", userId: "owner", coverKey: "playlist-covers/owner/mine/old.png" });
  await removePlaylistCover(repo, "owner", "mine");
  assert.equal(repo.commands.some(command => command.constructor.name === "DeleteObjectCommand"), true);
});
