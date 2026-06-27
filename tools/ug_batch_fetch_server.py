#!/usr/bin/env python3
"""Local dashboard server for batch-fetching Ultimate Guitar tabs.

The browser UI never receives Supabase keys. This server reads local.properties,
fetches UG pages with curl.exe, extracts the embedded .js-store payload, and
submits page_data to the existing get-song edge function.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
TOOLS_DIR = ROOT / "tools"
DASHBOARD_PATH = TOOLS_DIR / "ug_batch_fetch_dashboard.html"
FETCH_DIR = ROOT / "docs" / "fetches"
LOCAL_PROPERTIES = ROOT / "local.properties"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/120.0.0.0 Safari/537.36"
)
ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
ACCEPT_LANGUAGE = "en-US,en;q=0.9"


class UgFetchError(Exception):
    """Expected fetch/parse/post failure surfaced to the dashboard."""


class StoreParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.data_content: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.data_content is not None:
            return
        attr_map = {key: value or "" for key, value in attrs}
        classes = attr_map.get("class", "").split()
        if tag == "div" and "js-store" in classes and "data-content" in attr_map:
            self.data_content = attr_map["data-content"]


@dataclass
class SupabaseConfig:
    url: str
    publishable_key: str


def read_local_properties() -> dict[str, str]:
    props: dict[str, str] = {}
    if not LOCAL_PROPERTIES.exists():
        return props
    for raw_line in LOCAL_PROPERTIES.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = value.strip()
    return props


def load_supabase_config() -> SupabaseConfig:
    props = read_local_properties()
    url = props.get("SUPABASE_URL", "").rstrip("/")
    key = props.get("SUPABASE_PUBLISHABLE_KEY", "")
    if not url or not key:
        raise UgFetchError("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is missing in local.properties")
    return SupabaseConfig(url=url, publishable_key=key)


def curl_path() -> str | None:
    return shutil.which("curl.exe") or shutil.which("curl")


def validate_tab_url(url: str) -> str:
    value = url.strip()
    parsed = urllib.parse.urlparse(value)
    host = parsed.netloc.lower()
    if parsed.scheme != "https":
        raise UgFetchError("Only https Ultimate Guitar tab URLs are accepted")
    if host not in {"tabs.ultimate-guitar.com", "www.ultimate-guitar.com", "ultimate-guitar.com"}:
        raise UgFetchError("URL host must be ultimate-guitar.com")
    if "/tab/" not in parsed.path:
        raise UgFetchError("URL must be an Ultimate Guitar tab page")
    return value


def safe_slug(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    raw = parsed.path.strip("/") or "ug-tab"
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", raw).strip("-")
    return slug[-96:] or "ug-tab"


def looks_like_cloudflare(html: str) -> bool:
    return any(
        marker in html
        for marker in (
            "Just a moment",
            "cf_chl_opt",
            "challenge-platform",
            "cf-browser-verification",
        )
    )


def parse_js_store(html: str) -> dict[str, Any]:
    parser = StoreParser()
    parser.feed(html)
    if not parser.data_content:
        if looks_like_cloudflare(html):
            raise UgFetchError("UG returned a Cloudflare page without .js-store data")
        raise UgFetchError("No .js-store data-content payload found in UG HTML")
    try:
        return json.loads(parser.data_content)
    except json.JSONDecodeError as exc:
        raise UgFetchError(f"Could not parse .js-store JSON: {exc}") from exc


def page_data_from_store(store: dict[str, Any]) -> dict[str, Any]:
    page_data = (
        store.get("store", {})
        .get("page", {})
        .get("data")
    )
    if not isinstance(page_data, dict):
        raise UgFetchError("UG .js-store payload did not contain store.page.data")
    return page_data


def summarize_page_data(page_data: dict[str, Any], source_url: str) -> dict[str, Any]:
    tab = page_data.get("tab") if isinstance(page_data.get("tab"), dict) else {}
    tab_view = page_data.get("tab_view") if isinstance(page_data.get("tab_view"), dict) else {}
    meta = tab_view.get("meta") if isinstance(tab_view.get("meta"), dict) else {}
    tuning = meta.get("tuning") if isinstance(meta.get("tuning"), dict) else {}
    wiki_tab = tab_view.get("wiki_tab") if isinstance(tab_view.get("wiki_tab"), dict) else {}
    applicature = tab_view.get("applicature") or page_data.get("applicature") or {}

    return {
        "source_url": source_url,
        "tab_id": tab.get("id"),
        "title": tab.get("song_name") or "",
        "artist": tab.get("artist_name") or "",
        "type": tab.get("type") or "",
        "votes": tab.get("votes") or 0,
        "rating": tab.get("rating"),
        "tonality": meta.get("tonality") or tab.get("tonality_name"),
        "capo": meta.get("capo") if "capo" in meta else tab.get("capo"),
        "tuning": tuning.get("value") if isinstance(tuning, dict) else None,
        "content_chars": len(wiki_tab.get("content") or ""),
        "versions": len(tab_view.get("versions") or []),
        "strummings": len(tab_view.get("strummings") or []),
        "chord_shape_names": len(applicature) if isinstance(applicature, dict) else 0,
    }


def summarize_get_song_response(body: dict[str, Any], source_url: str) -> dict[str, Any]:
    song = body.get("song") if isinstance(body.get("song"), dict) else {}
    return {
        "source_url": source_url,
        "source": body.get("source"),
        "song_id": song.get("id"),
        "title": song.get("title") or "",
        "artist": song.get("artist") or "",
        "capo": song.get("capo"),
        "tonality": song.get("tonality"),
        "tuning": song.get("tuning"),
        "votes": song.get("votes") or 0,
        "sections": len(song.get("sections") or []),
        "chord_shape_names": len(song.get("chord_shapes") or {}),
        "strummings": len(song.get("strummings") or []),
        "versions": len(song.get("versions") or []),
    }


def post_get_song(config: SupabaseConfig, payload: dict[str, Any], timeout_seconds: int) -> tuple[int, dict[str, Any]]:
    endpoint = f"{config.url}/functions/v1/get-song"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=data,
        method="POST",
        headers={
            "apikey": config.publishable_key,
            "Authorization": f"Bearer {config.publishable_key}",
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = {"error": raw[:300]}
        return exc.code, body
    except urllib.error.URLError as exc:
        raise UgFetchError(f"Supabase request failed: {exc.reason}") from exc


def run_curl(url: str, timeout_seconds: int) -> dict[str, Any]:
    exe = curl_path()
    if not exe:
        raise UgFetchError("curl.exe was not found on PATH")

    FETCH_DIR.mkdir(parents=True, exist_ok=True)
    temp_path = FETCH_DIR / f".tmp-ug-{uuid.uuid4().hex}.html"
    write_out = "STATUS:%{http_code}\nFINAL:%{url_effective}\nTYPE:%{content_type}\nSIZE:%{size_download}\n"
    cmd = [
        exe,
        "-L",
        "--compressed",
        "-sS",
        "--max-time",
        str(timeout_seconds),
        "-A",
        USER_AGENT,
        "-H",
        f"Accept: {ACCEPT}",
        "-H",
        f"Accept-Language: {ACCEPT_LANGUAGE}",
        "-o",
        str(temp_path),
        "-w",
        write_out,
        url,
    ]

    try:
        started = time.perf_counter()
        proc = subprocess.run(
            cmd,
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=timeout_seconds + 10,
        )
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        html_bytes = temp_path.read_bytes() if temp_path.exists() else b""
    except subprocess.TimeoutExpired as exc:
        raise UgFetchError(f"curl timed out after {timeout_seconds} seconds") from exc
    finally:
        if temp_path.exists():
            try:
                temp_path.unlink()
            except OSError:
                pass

    meta: dict[str, str] = {}
    for line in proc.stdout.splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.lower()] = value

    status_code = int(meta.get("status", "0") or "0")
    html = html_bytes.decode("utf-8", errors="replace")
    if proc.returncode != 0:
        message = proc.stderr.strip() or "curl failed"
        raise UgFetchError(message)
    if not html:
        raise UgFetchError("curl returned an empty response")

    return {
        "status_code": status_code,
        "final_url": meta.get("final", url),
        "content_type": meta.get("type", ""),
        "size": int(float(meta.get("size", "0") or "0")),
        "elapsed_ms": elapsed_ms,
        "html": html,
        "looks_like_cloudflare": looks_like_cloudflare(html),
    }


def artifact_dir_for(url: str, page_summary: dict[str, Any] | None) -> Path:
    tab_id = page_summary.get("tab_id") if page_summary else None
    stamp = time.strftime("%Y%m%d-%H%M%S")
    suffix = f"{tab_id}-{safe_slug(url)}" if tab_id else safe_slug(url)
    return FETCH_DIR / "batch" / f"{stamp}-{suffix}"


def save_json(path: Path, data: dict[str, Any]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def fetch_one(options: dict[str, Any]) -> dict[str, Any]:
    source_url = validate_tab_url(str(options.get("url") or ""))
    timeout_seconds = max(10, min(int(options.get("timeoutSeconds") or 60), 180))
    cache_first = bool(options.get("cacheFirst", True))
    save_artifacts = bool(options.get("saveArtifacts", True))
    save_html = bool(options.get("saveHtml", False))

    config = load_supabase_config()
    result: dict[str, Any] = {
        "ok": False,
        "url": source_url,
        "cache_probe": None,
        "curl": None,
        "artifact_dir": None,
        "files": {},
    }

    if cache_first:
        status, body = post_get_song(config, {"tab_url": source_url}, timeout_seconds)
        result["cache_probe"] = {"status_code": status, "source": body.get("source"), "error": body.get("error")}
        if status == 200 and body.get("source") == "cache":
            summary = summarize_get_song_response(body, source_url)
            result.update({
                "ok": True,
                "skipped_ug": True,
                "source": "cache",
                "summary": summary,
            })
            return result

    curl_result = run_curl(source_url, timeout_seconds)
    result["curl"] = {
        "status_code": curl_result["status_code"],
        "final_url": curl_result["final_url"],
        "content_type": curl_result["content_type"],
        "size": curl_result["size"],
        "elapsed_ms": curl_result["elapsed_ms"],
        "looks_like_cloudflare": curl_result["looks_like_cloudflare"],
    }
    html = curl_result["html"]
    store = parse_js_store(html)
    page_data = page_data_from_store(store)
    page_summary = summarize_page_data(page_data, source_url)

    page_data_json = json.dumps(page_data, ensure_ascii=False, separators=(",", ":"))
    status, body = post_get_song(
        config,
        {
            "tab_url": source_url,
            "votes": page_summary.get("votes") or 0,
            "page_data": page_data_json,
        },
        timeout_seconds,
    )
    result["get_song"] = {"status_code": status, "source": body.get("source"), "error": body.get("error")}
    if status < 200 or status >= 300:
        raise UgFetchError(f"get-song failed with HTTP {status}: {body.get('error') or 'unknown error'}")

    server_summary = summarize_get_song_response(body, source_url)
    summary = {**page_summary, **server_summary}

    if save_artifacts:
        out_dir = artifact_dir_for(source_url, page_summary)
        out_dir.mkdir(parents=True, exist_ok=True)
        save_json(out_dir / "page-data.json", page_data)
        save_json(out_dir / "summary.json", summary)
        save_json(out_dir / "get-song-result.json", {"status_code": status, "source": body.get("source"), "summary": server_summary})
        result["files"]["page_data"] = str(out_dir / "page-data.json")
        result["files"]["summary"] = str(out_dir / "summary.json")
        result["files"]["get_song_result"] = str(out_dir / "get-song-result.json")
        if save_html:
            html_path = out_dir / "page.html"
            html_path.write_text(html, encoding="utf-8")
            result["files"]["html"] = str(html_path)
        result["artifact_dir"] = str(out_dir)

    result.update({
        "ok": True,
        "skipped_ug": False,
        "source": body.get("source"),
        "summary": summary,
    })
    return result


class Handler(BaseHTTPRequestHandler):
    server_version = "UgBatchFetch/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"{self.address_string()} - {fmt % args}")

    def send_json(self, data: dict[str, Any], status: int = 200) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if path in {"/", "/ug-batch-fetch-dashboard.html"}:
            self.serve_dashboard()
            return
        if path == "/api/status":
            self.send_json(self.status_payload())
            return
        self.send_error(404)

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if path != "/api/fetch":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8")
            payload = json.loads(raw) if raw else {}
            started = time.perf_counter()
            data = fetch_one(payload)
            data["elapsed_ms"] = int((time.perf_counter() - started) * 1000)
            self.send_json(data)
        except UgFetchError as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=400)
        except Exception as exc:
            self.send_json({"ok": False, "error": f"{exc.__class__.__name__}: {exc}"}, status=500)

    def serve_dashboard(self) -> None:
        if not DASHBOARD_PATH.exists():
            self.send_error(404, "Dashboard HTML not found")
            return
        body = DASHBOARD_PATH.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def status_payload(self) -> dict[str, Any]:
        props = read_local_properties()
        return {
            "ok": True,
            "root": str(ROOT),
            "fetch_dir": str(FETCH_DIR),
            "curl": curl_path(),
            "has_supabase_url": bool(props.get("SUPABASE_URL")),
            "has_publishable_key": bool(props.get("SUPABASE_PUBLISHABLE_KEY")),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve the local UG batch fetch dashboard.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()

    FETCH_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"UG batch fetch dashboard: http://{args.host}:{args.port}/")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
