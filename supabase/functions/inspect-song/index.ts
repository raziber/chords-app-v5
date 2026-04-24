// Temporary inspection function — fetch a UG tab page and return the full
// raw store.page.data JSON so we can study the complete schema.
// Delete this function once analysis is complete.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { CORS_HEADERS, UG_HEADERS, extractJson } from "../_shared/ug.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const { tab_url } = (await req.json()) as { tab_url: string };

    const html = await fetch(tab_url, { headers: UG_HEADERS }).then((r) =>
      r.text()
    );

    if (!html.includes("data-content=")) {
      return json({ error: "Cloudflare blocked — no data-content found", html_bytes: html.length });
    }

    const parsed = extractJson(html);
    // deno-lint-ignore no-explicit-any
    const store = (parsed as any)?.store;
    const pageData = store?.page?.data ?? null;

    return json({
      html_bytes: html.length,
      // Key inventory — useful for spotting unknown fields without reading all values
      store_keys: store ? Object.keys(store) : [],
      page_keys: store?.page ? Object.keys(store.page) : [],
      data_keys: pageData ? Object.keys(pageData) : [],
      tab_keys: pageData?.tab ? Object.keys(pageData.tab) : [],
      tab_view_keys: pageData?.tab_view ? Object.keys(pageData.tab_view) : [],
      wiki_tab_keys: pageData?.tab_view?.wiki_tab
        ? Object.keys(pageData.tab_view.wiki_tab)
        : [],
      applicature_chord_count: pageData?.applicature
        ? Object.keys(pageData.applicature).length
        : 0,
      // Full raw data for saving
      page_data: pageData,
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}
