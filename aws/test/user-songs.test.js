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

  const badCapo = await handler(request("POST", "/songs", { song: { ...validPayload, capo: 25 } }));
  assert.equal(badCapo.statusCode, 400);

  const unauthenticated = await handler(request("POST", "/songs", { song: validPayload }, {}));
  assert.equal(unauthenticated.statusCode, 401);
});

test("POST /songs accepts capo values up to 24 and preserves pre-section info blocks", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { return {}; } },
  };
  const handler = createHandler(repository);

  const highCapo = await handler(request("POST", "/songs", {
    song: {
      ...validPayload,
      capo: 14,
      sections: [
        { name: "", kind: "info", lines: [{ type: "lyrics", text: "Capo 14, acoustic" }] },
        ...validPayload.sections,
      ],
    },
  }));
  assert.equal(highCapo.statusCode, 201);
  const { song } = JSON.parse(highCapo.body);
  assert.equal(song.capo, 14);
  assert.deepEqual(song.sections[0], {
    name: "",
    kind: "info",
    lines: [{ type: "lyrics", text: "Capo 14, acoustic" }],
  });
  assert.equal(song.sections[1].name, "Verse");

  const maxCapo = await handler(request("POST", "/songs", {
    song: { ...validPayload, capo: 24 },
  }));
  assert.equal(maxCapo.statusCode, 201);
  assert.equal(JSON.parse(maxCapo.body).song.capo, 24);
});

test("POST /songs preserves section direction markers and legacy ltr flags", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { return {}; } },
  };
  const handler = createHandler(repository);

  const created = await handler(request("POST", "/songs", {
    song: {
      ...validPayload,
      sections: [
        { name: "Intro", direction: "ltr", lines: [{ type: "chords", chords: [{ chord: "Am", position: 0 }] }] },
        { name: "Bridge", direction: "rtl", lines: [{ type: "lyrics", text: "Lines" }] },
        { name: "Outro", ltr: true, lines: [{ type: "chords", chords: [{ chord: "G", position: 0 }] }] },
      ],
    },
  }));
  assert.equal(created.statusCode, 201);
  const { song } = JSON.parse(created.body);
  assert.equal(song.sections[0].direction, "ltr");
  assert.equal(song.sections[0].ltr, true);
  assert.equal(song.sections[1].direction, "rtl");
  assert.equal(song.sections[1].ltr, undefined);
  assert.equal(song.sections[2].direction, "ltr");
  assert.equal(song.sections[2].ltr, true);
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

test("POST /songs accepts status draft with partial content and validates status values", async () => {
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send(command) { commands.push(command); return {}; } },
  };
  const handler = createHandler(repository);

  const created = await handler(request("POST", "/songs", {
    song: {
      title: "Midnight Riff",
      artist: "",
      tuning: "Open D",
      status: "draft",
      raw_content: "[Intro]\nd |---0---|",
      sections: [],
    },
  }));
  assert.equal(created.statusCode, 201);
  const { song } = JSON.parse(created.body);
  assert.equal(song.status, "draft");
  assert.equal(song.title, "Midnight Riff");
  assert.equal(song.artist, "");
  assert.equal(song.tuning, "Open D");
  assert.equal(song.raw_content, "[Intro]\nd |---0---|");
  assert.equal(commands[0].input.Item.status, "draft");

  const emptyDraft = await handler(request("POST", "/songs", {
    song: { title: "   ", artist: "", status: "draft", raw_content: "   ", sections: [] },
  }));
  assert.equal(emptyDraft.statusCode, 400);

  const invalidStatus = await handler(request("POST", "/songs", {
    song: { ...validPayload, status: "archived" },
  }));
  assert.equal(invalidStatus.statusCode, 400);
});

