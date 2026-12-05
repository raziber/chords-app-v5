import test from "node:test";
import assert from "node:assert/strict";
import { buildTab4uSearchUrl, createTab4uClient, parseTab4uArtistPage, parseTab4uSearchResults, parseTab4uSongPage, validateTab4uArtistUrl, validateTab4uSongUrl } from "../src/services/tab4u-client.js";

function response(html, { status = 200, contentType = "text/html; charset=UTF-8", length } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) {
      if (name === "content-type") return contentType;
      if (name === "content-length") return length == null ? null : String(length);
      return null;
    } },
    async text() { return html; },
  };
}

test("builds a song search URL with a trimmed, UTF-8 encoded query", () => {
  assert.equal(
    buildTab4uSearchUrl("  אקדח  "),
    "https://www.tab4u.com/resultsSimple?tab=songs&q=%D7%90%D7%A7%D7%93%D7%97",
  );
  assert.equal(
    buildTab4uSearchUrl("A & B"),
    "https://www.tab4u.com/resultsSimple?tab=songs&q=A+%26+B",
  );
});

test("rejects empty and overly long queries before fetching", () => {
  assert.throws(() => buildTab4uSearchUrl("  "), { statusCode: 400 });
  assert.throws(() => buildTab4uSearchUrl("x".repeat(201)), { statusCode: 400 });
});

test("fetches and returns a bounded HTML response", async () => {
  const requests = [];
  const client = createTab4uClient({ fetchImpl: async (url, options) => {
    requests.push({ url, options });
    return response("<html lang=\"he\">אקדח</html>");
  } });

  const result = await client.search("אקדח");
  assert.equal(result.status, 200);
  assert.equal(result.contentType, "text/html; charset=UTF-8");
  assert.match(result.html, /אקדח/);
  assert.equal(requests[0].url, buildTab4uSearchUrl("אקדח"));
  assert.equal(requests[0].options.redirect, "manual");
  assert.equal(requests[0].options.headers.accept, "text/html");
});

test("parses Tab4U song result cards into safe external links", () => {
  const html = `<a class="ruSongLink songLinkT" href="tabs/songs/241_%D7%90.html"><span></span><div class="artAndSI19"><div class="sNameI19">אקדח /</div> <div class="aNameI19">אביתר בנאי</div></div></a>
    <a class="ruSongLink" href="https://evil.example/tabs/songs/9_bad.html"><div class="sNameI19">Bad /</div><div class="aNameI19">Host</div></a>`;
  assert.deepEqual(parseTab4uSearchResults(html), [{
    id: "241", title: "אקדח", artist: "אביתר בנאי",
    source_url: "https://www.tab4u.com/tabs/songs/241_%D7%90.html",
  }]);
});

test("searchSongs fetches, parses, and labels the response source", async () => {
  const html = `<a class="ruSongLink" href="tabs/songs/241_song.html"><div class="sNameI19">Song /</div><div class="aNameI19">Artist</div></a>`;
  const client = createTab4uClient({ fetchImpl: async () => response(html) });
  assert.deepEqual(await client.searchSongs("Song"), {
    source: "tab4u",
    results: [{ id: "241", title: "Song", artist: "Artist", source_url: "https://www.tab4u.com/tabs/songs/241_song.html" }],
  });
});

test("searchSongs reuses recent results for the same normalized query", async () => {
  let requests = 0;
  const html = `<a class="ruSongLink" href="tabs/songs/241_song.html"><div class="sNameI19">Song /</div><div class="aNameI19">Artist</div></a>`;
  const client = createTab4uClient({ fetchImpl: async () => { requests += 1; return response(html); } });
  await client.searchSongs(" Song ");
  await client.searchSongs("song");
  assert.equal(requests, 1);
});

test("strictly accepts only canonical HTTPS Tab4U song URLs", () => {
  const url = "https://www.tab4u.com/tabs/songs/241_song.html";
  assert.equal(validateTab4uSongUrl(`${url}?type=piano#song`), url);
  for (const value of ["http://www.tab4u.com/tabs/songs/241_song.html", "https://tab4u.com/tabs/songs/241_song.html", "https://www.tab4u.com/resultsSimple", "https://www.tab4u.com@evil.test/tabs/songs/241_song.html"]) {
    assert.throws(() => validateTab4uSongUrl(value), { statusCode: 400 });
  }
});

test("Tab4U artist pages yield safe song links and provider pagination", () => {
  const artistUrl = "https://www.tab4u.com/tabs/artists/12_artist.html";
  const html = `<h1 id="artistNameInArt">Artist</h1><table><tr><td class="song"><a class="searchLink" href="../songs/241_song.html"><span class="songNameInArtList">Song</span></a></td></tr></table><div class="pagination"><a class="nextPre h" href="?s=40&amp;sort=views">Next</a></div>`;
  assert.deepEqual(parseTab4uArtistPage(html, artistUrl), {
    name: "Artist", songs: [{ id: "241", title: "Song", artist: "Artist", source_url: "https://www.tab4u.com/tabs/songs/241_song.html", search_source: "tab4u" }],
    page: 0, nextPage: 40, artist_url: artistUrl,
  });
  assert.equal(validateTab4uArtistUrl("https://www.tab4u.com/tabs/artists/12_artist.html"), artistUrl);
  for (const value of ["http://www.tab4u.com/tabs/artists/12_artist.html", "https://www.tab4u.com/profile.php?id=12", "https://www.tab4u.com@evil.test/tabs/artists/12_artist.html"]) {
    assert.throws(() => validateTab4uArtistUrl(value));
  }
});

