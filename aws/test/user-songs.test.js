import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../src/handler.js";
import { getLibrary, putPlaylistItem } from "../src/services/library.js";

const validPayload = {
  title: "Campfire Sketch",
  artist: "Me",
  tonality: "Am",
  capo: 2,
  bpm: 96,
  tuning: "Standard",
  source_font: "roboto-mono",
  sections: [
    {
      name: "Verse",
      lines: [
        { type: "chords", chords: [{ chord: "Am", position: 0 }, { chord: "G", position: 10 }] },
        { type: "lyrics", text: "Under the open sky" },
      ],
    },
  ],
};

function request(method, path, body, claims = { sub: "jwt-user" }, pathParameters = undefined) {
  return {
    routeKey: pathParameters?.songId ? `${method} /songs/{songId}` : `${method} ${path}`,
    rawPath: path,
    ...(pathParameters ? { pathParameters } : {}),
    body: body == null ? undefined : JSON.stringify(body),
    requestContext: { http: { method }, authorizer: { jwt: { claims } } },
  };
}

test("POST /songs creates a user-owned song scoped to the validated JWT subject", async () => {
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send(command) { commands.push(command); return {}; } },
  };
  const handler = createHandler(repository);

  const result = await handler(request("POST", "/songs", {
    song: { ...validPayload, id: "attacker-id" },
    user_id: "attacker",
  }));

  assert.equal(result.statusCode, 201);
  const { song } = JSON.parse(result.body);
  assert.match(song.id, /^user-/);
  assert.equal(song.title, "Campfire Sketch");
  assert.equal(song.artist, "Me");
  assert.equal(song.tonality, "Am");
  assert.equal(song.capo, 2);
  assert.equal(song.bpm, 96);
  assert.equal(song.user_owned, true);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].input.TableName, "Library");
  assert.equal(commands[0].input.Item.userId, "jwt-user");
  assert.equal(commands[0].input.Item.libraryKey, `USER_SONG#${song.id}`);
  assert.equal(commands[0].input.Item.entityType, "USER_SONG");
});

test("POST /songs validates required fields, ranges, and authentication", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { throw new Error("should not write"); } },
  };
  const handler = createHandler(repository);

  const missingTitle = await handler(request("POST", "/songs", { song: { ...validPayload, title: "   " } }));
  assert.equal(missingTitle.statusCode, 400);

  const emptySections = await handler(request("POST", "/songs", { song: { ...validPayload, sections: [{ name: "Verse", lines: [{ type: "empty" }] }] } }));
  assert.equal(emptySections.statusCode, 400);

  const badBpm = await handler(request("POST", "/songs", { song: { ...validPayload, bpm: 999 } }));
  assert.equal(badBpm.statusCode, 400);

  const badCapo = await handler(request("POST", "/songs", { song: { ...validPayload, capo: 15 } }));
  assert.equal(badCapo.statusCode, 400);

  const unauthenticated = await handler(request("POST", "/songs", { song: validPayload }, {}));
  assert.equal(unauthenticated.statusCode, 401);
});

test("POST /songs defaults blank artist to Original and infers Tab type", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { return {}; } },
  };
  const result = await createHandler(repository)(request("POST", "/songs", {
    title: "Riff Idea",
    artist: "",
    sections: [{ name: "Intro", lines: [{ type: "tab", lines: ["e|---0---|", "B|---1---|", "G|---0---|", "D|---2---|"] }] }],
  }));
  assert.equal(result.statusCode, 201);
  const { song } = JSON.parse(result.body);
  assert.equal(song.artist, "Original");
  assert.equal(song.type, "Tab");
});

test("GET /songs/{songId} falls back to the authenticated user's created songs", async () => {
  const storedSong = { ...validPayload, id: "user-abc", user_owned: true };
  const commands = [];
  const repository = {
    tables: { library: "Library", songs: "Songs" },
    async getById() { return null; },
    documentClient: {
      async send(command) {
        commands.push(command);
        return { Item: { userId: "jwt-user", libraryKey: "USER_SONG#user-abc", song: storedSong } };
      },
    },
  };
  const result = await createHandler(repository)(request("GET", "/songs/user-abc", undefined, { sub: "jwt-user" }, { songId: "user-abc" }));
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body).song, storedSong);
  assert.equal(commands[0].input.Key.userId, "jwt-user");
  assert.equal(commands[0].input.Key.libraryKey, "USER_SONG#user-abc");
});

test("getLibrary includes user-owned songs and putPlaylistItem accepts them", async () => {
  const storedSong = { ...validPayload, id: "user-abc", user_owned: true, created_at: "2026-12-21T10:00:00.000Z" };
  const repository = {
    tables: { library: "Library", songs: "Songs" },
    documentClient: {
      async send(command) {
        if (command.constructor.name === "QueryCommand") {
          return {
            Items: [
              { entityType: "USER_SONG", songId: "user-abc", song: storedSong, created_at: storedSong.created_at },
              { entityType: "PLAYLIST", playlistId: "liked", userId: "jwt-user", name: "Liked Songs", kind: "liked" },
              { entityType: "ITEM", playlistId: "liked", songId: "user-abc", added_at: storedSong.created_at },
            ],
          };
        }
        if (command.constructor.name === "GetCommand" && command.input.TableName === "Songs") return {};
        if (command.constructor.name === "GetCommand" && command.input.Key?.libraryKey === "PLAYLIST#liked") {
          return { Item: { kind: "liked", revision: 0, song_order: [] } };
        }
        if (command.constructor.name === "GetCommand" && command.input.Key?.libraryKey === "USER_SONG#user-abc") {
          return { Item: { songId: "user-abc", song: storedSong } };
        }
        if (command.constructor.name === "TransactWriteCommand") return {};
        throw new Error(`Unexpected command ${command.constructor.name}`);
      },
    },
  };

  const library = await getLibrary(repository, "jwt-user");
  assert.equal(library.songs.length, 1);
  assert.equal(library.songs[0].id, "user-abc");
  assert.equal(library.songs[0].user_owned, true);
  assert.equal(library.songs[0].title, "Campfire Sketch");

  const added = await putPlaylistItem(repository, "jwt-user", "liked", "user-abc");
  assert.equal(added.song_id, "user-abc");
});