test("PUT /songs/{songId} updates an owned draft and promotes it to published", async () => {
  const existingItem = {
    userId: "jwt-user",
    libraryKey: "USER_SONG#user-draft-1",
    entityType: "USER_SONG",
    songId: "user-draft-1",
    status: "draft",
    created_at: "2026-12-20T09:00:00.000Z",
    updated_at: "2026-12-20T09:00:00.000Z",
    song: {
      id: "user-draft-1",
      title: "Rough Idea",
      artist: "",
      status: "draft",
      user_owned: true,
      sections: [],
      created_at: "2026-12-20T09:00:00.000Z",
    },
  };
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: {
      async send(command) {
        commands.push(command);
        if (command.constructor.name === "GetCommand") {
          return command.input.Key.userId === "jwt-user" && command.input.Key.libraryKey === "USER_SONG#user-draft-1"
            ? { Item: existingItem }
            : {};
        }
        return {};
      },
    },
  };
  const handler = createHandler(repository);

  const resaved = await handler(request(
    "PUT",
    "/songs/user-draft-1",
    { song: { title: "Updated Draft", artist: "", status: "draft", raw_content: "Am\nSketch", sections: [] } },
    { sub: "jwt-user" },
    { songId: "user-draft-1" },
  ));
  assert.equal(resaved.statusCode, 200);
  const resavedSong = JSON.parse(resaved.body).song;
  assert.equal(resavedSong.id, "user-draft-1");
  assert.equal(resavedSong.status, "draft");
  assert.equal(resavedSong.created_at, "2026-12-20T09:00:00.000Z");
  assert.equal(commands[1].input.ConditionExpression, "attribute_exists(libraryKey)");

  const promoted = await handler(request(
    "PUT",
    "/songs/user-draft-1",
    { song: { ...validPayload, status: "published" } },
    { sub: "jwt-user" },
    { songId: "user-draft-1" },
  ));
  assert.equal(promoted.statusCode, 200);
  const promotedSong = JSON.parse(promoted.body).song;
  assert.equal(promotedSong.id, "user-draft-1");
  assert.equal(promotedSong.status, "published");
  assert.equal(promotedSong.created_at, "2026-12-20T09:00:00.000Z");

  // Publishing a draft without content is still rejected.
  const invalidPublish = await handler(request(
    "PUT",
    "/songs/user-draft-1",
    { song: { title: "Empty Publish", status: "published", sections: [] } },
    { sub: "jwt-user" },
    { songId: "user-draft-1" },
  ));
  assert.equal(invalidPublish.statusCode, 400);
});

test("PUT /songs/{songId} enforces authentication and partition ownership", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: {
      async send(command) {
        if (command.constructor.name === "GetCommand") {
          if (command.input.Key.userId === "owner-user" && command.input.Key.libraryKey === "USER_SONG#user-owned-1") {
            return { Item: { userId: "owner-user", entityType: "USER_SONG", songId: "user-owned-1", song: { id: "user-owned-1" } } };
          }
          return {};
        }
        throw new Error("should not write");
      },
    },
  };
  const handler = createHandler(repository);

  const otherUser = await handler(request(
    "PUT",
    "/songs/user-owned-1",
    { song: { ...validPayload, status: "draft" }, user_id: "owner-user" },
    { sub: "other-user" },
    { songId: "user-owned-1" },
  ));
  assert.equal(otherUser.statusCode, 404);

  const unauthenticated = await handler(request(
    "PUT",
    "/songs/user-owned-1",
    { song: { ...validPayload, status: "draft" } },
    {},
    { songId: "user-owned-1" },
  ));
  assert.equal(unauthenticated.statusCode, 401);
});