test("Tab4U artist pagination is terminal at the provider page cap", async () => {
  const requested = [];
  const html = `<h1 id="artistNameInArt">Artist</h1><table><a class="searchLink" href="../songs/241_song.html"><span class="songNameInArtList">Song</span></a></table><div class="pagination"><a class="nextPre h" href="?s=4040&amp;sort=views">Next</a></div>`;
  const client = createTab4uClient({ fetchImpl: async (url) => { requested.push(String(url)); return response(html); } });
  const page = await client.artist("https://www.tab4u.com/tabs/artists/12_artist.html", 4000);
  assert.equal(new URL(requested[0]).searchParams.get("s"), "4000");
  assert.equal(page.nextPage, null);
});

test("parses metadata, sections, lyrics, and chord positions from a song page", () => {
  const html = `<h1><font>אקורדים לשיר אקדח של <a class='artistTitle rightKotInSong'>אביתר בנאי</a></font></h1>
    <div id="songContentTPL"><table><tr><td class="song">פתיחה:</td></tr><tr><td class="chords"><span class="c_C">Gm</span>&nbsp;&nbsp;<span class="c_C">F</span></td></tr></table><br>
    <table><tr><td class="song"><span class="titLine">בית:</span></td></tr><tr><td class="chords">&nbsp;<span class="c_C">D</span>&nbsp;&nbsp;<span class="c_C">Cm</span></td></tr><tr><td class="song">מילים&nbsp;לשיר</td></tr></table></div>`;
  assert.deepEqual(parseTab4uSongPage(html, "https://www.tab4u.com/tabs/songs/241_song.html"), {
    id: "241", title: "אקדח", artist: "אביתר בנאי", source_url: "https://www.tab4u.com/tabs/songs/241_song.html", source_font: "cousine",
    sections: [
      { name: "פתיחה", ltr: true, lines: [{ type: "chords", chords: [{ chord: "Gm", position: 0 }, { chord: "F", position: 4 }] }] },
      { name: "בית", lines: [{ type: "chords", chords: [{ chord: "D", position: 1 }, { chord: "Cm", position: 4 }] }, { type: "lyrics", text: "מילים לשיר" }] },
    ],
  });
});

test("marks a left-to-right arrow on Tab4U chord titles and leaves marked titles alone", () => {
  const html = `<h1>אקורדים לשיר Song של <a class="artistTitle">Artist</a></h1><div id="songContentTPL">
    <table><tr><td class="song">סולו:</td></tr><tr><td class="chords"><span class="c_C">Am</span></td></tr></table>
    <table><tr><td class="song">קודה:</td></tr><tr><td class="chords"><span class="c_C">C</span>&nbsp;<span class="c_C">G</span></td></tr></table>
    <table class="br"><tr><td class="song"><span class="titLine">מעבר:</span><span class="dirLTRArrow"></span></td></tr><tr><td class="chords"><span class="c_C">D</span> <span class="c_C">F</span></td></tr></table>
    <table><tr><td class="song">מעבר כמו הפתיחה</td></tr></table>
    </div>`;
  const sections = parseTab4uSongPage(html, "https://www.tab4u.com/tabs/songs/241_song.html").sections;
  assert.deepEqual(sections.map((section) => ({ name: section.name, ltr: section.ltr === true })), [
    { name: "סולו", ltr: false },
    { name: "קודה", ltr: false },
    { name: "מעבר", ltr: true },
  ]);
  assert.equal(sections[2].lines.at(-1)?.text, "מעבר כמו הפתיחה");
});

test("song fetches and parses only the validated Tab4U page", async () => {
  const html = `<h1>אקורדים לשיר Song של <a class="artistTitle">Artist</a></h1><div id="songContentTPL"><table><td class="chords"><span class="c_C">Am</span></td><td class="song">Line</td></table></div>`;
  const client = createTab4uClient({ fetchImpl: async () => response(html) });
  const result = await client.song("https://www.tab4u.com/tabs/songs/9_song.html");
  assert.equal(result.source, "tab4u");
  assert.equal(result.song.sections[0].lines[0].chords[0].chord, "Am");
});

test("maps HTTP, non-HTML, and oversized responses to a clean unavailable error", async () => {
  for (const fetchImpl of [
    async () => response("blocked", { status: 403 }),
    async () => response("{}", { contentType: "application/json" }),
    async () => response("", { length: 1024 * 1024 + 1 }),
  ]) {
    const client = createTab4uClient({ fetchImpl });
    await assert.rejects(
      () => client.search("אקדח"),
      (error) => error.statusCode === 502 && error.code === "TAB4U_UNAVAILABLE",
    );
  }
});


test("song requests wait for their configured timeout without retrying provider refusals", async () => {
  let attempts = 0;
  const refused = createTab4uClient({ fetchImpl: async () => { attempts += 1; return response("blocked", { status: 403 }); } });
  await assert.rejects(() => refused.song("https://www.tab4u.com/tabs/songs/9_song.html"), { code: "TAB4U_UNAVAILABLE" });
  assert.equal(attempts, 1);

  attempts = 0;
  const timedOut = createTab4uClient({ timeoutMs: 1, songTimeoutMs: 25, fetchImpl: async (_url, { signal }) => {
    attempts += 1;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  } });
  const started = Date.now();
  await assert.rejects(() => timedOut.song("https://www.tab4u.com/tabs/songs/9_song.html"), { code: "TAB4U_UNAVAILABLE" });
  assert.ok(Date.now() - started >= 20);
  assert.equal(attempts, 1);
});
