import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import {
  ChordShape,
  CORS_HEADERS,
  Section,
  UG_HEADERS,
  extractJson,
  parseChordShapes,
  parseContent,
} from "../_shared/ug.ts";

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

    return json({ song });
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