test("getLibrary flags draft and published user songs separately with fallback title", async () => {
  const repository = {
    tables: { library: "Library", songs: "Songs" },
    documentClient: {
      async send(command) {
        if (command.constructor.name === "QueryCommand") {
          return {
            Items: [
              {
                entityType: "USER_SONG",
                songId: "user-pub",
                status: "published",
                created_at: "2026-12-20T10:00:00.000Z",
                updated_at: "2026-12-20T10:00:00.000Z",
                song: { ...validPayload, id: "user-pub", user_owned: true, status: "published" },
              },
              {
                entityType: "USER_SONG",
                songId: "user-draft",
                status: "draft",
                created_at: "2026-12-21T08:00:00.000Z",
                updated_at: "2026-12-21T11:00:00.000Z",
                song: { id: "user-draft", title: "", artist: "", user_owned: true, status: "draft", sections: [] },
              },
            ],
          };
        }
        return { Responses: { Songs: [] } };
      },
    },
  };

  const library = await getLibrary(repository, "jwt-user");
  assert.equal(library.songs.length, 2);
  assert.equal(library.songs[0].id, "user-draft");
  assert.equal(library.songs[0].status, "draft");
  assert.equal(library.songs[0].title, "Untitled draft");
  assert.equal(library.songs[0].artist, "Original");
  assert.equal(library.songs[1].id, "user-pub");
  assert.equal(library.songs[1].status, "published");
});

test("DELETE /songs/{songId} deletes an owned song, cleans playlist memberships and order, and removes personal overlay", async () => {
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: {
      async send(command) {
        commands.push(command);
        if (command.constructor.name === "GetCommand") {
          return {
            Item: {
              userId: "jwt-user",
              libraryKey: "USER_SONG#user-song-1",
              entityType: "USER_SONG",
              songId: "user-song-1",
              status: "published",
              song: { id: "user-song-1", title: "Campfire", user_owned: true, status: "published" },
            },
          };
        }
        if (command.constructor.name === "QueryCommand") {
          return {
            Items: [
              { userId: "jwt-user", libraryKey: "USER_SONG#user-song-1", entityType: "USER_SONG", songId: "user-song-1" },
              { userId: "jwt-user", libraryKey: "PLAYLIST#liked", entityType: "PLAYLIST", playlistId: "liked", revision: 2, song_order: ["user-song-1", "other-song"] },
              { userId: "jwt-user", libraryKey: "PLAYLIST#set-1", entityType: "PLAYLIST", playlistId: "set-1", revision: 1, song_order: ["other-song"] },
              { userId: "jwt-user", libraryKey: "ITEM#liked#user-song-1", entityType: "ITEM", playlistId: "liked", songId: "user-song-1" },
              { userId: "jwt-user", libraryKey: "PERSONAL#user-song-1", entityType: "PERSONAL_SONG" },
            ],
          };
        }
        return {};
      },
    },
  };

  const result = await createHandler(repository)(request(
    "DELETE",
    "/songs/user-song-1",
    undefined,
    { sub: "jwt-user" },
    { songId: "user-song-1" },
  ));

  assert.equal(result.statusCode, 204);
  const batch = commands.find((cmd) => cmd.constructor.name === "BatchWriteCommand");
  assert.ok(batch);
  assert.deepEqual(
    batch.input.RequestItems.Library.map((entry) => entry.DeleteRequest.Key),
    [
      { userId: "jwt-user", libraryKey: "ITEM#liked#user-song-1" },
      { userId: "jwt-user", libraryKey: "PERSONAL#user-song-1" },
    ],
  );
  const updates = commands.filter((cmd) => cmd.constructor.name === "UpdateCommand");
  assert.equal(updates.length, 1);
  assert.equal(updates[0].input.Key.libraryKey, "PLAYLIST#liked");
  assert.deepEqual(updates[0].input.ExpressionAttributeValues[":songOrder"], ["other-song"]);
  assert.equal(updates[0].input.ExpressionAttributeValues[":nextRevision"], 3);

  const deleted = commands.find((cmd) => cmd.constructor.name === "DeleteCommand");
  assert.ok(deleted);
  assert.deepEqual(deleted.input.Key, { userId: "jwt-user", libraryKey: "USER_SONG#user-song-1" });
  assert.equal(deleted.input.ConditionExpression, "attribute_exists(libraryKey)");
});

