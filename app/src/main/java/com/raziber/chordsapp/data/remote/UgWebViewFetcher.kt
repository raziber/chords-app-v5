package com.raziber.chordsapp.data.remote

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume

private const val TAG = "UgWebViewFetcher"

data class UgScrapedResult(
    val songId: Long,
    val songName: String,
    val artistName: String,
    val tabUrl: String,
    val type: String,
    val votes: Int,
    val rating: Int,
    val coverUrl: String?,
)

data class UgSearchPage(
    val results: List<UgScrapedResult>,
    val hasMore: Boolean
)

/**
 * Fetches Cloudflare-protected UG pages via a hidden WebView.
 *
 * Plain HttpURLConnection / OkHttp can't pass UG's "Just a moment..." JS challenge —
 * Cloudflare fingerprints the TLS handshake, not just headers. A real WebView runs the
 * challenge JS, gets a cf_clearance cookie, and persists it in CookieManager so
 * subsequent fetches in the session skip the challenge.
 *
 * Search results are no longer hydrated into window.UGAPP.store; they're rendered
 * directly into the DOM. We extract them by running JS against the loaded page.
 */
@Singleton
class UgWebViewFetcher @Inject constructor(
    @ApplicationContext private val context: Context
) : UgSource {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val mutex = Mutex()
    @Volatile private var webView: WebView? = null

    /**
     * Loads a search page in the WebView and extracts results from the rendered DOM.
     * Returns null if the page failed to load or no results are present.
     */
    override suspend fun fetchSearchResults(url: String, timeoutMs: Long): UgSearchPage? = mutex.withLock {
        withContext(Dispatchers.Main) {
            try {
                val wv = ensureWebView()
                if (!loadPage(wv, url, timeoutMs)) return@withContext null
                val raw = evaluateJavaScript(wv, EXTRACTOR_JS) ?: return@withContext null
                parseExtractorResult(raw).also {
                    Log.d(TAG, "search '$url' -> ${it.results.size} results, hasMore=${it.hasMore}")
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w(TAG, "fetchSearchResults threw for $url: ${e.javaClass.simpleName}: ${e.message}")
                null
            }
        }
    }

    /**
     * Loads a UG tab page and returns `window.UGAPP.store.page.data` serialized as JSON,
     * or null if it didn't populate in time.
     *
     * UG no longer ships the page data as a `data-content=` HTML attribute — it's only
     * populated at runtime by hydration JS — so we evaluate inside the WebView. We poll
     * because `window.UGAPP` exists before its `.store.page.data` subtree is filled.
     */
    override suspend fun fetchTabPageData(url: String, timeoutMs: Long): String? = mutex.withLock {
        withContext(Dispatchers.Main) {
            try {
                val wv = ensureWebView()
                if (!loadPage(wv, url, timeoutMs, probeBeforePageCommit = true)) return@withContext null
                val extractor = "(function(){try{var d=window.UGAPP&&window.UGAPP.store&&" +
                    "window.UGAPP.store.page&&window.UGAPP.store.page.data;" +
                    "return d?JSON.stringify(d):null;}catch(e){return null;}})();"
                val deadline = System.currentTimeMillis() + 6_000
                while (System.currentTimeMillis() < deadline) {
                    val raw = evaluateJavaScript(wv, extractor)
                    if (raw != null) return@withContext raw
                    delay(200)
                }
                Log.w(TAG, "fetchTabPageData: window.UGAPP.store.page.data never populated for $url")
                null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w(TAG, "fetchTabPageData threw for $url: ${e.javaClass.simpleName}: ${e.message}")
                null
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureWebView(): WebView {
        webView?.let { return it }
        val wv = WebView(context)
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            userAgentString =
                "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 " +
                    "(KHTML, like Gecko) Chrome/120.0.0.6099.115 Mobile Safari/537.36"
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        webView = wv
        return wv
    }

    /**
     * Loads [url] in [wv], waits until the page is past Cloudflare and rendered.
     * Returns true on success, false on hard failure or timeout-without-content.
     */
    private suspend fun loadPage(
        wv: WebView,
        url: String,
        timeoutMs: Long,
        probeBeforePageCommit: Boolean = false,
    ): Boolean =
        suspendCancellableCoroutine { cont ->
            val deadline = System.currentTimeMillis() + timeoutMs
            var resumed = false
            var probing = false
            // Only one probe is ever scheduled at a time — each probe() either resumes or
            // re-posts itself once its JS callback fires.
            var pendingProbe: Runnable? = null
            var deadlineTimeout: Runnable? = null

            fun resume(success: Boolean) {
                if (resumed) return
                resumed = true
                pendingProbe?.let(mainHandler::removeCallbacks)
                pendingProbe = null
                deadlineTimeout?.let(mainHandler::removeCallbacks)
                deadlineTimeout = null
                if (cont.isActive) cont.resume(success)
            }

            fun probe() {
                if (resumed || probing) return
                probing = true
                wv.evaluateJavascript("(function(){return location.href;})();") { locationJson ->
                    val location = decodeJsString(locationJson)
                    // An eager tab probe must not accept the previous page while navigation is
                    // still in flight. Search pages continue to wait for a page callback.
                    if (probeBeforePageCommit && location != url) {
                        probing = false
                        val r = Runnable { probe() }
                        pendingProbe = r
                        mainHandler.postDelayed(r, 300)
                        return@evaluateJavascript
                    }
                    wv.evaluateJavascript(
                        "(function(){return document.documentElement.outerHTML;})();"
                    ) inner@ { json ->
                        probing = false
                        if (resumed) return@inner
                        val html = decodeJsString(json)
                        val tooSmall = html != null && html.length < 1000
                        when {
                            html != null && !tooSmall && !looksLikeCfChallenge(html) -> resume(true)
                            System.currentTimeMillis() > deadline -> {
                                Log.w(TAG, "page didn't render before $timeoutMs ms for $url (len=${html?.length})")
                                resume(false)
                            }
                            else -> {
                                val r = Runnable { probe() }
                                pendingProbe = r
                                mainHandler.postDelayed(r, 300)
                            }
                        }
                    }
                }
            }

            // If the caller cancels mid-flight, drop the queued probe so the WebView
            // doesn't keep doing JS work for a result no one is waiting for. Mutating
            // `resumed`/`pendingProbe` happens on the main thread (the only thread that
            // reads them) to avoid a race with an in-flight probe().
            cont.invokeOnCancellation {
                mainHandler.post {
                    resumed = true
                    pendingProbe?.let(mainHandler::removeCallbacks)
                    pendingProbe = null
                    deadlineTimeout?.let(mainHandler::removeCallbacks)
                    deadlineTimeout = null
                    wv.stopLoading()
                }
            }

            wv.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, finishedUrl: String) {
                    if (!finishedUrl.contains("ultimate-guitar.com")) return
                    probe()
                }

                // UG search pages keep ads and media active, so onPageFinished can be delayed
                // indefinitely. The committed page is enough: probe() waits for the actual
                // result DOM before returning success.
                override fun onPageCommitVisible(view: WebView, committedUrl: String) {
                    if (!committedUrl.contains("ultimate-guitar.com")) return
                    probe()
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    if (request.isForMainFrame) {
                        Log.w(TAG, "WebView main-frame error ${error.errorCode} for $url: ${error.description}")
                        resume(false)
                    }
                }
            }

            // This timeout must not depend on a WebView lifecycle callback. Some UG pages never
            // finish while their media continues loading; without this the shared mutex is held
            // forever and a user-selected song cannot start.
            deadlineTimeout = Runnable {
                if (!resumed) {
                    Log.w(TAG, "page didn't render before $timeoutMs ms for $url")
                    wv.stopLoading()
                    resume(false)
                }
            }
            mainHandler.postDelayed(deadlineTimeout!!, timeoutMs)
            wv.loadUrl(url)
            if (probeBeforePageCommit) {
                mainHandler.postDelayed(Runnable { probe() }, 300)
            }
        }

    private suspend fun evaluateJavaScript(wv: WebView, js: String): String? =
        suspendCancellableCoroutine { cont ->
            wv.evaluateJavascript(js) { raw ->
                if (cont.isActive) cont.resume(decodeJsString(raw))
            }
        }

    private fun parseExtractorResult(raw: String): UgSearchPage {
        val obj = JSONObject(raw)
        val arr = obj.optJSONArray("results") ?: return UgSearchPage(emptyList(), false)
        val out = ArrayList<UgScrapedResult>(arr.length())
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            out += UgScrapedResult(
                songId = r.optLong("song_id"),
                songName = r.optString("song_name"),
                artistName = r.optString("artist_name"),
                tabUrl = r.optString("tab_url"),
                type = r.optString("type"),
                votes = r.optInt("votes"),
                rating = r.optInt("rating"),
                coverUrl = r.optString("cover_url").ifEmpty { null },
            )
        }
        return UgSearchPage(out, obj.optBoolean("hasMore", false))
    }

    private fun looksLikeCfChallenge(html: String): Boolean =
        html.contains("Just a moment...") ||
            html.contains("cf_chl_opt") ||
            html.contains("challenge-platform")

    private fun decodeJsString(json: String?): String? {
        if (json.isNullOrEmpty() || json == "null") return null
        return try {
            JSONArray("[$json]").getString(0)
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        // Search-results extractor. Runs in the loaded page; reads each
        // <article data-tab-id="N"> row and pulls title / artist / type / votes / rating.
        // UG injects a "Tab Pro" upsell anchor pointing at play.google.com inside each row;
        // we skip those and pick the canonical /tab/...-<id> link.
        //
        // Covers aren't in the article DOM, but UG ships the full search-result JSON on
        // <div class="js-store" data-content="{...}"> during SSR. We parse that once and
        // build a tab_id -> album cover URL map, then enrich each DOM row with it.
        private val EXTRACTOR_JS = """
            (function() {
              function txt(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
              function num(s) { return parseInt(String(s || '').replace(/[^\d]/g, ''), 10) || 0; }
              var coverByTabId = {};
              try {
                var store = document.querySelector('.js-store');
                var raw = store && (store.dataset.content || store.getAttribute('data-content'));
                if (raw) {
                  var ssr = JSON.parse(raw);
                  var ssrResults = ssr && ssr.store && ssr.store.page && ssr.store.page.data && ssr.store.page.data.results;
                  if (Array.isArray(ssrResults)) {
                    for (var si = 0; si < ssrResults.length; si++) {
                      var sr = ssrResults[si];
                      var sid = sr && sr.id;
                      var cu = sr && sr.album_cover && sr.album_cover.web_album_cover && sr.album_cover.web_album_cover.small;
                      if (sid && cu) coverByTabId[sid] = cu;
                    }
                  }
                }
              } catch (e) {}
              var TYPE_RE = /(CRD|CHORDS|TAB|TABS|BASS|UKE|UKULELE|GP|GUITAR PRO|POW|POWER|DRUM|DRUMS|VID|VIDEO|OFFICIAL|TAB PRO|PRO)/i;
              var TYPE_MAP = {
                'CRD': 'Chords', 'CHORDS': 'Chords',
                'TAB': 'Tab', 'TABS': 'Tab',
                'BASS': 'Bass',
                'UKE': 'Ukulele', 'UKULELE': 'Ukulele',
                'GP': 'Guitar Pro', 'GUITAR PRO': 'Guitar Pro',
                'POW': 'Power', 'POWER': 'Power',
                'DRUM': 'Drums', 'DRUMS': 'Drums',
                'VID': 'Video', 'VIDEO': 'Video',
                'OFFICIAL': 'Official',
                'PRO': 'Pro', 'TAB PRO': 'Pro'
              };
              function extractRow(art) {
                var tabId = parseInt(art.dataset.tabId, 10);
                if (!tabId) return null;
                // The canonical tab link contains "/tab/" and ends with "-<tabId>".
                var canonical = null;
                var anchors = art.querySelectorAll('a[href*="/tab/"]');
                for (var j = 0; j < anchors.length; j++) {
                  var h = anchors[j].getAttribute('href') || '';
                  if (h.indexOf('/send?') !== -1) continue;
                  if (h.indexOf('play.google.com') !== -1) continue;
                  if (h.indexOf('-' + tabId) === -1) continue;
                  canonical = anchors[j];
                  break;
                }
                if (!canonical) return null;
                var hrefRaw = canonical.getAttribute('href') || '';
                var tabUrl = hrefRaw.indexOf('//') === 0 ? 'https:' + hrefRaw : (canonical.href || hrefRaw);
                var typeRaw = txt(art.querySelector('.ugm-list--type')).toUpperCase();
                var type = TYPE_MAP[typeRaw] || typeRaw || 'Chords';
                var rating = art.querySelectorAll('.ugm-icon__star.active').length;
                var rowText = txt(art);
                // "<title> <artist> [<votes>] <TYPE>" — votes optional.
                var votes = 0;
                var votesMatch = rowText.match(/([\d,]+)\s+([A-Z][A-Z ]+)\s*$/);
                if (votesMatch) votes = num(votesMatch[1]);
                var title = txt(canonical);
                // Artist: the row text minus the title prefix and the trailing "<votes> <TYPE>" suffix.
                var rest = rowText;
                if (title && rest.indexOf(title) === 0) rest = rest.substring(title.length).trim();
                if (votesMatch) {
                  var vIdx = rest.lastIndexOf(votesMatch[0]);
                  if (vIdx >= 0) rest = rest.substring(0, vIdx).trim();
                } else if (typeRaw) {
                  var tIdx = rest.lastIndexOf(typeRaw);
                  if (tIdx >= 0) rest = rest.substring(0, tIdx).trim();
                }
                return {
                  song_id: tabId,
                  song_name: title,
                  artist_name: rest,
                  tab_url: tabUrl,
                  type: type,
                  votes: votes,
                  rating: rating,
                  cover_url: coverByTabId[tabId] || ''
                };
              }
              var articles = document.querySelectorAll('article[data-tab-id]');
              var out = [];
              for (var i = 0; i < articles.length; i++) {
                var r = extractRow(articles[i]);
                if (r) out.push(r);
              }
              // Pagination: any link in the document targeting a higher page number means more.
              var current = 1;
              var cm = location.search.match(/[?&]page=(\d+)/);
              if (cm) current = parseInt(cm[1], 10);
              var hasMore = false;
              var pageLinks = document.querySelectorAll('a[href*="page="]');
              for (var k = 0; k < pageLinks.length; k++) {
                var pm = (pageLinks[k].getAttribute('href') || '').match(/[?&]page=(\d+)/);
                if (pm && parseInt(pm[1], 10) > current) { hasMore = true; break; }
              }
              return JSON.stringify({ results: out, hasMore: hasMore });
            })();
        """.trimIndent()
    }
}
