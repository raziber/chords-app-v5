import test from "node:test";
import assert from "node:assert/strict";
import { buildIngestionPlan, createIngestionService } from "../src/domain/ingestion.js";
import { CONTENT_VERSION } from "../src/domain/ug.js";

const pageData = {
  tab: { id: 42, song_name: "A Song", artist_name: "The Artist", type: "Chords" },
  tab_view: {
    wiki_tab: { content: "[Intro]\n[ch]Am[/ch]" },
    applicature: { Am: [{ id: "am-1", frets: [0, 1, 2, 2, 0, -1], fingers: [0, 1, 2, 3, 0, 0] }] },
  },
};

test("ingestion plans are deterministic and use one alias identity", () => {
  const a = buildIngestionPlan({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-chords-42", page_data: pageData }, "2026-01-01T00:00:00Z");
  const b = buildIngestionPlan({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-chords-42#x", page_data: JSON.stringify(pageData) }, "2026-01-01T00:00:00Z");
  assert.equal(a.metadata.songId, b.metadata.songId);
  assert.equal(a.metadata.contentKey, b.metadata.contentKey);
  assert.deepEqual(a.aliases, b.aliases);
  assert.equal(a.song.id, a.metadata.songId);
  assert.equal(a.song.ug_tab_id, "42");
  assert.equal(a.chordShapes.length, 1);
});

test("cache hit avoids persistence and missing page data has an explicit conflict", async () => {
  let writes = 0;
  const repository = {
    async getBySourceUrl() { return { metadata: { songId: "canonical-id", ug_tab_id: "42", content_version: CONTENT_VERSION }, content: { id: "42", title: "cached" } }; },
    async persist() { writes += 1; },
  };
  const result = await createIngestionService(repository).ingest({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-chords-42" });
  assert.equal(result.source, "cache");
  assert.equal(result.song.id, "canonical-id");
  assert.equal(result.song.ug_tab_id, "42");
  assert.equal(writes, 0);

  repository.getBySourceUrl = async () => null;
  await assert.rejects(
    () => createIngestionService(repository).ingest({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/missing-43" }),
    (error) => error.statusCode === 409 && error.code === "CACHE_MISS",
  );

  repository.getBySourceUrl = async () => ({ metadata: { songId: "partial", content_version: CONTENT_VERSION, ingestion_complete: false }, content: { title: "partial" } });
  await assert.rejects(
    () => createIngestionService(repository).ingest({ tab_url: "https://tabs.ultimate-guitar.com/tab/a/partial-44" }),
    (error) => error.statusCode === 409 && error.code === "STALE_CONTENT",
  );
});

test("stale migrated songs keep their preserved catalog id", async () => {
  let persisted;
  const repository = {
    async getBySourceUrl() {
      return { metadata: { songId: "legacy-uuid", content_version: 1 }, content: null };
    },
    async persist(plan) { persisted = plan; },
  };
  const result = await createIngestionService(repository).ingest({
    tab_url: "https://tabs.ultimate-guitar.com/tab/a/song-chords-42",
    page_data: pageData,
  });
  assert.equal(result.song.id, "legacy-uuid");
  assert.equal(persisted.metadata.songId, "legacy-uuid");
  assert.ok(persisted.aliases.every((alias) => alias.songId === "legacy-uuid"));
});