test("DELETE /songs/{songId} deletes an owned draft without unnecessary batch writes", async () => {
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: {
      async send(command) {
        commands.push(command);
        if (command.constructor.name === "GetCommand") {
          return {
            Item: {
              userId: "jwt-user",
              libraryKey: "USER_SONG#user-draft-1",
              entityType: "USER_SONG",
              songId: "user-draft-1",
              status: "draft",
            },
          };
        }
        if (command.constructor.name === "QueryCommand") {
          return { Items: [{ userId: "jwt-user", libraryKey: "USER_SONG#user-draft-1", entityType: "USER_SONG", songId: "user-draft-1" }] };
        }
        return {};
      },
    },
  };

  const result = await createHandler(repository)(request(
    "DELETE",
    "/songs/user-draft-1",
    undefined,
    { sub: "jwt-user" },
    { songId: "user-draft-1" },
  ));
  assert.equal(result.statusCode, 204);
  assert.equal(commands.some((cmd) => cmd.constructor.name === "BatchWriteCommand"), false);
  assert.equal(commands.some((cmd) => cmd.constructor.name === "UpdateCommand"), false);
  assert.equal(commands.filter((cmd) => cmd.constructor.name === "DeleteCommand").length, 1);
});

test("DELETE /songs/{songId} enforces authentication, partition ownership, and rejects missing songs", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: {
      async send(command) {
        if (command.constructor.name === "GetCommand") {
          if (command.input.Key.userId === "owner-user" && command.input.Key.libraryKey === "USER_SONG#user-owned-1") {
            return { Item: { userId: "owner-user", entityType: "USER_SONG", songId: "user-owned-1" } };
          }
          return {};
        }
        throw new Error("should not mutate");
      },
    },
  };
  const handler = createHandler(repository);

  const otherUser = await handler(request(
    "DELETE",
    "/songs/user-owned-1",
    undefined,
    { sub: "other-user" },
    { songId: "user-owned-1" },
  ));
  assert.equal(otherUser.statusCode, 404);

  const unauthenticated = await handler(request(
    "DELETE",
    "/songs/user-owned-1",
    undefined,
    {},
    { songId: "user-owned-1" },
  ));
  assert.equal(unauthenticated.statusCode, 401);
});

test("POST /songs stores uploaded cover data URL and strumming patterns, rejecting invalid ones", async () => {
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send() { return {}; } },
  };
  const handler = createHandler(repository);
  const cover = `data:image/jpeg;base64,${"A".repeat(400)}`;
  const ok = await handler(request("POST", "/songs", {
    song: {
      ...validPayload,
      album_cover_url: cover,
      strummings: [{ part: "Chorus", denominator: 8, bpm: 96, is_triplet: false, measures: [3, 202, 1, 103, 1, 101, 2, 202] }],
    },
  }));
  assert.equal(ok.statusCode, 201);
  const { song } = JSON.parse(ok.body);
  assert.equal(song.album_cover_url, cover);
  assert.deepEqual(song.strummings[0].measures, [3, 202, 1, 103, 1, 101, 2, 202]);

  const inherited = await handler(request("POST", "/songs", {
    song: {
      ...validPayload,
      bpm: 90,
      strummings: [{ part: "", denominator: 8, is_triplet: false, measures: [1, 202, 101, 202, 1, 202, 101, 202] }],
    },
  }));
  assert.equal(inherited.statusCode, 201);
  const inheritedSong = JSON.parse(inherited.body).song;
  assert.equal(inheritedSong.strummings[0].part, "");
  assert.equal("bpm" in inheritedSong.strummings[0], false);

  const badCover = await handler(request("POST", "/songs", {
    song: { ...validPayload, album_cover_url: "https://example.com/x.jpg" },
  }));
  assert.equal(badCover.statusCode, 400);

  const badCode = await handler(request("POST", "/songs", {
    song: { ...validPayload, strummings: [{ part: "Chorus", denominator: 8, bpm: 96, measures: [999] }] },
  }));
  assert.equal(badCode.statusCode, 400);
});
