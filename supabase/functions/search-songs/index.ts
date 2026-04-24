import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Shape returned to the Android client for each search result.
// raw_content is intentionally excluded — too large for a list; fetched separately per song.
export interface SearchResult {
  id: string;
  title: string;
  artist: string;
  type: string;
  rating: number;
  votes: number;
  tab_url: string;
  // null  = song stub only, full content not yet fetched from UG
  // number = content was parsed by that parser version
  content_version: number | null;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const { query } = await req.json() as { query: string };

    if (!query || query.trim().length === 0) {
      return json({ results: [] });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // --- Step 2: DB cache lookup ---
    const { data: cached, error } = await supabase
      .from("songs")
      .select("id, title, artist, source_url, content_version")
      .or(`title.ilike.%${query}%,artist.ilike.%${query}%`)
      .order("title")
      .limit(20);

    if (error) throw error;

    if (cached && cached.length > 0) {
      const results: SearchResult[] = cached.map((row) => ({
        id: row.id,
        title: row.title,
        artist: row.artist,
        type: "Chords",
        rating: 0,
        votes: 0,
        tab_url: row.source_url ?? "",
        content_version: row.content_version ?? null,
      }));
      return json({ results, source: "cache" });
    }

    // --- Step 3 will replace this block with real UG fetch ---
    const results: SearchResult[] = [
      {
        id: "mock-1",
        title: `Result for "${query}"`,
        artist: "Mock Artist A",
        type: "Chords",
        rating: 4.8,
        votes: 2341,
        tab_url: "https://tabs.ultimate-guitar.com/tab/mock/song-chords-11111",
        content_version: null,
      },
      {
        id: "mock-2",
        title: `Result for "${query}"`,
        artist: "Mock Artist B",
        type: "Chords",
        rating: 4.2,
        votes: 891,
        tab_url: "https://tabs.ultimate-guitar.com/tab/mock/song-chords-22222",
        content_version: null,
      },
    ];

    return json({ results, source: "mock" });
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
