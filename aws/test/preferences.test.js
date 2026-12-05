import test from "node:test";
import assert from "node:assert/strict";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { getPreferences, putPreferences } from "../src/services/preferences.js";

const repositoryWith = (send) => ({ tables: { library: "Library" }, documentClient: { send } });

test("preferences are read only from the authenticated user's partition", async () => {
  let command;
  const result = await getPreferences(repositoryWith(async value => { command = value; return { Item: { preferences: { fonts: { hebrew: "open-sans", latin: "inter" }, display: { lyrics: 18, chords: 19 } } } }; }), "user-1");
  assert.ok(command instanceof GetCommand);
  assert.deepEqual(command.input.Key, { userId: "user-1", libraryKey: "PREFERENCES" });
  assert.deepEqual(result.preferences.display, { lyrics: 18, chords: 19 });
});

test("preferences write only allow listed font choices and reader sizes", async () => {
  let command;
  const preferences = { fonts: { hebrew: "cousine", latin: "inter" }, display: { lyrics: 17, chords: 22 } };
  const result = await putPreferences(repositoryWith(async value => { command = value; return {}; }), "user-2", preferences);
  assert.ok(command instanceof PutCommand);
  assert.equal(command.input.Item.userId, "user-2");
  assert.deepEqual(result.preferences, preferences);
  const assistant = { ...preferences, fonts: { ...preferences.fonts, hebrew: "assistant" } };
  assert.deepEqual((await putPreferences(repositoryWith(async () => ({})), "user-2", assistant)).preferences, assistant);
  await assert.rejects(putPreferences(repositoryWith(async () => ({})), "user-2", { ...preferences, fonts: { ...preferences.fonts, hebrew: "unknown" } }), { statusCode: 400 });
  await assert.rejects(putPreferences(repositoryWith(async () => ({})), "user-2", { ...preferences, display: { ...preferences.display, lyrics: 25 } }), { statusCode: 400 });
});

test("preferences validate and persist the recommendation discovery balance", async () => {
  let command;
  const preferences = { fonts: { hebrew: "cousine", latin: "inter" }, display: { lyrics: 17, chords: 22 }, recommendations: { discovery: 70 } };
  const result = await putPreferences(repositoryWith(async value => { command = value; return {}; }), "user-2", preferences);
  assert.deepEqual(result.preferences, preferences);
  assert.deepEqual(command.input.Item.preferences.recommendations, { discovery: 70 });
  await assert.rejects(putPreferences(repositoryWith(async () => ({})), "user-2", { ...preferences, recommendations: { discovery: 101 } }), { statusCode: 400 });
});
