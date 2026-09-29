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

test("a pre-commit replacement conflict deletes only its uncommitted object", async () => {
  const repo = repository();
  let current = { coverKey: "old", coverRevision: "v1" };
  repo.documentClient.send = async command => {
    repo.commands.push(command);
    if (command.constructor.name === "GetCommand") return { Item: { kind: "user", playlistId: "mine", userId: "owner", ...current } };
    const error = new Error("changed"); error.name = "ConditionalCheckFailedException"; throw error;
  };
  await assert.rejects(putPlaylistCover(repo, "owner", "mine", { content_type: "image/png", data: png }), error => error.name === "ConditionalCheckFailedException");
  const uploaded = repo.commands.find(command => command.constructor.name === "PutObjectCommand").input.Key;
  assert.deepEqual(repo.commands.filter(command => command.constructor.name === "DeleteObjectCommand").map(command => command.input.Key), [uploaded]);
  assert.deepEqual(current, { coverKey: "old", coverRevision: "v1" });
});

test("a post-commit old-cover cleanup failure retains the new current object and retry marker", async () => {
  const repo = repository();
  let current = { kind: "user", playlistId: "mine", userId: "owner", name: "Mine", coverKey: "old", coverRevision: "v1" };
  repo.documentClient.send = async command => {
    repo.commands.push(command);
    if (command.constructor.name === "GetCommand") return { Item: { ...current } };
    const values = command.input.ExpressionAttributeValues;
    current = { ...current, coverKey: values[":key"], coverContentType: values[":type"], coverRevision: values[":revision"], coverCleanupKey: values[":cleanup"] };
    return { Attributes: { ...current } };
  };
  repo.s3.send = async command => {
    repo.commands.push(command);
    if (command.constructor.name === "DeleteObjectCommand" && command.input.Key === "old") throw new Error("S3 unavailable");
    return {};
  };

  await assert.rejects(putPlaylistCover(repo, "owner", "mine", { content_type: "image/png", data: png }), /Could not delete replaced cover/);

  const uploaded = repo.commands.find(command => command.constructor.name === "PutObjectCommand").input.Key;
  assert.equal(current.coverKey, uploaded);
  assert.equal(current.coverCleanupKey, "old");
  assert.deepEqual(repo.commands.filter(command => command.constructor.name === "DeleteObjectCommand").map(command => command.input.Key), ["old"]);
});

test("a post-commit cleanup-marker failure never deletes the new current object", async () => {
  const repo = repository({ kind: "user", playlistId: "mine", userId: "owner", name: "Mine", coverKey: "old", coverRevision: "v1" });
  let committedKey;
  let updates = 0;
  repo.documentClient.send = async command => {
    repo.commands.push(command);
    if (command.constructor.name === "GetCommand") return { Item: { kind: "user", playlistId: "mine", userId: "owner", name: "Mine", coverKey: "old", coverRevision: "v1" } };
    updates += 1;
    if (updates === 1) {
      committedKey = command.input.ExpressionAttributeValues[":key"];
      return { Attributes: { kind: "user", playlistId: "mine", userId: "owner", name: "Mine", coverKey: committedKey, coverRevision: command.input.ExpressionAttributeValues[":revision"], coverCleanupKey: "old" } };
    }
    throw new Error("DynamoDB unavailable");
  };

  await assert.rejects(putPlaylistCover(repo, "owner", "mine", { content_type: "image/png", data: png }), /DynamoDB unavailable/);

  assert.deepEqual(repo.commands.filter(command => command.constructor.name === "DeleteObjectCommand").map(command => command.input.Key), ["old"]);
  assert.notEqual(committedKey, "old");
});

test("cover lookup uses the requested owner key and does not permit another user", async () => {
  const repo = repository();
  repo.documentClient.send = async command => { repo.commands.push(command); assert.equal(command.input.Key.userId, "other-user"); return {}; };
  await assert.rejects(putPlaylistCover(repo, "other-user", "mine", { content_type: "image/png", data: png }), error => error.statusCode === 404);
});
