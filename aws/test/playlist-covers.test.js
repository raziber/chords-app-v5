import assert from "node:assert/strict";
import test from "node:test";
import { putPlaylistCover, removePlaylistCover } from "../src/services/playlist-covers.js";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]).toString("base64");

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
  await assert.rejects(putPlaylistCover(repository(), "owner", "mine", { content_type: "image/png", data: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64") }), error => error.statusCode === 400);
  await assert.rejects(putPlaylistCover(repository(), "owner", "mine", { content_type: "image/png", data: Buffer.alloc(2 * 1024 * 1024 + 1).toString("base64") }), error => error.statusCode === 400);
});

test("JPEG, PNG, and WebP require complete structural boundaries", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');
  const webp = Buffer.from([0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 0, 0, 0, 0]).toString('base64');
  await putPlaylistCover(repository(), 'owner', 'mine', { content_type: 'image/jpeg', data: jpeg });
  await putPlaylistCover(repository(), 'owner', 'mine', { content_type: 'image/webp', data: webp });
  await assert.rejects(putPlaylistCover(repository(), 'owner', 'mine', { content_type: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff]).toString('base64') }), error => error.statusCode === 400);
  await assert.rejects(putPlaylistCover(repository(), 'owner', 'mine', { content_type: 'image/webp', data: Buffer.from([0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]).toString('base64') }), error => error.statusCode === 400);
});

test("only a user playlist owner may change or remove a cover", async () => {
  await assert.rejects(putPlaylistCover(repository({ kind: "liked" }), "owner", "liked", { content_type: "image/png", data: png }), error => error.statusCode === 400);
  const repo = repository({ kind: "user", playlistId: "mine", userId: "owner", coverKey: "playlist-covers/owner/mine/old.png" });
  await removePlaylistCover(repo, "owner", "mine");
  assert.equal(repo.commands.some(command => command.constructor.name === "DeleteObjectCommand"), true);
});

test("a concurrent replacement deletes its new object and maps DynamoDB conditions to a conflict", async () => {
  const repo = repository();
  repo.documentClient.send = async command => {
    repo.commands.push(command);
    if (command.constructor.name === "GetCommand") return { Item: { kind: "user", playlistId: "mine", userId: "owner", coverKey: "old", coverRevision: "v1" } };
    const error = new Error("changed"); error.name = "ConditionalCheckFailedException"; throw error;
  };
  await assert.rejects(putPlaylistCover(repo, "owner", "mine", { content_type: "image/png", data: png }), error => error.name === "ConditionalCheckFailedException");
  assert.equal(repo.commands.filter(command => command.constructor.name === "DeleteObjectCommand").length, 1);
});

test("cover lookup uses the requested owner key and does not permit another user", async () => {
  const repo = repository();
  repo.documentClient.send = async command => { repo.commands.push(command); assert.equal(command.input.Key.userId, "other-user"); return {}; };
  await assert.rejects(putPlaylistCover(repo, "other-user", "mine", { content_type: "image/png", data: png }), error => error.statusCode === 404);
});
