import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../src/handler.js";
import { deterministicSongId } from "../src/domain/normalize.js";
import { CONTENT_VERSION } from "../src/domain/ug.js";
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
      return { metadata: { songId: "dynamo-id", ug_tab_id: "7", content_version: CONTENT_VERSION, ingestion_complete: true }, content: { id: "7", title: "Cached" } };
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

test("save shared playlist route uses the validated caller identity for its library reference", async () => {
  let savedReference;
  const repository = { tables: { library: "Library", shares: "Shares", songs: "Songs" }, documentClient: { async send(command) {
    if (command.constructor.name === "GetCommand" && command.input.TableName === "Shares") return { Item: { ownerId: "owner", playlistId: "set" } };
    if (command.constructor.name === "GetCommand" && command.input.TableName === "Library") return { Item: { userId: "owner", playlistId: "set", name: "Set", kind: "user", shareId: "share-1", visibility: "link", editPermission: "owner" } };
    if (command.constructor.name === "QueryCommand") return { Items: [] };
    if (command.constructor.name === "BatchGetCommand") return { Responses: { Songs: [] } };
    if (command.constructor.name === "PutCommand") { savedReference = command.input.Item; return {}; }
    throw new Error(`Unexpected ${command.constructor.name}`);
  } } };
  const result = await createHandler(repository)({
    routeKey: "POST /library/saved-playlists", rawPath: "/library/saved-playlists", body: JSON.stringify({ share_id: "share-1", user_id: "attacker" }),
    requestContext: { http: { method: "POST" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 201);
  assert.equal(savedReference.userId, "google-user");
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

test("saved artist routes use validated claims and reject unauthenticated requests", async () => {
  const commands = [];
  const handler = createHandler({ tables: { library: "Library" }, documentClient: { async send(command) { commands.push(command); return {}; } } });
  const put = await handler({ ...request({ name: "Artist" }), routeKey: "PUT /artists/{artistKey}/saved", rawPath: "/artists/artist/saved", pathParameters: { artistKey: "artist" }, body: JSON.stringify({ name: "Artist", user_id: "attacker" }) });
  assert.equal(put.statusCode, 200);
  assert.equal(commands[0].input.Item.userId, "google-user");
  const remove = await handler({ ...request({}), routeKey: "DELETE /artists/{artistKey}/saved", rawPath: "/artists/artist/saved", pathParameters: { artistKey: "artist" } });
  assert.equal(remove.statusCode, 204);
  const unauthenticated = await handler({ ...request({ name: "Artist" }), requestContext: { http: { method: "PUT" } }, routeKey: "PUT /artists/{artistKey}/saved", pathParameters: { artistKey: "artist" } });
  assert.equal(unauthenticated.statusCode, 401);
});

test("artist endpoint merges catalog and provider pages with a unified continuation cursor", async () => {
  const ugArtistUrl = "https://www.ultimate-guitar.com/artist/artist_42";
  const tab4uArtistUrl = "https://www.tab4u.com/tabs/artists/12_artist.html";
  const profile = { artistKey: "artist", name: "Artist", aliases: ["Artist"], providerUrls: { ug: ugArtistUrl, tab4u: tab4uArtistUrl } };
  const ugData = { artist: { name: "Artist" }, current_page: 1, pagination: { pages: [{ page: 1 }, { page: 2 }] }, top_tabs: [{ id: 1, song_name: "UG Song", artist_name: "Artist", type: "Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/catalog-1" }] };
  const ugHtml = `<div class="js-store" data-content="${JSON.stringify({ store: { page: { data: ugData } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></div>`;
  const tab4uHtml = `<h1 id="artistNameInArt">Artist</h1><table><a class="searchLink" href="../songs/241_tab-song.html"><span class="songNameInArtList">Tab4U Song</span></a></table><div class="pagination"><a class="nextPre h" href="?s=40&amp;sort=views">Next</a></div>`;
  const repository = {
    tables: { songs: "Songs" },
    async getArtistProfile() { return profile; },
    async upsertArtistProfile(input) { return { ...profile, name: input.name }; },
    documentClient: { async send() { return { Items: [{ songId: "catalog-1", title: "Catalog Song", artist: "Artist", source_url: "https://tabs.ultimate-guitar.com/tab/a/catalog-1" }] }; } },
  };
  const handler = createHandler(repository, { fetchImpl: async (url) => ({
    ok: true, status: 200,
    headers: { get(name) { return name === "content-type" ? "text/html; charset=UTF-8" : null; } },
    async text() { return String(url).includes("ultimate-guitar.com") ? ugHtml : tab4uHtml; },
  }) });
  const result = await handler({
    routeKey: "GET /artists/{artistKey}/songs", rawPath: "/artists/artist-alias/songs", pathParameters: { artistKey: "artist-alias" },
    queryStringParameters: { artist_name: "Artist", limit: "20" },
    requestContext: { http: { method: "GET" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 200);
  const body = JSON.parse(result.body);
  assert.equal(body.artist.key, "artist");
  assert.deepEqual(body.results.map((song) => song.search_source), ["catalog", "tab4u"]);
  assert.deepEqual(body.results[0].source_attributions, ["catalog", "ultimate-guitar"]);
  assert.equal(body.sources.ug.next_page, 2);
  assert.equal(body.sources.tab4u.next_page, 40);
  assert.ok(body.next_token);
  assert.equal(body.partial, false);
});

test("artist endpoint rejects valid provider pages that identify a different artist", async () => {
  const ugArtistUrl = "https://www.ultimate-guitar.com/artist/artist_42";
  const tab4uArtistUrl = "https://www.tab4u.com/tabs/artists/12_artist.html";
  const profile = { artistKey: "artist", name: "Artist", aliases: ["Artist"], providerUrls: { ug: ugArtistUrl, tab4u: tab4uArtistUrl } };
  const ugData = { artist: { name: "Another Artist" }, current_page: 1, pagination: { pages: [{ page: 1 }] }, top_tabs: [{ id: 1, song_name: "Wrong Song", artist_name: "Another Artist", type: "Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/wrong-1" }] };
  const ugHtml = `<div class="js-store" data-content="${JSON.stringify({ store: { page: { data: ugData } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></div>`;
  const tab4uHtml = `<h1 id="artistNameInArt">Artist</h1><table><a class="searchLink" href="../songs/241_tab-song.html"><span class="songNameInArtList">Tab4U Song</span></a></table>`;
  const repository = {
    tables: { songs: "Songs" },
    async getArtistProfile() { return profile; },
    async upsertArtistProfile() { return profile; },
    documentClient: { async send() { return { Items: [] }; } },
  };
  const handler = createHandler(repository, { fetchImpl: async (url) => ({ ok: true, status: 200, headers: { get(name) { return name === "content-type" ? "text/html; charset=UTF-8" : null; } }, async text() { return String(url).includes("ultimate-guitar.com") ? ugHtml : tab4uHtml; } }) });
  const result = await handler({
    routeKey: "GET /artists/{artistKey}/songs", rawPath: "/artists/artist/songs", pathParameters: { artistKey: "artist" },
    queryStringParameters: { artist_name: "Artist" },
    requestContext: { http: { method: "GET" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  const body = JSON.parse(result.body);
  assert.deepEqual(body.results.map((song) => song.search_source), ["tab4u"]);
  assert.equal(body.sources.ug.status, "unavailable");
  assert.equal(body.sources.ug.error, "ARTIST_MISMATCH");
  assert.equal(body.partial, true);
});

test("artist endpoint keeps provider results when the catalog query fails", async () => {
  const artistUrl = "https://www.tab4u.com/tabs/artists/12_artist.html";
  const repository = {
    tables: { songs: "Songs" },
    async getArtistProfile() { return { artistKey: "artist", name: "Artist", aliases: ["Artist"], providerUrls: { tab4u: artistUrl } }; },
    async upsertArtistProfile(value) { return { artistKey: "artist", name: "Artist", aliases: ["Artist"], providerUrls: { tab4u: value.tab4uUrl } }; },
    documentClient: { async send() { throw new Error("DynamoDB unavailable"); } },
  };
  const html = `<h1 id="artistNameInArt">Artist</h1><table><a class="searchLink" href="../songs/241_tab-song.html"><span class="songNameInArtList">Tab4U Song</span></a></table>`;
  const handler = createHandler(repository, { fetchImpl: async () => ({ ok: true, status: 200, headers: { get(name) { return name === "content-type" ? "text/html; charset=UTF-8" : null; } }, async text() { return html; } }) });
  const result = await handler({
    routeKey: "GET /artists/{artistKey}/songs", rawPath: "/artists/artist/songs", pathParameters: { artistKey: "artist" },
    queryStringParameters: { artist_name: "Artist" },
    requestContext: { http: { method: "GET" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 200);
  const body = JSON.parse(result.body);
  assert.equal(body.results.length, 1);
  assert.equal(body.results[0].search_source, "tab4u");
  assert.equal(body.sources.catalog.status, "unavailable");
  assert.equal(body.sources.tab4u.status, "ok");
  assert.equal(body.partial, true);
});

test("UG flags route through the collector", async () => {
  const data = { results: [{ id: 9, song_name: "Collected", artist_name: "Artist", type: "Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/collected-9" }], pagination: { current: 1, total: 1 } };
  const store = JSON.stringify({ config: {}, store: { page: { data } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const repository = { async getBySourceUrl() { return null; }, async persist() {}, tables: { search: "SongSearch", songs: "Songs" }, documentClient: { async send() { return { Items: [], Responses: {} }; } } };
  const handler = createHandler(repository, { fetchImpl: async () => ({ ok: true, headers: { get() { return null; } }, async text() { return `<div class="js-store" data-content="${store}"></div>`; } }) });
  const result = await handler({ ...request({ query: "Collected", ug_only: true }), rawPath: "/songs/search" });
  assert.equal(JSON.parse(result.body).source, "ug");
});

test("UG live search persists exact-name artist URL discovery", async () => {
  const data = { results: [{ id: 9, song_name: "Collected", artist_name: "Artist", artist_url: "/artist/artist_9", type: "Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/collected-9" }] };
  const store = JSON.stringify({ store: { page: { data } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  let saved;
  const repository = { async upsertArtistProfile(value) { saved = value; }, tables: {}, documentClient: { async send() { return {}; } } };
  const handler = createHandler(repository, { fetchImpl: async () => ({ ok: true, headers: { get() { return null; } }, async text() { return `<div class="js-store" data-content="${store}"></div>`; } }) });
  const result = await handler({ ...request({ query: "Artist", ug_only: true }), rawPath: "/songs/search" });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(saved, { artistKey: "artist", name: "Artist", aliases: ["Artist"], ugUrl: "https://www.ultimate-guitar.com/artist/artist_9", tab4uUrl: undefined });
});

test("Tab4U experiment flags route through its server-side client", async () => {
  const html = `<a class="ruSongLink" href="tabs/songs/241_song.html"><div class="sNameI19">Song /</div><div class="aNameI19">Artist</div></a>`;
  const repository = { tables: {}, documentClient: { async send() { return {}; } } };
  const handler = createHandler(repository, { fetchImpl: async () => ({ ok: true, status: 200, headers: { get(name) { return name === "content-type" ? "text/html; charset=UTF-8" : null; } }, async text() { return html; } }) });
  const result = await handler({ ...request({ query: "Song", tab4u_only: true }), rawPath: "/songs/search" });
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).source, "tab4u");
  assert.equal(JSON.parse(result.body).results[0].title, "Song");
});

test("Tab4U collect mode returns a parsed reader song", async () => {
  const html = `<h1>אקורדים לשיר Song של <a class="artistTitle" href="../artists/12_artist.html">Artist</a></h1><div id="songContentTPL"><table><td class="chords"><span class="c_C">Am</span></td><td class="song">Line</td></table></div>`;
  let saved;
  let stored = { metadata: { songId: "existing-id", created_at: "original", votes: 7 }, content: null };
  let fetches = 0;
  const handler = createHandler({ async getBySourceUrl() { return stored; }, async persist(plan) { stored = { metadata: { ...plan.metadata, ingestion_complete: true }, content: plan.content }; }, async upsertArtistProfile(value) { saved = value; } }, { fetchImpl: async () => { fetches += 1; return ({ ok: true, status: 200, headers: { get(name) { return name === "content-type" ? "text/html; charset=UTF-8" : null; } }, async text() { return html; } }); } });
  const result = await handler(request({ song_url: "https://www.tab4u.com/tabs/songs/9_song.html", tab4u_collect: true }));
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).source, "tab4u");
  assert.equal(JSON.parse(result.body).song.id, "existing-id");
  assert.equal(stored.metadata.created_at, "original");
  assert.equal(stored.metadata.votes, 7);
  const again = await handler(request({ song_url: "https://www.tab4u.com/tabs/songs/9_song.html", tab4u_collect: true }));
  assert.equal(JSON.parse(again.body).song.id, "existing-id");
  assert.equal(fetches, 1);
  assert.equal(JSON.parse(result.body).song.sections[0].lines[0].chords[0].chord, "Am");
  assert.deepEqual(saved, { artistKey: "artist", name: "Artist", aliases: ["Artist"], ugUrl: undefined, tab4uUrl: "https://www.tab4u.com/tabs/artists/12_artist.html" });
});

test("playlist add registers deferred Tab4U metadata", async () => {
  const sourceUrl = "https://www.tab4u.com/tabs/songs/9_song.html";
  const songId = deterministicSongId(sourceUrl);
  let registered;
  const repository = {
    tables: { library: "Library", songs: "Songs" },
    async upsertStub(song) { registered = song; return { id: songId }; },
    documentClient: { async send(command) {
      if (command.input.TableName === "Songs") return { Item: { songId } };
      if (command.input.Key?.libraryKey === "PLAYLIST#liked") return { Item: { kind: "liked", revision: 0, song_order: [] } };
      return {};
    } },
  };
  const handler = createHandler(repository);
  const result = await handler({
    routeKey: "PUT /playlists/{playlistId}/songs/{songId}",
    rawPath: `/playlists/liked/songs/${songId}`,
    pathParameters: { playlistId: "liked", songId },
    body: JSON.stringify({ song: { title: "Song", artist: "Artist", source_url: sourceUrl } }),
    requestContext: { http: { method: "PUT" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 204);
  assert.deepEqual(registered, { title: "Song", artist: "Artist", source_url: sourceUrl });
});

test("playlist add registers a validated Ultimate Guitar provider stub", async () => {
  const sourceUrl = "https://tabs.ultimate-guitar.com/tab/artist/song-chords-42";
  const songId = deterministicSongId(sourceUrl);
  let registered;
  const repository = {
    tables: { library: "Library", songs: "Songs" },
    async upsertStub(song) { registered = song; return { id: songId }; },
    documentClient: { async send(command) {
      if (command.input.TableName === "Songs") return { Item: { songId } };
      if (command.input.Key?.libraryKey === "PLAYLIST#liked") return { Item: { kind: "liked", revision: 0, song_order: [] } };
      return {};
    } },
  };
  const handler = createHandler(repository);
  const result = await handler({
    routeKey: "PUT /playlists/{playlistId}/songs/{songId}",
    rawPath: `/playlists/liked/songs/${songId}`,
    pathParameters: { playlistId: "liked", songId },
    body: JSON.stringify({ song: { title: "Song", artist: "Artist", source_url: sourceUrl, search_source: "ultimate-guitar" } }),
    requestContext: { http: { method: "PUT" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 204);
  assert.deepEqual(registered, { source_url: sourceUrl, title: "Song", artist: "Artist" });
});

test("playlist add rejects an unsafe Ultimate Guitar URL before registering a stub", async () => {
  const unsafeUrl = "https://evil.example/tab/artist/song-chords-42";
  const songId = deterministicSongId(unsafeUrl);
  let registered = false;
  const repository = {
    tables: { library: "Library" },
    async upsertStub() { registered = true; },
    documentClient: { async send() { return { Item: { kind: "liked", revision: 0, song_order: [] } }; } },
  };
  const handler = createHandler(repository);
  const result = await handler({
    routeKey: "PUT /playlists/{playlistId}/songs/{songId}",
    rawPath: `/playlists/liked/songs/${songId}`,
    pathParameters: { playlistId: "liked", songId },
    body: JSON.stringify({ song: { title: "Song", artist: "Artist", source_url: unsafeUrl, search_source: "ultimate-guitar" } }),
    requestContext: { http: { method: "PUT" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 400);
  assert.equal(registered, false);
});

test("Liked Songs cannot be edited by another user", async () => {
  const handler = createHandler({
    tables: { library: "Library" },
    documentClient: { async send() { return { Item: { kind: "liked" } }; } },
  });
  const result = await handler({
    routeKey: "PUT /playlists/{playlistId}/songs/{songId}",
    rawPath: "/playlists/liked/songs/song-1",
    pathParameters: { playlistId: "liked", songId: "song-1" },
    queryStringParameters: { owner_id: "google-user" },
    body: "{}",
    requestContext: { http: { method: "PUT" }, authorizer: { jwt: { claims: { sub: "another-user" } } } },
  });
  assert.equal(result.statusCode, 404);
});

test("Liked Songs cannot be shared", async () => {
  const handler = createHandler({
    tables: { library: "Library", shares: "Shares" },
    documentClient: { async send() { return { Item: { kind: "liked" } }; } },
  });
  const result = await handler({
    routeKey: "PUT /playlists/{playlistId}/sharing",
    rawPath: "/playlists/liked/sharing",
    pathParameters: { playlistId: "liked" },
    body: JSON.stringify({ visibility: "link", edit_permission: "owner" }),
    requestContext: { http: { method: "PUT" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 400);
  assert.equal(JSON.parse(result.body).error, "Liked Songs cannot be shared");
});

test("playlist metadata PATCH preserves the name when only a description is supplied", async () => {
  const commands = [];
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send(command) {
      commands.push(command);
      if (command.input.UpdateExpression) return { Attributes: { playlistId: "practice", userId: "google-user", name: "Practice", description: "Warm-ups", kind: "user", revision: 0 } };
      return { Item: { playlistId: "practice", userId: "google-user", name: "Practice", kind: "user", revision: 0 } };
    } },
  };
  const result = await createHandler(repository)({
    routeKey: "PATCH /playlists/{playlistId}",
    rawPath: "/playlists/practice",
    pathParameters: { playlistId: "practice" },
    body: JSON.stringify({ description: "Warm-ups" }),
    requestContext: { http: { method: "PATCH" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body), { id: "practice", user_id: "google-user", name: "Practice", description: "Warm-ups", cover_content_type: null, cover_revision: null, kind: "user", revision: 0, share_id: null, owner_id: "google-user", visibility: "private", edit_permission: "owner", editor_ids: [], can_edit: true, is_owner: true });
  assert.doesNotMatch(commands.at(-1).input.UpdateExpression, /#name/);
});

test("playlist order route returns a conflict when a concurrent membership change advances revision", async () => {
  let call = 0;
  const repository = {
    tables: { library: "Library" },
    documentClient: { async send(command) {
      call += 1;
      if (command.input.UpdateExpression) {
        const error = new Error("conditional conflict"); error.name = "ConditionalCheckFailedException"; throw error;
      }
      if (command.input.Key) return { Item: { kind: 'user', revision: 3, playlistId: 'set', userId: 'google-user' } };
      if (command.input.KeyConditionExpression) return { Items: [{ songId: 'one' }] };
      throw new Error(`unexpected command ${call}`);
    } },
  };
  const result = await createHandler(repository)({
    routeKey: 'PUT /playlists/{playlistId}/order', rawPath: '/playlists/set/order', pathParameters: { playlistId: 'set' }, body: JSON.stringify({ song_ids: ['one'], revision: 3 }),
    requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub: 'google-user' } } } },
  });
  assert.equal(result.statusCode, 409);
});

test("playlist cover GET returns private binary only for the authenticated owner", async () => {
  const repository = { tables: { library: 'Library' }, contentBucket: 'private', documentClient: { async send(command) { assert.equal(command.input.Key.userId, 'google-user'); return { Item: { kind: 'user', coverKey: 'playlist-covers/google-user/mine/a.png', coverContentType: 'image/png' } }; } }, s3: { async send() { return { Body: { async transformToByteArray() { return Uint8Array.from([1, 2, 3]); } } }; } } };
  const result = await createHandler(repository)({ routeKey: 'GET /playlists/{playlistId}/cover', rawPath: '/playlists/mine/cover', pathParameters: { playlistId: 'mine' }, requestContext: { http: { method: 'GET' }, authorizer: { jwt: { claims: { sub: 'google-user' } } } } });
  assert.equal(result.statusCode, 200);
  assert.equal(result.isBase64Encoded, true);
  assert.equal(result.headers['content-type'], 'image/png');
  assert.equal(result.body, Buffer.from([1, 2, 3]).toString('base64'));
});

test("catalog playlist query route accepts ids containing slashes", async () => {
  const repository = {
    tables: { catalogPlaylists: "Catalog", aliases: "Aliases", songs: "Songs" },
    documentClient: { async send(command) {
      if (command.input.Key?.catalogKey === "META") return { Item: { catalogPlaylistId: "UG 27/6/2026", catalogKey: "META", entityType: "PLAYLIST", name: "UG 27/6/2026" } };
      return { Items: [] };
    } },
  };
  const result = await createHandler(repository)({
    routeKey: "GET /catalog/playlist",
    rawPath: "/catalog/playlist",
    queryStringParameters: { playlist_id: "UG 27/6/2026" },
    requestContext: { http: { method: "GET" }, authorizer: { jwt: { claims: { sub: "google-user" } } } },
  });
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).playlist.id, "UG 27/6/2026");
});

test("collect flag fetches a snapshot after the ingestion cache miss", async () => {
  const pageData = { tab: { id: 10, song_name: "Collected", artist_name: "Artist", type: "Chords" }, tab_view: { wiki_tab: { content: "[Intro]" } } };
  const store = JSON.stringify({ config: {}, store: { page: { data: pageData } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  let persisted = false;
  const repository = {
    async getBySourceUrl() { return null; }, async persist() { persisted = true; },
  };
  const handler = createHandler(repository, { fetchImpl: async () => ({ ok: true, headers: { get() { return null; } }, async text() { return `<div class="js-store" data-content="${store}"></div>`; } }) });
  const result = await handler(request({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/collected-10", collect: true }));
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).source, "ug");
  assert.equal(persisted, true);
});
