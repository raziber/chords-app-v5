import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../src/handler.js";
import { searchSongs } from "../src/services/search.js";

function request(body) {
  return {
    rawPath: "/songs/ingest",
    body: JSON.stringify(body),
    requestContext: {
      http: { method: "POST" },
      authorizer: { jwt: { claims: { sub: "google-user" } } },
    },
  };
}

test("direct migration invocation returns a canonical cached song", async () => {
  const repository = {
    async getBySourceUrl() {
      return { metadata: { songId: "dynamo-id", ug_tab_id: "7", content_version: 2, ingestion_complete: true }, content: { id: "7", title: "Cached" } };
    },
  };
  const result = await createHandler(repository)({ operation: "ingest-song", tab_url: "https://tabs.ultimate-guitar.com/tab/a/cached-7" });
  assert.equal(result.song.id, "dynamo-id");
  assert.equal(result.song.ug_tab_id, "7");
});

test("HTTP cache miss is a machine-readable 409", async () => {
  const repository = { async getBySourceUrl() { return null; } };
  const result = await createHandler(repository)(request({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/missing-8" }));
  assert.equal(result.statusCode, 409);
  assert.equal(JSON.parse(result.body).code, "CACHE_MISS");
});

test("catalog search aliases DynamoDB's reserved bucket key", async () => {
  const commands = [];
  const repository = {
    tables: { search: "SongSearch", songs: "Songs" },
    documentClient: { async send(value) { commands.push(value); return { Items: [], Responses: {} }; } },
  };

  await searchSongs(repository, { query: "Elton John" });

  assert.equal(commands[0].input.KeyConditionExpression, "#bucket = :bucket AND begins_with(searchKey, :prefix)");
  assert.deepEqual(commands[0].input.ExpressionAttributeNames, { "#bucket": "bucket" });
});
