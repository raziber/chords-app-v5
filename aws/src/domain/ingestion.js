import {
  artistKey,
  buildSearchSuffixes,
  canonicalSourceUrl,
  deterministicSongId,
  inferInstrument,
  normalizeChordName,
  normalizeText,
  normalizeTuning,
  sourceAliasKey,
  stableHash,
  ugAliasKey,
} from "./normalize.js";
import { CONTENT_VERSION, parsePageData } from "./ug.js";

function numericArray(value) {
  return Array.isArray(value) ? value.map(Number).filter(Number.isFinite) : [];
}

export function shapeKey(shape) {
  return [
    numericArray(shape.frets).join(","),
    numericArray(shape.fingers).join(","),
    String(Number.isFinite(Number(shape.fret)) ? Number(shape.fret) : 0),
    shape.type ?? "",
    shape.note_index == null ? "" : String(shape.note_index),
    numericArray(shape.notes).join(","),
  ].join("|");
}

export function buildChordShapeRecords(song) {
  const tuning = normalizeTuning(song.tuning);
  const instrument = inferInstrument(song.source_url, song.tab_type);
  const records = new Map();
  for (const [rawName, variants] of Object.entries(song.chord_shapes ?? {})) {
    const chordName = rawName.trim();
    if (!chordName || !Array.isArray(variants)) continue;
    for (const variant of variants) {
      const frets = numericArray(variant.frets);
      if (frets.length === 0) continue;
      const physicalKey = shapeKey(variant);
      const lookupKey = `${normalizeChordName(chordName)}|${instrument}|${normalizeText(tuning)}`;
      const id = stableHash(`${lookupKey}|${physicalKey}`);
      records.set(id, {
        shapeId: id,
        lookupKey,
        shapeSortKey: id,
        chord_name: chordName,
        normalized_chord_name: normalizeChordName(chordName),
        instrument,
        tuning,
        tuning_key: normalizeText(tuning),
        shape_key: physicalKey,
        source_shape_id: variant.id || null,
        string_order: "treble_to_bass",
        frets,
        fingers: numericArray(variant.fingers),
        base_fret: Number(variant.fret) || 0,
        shape_type: variant.type || null,
        note_index: variant.note_index ?? null,
        notes: numericArray(variant.notes),
        list_capos: Array.isArray(variant.list_capos) ? variant.list_capos : [],
        base_display_note: variant.base_display_note || null,
        source_url: song.source_url,
      });
    }
  }
  return [...records.values()];
}

export function buildSearchRecords(song, songId) {
  const records = new Map();
  for (const [field, value] of [["title", song.title], ["artist", song.artist]]) {
    for (const suffix of buildSearchSuffixes(value)) {
      const key = `${suffix}#${field}#${songId}`;
      records.set(key, {
        bucket: suffix.slice(0, 2),
        searchKey: key,
        songId,
        title: song.title,
        artist: song.artist,
        type: song.tab_type || "Chords",
        votes: song.votes ?? 0,
        source_url: song.source_url,
        content_version: CONTENT_VERSION,
        album_cover_url: song.album_cover_url ?? null,
        artist_cover_url: song.artist_cover_url ?? null,
      });
    }
  }
  return [...records.values()];
}

export function buildIngestionPlan(input, now = new Date().toISOString()) {
  const sourceUrl = canonicalSourceUrl(input.sourceUrl ?? input.source_url ?? input.tab_url);
  const parsedSong = parsePageData({ sourceUrl, pageData: input.pageData ?? input.page_data, votes: input.votes });
  if (!parsedSong.title.trim() || !parsedSong.artist.trim()) throw new Error("page_data is missing song title or artist");
  // A migrated row keeps its historical UUID. New rows use the deterministic
  // URL-derived ID, while stale refreshes reuse the ID resolved by the alias.
  const songId = input.songId ?? deterministicSongId(sourceUrl);
  const ugTabId = parsedSong.id;
  // The public id is the canonical DynamoDB id so Room and playlist relations
  // agree. Keep provider identity explicit instead of overloading `id`.
  const song = { ...parsedSong, id: songId, ug_tab_id: ugTabId };
  const aliases = [{ aliasKey: sourceAliasKey(sourceUrl), aliasType: "source_url", aliasValue: sourceUrl, songId }];
  const ugKey = ugAliasKey(ugTabId);
  if (ugKey) aliases.push({ aliasKey: ugKey, aliasType: "ug_tab_id", aliasValue: ugTabId, songId });
  const contentKey = `songs/${songId}/v${CONTENT_VERSION}.json.gz`;
  return {
    song,
    content: song,
    aliases,
    searchRecords: buildSearchRecords(song, songId),
    chordShapes: buildChordShapeRecords(song).map((shape) => ({ ...shape, source_song_id: songId })),
    metadata: {
      songId,
      title: song.title,
      titleNormalized: normalizeText(song.title),
      artist: song.artist,
      artistKey: artistKey(song.artist),
      artistSongKey: `${normalizeText(song.title)}#${songId}`,
      ug_tab_id: ugTabId,
      source_url: sourceUrl,
      content_version: CONTENT_VERSION,
      contentKey,
      tonality: song.tonality,
      capo: song.capo,
      tuning: song.tuning,
      difficulty: song.difficulty,
      bpm: song.bpm,
      album_cover_url: song.album_cover_url,
      artist_cover_url: song.artist_cover_url,
      votes: song.votes,
      hydrated: true,
      ingestion_complete: false,
      updated_at: now,
      created_at: now,
    },
  };
}

export function createIngestionService(repository) {
  if (!repository) throw new Error("repository is required");
  return {
    async ingest(input) {
      const sourceUrl = canonicalSourceUrl(input.sourceUrl ?? input.source_url ?? input.tab_url);
      const cached = await repository.getBySourceUrl(sourceUrl);
      if (cached?.metadata?.content_version === CONTENT_VERSION && cached?.metadata?.ingestion_complete !== false && cached.content) {
        return {
          song: {
            ...cached.content,
            id: cached.metadata.songId,
            ug_tab_id: cached.content.ug_tab_id ?? cached.metadata.ug_tab_id ?? cached.content.id ?? null,
          },
          source: "cache",
        };
      }
      if (input.pageData == null && input.page_data == null) {
        const error = new Error(cached ? "cached song is stale; page_data required" : "song is not cached; page_data required");
        error.statusCode = 409;
        error.code = cached ? "STALE_CONTENT" : "CACHE_MISS";
        throw error;
      }
      const plan = buildIngestionPlan({
        ...input,
        sourceUrl,
        songId: cached?.metadata?.songId,
      });
      if (cached?.metadata?.created_at) plan.metadata.created_at = cached.metadata.created_at;
      await repository.persist(plan);
      return { song: plan.song, source: "ug" };
    },
  };
}
