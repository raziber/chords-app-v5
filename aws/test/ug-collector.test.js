import test from "node:test";
import assert from "node:assert/strict";
import { createUgCollector, extractStorePageData, mapUgSearchResults, parseUgArtistPage, validateUgArtistUrl, validateUgTabUrl } from "../src/services/ug-collector.js";

const snapshot = { results: [
  { id: 1, song_name: "Song", artist_name: "Artist", type: "Chords", votes: 12, rating: 4.5, tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-1" },
  { id: 2, song_name: "Pro", artist_name: "Artist", type: "Pro", tab_url: "https://tabs.ultimate-guitar.com/tab/a/pro-2" },
  { id: 3, song_name: "Official", artist_name: "Artist", type: "Official Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/official-3" },
  { id: 4, song_name: "Wrong host", artist_name: "Artist", type: "Chords", tab_url: "https://example.test/tab/a/wrong-4" },
], pagination: { current: 1, total: 2 } };
function html(data = snapshot) { return `<div class="js-store other" data-content="${JSON.stringify({ config: {}, store: { page: { data } } }).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" ></div>`; }
function response(text) { return { ok: true, headers: { get() { return null; } }, async text() { return text; } }; }

test("extracts entity-encoded SSR store data and maps licensed result types", () => {
  assert.deepEqual(extractStorePageData(html()).pagination, { current: 1, total: 2 });
  assert.deepEqual(mapUgSearchResults(snapshot), [{ id: "1", title: "Song", artist: "Artist", type: "Chords", votes: 12, rating: 4.5, source_url: "https://tabs.ultimate-guitar.com/tab/a/song-1", search_source: "ultimate-guitar", album_cover_url: undefined }]);
});
test("strictly accepts only HTTPS Ultimate Guitar tab URLs", () => {
  assert.equal(new URL(validateUgTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-1")).hostname, "tabs.ultimate-guitar.com");
  for (const value of ["http://tabs.ultimate-guitar.com/tab/a/x", "https://ultimate-guitar.com/tab/a/x", "https://tabs.ultimate-guitar.com/search.php", "https://tabs.ultimate-guitar.com@evil.test/tab/a/x"]) assert.throws(() => validateUgTabUrl(value), { statusCode: 400 });
});

test("UG artist page parsing keeps chord results and validates artist URLs", () => {
  const artistUrl = "https://www.ultimate-guitar.com/artist/artist_42";
  const parsed = parseUgArtistPage({
    artist: { name: "Artist" }, current_page: 1,
    pagination: { pages: [{ page: 1 }, { page: 2 }] },
    top_tabs: [{ id: 1, song_name: "Song", artist_name: "Artist", type: "Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-1", votes: 2 }],
    official_tabs: [{ id: 2, song_name: "Official", artist_name: "Artist", type: "Official Chords", tab_url: "https://tabs.ultimate-guitar.com/tab/a/official-2" }],
  });
  assert.equal(parsed.name, "Artist");
  assert.equal(parsed.totalPages, 2);
  assert.equal(parsed.songs.length, 1);
  assert.equal(parsed.songs[0].search_source, "ultimate-guitar");
  const capped = parseUgArtistPage({ artist: { name: "Artist" }, current_page: 100, pagination: { pages: Array.from({ length: 140 }, (_, index) => ({ page: index + 1 })) }, top_tabs: [] });
  assert.equal(capped.page, 100);
  assert.equal(capped.nextPage, null);
  assert.equal(validateUgArtistUrl("/artist/artist_42"), artistUrl);
  for (const value of ["http://www.ultimate-guitar.com/artist/artist_42", "https://www.ultimate-guitar.com/pro/artist_42", "https://www.ultimate-guitar.com@evil.test/artist/a_42"]) {
    assert.throws(() => validateUgArtistUrl(value));
  }
});
test("search uses server-side title URL and cache-first collect fetches only on conflict", async () => {
  const requested = []; const collector = createUgCollector({ fetchImpl: async (url) => { requested.push(url); return response(html()); } });
  const search = await collector.search({ query: "A & B", page: 1 });
  assert.equal(search.source, "ug"); assert.equal(search.hasMore, true); assert.match(requested[0], /search_type=title/); assert.match(requested[0], /value=A%20%26%20B/);
  const cached = { async ingest() { return { source: "cache", song: { id: "cached" } }; } };
  assert.equal((await collector.collect("https://tabs.ultimate-guitar.com/tab/a/song-1", 3, cached)).source, "cache"); assert.equal(requested.length, 1);
  const calls = []; const missing = { async ingest(input) { calls.push(input); if (calls.length === 1) throw Object.assign(new Error("miss"), { statusCode: 409 }); return { source: "ug", song: { id: "new" } }; } };
  assert.equal((await collector.collect("https://tabs.ultimate-guitar.com/tab/a/song-1", 3, missing)).source, "ug"); assert.equal(calls.length, 2); assert.equal(calls[1].page_data.results[0].id, 1);
});
test("challenge and missing SSR store responses are clean UG unavailable failures", async () => {
  const challenged = createUgCollector({ fetchImpl: async () => ({ ok: false, status: 403 }) });
  await assert.rejects(() => challenged.search({ query: "song" }), (error) => error.statusCode === 502 && error.code === "UG_UNAVAILABLE");
  const missingStore = createUgCollector({ fetchImpl: async () => response("<html><body>challenge</body></html>") });
  await assert.rejects(() => missingStore.search({ query: "song" }), (error) => error.statusCode === 502 && error.code === "UG_UNAVAILABLE");
});
test("search bounds its query length", async () => {
  const collector = createUgCollector({ fetchImpl: async () => response(html()) });
  await assert.rejects(() => collector.search({ query: "x".repeat(201) }), { statusCode: 400 });
});
