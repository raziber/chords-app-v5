import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ChordShape,
  CORS_HEADERS,
  Section,
  SongStats,
  Strumming,
  TabVersion,
  UG_HEADERS,
  decodeHtmlEntities,
  extractJson,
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
  // Extended metadata — null means fetched but not available on this page.
  // A missing key means the row pre-dates this field being tracked.
  bpm: number | null;
  album_cover_url: string | null;
  artist_cover_url: string | null;
  strummings: Strumming[];
  versions: TabVersion[];
  stats: SongStats | null;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const { tab_url } = (await req.json()) as { tab_url: string };

    if (!tab_url) {
      return json({ error: "tab_url is required" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Check DB first — only use cached row if content_version matches.
    // A version mismatch means the parser changed; fall through to re-fetch.
    const { data: cached } = await supabase
      .from("songs")
      .select("id, title, artist, raw_content, metadata, source_url, content_version")
      .eq("source_url", tab_url)
      .eq("content_version", CONTENT_VERSION)
      .maybeSingle();

    if (cached) {
      const meta = cached.metadata ? JSON.parse(cached.metadata) : {};
      const song: ParsedSong = {
        id: meta.ug_tab_id ?? null,
        title: cached.title,
        artist: cached.artist,
        tonality: meta.tonality ?? null,
        capo: meta.capo ?? null,
        tuning: meta.tuning ?? null,
        difficulty: meta.difficulty ?? null,
        sections: parseContent(cached.raw_content),
        chord_shapes: meta.chord_shapes ?? {},
        raw_content: cached.raw_content,
        source_url: cached.source_url,
        bpm: meta.bpm ?? null,
        album_cover_url: meta.album_cover_url ?? null,
        artist_cover_url: meta.artist_cover_url ?? null,
        strummings: meta.strummings ?? [],
        versions: meta.versions ?? [],
        stats: meta.stats ?? null,
      };
      return json({ song, source: "cache" });
    }

    // Fetch from UG
    const html = await fetch(tab_url, { headers: UG_HEADERS }).then((r) =>
      r.text()
    );
    const data = extractJson(html);

    if (!data) {
      return json({ error: "Could not extract page data" }, 422);
    }

    // deno-lint-ignore no-explicit-any
    const pageData = (data as any)?.store?.page?.data;
    const tab = pageData?.tab;
    const tabView = pageData?.tab_view ?? {};

    // tab_view.meta is the authoritative source for capo/tonality/tuning.
    // tab.capo / tab.tonality_name are often absent; fall back only for old formats.
    const tabMeta = tabView?.meta ?? {};

    // Chord shapes live at tab_view.applicature, not at pageData.applicature.
    const applicature = tabView?.applicature ?? pageData?.applicature ?? {};
    const rawContent: string = decodeHtmlEntities(
      tabView?.wiki_tab?.content ?? "",
    );
    const ugTabId = tab?.id != null ? String(tab.id) : null;

    // Tuning: skip "Standard" — it's the default and not worth surfacing.
    const tuningRaw = tabMeta?.tuning?.name ?? tabMeta?.tuning?.value ??
      tab?.tuning;
    const tuning = (tuningRaw && tuningRaw !== "Standard") ? tuningRaw : null;

    const strummings = parseStrummings(tabView?.strummings ?? []);
    const bpm = strummings.length > 0 ? strummings[0].bpm : null;

    const song: ParsedSong = {
      id: ugTabId,
      title: tab?.song_name ?? "",
      artist: tab?.artist_name ?? "",
      tonality: tabMeta?.tonality ?? tab?.tonality_name ?? null,
      capo: tabMeta?.capo ?? tab?.capo ?? null,
      tuning,
      difficulty: tabMeta?.difficulty || tab?.difficulty || null,
      sections: parseContent(rawContent),
      chord_shapes: parseChordShapes(applicature),
      raw_content: rawContent,
      source_url: tab_url,
      bpm,
      album_cover_url: tab?.album_cover?.web_album_cover?.small ?? null,
      artist_cover_url: tab?.artist_cover?.web_artist_cover?.small ?? null,
      strummings,
      versions: parseVersions(tabView?.versions ?? []),
      stats: parseSongStats(tabView?.stats ?? null),
    };

    // Save to DB. On conflict (same source_url already exists with a different
    // content_version) update the row so it gets the latest parsed content.
    const { error: saveError } = await supabase.from("songs").upsert(
      {
        id: crypto.randomUUID(),
        title: song.title,
        artist: song.artist,
        raw_content: song.raw_content,
        metadata: JSON.stringify({
          // Every field is always explicitly set.
          // null = fetched but not available on this page.
          // Missing key = row pre-dates this field being tracked.
          ug_tab_id: ugTabId,
          tonality: song.tonality,
          capo: song.capo,
          tuning: song.tuning,
          difficulty: song.difficulty,
          bpm: song.bpm,
          album_cover_url: song.album_cover_url,
          artist_cover_url: song.artist_cover_url,
          chord_shapes: song.chord_shapes,
          strummings: song.strummings,
          versions: song.versions,
          stats: song.stats,
        }),
        source_url: song.source_url,
        content_version: CONTENT_VERSION,
      },
      { onConflict: "source_url" },
    );

    if (saveError) {
      // Log but don't fail the request — the user still gets the song.
      console.error("Failed to save song to DB:", saveError.message);
    }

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
