#!/usr/bin/env python3
"""Build a UG list output and backfill persistent song/list SQLite DBs.

Given a paginated Ultimate Guitar list URL template such as:

    https://www.ultimate-guitar.com/explore?page={page}

the script walks pages in order, extracts tab URLs from the hydrated
``.js-store`` payload, writes a single ordered URL list, and then makes sure
every URL has a full song row in the local songs DB. Existing local song rows
are skipped.
"""

from __future__ import annotations

import argparse
import json
import re
import shlex
import sqlite3
import sys
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except AttributeError:
    pass

from ug_batch_fetch_server import (  # noqa: E402
    FETCH_DIR,
    ROOT,
    UgFetchError,
    load_supabase_config,
    page_data_from_store,
    parse_js_store,
    post_get_song,
    run_curl,
    summarize_page_data,
)


TAB_URL_PREFIX = "https://tabs.ultimate-guitar.com/tab/"
DEFAULT_SONGS_DB = FETCH_DIR / "db" / "songs.sqlite"
DEFAULT_LISTS_DB = FETCH_DIR / "db" / "lists.sqlite"
DEFAULT_OUT_ROOT = FETCH_DIR / "catalog-lists"
DEFAULT_SEED_JSONL = FETCH_DIR / "consolidated" / "songs.jsonl"
DEFAULT_LISTS_FILE = FETCH_DIR / "lists_to_fetch.txt"
DEFAULT_LIST_PAGE_SIZE = 50
DEFAULT_LIST_RETRY_ROUNDS = 24
DEFAULT_SONG_RETRY_ROUNDS = 8
DEFAULT_QUEUE_ENTRY_ROUNDS = 5
DEFAULT_QUEUE_RETRY_SLEEP_SECONDS = 60.0
DEFAULT_UG_MAX_LIST_PAGES = 100
DEFAULT_BLOCKED_RETRY_BACKOFF_SECONDS = 2.0
DEFAULT_BLOCKED_RETRY_BACKOFF_MULTIPLIER = 2.0
DEFAULT_BLOCKED_RETRY_MAX_SECONDS = 45.0


class CatalogError(Exception):
    """Expected pipeline failure surfaced as a readable CLI error."""


class StopListing(Exception):
    def __init__(self, page: int, reason: str) -> None:
        super().__init__(reason)
        self.page = page
        self.reason = reason


@dataclass(frozen=True)
class PageLinks:
    page_number: int
    page_url: str
    urls: list[str]
    total_pages: int | None


@dataclass(frozen=True)
class QueueEntry:
    line_number: int
    url_template: str
    list_name: str


def now_stamp() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def list_name_stamp() -> str:
    return time.strftime("UG list %Y-%m-%d %H-%M-%S")


def safe_path_name(name: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9._ -]+", "-", name).strip(" .-")
    value = re.sub(r"\s+", "-", value)
    return value[:120] or time.strftime("ug-list-%Y%m%d-%H%M%S")


