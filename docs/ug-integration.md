# Ultimate Guitar Fetching & Parsing

Ultimate Guitar doesn't offer a public API, but every page embeds its full state as JSON inside an HTML attribute. The entire integration boils down to: fetch the page, pull the JSON out of that attribute, and parse the markup inside it.

## The key trick: `data-content`

Every UG page contains:

```html
<div class="js-store" data-content="{&quot;store&quot;:{&quot;page&quot;:{...}}}"></div>
```

That `data-content` attribute holds the entire page state as HTML-entity-encoded JSON. Extracting it is the whole game:

```ts
import { decode } from "html-entities";

function extractJson(html: string): any | null {
  const match = html.match(/data-content="([^"]+)"/);
  if (!match) return null;
  return JSON.parse(decode(match[1]));
}
```

Everything else — search, tab content, chord shapes, metadata — lives somewhere inside that object.

## Search

Hit the search endpoint and pull `store.page.data.results`:

```
https://www.ultimate-guitar.com/search.php?search_type=title&page=1&value=<query>
```

```ts
const html = await fetch(searchUrl).then(r => r.text());
const json = extractJson(html);
const results = json?.store?.page?.data?.results ?? [];
```

Each result has `song_id`, `song_name`, `artist_name`, `tab_url`, `type`, `votes`, `rating`, etc.

**Filter out:**
- `type === "Official"` and `type === "Pro"` (require subscription)
- URLs starting with `https://www.ultimate-guitar.com/pro`

**Dedup:** multiple tabs per song exist — group by `song_id`, keep the one with the most votes.

For more results, paginate with `page=2`, `page=3`, etc. A 404 on page >1 means end of results.

## Fetching a tab

Given a `tab_url` from search, do the same thing. The tab content lives at `store.page.data`:

```ts
const html = await fetch(tabUrl).then(r => r.text());
const json = extractJson(html);
const data = json?.store?.page?.data;
```

Two useful spots:

- `data.tab` — metadata: `song_name`, `artist_name`, `tonality_name`, `version`, `difficulty`, `capo`, `tuning`
- `data.tab_view.wiki_tab.content` — the actual tab text to parse
- `data.applicature` — chord shape diagrams (frets, fingers, per chord name)

## The content format

`wiki_tab.content` is a plain string using UG's custom markup:

```
[Intro]
[ch]G[/ch] [ch]D[/ch] [ch]Em[/ch] [ch]C[/ch]

[Verse 1]
[ch]G[/ch]              [ch]D[/ch]
Somebody once told me the world is gonna roll me

[tab]
e|---0---2---3---|
B|---1---3---0---|
G|---0---2---0---|
[/tab]
```

Three things to recognize:

1. **Section headers** — a line that is *only* a bracketed label, like `[Verse 1]` or `[Chorus]`. Not `[tab]`, `[/tab]`, `[ch]`, or `[/ch]` — those are inline markup.
2. **Chord tags** — `[ch]...[/ch]` wraps individual chord names. Their character position in the source line tells you where they sit above the lyric below.
3. **Tab blocks** — `[tab]...[/tab]` wraps multi-line guitar tab notation.

## Parsing strategy

Peel the content apart in layers:

1. **Pre-intro split** — split on the first `[Intro]` tag. Everything before it is usually tuning/capo notes; everything from `[Intro]` onward is the song body.
2. **Section split** — find every line matching `^\s*\[<anything-not-tab-or-ch>\]\s*$`. Each match starts a new section.
3. **Line split within a section** — split on newlines, except treat `[tab]...[/tab]` blocks as single units (they contain internal newlines).
4. **Classify each line:**
   - Contains `[ch]...[/ch]` → **chord line** (position of each chord matters for alignment)
   - Starts with `<string-name>|` (e.g. `e|`, `B|`) and ends with `|` → **tab line**
   - Otherwise → **lyrics**
5. **Extract chord positions** — for a chord line, walk through `[ch]...[/ch]` matches and track the *visual* character index (ignoring tag characters) so the chord can be centered over the right syllable.

## Chord shapes

`data.applicature` is a map from chord name to an array of shape objects:

```ts
{
  "G": [
    { frets: [3,2,0,0,0,3], fingers: [2,1,0,0,0,3], fret: 0, type: "MAJOR" }
  ]
}
```

`frets` is per string (-1 = muted, 0 = open). `fret` is the base fret for barre chords.

## Summary

The full loop:

1. Fetch HTML.
2. Regex out `data-content`.
3. HTML-entity-decode, `JSON.parse`.
4. For search: read `store.page.data.results`.
5. For a tab: read `store.page.data.tab_view.wiki_tab.content` and parse `[Section]` / `[tab]` / `[ch]` markup.
