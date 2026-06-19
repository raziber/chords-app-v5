import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ChordShape,
  CORS_HEADERS,
  Section,
  SongStats,
  Strumming,
  TabVersion,
  decodeHtmlEntities,
  parseChordShapes,
  parseContent,
  parseSongStats,
  parseStrummings,
  parseVersions,
} from "../_shared/ug.ts";

// Bump when the parser changes. Rows with an older version will be re-fetched from UG.
const CONTENT_VERSION = 2;

export interface ParsedSong {
  id: string | null;
  title: string;
  artist: string;
  tonality: string | null;
  capo: number | null;
  tuning: string | null;
  difficulty: string | null;
  sections: Section[];
  chord_shapes: Record<string, ChordShape[]>;
  raw_content: string;
  source_url: string;
  bpm: number | null;
  album_cover_url: string | null;
  artist_cover_url: string | null;
  strummings: Strumming[];
  versions: TabVersion[];
  stats: SongStats | null;
  votes: number;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const { tab_url, votes = 0, page_data: providedPageData } = (await req.json()) as {
      tab_url: string;
      votes?: number;
      // JSON-stringified `window.UGAPP.store.page.data` snapshot fetched by the app's
      // WebView. UG no longer ships this as static HTML; only the client can read it.
      page_data?: string;
    };

