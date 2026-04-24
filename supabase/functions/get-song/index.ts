import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ChordShape,
  CORS_HEADERS,
  Section,
  UG_HEADERS,
  extractJson,
  parseChordShapes,
  parseContent,
} from "../_shared/ug.ts";

// Bump when the parser changes. Rows with an older version will be re-fetched from UG.
const CONTENT_VERSION = 1;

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
        id: cached.id,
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
    const rawContent: string = pageData?.tab_view?.wiki_tab?.content ?? "";
    const applicature: Record<string, unknown> = pageData?.applicature ?? {};

    const song: ParsedSong = {
      id: tab?.id != null ? String(tab.id) : null,
      title: tab?.song_name ?? "",
      artist: tab?.artist_name ?? "",
      tonality: tab?.tonality_name ?? null,
      capo: tab?.capo ?? null,
      tuning: tab?.tuning ?? null,
      difficulty: tab?.difficulty ?? null,
      sections: parseContent(rawContent),
      chord_shapes: parseChordShapes(applicature),
      raw_content: rawContent,
      source_url: tab_url,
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
          tonality: song.tonality,
          capo: song.capo,
          tuning: song.tuning,
          difficulty: song.difficulty,
          chord_shapes: song.chord_shapes,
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
