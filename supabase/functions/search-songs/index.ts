import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS, UG_HEADERS, extractJson } from "../_shared/ug.ts";

export interface SearchResult {
  id: string;
  title: string;
  artist: string;
  type: string;
  rating: number;
  votes: number;
  tab_url: string;
  content_version: number | null;
}

interface UGRawResult {
  song_id: number;
  song_name: string;
  artist_name: string;
  tab_url: string;
  type: string;
  votes: number;
  rating: number;
}

async function fetchUGResults(searchType: string, query: string, page: number, providedHtml?: string): Promise<UGRawResult[]> {
  const html = providedHtml ?? await fetch(
    `https://www.ultimate-guitar.com/search.php?search_type=${searchType}&page=${page}&value=${encodeURIComponent(query)}`,
    { headers: UG_HEADERS },
  ).then((r) => r.text());
  const data = extractJson(html);
  // deno-lint-ignore no-explicit-any
  return (data as any)?.store?.page?.data?.results ?? [];
}

async function searchUG(query: string, page = 1, titleHtml?: string, artistHtml?: string): Promise<SearchResult[]> {
  const [titleRaw, artistRaw] = await Promise.all([
    fetchUGResults("title", query, page, titleHtml),
    fetchUGResults("artist", query, page, artistHtml),
  ]);

  const filtered = [...titleRaw, ...artistRaw].filter(
    (r) =>
      r.type !== "Official" &&
      r.type !== "Pro" &&
      !r.tab_url.startsWith("https://www.ultimate-guitar.com/pro"),
  );

  const bySongId = new Map<number, UGRawResult>();
  for (const r of filtered) {
    const existing = bySongId.get(r.song_id);
    if (!existing || r.votes > existing.votes) bySongId.set(r.song_id, r);
  }

  return Array.from(bySongId.values()).map((r) => ({
    id: String(r.song_id),
    title: r.song_name,
    artist: r.artist_name,
    type: r.type,
    rating: r.rating,
    votes: r.votes,
    tab_url: r.tab_url,
    content_version: null,
  }));
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const { query, page = 1, title_html, artist_html, mode = "both" } = (await req.json()) as {
      query: string;
      page?: number;
      title_html?: string;
      artist_html?: string;
      mode?: "db" | "ug" | "both";
    };

    if (!query || query.trim().length === 0) {
      return json({ results: [], hasMore: false });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Page > 1 is always UG-only (DB is paged at page 1 only).
    if (page > 1 || mode === "ug") {
      const ugResults = await searchUG(query, page, title_html, artist_html);
      return json({ results: ugResults, hasMore: ugResults.length > 0 });
    }

    if (mode === "db") {
      const { data: cached, error } = await supabase
        .from("songs")
        .select("id, title, artist, source_url, content_version, votes")
        .or(`title.ilike.%${query}%,artist.ilike.%${query}%`)
        .order("title")
        .limit(20);
      if (error) throw error;
      // deno-lint-ignore no-explicit-any
      const dbResults: SearchResult[] = ((cached ?? []) as any[]).map((row) => ({
        id: row.id,
        title: row.title,
        artist: row.artist,
        type: "Chords",
        rating: 0,
        votes: row.votes ?? 0,
        tab_url: row.source_url ?? "",
        content_version: row.content_version ?? null,
      }));
      // hasMore is determined by the UG leg the client fetches separately.
      return json({ results: dbResults, hasMore: false });
    }

    // mode === "both": run DB lookup and UG search in parallel.
    const [{ data: cached, error }, ugResults] = await Promise.all([
      supabase
        .from("songs")
        .select("id, title, artist, source_url, content_version, votes")
        .or(`title.ilike.%${query}%,artist.ilike.%${query}%`)
        .order("title")
        .limit(20),
      searchUG(query, 1, title_html, artist_html),
    ]);

    if (error) throw error;

    // Index UG results by tab_url so DB rows missing votes can borrow the fresh value.
    const ugByUrl = new Map(ugResults.map((r) => [r.tab_url, r]));

    // DB results come first (already fetched, show instantly).
    const dbResults: SearchResult[] = (cached ?? []).map((row) => {
      const ug = row.source_url ? ugByUrl.get(row.source_url) : undefined;
      const dbVotes = row.votes ?? 0;
      return {
        id: row.id,
        title: row.title,
        artist: row.artist,
        type: "Chords",
        rating: ug?.rating ?? 0,
        votes: dbVotes > 0 ? dbVotes : (ug?.votes ?? 0),
        tab_url: row.source_url ?? "",
        content_version: row.content_version ?? null,
      };
    });

    // Append UG results that aren't already represented in the DB results.
    const savedUrls = new Set(
      (cached ?? []).map((r) => r.source_url).filter(Boolean),
    );
    const newUgResults = ugResults.filter((r) => !savedUrls.has(r.tab_url));

    return json({ results: [...dbResults, ...newUgResults], hasMore: ugResults.length > 0 });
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