def json_text(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def json_safe(data: Any) -> Any:
    if isinstance(data, Path):
        return str(data)
    if isinstance(data, dict):
        return {key: json_safe(value) for key, value in data.items()}
    if isinstance(data, list):
        return [json_safe(value) for value in data]
    return data


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def write_lines(path: Path, lines: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def parse_queue_line(line: str, line_number: int) -> QueueEntry | None:
    stripped = line.strip()
    if not stripped or stripped.startswith("#"):
        return None

    try:
        parts = shlex.split(stripped)
    except ValueError as exc:
        raise CatalogError(f"Could not parse {line_number}: {exc}") from exc
    if len(parts) != 2:
        raise CatalogError(
            f"Could not parse {line_number}: expected '<url> \"list name\"'"
        )
    return QueueEntry(line_number=line_number, url_template=parts[0], list_name=parts[1])


def read_queue_entries(path: Path) -> list[QueueEntry]:
    if not path.exists():
        raise CatalogError(f"Lists file does not exist: {display_path(path)}")

    entries: list[QueueEntry] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        entry = parse_queue_line(line, line_number)
        if entry is not None:
            entries.append(entry)
    return entries


def remove_queue_entry(path: Path, entry: QueueEntry) -> None:
    lines = path.read_text(encoding="utf-8").splitlines()
    remaining: list[str] = []
    removed = False
    for line_number, line in enumerate(lines, start=1):
        if not removed:
            try:
                parsed = parse_queue_line(line, line_number)
            except CatalogError:
                parsed = None
            if (
                parsed is not None
                and parsed.url_template == entry.url_template
                and parsed.list_name == entry.list_name
            ):
                removed = True
                continue
        remaining.append(line)

    if not removed:
        raise CatalogError(f"Queue entry was already removed: {entry.list_name}")
    write_lines(path, remaining)


def display_path(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def sleep_between(seconds: float) -> None:
    if seconds > 0:
        time.sleep(seconds)


def should_backoff_after_error(error: str) -> bool:
    error_lower = error.lower()
    return (
        "http 403" in error_lower
        or "operation timed out" in error_lower
        or "curl: (28)" in error_lower
        or "timed out" in error_lower
    )


def retry_sleep_seconds(args: argparse.Namespace, base_gap_seconds: float, attempt: int, error: str) -> float:
    if not should_backoff_after_error(error):
        return base_gap_seconds
    delay = args.blocked_retry_backoff_seconds * (
        args.blocked_retry_backoff_multiplier ** max(0, attempt - 1)
    )
    return max(base_gap_seconds, min(args.blocked_retry_max_seconds, delay))


def sleep_after_retry_error(
    args: argparse.Namespace,
    *,
    base_gap_seconds: float,
    attempt: int,
    error: str,
    label: str,
) -> None:
    delay = retry_sleep_seconds(args, base_gap_seconds, attempt, error)
    if delay > base_gap_seconds:
        print(f"{label} backing off {delay:.1f}s before retry", flush=True)
    sleep_between(delay)


def resume_start_page(url_count: int) -> int:
    if url_count <= 0:
        return 1
    completed_pages = (url_count + DEFAULT_LIST_PAGE_SIZE - 1) // DEFAULT_LIST_PAGE_SIZE
    return completed_pages + 1


def render_page_url(template: str, page: int) -> str:
    if "{page}" in template:
        return template.format(page=page)

    parsed = urllib.parse.urlparse(template)
    query = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    replaced = False
    next_query: list[tuple[str, str]] = []
    for key, value in query:
        if key == "page":
            next_query.append((key, str(page)))
            replaced = True
        else:
            next_query.append((key, value))
    if not replaced:
        next_query.append(("page", str(page)))
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(next_query)))


def tab_id_from_url(url: str) -> str | None:
    slug = url.rstrip("/").rsplit("/", 1)[-1].split("?", 1)[0]
    candidate = slug.rsplit("-", 1)[-1] if "-" in slug else ""
    return candidate if candidate.isdigit() else None


def extract_tab_urls_from_store(store: dict[str, Any]) -> list[str]:
    tabs = (
        store.get("store", {})
        .get("page", {})
        .get("data", {})
        .get("data", {})
        .get("tabs")
    )
    if not isinstance(tabs, list):
        raise CatalogError("UG .js-store payload did not contain store.page.data.data.tabs")

    urls: list[str] = []
    seen: set[str] = set()
    for tab in tabs:
        if not isinstance(tab, dict):
            continue
        url = tab.get("tab_url") or tab.get("url")
        if not isinstance(url, str) or not url.startswith(TAB_URL_PREFIX):
            continue
        if url in seen:
            continue
        seen.add(url)
        urls.append(url)
    return urls


def total_pages_from_store(store: dict[str, Any]) -> int | None:
    pages = (
        store.get("store", {})
        .get("page", {})
        .get("data", {})
        .get("pagination", {})
        .get("pages")
    )
    return pages if isinstance(pages, int) and pages > 0 else None


def fetch_list_page(template: str, page: int, timeout_seconds: int) -> PageLinks:
    page_url = render_page_url(template, page)
    curl_result = run_curl(page_url, timeout_seconds)
    status_code = int(curl_result.get("status_code") or 0)
    if status_code in {404, 410}:
        raise StopListing(page, f"HTTP {status_code}")
    if status_code >= 400:
        raise CatalogError(f"UG returned HTTP {status_code} for {page_url}")

    store = parse_js_store(str(curl_result["html"]))
    urls = extract_tab_urls_from_store(store)
    if not urls:
        raise StopListing(page, "no tab URLs")
    return PageLinks(
        page_number=page,
        page_url=page_url,
        urls=urls,
        total_pages=total_pages_from_store(store),
    )


def fetch_list_page_with_retries(args: argparse.Namespace, page: int) -> PageLinks:
    last_error = ""
    for attempt in range(1, args.list_retry_rounds + 1):
        try:
            return fetch_list_page(args.list_url_template, page, args.timeout_seconds)
        except StopListing:
            raise
        except Exception as exc:
            last_error = str(exc)
            if attempt >= args.list_retry_rounds:
                break
            print(
                f"[list page {page}] retry {attempt}/{args.list_retry_rounds} after: {last_error}",
                flush=True,
            )
            sleep_after_retry_error(
                args,
                base_gap_seconds=args.page_gap_seconds,
                attempt=attempt,
                error=last_error,
                label=f"[list page {page}]",
            )
    raise CatalogError(f"Could not fetch list page {page} after {args.list_retry_rounds} attempts: {last_error}")


def open_db(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_songs_db(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS songs (
            url TEXT PRIMARY KEY,
            tab_id TEXT,
            title TEXT,
            artist TEXT,
            source TEXT,
            page_data_json TEXT,
            song_json TEXT NOT NULL,
            response_json TEXT NOT NULL,
            summary_json TEXT NOT NULL,
            fetched_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            fetch_count INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS song_fetch_failures (
            url TEXT PRIMARY KEY,
            error TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS songs_tab_id_idx ON songs(tab_id);
        CREATE INDEX IF NOT EXISTS songs_artist_title_idx ON songs(artist, title);
        """
    )
    columns = {
        str(row["name"])
        for row in conn.execute("PRAGMA table_info(songs)")
    }
    if "page_data_json" not in columns:
        conn.execute("ALTER TABLE songs ADD COLUMN page_data_json TEXT")
    conn.commit()


def init_lists_db(conn: sqlite3.Connection) -> None:
    tables = {
        str(row["name"])
        for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    if "list_runs" in tables or "list_pages" in tables:
        conn.executescript(
            """
            DROP TABLE IF EXISTS list_urls;
            DROP TABLE IF EXISTS list_pages;
            DROP TABLE IF EXISTS list_runs;
            """
        )
    elif "list_urls" in tables:
        columns = {
            str(row["name"])
            for row in conn.execute("PRAGMA table_info(list_urls)")
        }
        if "list_id" not in columns:
            conn.execute("DROP TABLE IF EXISTS list_urls")

    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS lists (
            list_id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            source_template_url TEXT NOT NULL,
            output_path TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            finished_at TEXT,
            stop_reason TEXT,
            url_count INTEGER NOT NULL DEFAULT 0,
            params_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS list_urls (
            list_id TEXT NOT NULL,
            ordinal INTEGER NOT NULL,
            url TEXT NOT NULL,
            PRIMARY KEY (list_id, ordinal),
            UNIQUE (list_id, url),
            FOREIGN KEY (list_id) REFERENCES lists(list_id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS list_urls_url_idx ON list_urls(url);
        """
    )
    conn.commit()


def song_summary(song: dict[str, Any], source: str | None, url: str) -> dict[str, Any]:
    return {
        "source_url": url,
        "source": source,
        "song_id": song.get("id") or tab_id_from_url(url),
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


def row_url(row: dict[str, Any]) -> str | None:
    url = row.get("url")
    if url:
        return str(url)
    song = row.get("song")
    if isinstance(song, dict) and song.get("source_url"):
        return str(song["source_url"])
    return None


def upsert_song(
    conn: sqlite3.Connection,
    *,
    url: str,
    body: dict[str, Any],
    page_data: dict[str, Any] | None = None,
    fetched_at: str,
    increment_fetch_count: bool,
) -> None:
    song = body.get("song")
    if not isinstance(song, dict):
        raise CatalogError(f"get-song response for {url} did not contain a song object")

    source = body.get("source")
    summary = song_summary(song, str(source) if source else None, url)
    page_data_json = json_text(page_data) if page_data is not None else None
    if increment_fetch_count:
        conn.execute(
            """
            INSERT INTO songs (
                url, tab_id, title, artist, source, page_data_json, song_json, response_json,
                summary_json, fetched_at, updated_at, last_seen_at, fetch_count
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            ON CONFLICT(url) DO UPDATE SET
                tab_id=excluded.tab_id,
                title=excluded.title,
                artist=excluded.artist,
                source=excluded.source,
                page_data_json=COALESCE(excluded.page_data_json, songs.page_data_json),
                song_json=excluded.song_json,
                response_json=excluded.response_json,
                summary_json=excluded.summary_json,
                updated_at=excluded.updated_at,
                last_seen_at=excluded.last_seen_at,
                fetch_count=songs.fetch_count + 1
            """,
            (
                url,
                str(summary["song_id"]) if summary["song_id"] is not None else None,
                summary["title"],
                summary["artist"],
                source,
                page_data_json,
                json_text(song),
                json_text(body),
                json_text(summary),
                fetched_at,
                fetched_at,
                fetched_at,
            ),
        )
    else:
        conn.execute(
            """
            INSERT OR IGNORE INTO songs (
                url, tab_id, title, artist, source, page_data_json, song_json, response_json,
                summary_json, fetched_at, updated_at, last_seen_at, fetch_count
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                url,
                str(summary["song_id"]) if summary["song_id"] is not None else None,
                summary["title"],
                summary["artist"],
                source,
                page_data_json,
                json_text(song),
                json_text(body),
                json_text(summary),
                fetched_at,
                fetched_at,
                fetched_at,
            ),
        )
    conn.execute("DELETE FROM song_fetch_failures WHERE url = ?", (url,))
    conn.commit()


def seed_songs_db(conn: sqlite3.Connection, path: Path) -> int:
    if not path.exists():
        return 0

    imported = 0
    stamp = now_stamp()
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(row, dict) or not isinstance(row.get("song"), dict):
                continue
            url = row_url(row)
            if not url:
                continue
            body = {"source": row.get("source"), "song": row["song"]}
            before = conn.total_changes
            upsert_song(conn, url=url, body=body, fetched_at=stamp, increment_fetch_count=False)
            if conn.total_changes > before:
                imported += 1
    return imported


def song_exists(conn: sqlite3.Connection, url: str) -> bool:
    row = conn.execute("SELECT 1 FROM songs WHERE url = ?", (url,)).fetchone()
    return row is not None


def touch_song(conn: sqlite3.Connection, url: str) -> None:
    conn.execute("UPDATE songs SET last_seen_at = ? WHERE url = ?", (now_stamp(), url))
    conn.commit()


def record_song_failure(conn: sqlite3.Connection, url: str, error: str) -> None:
    conn.execute(
        """
        INSERT INTO song_fetch_failures(url, error, attempts, updated_at)
        VALUES(?, ?, 1, ?)
        ON CONFLICT(url) DO UPDATE SET
            error=excluded.error,
            attempts=song_fetch_failures.attempts + 1,
            updated_at=excluded.updated_at
        """,
        (url, error, now_stamp()),
    )
    conn.commit()


def local_page_data_for_url(url: str) -> dict[str, Any] | None:
    tab_id = tab_id_from_url(url)
    batch_dir = FETCH_DIR / "batch"
    if not tab_id or not batch_dir.exists():
        return None
    for path in sorted(batch_dir.glob(f"*{tab_id}*/page-data.json")):
        try:
            page_data = json.loads(path.read_text(encoding="utf-8", errors="replace"))
        except (OSError, json.JSONDecodeError):
            continue
        tab = page_data.get("tab") if isinstance(page_data, dict) else None
        if isinstance(tab, dict) and tab.get("tab_url") == url:
            return page_data
    return None


def post_song_page_data(config: Any, url: str, page_data: dict[str, Any], timeout_seconds: int) -> dict[str, Any]:
    page_summary = summarize_page_data(page_data, url)
    status, body = post_get_song(
        config,
        {
            "tab_url": url,
            "votes": page_summary.get("votes") or 0,
            "page_data": json.dumps(page_data, ensure_ascii=False, separators=(",", ":")),
        },
        timeout_seconds,
    )
    if status < 200 or status >= 300:
        error = body.get("error") if isinstance(body, dict) else None
        raise CatalogError(f"get-song failed with HTTP {status}: {error or 'unknown error'}")
    if not isinstance(body.get("song"), dict):
        raise CatalogError("get-song succeeded but did not return a song object")
    return body


def fetch_song_body(
    *,
    url: str,
    config: Any,
    timeout_seconds: int,
    cache_first: bool,
    use_local_page_data: bool,
) -> tuple[dict[str, Any], str, dict[str, Any] | None]:
    if cache_first:
        status, body = post_get_song(config, {"tab_url": url}, timeout_seconds)
        if status == 200 and isinstance(body.get("song"), dict):
            return body, "cache", None

    if use_local_page_data:
        page_data = local_page_data_for_url(url)
        if page_data is not None:
            return (
                post_song_page_data(config, url, page_data, timeout_seconds),
                "local_page_data",
                page_data,
            )

    curl_result = run_curl(url, timeout_seconds)
    status_code = int(curl_result.get("status_code") or 0)
    if status_code >= 400:
        raise CatalogError(f"UG returned HTTP {status_code} for {url}")

    store = parse_js_store(str(curl_result["html"]))
    page_data = page_data_from_store(store)
    return post_song_page_data(config, url, page_data, timeout_seconds), "ug", page_data


def list_row(conn: sqlite3.Connection, list_id: str) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM lists WHERE list_id = ?", (list_id,)).fetchone()


def read_existing_list_urls(conn: sqlite3.Connection, list_id: str) -> list[str]:
    return [
        str(row["url"])
        for row in conn.execute(
            "SELECT url FROM list_urls WHERE list_id = ? ORDER BY ordinal",
            (list_id,),
        )
    ]


def prepare_list(
    conn: sqlite3.Connection,
    *,
    list_id: str,
    list_name: str,
    args: argparse.Namespace,
    urls_path: Path,
) -> list[str]:
    existing = list_row(conn, list_id)
    if existing is not None:
        if str(existing["status"]) == "finished":
            raise CatalogError(f"List already finished: {list_name}")
        if str(existing["source_template_url"]) != args.list_url_template:
            raise CatalogError(
                "Existing list has a different source template URL; use a different list name."
            )
        existing_urls = read_existing_list_urls(conn, list_id)
        conn.execute(
            """
            UPDATE lists
            SET status = 'building',
                output_path = ?,
                finished_at = NULL,
                stop_reason = NULL,
                url_count = ?,
                params_json = ?
            WHERE list_id = ?
            """,
            (
                str(urls_path),
                len(existing_urls),
                json_text(json_safe(vars(args))),
                list_id,
            ),
        )
        conn.commit()
        return existing_urls

    conn.execute(
        """
        INSERT INTO lists(
            list_id, name, source_template_url, output_path, status,
            created_at, params_json
        )
        VALUES(?, ?, ?, ?, 'building', ?, ?)
        """,
        (
            list_id,
            list_name,
            args.list_url_template,
            str(urls_path),
            now_stamp(),
            json_text(json_safe(vars(args))),
        ),
    )
    conn.commit()
    return []


def record_list_url(
    conn: sqlite3.Connection,
    *,
    list_id: str,
    ordinal: int,
    url: str,
) -> None:
    conn.execute(
        """
        INSERT INTO list_urls(list_id, ordinal, url)
        VALUES(?, ?, ?)
        """,
        (list_id, ordinal, url),
    )


def finish_list(
    conn: sqlite3.Connection,
    *,
    list_id: str,
    status: str,
    stop_reason: str,
    url_count: int,
) -> None:
    conn.execute(
        """
        UPDATE lists
        SET status = ?,
            finished_at = ?,
            stop_reason = ?,
            url_count = ?
        WHERE list_id = ?
        """,
        (status, now_stamp(), stop_reason, url_count, list_id),
    )
    conn.commit()


def mark_list_failed(conn: sqlite3.Connection, list_id: str, error: str) -> None:
    conn.execute(
        """
        UPDATE lists
        SET status = 'failed',
            finished_at = ?,
            stop_reason = ?,
            url_count = (
                SELECT COUNT(*)
                FROM list_urls
                WHERE list_urls.list_id = lists.list_id
            )
        WHERE list_id = ?
        """,
        (now_stamp(), error, list_id),
    )
    conn.commit()


def update_progress(path: Path, **data: Any) -> None:
    payload = {"updated_at": now_stamp(), **data}
    write_json(path, payload)


def discover_list_urls(
    *,
    args: argparse.Namespace,
    lists_conn: sqlite3.Connection,
    list_id: str,
    urls_path: Path,
    progress_path: Path,
    existing_urls: list[str],
    start_page: int,
) -> tuple[list[str], str]:
    seen: set[str] = set(existing_urls)
    urls: list[str] = list(existing_urls)
    page_count = 0
    page = start_page
    stop_reason = ""
    write_lines(urls_path, urls)

    while True:
        if args.max_pages > 0 and page_count >= args.max_pages:
            stop_reason = f"max pages reached ({args.max_pages})"
            break
        if page_count > 0:
            sleep_between(args.page_gap_seconds)

        update_progress(
            progress_path,
            state="discovering_list",
            list_id=list_id,
            list_name=args.list_name,
            current_page=page,
            urls_discovered=len(urls),
            output_urls=str(urls_path),
        )
        print(f"[list page {page}] fetch {render_page_url(args.list_url_template, page)}", flush=True)
        try:
            page_links = fetch_list_page_with_retries(args, page)
        except StopListing as stop:
            stop_reason = stop.reason
            print(f"[list page {stop.page}] stop: {stop.reason}", flush=True)
            break

        page_count += 1

        for url in page_links.urls:
            if url in seen:
                continue
            seen.add(url)
            urls.append(url)
            record_list_url(
                lists_conn,
                list_id=list_id,
                ordinal=len(urls),
                url=url,
            )
        lists_conn.commit()

        write_lines(urls_path, urls)
        print(
            f"[list page {page}] {len(page_links.urls)} raw URLs, {len(urls)} unique total",
            flush=True,
        )

        if page_links.total_pages is not None and page >= page_links.total_pages:
            stop_reason = f"pagination ended at page {page_links.total_pages}"
            break
        page += 1

    write_lines(urls_path, urls)
    finish_list(
        lists_conn,
        list_id=list_id,
        status="listed",
        stop_reason=stop_reason or "complete",
        url_count=len(urls),
    )
    return urls, stop_reason or "complete"


def ensure_songs_in_db(
    *,
    args: argparse.Namespace,
    songs_conn: sqlite3.Connection,
    urls: list[str],
    progress_path: Path,
) -> dict[str, int]:
    config = load_supabase_config()
    total = len(urls)
    done: set[str] = set()
    stats = {
        "existing": 0,
        "fetched": 0,
        "failed": 0,
        "attempted_network": 0,
    }

    for ordinal, url in enumerate(urls, start=1):
        if song_exists(songs_conn, url):
            touch_song(songs_conn, url)
            done.add(url)
            stats["existing"] += 1
            if ordinal == 1 or ordinal % 25 == 0 or ordinal == total:
                print(f"[songs {ordinal}/{total}] local DB hit", flush=True)
            continue

        remaining_rounds = max(1, args.song_retry_rounds)
        last_error = ""
        for round_index in range(1, remaining_rounds + 1):
            update_progress(
                progress_path,
                state="fetching_songs",
                current_url=url,
                song_index=ordinal,
                song_total=total,
                retry_round=round_index,
                existing=stats["existing"],
                fetched=stats["fetched"],
                failed=stats["failed"],
            )
            if stats["attempted_network"] > 0:
                sleep_between(args.song_gap_seconds)
            stats["attempted_network"] += 1

            try:
                body, source, page_data = fetch_song_body(
                    url=url,
                    config=config,
                    timeout_seconds=args.timeout_seconds,
                    cache_first=args.cache_first,
                    use_local_page_data=args.local_page_data_fallback,
                )
                upsert_song(
                    songs_conn,
                    url=url,
                    body=body,
                    page_data=page_data,
                    fetched_at=now_stamp(),
                    increment_fetch_count=True,
                )
                done.add(url)
                stats["fetched"] += 1
                song = body.get("song") if isinstance(body.get("song"), dict) else {}
                title = " - ".join(part for part in [song.get("title"), song.get("artist")] if part)
                print(
                    f"[songs {ordinal}/{total}] ok {title or url} ({source})",
                    flush=True,
                )
                break
            except Exception as exc:
                last_error = str(exc)
                print(
                    f"[songs {ordinal}/{total}] fail round {round_index}/{remaining_rounds}: {last_error}",
                    flush=True,
                )
                if round_index < remaining_rounds:
                    sleep_after_retry_error(
                        args,
                        base_gap_seconds=args.song_gap_seconds,
                        attempt=round_index,
                        error=last_error,
                        label=f"[songs {ordinal}/{total}]",
                    )

        if url not in done:
            stats["failed"] += 1
            record_song_failure(songs_conn, url, last_error or "unknown error")

    return stats


def queue_entry_args(args: argparse.Namespace, entry: QueueEntry) -> argparse.Namespace:
    values = vars(args).copy()
    values["list_url_template"] = entry.url_template
    values["list_name"] = entry.list_name
    return argparse.Namespace(**values)


def run_single_list(
    *,
    args: argparse.Namespace,
    songs_conn: sqlite3.Connection,
    lists_conn: sqlite3.Connection,
    seeded: int,
    skip_if_finished: bool,
) -> int:
    list_id = str(args.list_name)
    if skip_if_finished:
        existing = list_row(lists_conn, list_id)
        if existing is not None and str(existing["status"]) == "finished":
            print(f"[list] already finished: {list_id}", flush=True)
            return 0

    list_dir = args.out_root / safe_path_name(list_id)
    urls_path = list_dir / "all_urls.txt"
    progress_path = list_dir / "progress.json"
    summary_path = list_dir / "summary.json"
    list_dir.mkdir(parents=True, exist_ok=True)

    existing_urls = prepare_list(lists_conn, list_id=list_id, list_name=list_id, args=args, urls_path=urls_path)
    start_page = args.start_page
    if existing_urls and args.start_page == 1:
        start_page = resume_start_page(len(existing_urls))
        print(
            f"Resuming list with {len(existing_urls)} existing URLs; starting at page {start_page}.",
            flush=True,
        )
    if existing_urls and start_page > DEFAULT_UG_MAX_LIST_PAGES:
        urls = list(existing_urls)
        stop_reason = f"existing URL list reached page cap ({DEFAULT_UG_MAX_LIST_PAGES})"
        write_lines(urls_path, urls)
        finish_list(
            lists_conn,
            list_id=list_id,
            status="listed",
            stop_reason=stop_reason,
            url_count=len(urls),
        )
        print(
            f"Using existing {len(urls)} URLs; skipping list discovery past page {DEFAULT_UG_MAX_LIST_PAGES}.",
            flush=True,
        )
    else:
        try:
            urls, stop_reason = discover_list_urls(
                args=args,
                lists_conn=lists_conn,
                list_id=list_id,
                urls_path=urls_path,
                progress_path=progress_path,
                existing_urls=existing_urls,
                start_page=start_page,
            )
        except Exception as exc:
            mark_list_failed(lists_conn, list_id, str(exc))
            update_progress(progress_path, state="failed", list_id=list_id, list_name=args.list_name, error=str(exc))
            raise

    song_urls = urls[: args.limit_songs] if args.limit_songs > 0 else urls
    song_stats = {
        "existing": 0,
        "fetched": 0,
        "failed": 0,
        "attempted_network": 0,
    }
    if args.skip_song_fetch:
        print("Skipping song DB backfill because --skip-song-fetch was set.", flush=True)
    else:
        song_stats = ensure_songs_in_db(
            args=args,
            songs_conn=songs_conn,
            urls=song_urls,
            progress_path=progress_path,
        )

    final_status = "finished" if song_stats["failed"] == 0 else "finished_with_song_failures"
    finish_list(
        lists_conn,
        list_id=list_id,
        status=final_status,
        stop_reason=stop_reason,
        url_count=len(urls),
    )
    summary = {
        "state": final_status,
        "list_name": args.list_name,
        "list_url_template": args.list_url_template,
        "output_urls": str(urls_path),
        "songs_db": str(args.songs_db),
        "lists_db": str(args.lists_db),
        "stop_reason": stop_reason,
        "url_count": len(urls),
        "song_urls_considered": len(song_urls),
        "song_stats": song_stats,
        "seeded_from_jsonl": seeded,
        "finished_at": now_stamp(),
    }
    write_json(summary_path, summary)
    update_progress(progress_path, **summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    print(f"URL list: {display_path(urls_path)}", flush=True)
    return 0 if song_stats["failed"] == 0 else 1


def run_queue(
    *,
    args: argparse.Namespace,
    songs_conn: sqlite3.Connection,
    lists_conn: sqlite3.Connection,
    seeded: int,
) -> int:
    queue_path = args.lists_file
    entries = read_queue_entries(queue_path)
    if not entries:
        print(f"No queued lists in {display_path(queue_path)}", flush=True)
        return 0

    failed = 0
    for index, entry in enumerate(entries, start=1):
        print(
            f"[queue {index}/{len(entries)}] {entry.list_name} <{entry.url_template}>",
            flush=True,
        )
        entry_args = queue_entry_args(args, entry)
        completed = False
        for round_index in range(1, args.queue_entry_rounds + 1):
            if round_index > 1:
                print(
                    f"[queue] retrying {entry.list_name}: round {round_index}/{args.queue_entry_rounds}",
                    flush=True,
                )
            try:
                exit_code = run_single_list(
                    args=entry_args,
                    songs_conn=songs_conn,
                    lists_conn=lists_conn,
                    seeded=seeded,
                    skip_if_finished=True,
                )
            except Exception as exc:
                exit_code = 1
                print(
                    f"[queue] attempt {round_index}/{args.queue_entry_rounds} failed for {entry.list_name}: {exc}",
                    file=sys.stderr,
                    flush=True,
                )

            if exit_code == 0:
                remove_queue_entry(queue_path, entry)
                print(f"[queue] removed completed entry: {entry.list_name}", flush=True)
                completed = True
                break

            if round_index < args.queue_entry_rounds:
                sleep_between(args.queue_retry_sleep_seconds)

        if not completed:
            failed += 1
            print(f"[queue] keeping incomplete entry in file: {entry.list_name}", flush=True)
            if args.stop_on_list_error:
                break

    remaining = len(read_queue_entries(queue_path))
    print(
        json.dumps(
            {
                "state": "queue_complete" if failed == 0 else "queue_finished_with_failures",
                "lists_attempted": len(entries),
                "lists_failed_or_incomplete": failed,
                "queued_entries_remaining": remaining,
                "lists_file": str(queue_path),
            },
            ensure_ascii=False,
            indent=2,
        ),
        flush=True,
    )
    return 0 if failed == 0 else 1


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch a paginated UG list, output ordered URLs, and backfill local song/list DBs."
    )
    parser.add_argument("list_url_template", nargs="?", help="Paginated list URL, for example https://.../explore?page={page}")
    parser.add_argument("--list-name", default=None)
    parser.add_argument("--run-name", dest="list_name", help=argparse.SUPPRESS)
    parser.add_argument(
        "--lists-file",
        type=Path,
        nargs="?",
        const=DEFAULT_LISTS_FILE,
        default=None,
        help=f"Queue file with lines like '<url> \"list name\"'. Default path: {display_path(DEFAULT_LISTS_FILE)}",
    )
    parser.add_argument(
        "--stop-on-list-error",
        action="store_true",
        help="In --lists-file mode, stop at the first list failure instead of continuing.",
    )
    parser.add_argument(
        "--queue-entry-rounds",
        type=int,
        default=DEFAULT_QUEUE_ENTRY_ROUNDS,
        help="In --lists-file mode, resume/retry each queued list this many times before moving on.",
    )
    parser.add_argument(
        "--queue-retry-sleep-seconds",
        type=float,
        default=DEFAULT_QUEUE_RETRY_SLEEP_SECONDS,
        help="In --lists-file mode, wait this long between retry rounds for the same list.",
    )
    parser.add_argument("--out-root", type=Path, default=DEFAULT_OUT_ROOT)
    parser.add_argument("--songs-db", type=Path, default=DEFAULT_SONGS_DB)
    parser.add_argument("--lists-db", type=Path, default=DEFAULT_LISTS_DB)
    parser.add_argument("--start-page", type=int, default=1)
    parser.add_argument("--max-pages", type=int, default=0, help="0 means no explicit cap.")
    parser.add_argument("--page-gap-seconds", type=float, default=1.5)
    parser.add_argument("--song-gap-seconds", type=float, default=1.5)
    parser.add_argument("--list-retry-rounds", type=int, default=DEFAULT_LIST_RETRY_ROUNDS)
    parser.add_argument("--song-retry-rounds", type=int, default=DEFAULT_SONG_RETRY_ROUNDS)
    parser.add_argument(
        "--blocked-retry-backoff-seconds",
        type=float,
        default=DEFAULT_BLOCKED_RETRY_BACKOFF_SECONDS,
        help="Initial retry wait after a likely UG block such as HTTP 403 or timeout.",
    )
    parser.add_argument(
        "--blocked-retry-backoff-multiplier",
        type=float,
        default=DEFAULT_BLOCKED_RETRY_BACKOFF_MULTIPLIER,
        help="Multiplier applied to repeated blocked retries for the same page/song.",
    )
    parser.add_argument(
        "--blocked-retry-max-seconds",
        type=float,
        default=DEFAULT_BLOCKED_RETRY_MAX_SECONDS,
        help="Maximum retry wait after repeated likely UG blocks.",
    )
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--cache-first", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--local-page-data-fallback", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--seed-jsonl", type=Path, default=DEFAULT_SEED_JSONL)
    parser.add_argument("--no-seed-jsonl", action="store_true")
    parser.add_argument("--skip-song-fetch", action="store_true")
    parser.add_argument("--limit-songs", type=int, default=0, help="Testing aid: fetch only the first N URLs into songs DB.")
    parser.add_argument("--seed-only", action="store_true", help="Only import --seed-jsonl into songs DB and exit.")
    args = parser.parse_args()

    if args.lists_file and args.list_url_template:
        raise CatalogError("Pass either a single list URL or --lists-file, not both")
    if not args.lists_file and not args.list_url_template:
        raise CatalogError("Pass a single list URL or --lists-file")
    if args.lists_file is None:
        args.lists_file = DEFAULT_LISTS_FILE
    if args.list_name and args.list_url_template is None:
        raise CatalogError("--list-name is read from --lists-file entries in queue mode")
    if args.list_url_template and not args.list_name:
        args.list_name = list_name_stamp()
    if args.start_page < 1:
        raise CatalogError("--start-page must be at least 1")
    if args.max_pages < 0:
        raise CatalogError("--max-pages cannot be negative")
    if args.page_gap_seconds < 0 or args.song_gap_seconds < 0:
        raise CatalogError("gap seconds cannot be negative")
    if args.list_retry_rounds < 1:
        raise CatalogError("--list-retry-rounds must be at least 1")
    if args.song_retry_rounds < 1:
        raise CatalogError("--song-retry-rounds must be at least 1")
    if args.queue_entry_rounds < 1:
        raise CatalogError("--queue-entry-rounds must be at least 1")
    if args.queue_retry_sleep_seconds < 0:
        raise CatalogError("--queue-retry-sleep-seconds cannot be negative")
    if args.blocked_retry_backoff_seconds < 0:
        raise CatalogError("--blocked-retry-backoff-seconds cannot be negative")
    if args.blocked_retry_backoff_multiplier < 1:
        raise CatalogError("--blocked-retry-backoff-multiplier must be at least 1")
    if args.blocked_retry_max_seconds < 0:
        raise CatalogError("--blocked-retry-max-seconds cannot be negative")
    if args.timeout_seconds < 10:
        raise CatalogError("--timeout-seconds must be at least 10")
    return args


def main() -> int:
    try:
        args = parse_args()
        songs_conn = open_db(args.songs_db)
        lists_conn = open_db(args.lists_db)
        init_songs_db(songs_conn)
        init_lists_db(lists_conn)

        seeded = 0
        if not args.no_seed_jsonl:
            seeded = seed_songs_db(songs_conn, args.seed_jsonl)
            if seeded:
                print(f"Seeded {seeded} song rows from {display_path(args.seed_jsonl)}", flush=True)

        if args.seed_only:
            print(f"Songs DB: {display_path(args.songs_db)}", flush=True)
            return 0

        if args.list_url_template is None:
            return run_queue(
                args=args,
                songs_conn=songs_conn,
                lists_conn=lists_conn,
                seeded=seeded,
            )

        return run_single_list(
            args=args,
            songs_conn=songs_conn,
            lists_conn=lists_conn,
            seeded=seeded,
            skip_if_finished=False,
        )
    except (CatalogError, UgFetchError, OSError, sqlite3.Error, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
