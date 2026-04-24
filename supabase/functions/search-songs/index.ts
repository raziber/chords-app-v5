import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Browsers headers to avoid UG blocking the fetch
const UG_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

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

// Every UG page encodes its full state as HTML-entity-encoded JSON in data-content.
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractJson(html: string): Record<string, unknown> | null {
  const match = html.match(/data-content="([^"]+)"/);
  if (!match) return null;
  try {
    return JSON.parse(decodeHtmlEntities(match[1])) as Record<string, unknown>;
  } catch {
    return null;
  }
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

async function searchUG(query: string): Promise<SearchResult[]> {
  const url = `https://www.ultimate-guitar.com/search.php?search_type=title&page=1&value=${encodeURIComponent(query)}`;
  const html = await fetch(url, { headers: UG_HEADERS }).then((r) => r.text());

  const data = extractJson(html);
  // deno-lint-ignore no-explicit-any
  const raw: UGRawResult[] = (data as any)?.store?.page?.data?.results ?? [];

  const filtered = raw.filter(
    (r) =>
      r.type !== "Official" &&
      r.type !== "Pro" &&
      !r.tab_url.startsWith("https://www.ultimate-guitar.com/pro"),
  );

  // One entry per song_id — keep the tab with most votes
  const bySongId = new Map<number, UGRawResult>();
  for (const r of filtered) {
    const existing = bySongId.get(r.song_id);
    if (!existing || r.votes > existing.votes) {
      bySongId.set(r.song_id, r);
    }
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
    const { query } = (await req.json()) as { query: string };

    if (!query || query.trim().length === 0) {
      return json({ results: [] });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Step 2: DB cache lookup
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

    // Step 3: fetch from UG
    const results = await searchUG(query);
    return json({ results, source: "ug" });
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
