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
  album_cover_url: string | null;
}

interface UGRawResult {
  song_id: number;
  song_name: string;
  artist_name: string;
  tab_url: string;
  type: string;
  votes: number;
  rating: number;
  album_cover?: {
    web_album_cover?: {
      small?: string;
    };
  };
}

interface UGLegResponse {
  results: UGRawResult[];
  // null means "couldn't determine" (Cloudflare block, parser miss).
  hasMore: boolean | null;
}

interface UGSearchResponse {
  results: SearchResult[];
  hasMore: boolean;
}

async function fetchUGResults(searchType: string, query: string, page: number, providedHtml?: string): Promise<UGLegResponse> {
  const html = providedHtml ?? await fetch(
    `https://www.ultimate-guitar.com/search.php?search_type=${searchType}&page=${page}&value=${encodeURIComponent(query)}`,
    { headers: UG_HEADERS },
  ).then((r) => r.text());
  const data = extractJson(html);
  // deno-lint-ignore no-explicit-any
  const pageData = (data as any)?.store?.page?.data;
  const results: UGRawResult[] = pageData?.results ?? [];
  const pagination = pageData?.pagination;
  const current = Number(pagination?.current);
  const total = Number(pagination?.total);
  const hasMore = Number.isFinite(current) && Number.isFinite(total)
    ? current < total
    : null;
  return { results, hasMore };
}

async function searchUG(query: string, page = 1, titleHtml?: string, artistHtml?: string): Promise<UGSearchResponse> {
  const [titleLeg, artistLeg] = await Promise.all([
    fetchUGResults("title", query, page, titleHtml),
    fetchUGResults("artist", query, page, artistHtml),
  ]);

  const filtered = [...titleLeg.results, ...artistLeg.results].filter(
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

  const results: SearchResult[] = Array.from(bySongId.values()).map((r) => ({
    id: String(r.song_id),
    title: r.song_name,
    artist: r.artist_name,
    type: r.type,
    rating: r.rating,
    votes: r.votes,
    tab_url: r.tab_url,
    content_version: null,
    album_cover_url: r.album_cover?.web_album_cover?.small ?? null,
  }));

  // Trust pagination metadata when either leg provides it: more pages exist
  // if either the title or artist search reports more pages.
  // Fall back to "got any unfiltered results" only when no metadata is available
  // (Cloudflare block, parser miss) — the false-positive of one wasted page at
  // the end is bounded.
  const metaHasMore = [titleLeg.hasMore, artistLeg.hasMore].filter(
    (v): v is boolean => v !== null,
  );
  const hasMore = metaHasMore.length > 0
    ? metaHasMore.some((v) => v)
    : results.length > 0;

  return { results, hasMore };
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

    // PostgREST `.or(...)` parses top-level commas as separators and treats
    // parens / double-quotes as grouping/quoting. A raw user query containing
    // any of those characters breaks the filter parser. Strip them — none of
    // them are meaningful inside an ilike pattern anyway.
    const dbQuery = query.replace(/[,()"]/g, " ").trim();

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Page > 1 is always UG-only (DB is paged at page 1 only).
    if (page > 1 || mode === "ug") {
      const ug = await searchUG(query, page, title_html, artist_html);
      return json({ results: ug.results, hasMore: ug.hasMore });
    }

    if (mode === "db") {
      const { data: cached, error } = await supabase
        .from("songs")
        .select("id, title, artist, source_url, content_version, votes, album_cover_url")
        .or(`title.ilike.%${dbQuery}%,artist.ilike.%${dbQuery}%`)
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
        album_cover_url: row.album_cover_url ?? null,
      }));
      // hasMore is determined by the UG leg the client fetches separately.
      return json({ results: dbResults, hasMore: false });
    }

    // mode === "both": run DB lookup and UG search in parallel.
    const [{ data: cached, error }, ug] = await Promise.all([
      supabase
        .from("songs")
        .select("id, title, artist, source_url, content_version, votes, album_cover_url")
        .or(`title.ilike.%${dbQuery}%,artist.ilike.%${dbQuery}%`)
        .order("title")
        .limit(20),
      searchUG(query, 1, title_html, artist_html),
    ]);

    if (error) throw error;

    // Index UG results by tab_url so DB rows missing votes can borrow the fresh value.
    const ugByUrl = new Map<string, SearchResult>(
      ug.results.map((r: SearchResult) => [r.tab_url, r] as const),
    );

    // deno-lint-ignore no-explicit-any
    const cachedRows: any[] = (cached ?? []) as any[];

    // DB results come first (already fetched, show instantly).
    const dbResults: SearchResult[] = cachedRows.map((row) => {
      const match = row.source_url ? ugByUrl.get(row.source_url) : undefined;
      const dbVotes = row.votes ?? 0;
      return {
        id: row.id,
        title: row.title,
        artist: row.artist,
        type: "Chords",
        rating: match?.rating ?? 0,
        votes: dbVotes > 0 ? dbVotes : (match?.votes ?? 0),
        tab_url: row.source_url ?? "",
        content_version: row.content_version ?? null,
        album_cover_url: row.album_cover_url ?? match?.album_cover_url ?? null,
      };
    });

    // Append UG results that aren't already represented in the DB results.
    const savedUrls = new Set(
      cachedRows.map((r) => r.source_url).filter(Boolean),
    );
    const newUgResults = ug.results.filter((r: SearchResult) => !savedUrls.has(r.tab_url));

    return json({ results: [...dbResults, ...newUgResults], hasMore: ug.hasMore });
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
