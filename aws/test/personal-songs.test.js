import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../src/handler.js";

const song = { id: "song-1", title: "Edited title", artist: "Artist", raw_content: "C\nLyrics" };
function request(method, path, body, claims = { sub: "jwt-user" }) {
  return {
    routeKey: `${method} ${path.includes("corrections") ? "/songs/{songId}/corrections" : "/songs/{songId}/personal"}`,
    rawPath: path,
    pathParameters: { songId: "song-1" },
    body: body == null ? undefined : JSON.stringify(body),
    requestContext: { http: { method }, authorizer: { jwt: { claims } } },
  };
}

test("personal versions are read and written using the authenticated user's partition", async () => {
  const commands = [];
  const repository = { tables: { library: "Library" }, documentClient: { async send(command) { commands.push(command); return { Item: { song } }; } } };
  const handler = createHandler(repository);

  const saved = await handler(request("PUT", "/songs/song-1/personal", { song, user_id: "attacker" }));
  const loaded = await handler(request("GET", "/songs/song-1/personal"));
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(JSON.parse(saved.body).song, song);
  assert.deepEqual(JSON.parse(loaded.body).song, song);
  assert.equal(commands[0].input.Item.userId, "jwt-user");
  assert.equal(commands[0].input.Item.libraryKey, "PERSONAL#song-1");
  assert.equal(commands[1].input.Key.userId, "jwt-user");
});

test("correction proposals enter the pending queue under the JWT subject", async () => {
  let submitted;
  const repository = { tables: { corrections: "Corrections" }, documentClient: { async send(command) { submitted = command.input.Item; return {}; } } };
  const result = await createHandler(repository)(request("POST", "/songs/song-1/corrections", { song, user_id: "attacker" }));
  const body = JSON.parse(result.body);
  assert.equal(result.statusCode, 201);
  assert.equal(submitted.submittedBy, "jwt-user");
  assert.equal(submitted.status, "PENDING");
  assert.equal(submitted.song.id, "song-1");
  assert.equal(body.correction_id, submitted.correctionId);
});

test("personal song writes reject mismatched song ids", async () => {
  const repository = { tables: { library: "Library" }, documentClient: { async send() { throw new Error("should not write"); } } };
  const result = await createHandler(repository)(request("PUT", "/songs/song-1/personal", { song: { ...song, id: "another-song" } }));
  assert.equal(result.statusCode, 400);
});

test("personal song endpoints require validated identity claims", async () => {
  const handler = createHandler({ tables: { library: "Library" }, documentClient: { async send() { throw new Error("should not read"); } } });
  const result = await handler(request("GET", "/songs/song-1/personal", undefined, {}));
  assert.equal(result.statusCode, 401);
});