    if (!tab_url) {
      return json({ error: "tab_url is required" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Check DB first — only use cached row if content_version matches.
    const { data: cached } = await supabase
      .from("songs")
      .select(`
        id, title, artist, raw_content, parsed_content, source_url, content_version,
        ug_tab_id, tonality, capo, tuning, difficulty, bpm,
        album_cover_url, artist_cover_url, votes,
        chord_shapes, other_versions, song_stats,
        song_strummings ( sort_order, part, bpm, denominator, is_triplet, measures )
      `)
      .eq("source_url", tab_url)
      .eq("content_version", CONTENT_VERSION)
      .maybeSingle();

    if (cached) {
      const strummings: Strumming[] = (cached.song_strummings ?? [])
        .sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order)
        .map((s: { part: string; bpm: number; denominator: number; is_triplet: boolean; measures: number[] }) => ({
          part: s.part,
          bpm: s.bpm,
          denominator: s.denominator,
          is_triplet: s.is_triplet,
          measures: s.measures ?? [],
        }));

      const song: ParsedSong = {
        id: cached.ug_tab_id ?? null,
        title: cached.title,
        artist: cached.artist,
        tonality: cached.tonality ?? null,
        capo: cached.capo ?? null,
        tuning: cached.tuning ?? null,
        difficulty: cached.difficulty ?? null,
        sections: cached.parsed_content ?? parseContent(cached.raw_content),
        chord_shapes: cached.chord_shapes ?? {},
        raw_content: cached.raw_content,
        source_url: cached.source_url,
        bpm: cached.bpm ?? null,
        album_cover_url: cached.album_cover_url ?? null,
        artist_cover_url: cached.artist_cover_url ?? null,
        strummings,
        versions: cached.other_versions ?? [],
        stats: cached.song_stats ?? null,
        votes: cached.votes ?? 0,
      };

      // Backfill votes if the cached row has none but we know the value from the search result.
      if (votes > 0 && (cached.votes ?? 0) === 0) {
        await supabase.from("songs").update({ votes }).eq("source_url", tab_url);
        song.votes = votes;
      }

      await syncChordShapeCatalog(supabase, song, {
        sourceSongId: cached.id,
        sourceUrl: cached.source_url,
      });

      return json({ song, source: "cache" });
    }

    // The app supplies a JSON-stringified window.UGAPP.store.page.data snapshot.
    // Server-side fetch is no longer viable: UG stopped embedding the data in HTML,
    // and Cloudflare blocks datacenter IPs anyway.
    if (!providedPageData) {
      return json({ error: "page_data required" }, 400);
    }
    // deno-lint-ignore no-explicit-any
    let pageData: any;
    try {
      pageData = JSON.parse(providedPageData);
    } catch {
      return json({ error: "Invalid page_data JSON" }, 400);
    }
    const tab = pageData?.tab;
    const tabView = pageData?.tab_view ?? {};
    const tabMeta = tabView?.meta ?? {};

    const applicature = tabView?.applicature ?? pageData?.applicature ?? {};
    const rawContent: string = decodeHtmlEntities(tabView?.wiki_tab?.content ?? "");
    const ugTabId = tab?.id != null ? String(tab.id) : null;

    const tuningRaw = tabMeta?.tuning?.name ?? tabMeta?.tuning?.value ?? tab?.tuning;
    const tuning = (tuningRaw && tuningRaw !== "Standard") ? tuningRaw : null;

    const strummings = parseStrummings(tabView?.strummings ?? []);
    const bpm = strummings.length > 0 ? strummings[0].bpm : null;
    const sections = parseContent(rawContent);

    const song: ParsedSong = {
      id: ugTabId,
      title: tab?.song_name ?? "",
      artist: tab?.artist_name ?? "",
      tonality: tabMeta?.tonality ?? tab?.tonality_name ?? null,
      capo: tabMeta?.capo ?? tab?.capo ?? null,
      tuning,
      difficulty: tabMeta?.difficulty || tab?.difficulty || null,
      sections,
      chord_shapes: parseChordShapes(applicature),
      raw_content: rawContent,
      source_url: tab_url,
      bpm,
      album_cover_url: tab?.album_cover?.web_album_cover?.small ?? null,
      artist_cover_url: tab?.artist_cover?.web_artist_cover?.small ?? null,
      strummings,
      versions: parseVersions(tabView?.versions ?? []),
      stats: parseSongStats(tabView?.stats ?? null),
      votes,
    };

    // Save to DB — upsert song row, then replace strummings.
    const { data: savedSong, error: saveError } = await supabase
      .from("songs")
      .upsert(
        {
          id: crypto.randomUUID(),
          title: song.title,
          artist: song.artist,
          raw_content: song.raw_content,
          parsed_content: song.sections,
          ug_tab_id: ugTabId,
          tonality: song.tonality,
          capo: song.capo,
          tuning: song.tuning,
          difficulty: song.difficulty,
          bpm: song.bpm,
          album_cover_url: song.album_cover_url,
          artist_cover_url: song.artist_cover_url,
          votes: song.votes,
          chord_shapes: song.chord_shapes,
          other_versions: song.versions,
          song_stats: song.stats,
          source_url: song.source_url,
          content_version: CONTENT_VERSION,
        },
        { onConflict: "source_url" },
      )
      .select("id")
      .single();

    const savedSongId = savedSong?.id ?? null;

    if (saveError) {
      console.error("Failed to save song to DB:", saveError.message);
    } else if (savedSong && song.strummings.length > 0) {
      // Replace strummings atomically: delete old rows then insert fresh ones.
      await supabase.from("song_strummings").delete().eq("song_id", savedSong.id);
      await supabase.from("song_strummings").insert(
        song.strummings.map((s, i) => ({
          song_id: savedSong.id,
          sort_order: i,
          part: s.part,
          bpm: s.bpm,
          denominator: s.denominator,
          is_triplet: s.is_triplet,
          measures: s.measures,
        })),
      );
    }

    await syncChordShapeCatalog(supabase, song, {
      sourceSongId: savedSongId,
      sourceUrl: song.source_url,
      tabType: tab?.type ?? null,
    });

    return json({ song, source: "ug" });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

interface ChordShapeCatalogContext {
  sourceSongId?: string | null;
  sourceUrl: string;
  tabType?: string | null;
}

interface ChordShapeCatalogRow {
  chord_name: string;
  normalized_chord_name: string;
  instrument: string;
  tuning: string;
  tuning_key: string;
  shape_key: string;
  source_shape_id: string | null;
  string_order: "treble_to_bass";
  frets: number[];
  fingers: number[];
  base_fret: number;
  shape_type: string | null;
  note_index: number | null;
  notes: number[];
  list_capos: unknown[];
  base_display_note: string | null;
  source_song_id: string | null;
  source_url: string | null;
}

async function syncChordShapeCatalog(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  song: ParsedSong,
  context: ChordShapeCatalogContext,
): Promise<void> {
  const rows = buildChordShapeCatalogRows(song, context);
  if (rows.length === 0) return;

  const { error } = await supabase
    .from("chord_shape_catalog")
    .upsert(rows, {
      onConflict: "normalized_chord_name,instrument,tuning_key,shape_key",
    });

  if (error) {
    console.error("Failed to sync chord shape catalog:", error.message);
  }
}

function buildChordShapeCatalogRows(
  song: ParsedSong,
  context: ChordShapeCatalogContext,
): ChordShapeCatalogRow[] {
  const tuning = normalizeTuning(song.tuning);
  const tuningKey = normalizeKey(tuning);
  const instrument = inferInstrument(context.sourceUrl, context.tabType);
  const sourceUrl = context.sourceUrl || song.source_url || null;
  const sourceSongId = context.sourceSongId ?? null;
  const rows = new Map<string, ChordShapeCatalogRow>();

  for (const [chordNameRaw, variants] of Object.entries(song.chord_shapes ?? {})) {
    const chordName = chordNameRaw.trim();
    if (!chordName || !Array.isArray(variants)) continue;
    const normalizedChordName = normalizeChordName(chordName);

    for (const variant of variants) {
      const frets = numberArray(variant.frets);
      if (frets.length === 0) continue;
      const fingers = numberArray(variant.fingers);
      const notes = numberArray(variant.notes);
      const baseFret = Number.isFinite(variant.fret) ? Number(variant.fret) : 0;
      const key = shapeKey({
        frets,
        fingers,
        baseFret,
        type: variant.type ?? "",
        noteIndex: variant.note_index,
        notes,
      });
      const catalogKey = [
        normalizedChordName,
        instrument,
        tuningKey,
        key,
      ].join("::");

      rows.set(catalogKey, {
        chord_name: chordName,
        normalized_chord_name: normalizedChordName,
        instrument,
        tuning,
        tuning_key: tuningKey,
        shape_key: key,
        source_shape_id: variant.id || null,
        string_order: "treble_to_bass",
        frets,
        fingers,
        base_fret: baseFret,
        shape_type: variant.type || null,
        note_index: variant.note_index ?? null,
        notes,
        list_capos: Array.isArray(variant.list_capos) ? variant.list_capos : [],
        base_display_note: variant.base_display_note || null,
        source_song_id: sourceSongId,
        source_url: sourceUrl,
      });
    }
  }

  return [...rows.values()];
}

function normalizeTuning(tuning: string | null): string {
  const value = tuning?.trim();
  return value && value.length > 0 ? value : "Standard";
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeChordName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

function inferInstrument(sourceUrl: string, tabType?: string | null): string {
  const haystack = `${sourceUrl} ${tabType ?? ""}`.toLowerCase();
  if (haystack.includes("ukulele")) return "ukulele";
  if (haystack.includes("bass")) return "bass";
  return sourceUrl || tabType ? "guitar" : "unknown";
}

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => Number(item)).filter(Number.isFinite);
}

function shapeKey(shape: {
  frets: number[];
  fingers: number[];
  baseFret: number;
  type: string;
  noteIndex: number | null;
  notes: number[];
}): string {
  return [
    shape.frets.join(","),
    shape.fingers.join(","),
    String(shape.baseFret),
    shape.type,
    shape.noteIndex == null ? "" : String(shape.noteIndex),
    shape.notes.join(","),
  ].join("|");
}
