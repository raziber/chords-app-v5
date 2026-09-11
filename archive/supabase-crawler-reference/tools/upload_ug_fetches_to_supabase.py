#!/usr/bin/env python3
"""Upload local UG catalog SQLite DBs to Supabase.

The uploader takes SQLite snapshots first, then reads the snapshots. That keeps
the long Supabase upload away from the active fetcher and avoids holding a read
transaction open on the live DBs.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator

sys.dont_write_bytecode = True
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except AttributeError:
    pass


ROOT = Path(__file__).resolve().parents[1]
FETCH_DIR = ROOT / "docs" / "fetches"
LOCAL_PROPERTIES = ROOT / "local.properties"
DEFAULT_SONGS_DB = FETCH_DIR / "db" / "songs.sqlite"
DEFAULT_LISTS_DB = FETCH_DIR / "db" / "lists.sqlite"
DEFAULT_PROGRESS = FETCH_DIR / "upload-progress.json"
DEFAULT_SUMMARY = FETCH_DIR / "upload-summary.json"
DEFAULT_CONTENT_VERSION = 2
DEFAULT_SONG_BATCH_SIZE = 25
DEFAULT_RAW_BATCH_SIZE = 20


class UploadError(Exception):
    """Expected upload failure surfaced as a readable CLI error."""


@dataclass(frozen=True)
class SupabaseAdminConfig:
    url: str
    secret_key: str


def strip_wrapping_quotes(value: str) -> str:
    stripped = value.strip()
    while (
        len(stripped) >= 2
        and stripped[0] == stripped[-1]
        and stripped[0] in {"'", '"'}
    ):
        stripped = stripped[1:-1].strip()
    return stripped


def secret_key_from_json_dict(raw: str, label: str) -> str:
    value = strip_wrapping_quotes(raw)
    if not value:
        return ""
    if not value.startswith("{"):
        return value
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError as exc:
        raise UploadError(f"{label} must be a JSON object or a raw secret key: {exc}") from exc
    if not isinstance(parsed, dict):
        raise UploadError(f"{label} must be a JSON object")
    default_key = parsed.get("default")
    if isinstance(default_key, str) and default_key.strip():
        return default_key.strip()
    for candidate in parsed.values():
        if isinstance(candidate, str) and candidate.strip():
            return candidate.strip()
    return ""


@dataclass(frozen=True)
class SongUploadRow:
    source_url: str
    song: dict[str, Any]
    song_payload: dict[str, Any]
    raw_payload: dict[str, Any]
    strummings: list[dict[str, Any]]


def now_stamp() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def read_local_properties() -> dict[str, str]:
    props: dict[str, str] = {}
    if not LOCAL_PROPERTIES.exists():
        return props
    for raw_line in LOCAL_PROPERTIES.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = strip_wrapping_quotes(value)
    return props


def load_supabase_admin_config() -> SupabaseAdminConfig:
    props = read_local_properties()
    url = strip_wrapping_quotes(
        os.environ.get("SUPABASE_URL") or props.get("SUPABASE_URL") or ""
    ).rstrip("/")
    secret_keys = strip_wrapping_quotes(
        os.environ.get("SUPABASE_SECRET_KEYS") or props.get("SUPABASE_SECRET_KEYS") or ""
    )
    secret_key = secret_key_from_json_dict(secret_keys, "SUPABASE_SECRET_KEYS") if secret_keys else ""
    if not secret_key:
        secret_key = strip_wrapping_quotes(
            os.environ.get("SUPABASE_SECRET_KEY")
            or props.get("SUPABASE_SECRET_KEY")
            or ""
        )
    if not secret_key:
        legacy_key = strip_wrapping_quotes(
            os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
            or props.get("SUPABASE_SERVICE_ROLE_KEY")
            or ""
        )
        if legacy_key:
            print(
                "WARNING: using legacy SUPABASE_SERVICE_ROLE_KEY; prefer SUPABASE_SECRET_KEYS.",
                file=sys.stderr,
                flush=True,
            )
            secret_key = legacy_key
    if not url:
        raise UploadError("SUPABASE_URL is missing from the environment or local.properties")
    if not secret_key:
        raise UploadError(
            "SUPABASE_SECRET_KEYS is missing from the environment or local.properties. "
            "Set it to the Supabase secret keys JSON dictionary, or set SUPABASE_SECRET_KEY "
            "to one raw secret key for this local uploader."
        )
    return SupabaseAdminConfig(url=url, secret_key=secret_key)


def json_text(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_json(value: Any, label: str) -> Any:
    if isinstance(value, (dict, list)):
        return value
    if not isinstance(value, str) or not value.strip():
        raise UploadError(f"{label} is empty")
    try:
        return json.loads(value)
    except json.JSONDecodeError as exc:
        raise UploadError(f"{label} is not valid JSON: {exc}") from exc


def int_or_none(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def display_path(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def open_sqlite_readonly(path: Path) -> sqlite3.Connection:
    if not path.exists():
        raise UploadError(f"SQLite DB does not exist: {display_path(path)}")
    uri = f"file:{path.resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA query_only=ON")
    return conn


def backup_sqlite(source_path: Path, dest_path: Path) -> None:
    source = open_sqlite_readonly(source_path)
    dest = sqlite3.connect(dest_path)
    try:
        source.backup(dest)
    finally:
        dest.close()
        source.close()


@contextmanager
def sqlite_sources(args: argparse.Namespace) -> Iterator[tuple[Path, Path]]:
    if args.no_snapshot:
        yield args.songs_db, args.lists_db
        return

    with tempfile.TemporaryDirectory(prefix="ug-upload-snapshot-") as temp_name:
        temp_dir = Path(temp_name)
        songs_snapshot = temp_dir / "songs.sqlite"
        lists_snapshot = temp_dir / "lists.sqlite"
        print("Creating read snapshots of the local SQLite DBs...", flush=True)
        backup_sqlite(args.songs_db, songs_snapshot)
        backup_sqlite(args.lists_db, lists_snapshot)
        yield songs_snapshot, lists_snapshot


def batched_rows(
    conn: sqlite3.Connection,
    query: str,
    batch_size: int,
    params: tuple[Any, ...] = (),
) -> Iterator[list[sqlite3.Row]]:
    cursor = conn.execute(query, params)
    while True:
        rows = cursor.fetchmany(batch_size)
        if not rows:
            break
        yield rows


def iter_song_batches(
    conn: sqlite3.Connection,
    batch_size: int,
    max_songs: int,
) -> Iterator[list[sqlite3.Row]]:
    columns = {
        str(row["name"])
        for row in conn.execute("PRAGMA table_info(songs)")
    }
    page_data_select = "page_data_json" if "page_data_json" in columns else "NULL AS page_data_json"
    query = """
        SELECT rowid, url, tab_id, title, artist, source, song_json, response_json,
               summary_json, fetched_at, updated_at, last_seen_at, fetch_count,
               {page_data_select}
        FROM songs
        ORDER BY rowid
    """.format(page_data_select=page_data_select)
    seen = 0
    for batch in batched_rows(conn, query, batch_size):
        if max_songs <= 0:
            yield batch
            continue
        remaining = max_songs - seen
        if remaining <= 0:
            break
        trimmed = batch[:remaining]
        seen += len(trimmed)
        if trimmed:
            yield trimmed


def list_count(conn: sqlite3.Connection, max_lists: int) -> int:
    total = int(conn.execute("SELECT COUNT(*) FROM lists").fetchone()[0])
    return min(total, max_lists) if max_lists > 0 else total


def song_count(conn: sqlite3.Connection, max_songs: int) -> int:
    total = int(conn.execute("SELECT COUNT(*) FROM songs").fetchone()[0])
    return min(total, max_songs) if max_songs > 0 else total


def source_value(row: sqlite3.Row, key: str, fallback: Any = None) -> Any:
    value = row[key]
    return fallback if value is None else value


def build_song_upload_row(
    row: sqlite3.Row,
    content_version: int,
    uploaded_at: str,
    compact_raw_response: bool,
) -> SongUploadRow:
    url = str(row["url"])
    song = parse_json(row["song_json"], f"song_json for {url}")
    response = parse_json(row["response_json"], f"response_json for {url}")
    summary = parse_json(row["summary_json"], f"summary_json for {url}")
    page_data = None
    if row["page_data_json"]:
        page_data = parse_json(row["page_data_json"], f"page_data_json for {url}")
        if not isinstance(page_data, dict):
            page_data = None
    if not isinstance(song, dict):
        raise UploadError(f"song_json for {url} did not decode to an object")
    if not isinstance(response, dict):
        raise UploadError(f"response_json for {url} did not decode to an object")
    if not isinstance(summary, dict):
        raise UploadError(f"summary_json for {url} did not decode to an object")

    raw_content = song.get("raw_content")
    raw_content_text = raw_content if isinstance(raw_content, str) else ""
    strummings = song.get("strummings") if isinstance(song.get("strummings"), list) else []
    first_bpm = int_or_none(song.get("bpm"))
    if first_bpm is None and strummings:
        first_bpm = int_or_none(strummings[0].get("bpm") if isinstance(strummings[0], dict) else None)

    ug_tab_id = str(song.get("id") or row["tab_id"] or "") or None
    title = str(song.get("title") or row["title"] or summary.get("title") or "")
    artist = str(song.get("artist") or row["artist"] or summary.get("artist") or "")
    votes = int_or_none(song.get("votes"))
    if votes is None:
        votes = int_or_none(summary.get("votes"))

    song_payload = {
        "title": title,
        "artist": artist,
        "raw_content": raw_content_text,
        "parsed_content": song.get("sections") if isinstance(song.get("sections"), list) else [],
        "ug_tab_id": ug_tab_id,
        "tonality": song.get("tonality"),
        "capo": int_or_none(song.get("capo")),
        "tuning": song.get("tuning"),
        "difficulty": song.get("difficulty"),
        "bpm": first_bpm,
        "album_cover_url": song.get("album_cover_url"),
        "artist_cover_url": song.get("artist_cover_url"),
        "votes": votes,
        "chord_shapes": song.get("chord_shapes") if isinstance(song.get("chord_shapes"), dict) else {},
        "other_versions": song.get("versions") if isinstance(song.get("versions"), list) else [],
        "song_stats": song.get("stats") if isinstance(song.get("stats"), dict) else None,
        "source_url": url,
        "content_version": content_version if raw_content_text or song.get("sections") else None,
    }

    raw_payload = {
        "source_url": url,
        "ug_tab_id": ug_tab_id,
        "title": title,
        "artist": artist,
        "source": source_value(row, "source"),
        "raw_content": raw_content_text,
        "page_data_json": page_data,
        "song_json": song,
        "response_json": {
            "source": response.get("source") if isinstance(response, dict) else source_value(row, "source"),
            "song_stored_in": "song_json",
            "compact": True,
        } if compact_raw_response else response,
        "summary_json": summary,
        "fetched_at": source_value(row, "fetched_at"),
        "source_updated_at": source_value(row, "updated_at"),
        "last_seen_at": source_value(row, "last_seen_at"),
        "fetch_count": int_or_none(row["fetch_count"]) or 1,
        "uploaded_at": uploaded_at,
    }

    clean_strummings: list[dict[str, Any]] = []
    for index, item in enumerate(strummings):
        if not isinstance(item, dict):
            continue
        measures = item.get("measures") if isinstance(item.get("measures"), list) else []
        clean_strummings.append(
            {
                "sort_order": index,
                "part": item.get("part"),
                "bpm": int_or_none(item.get("bpm")),
                "denominator": int_or_none(item.get("denominator")),
                "is_triplet": bool(item.get("is_triplet")),
                "measures": [int(v) for v in measures if int_or_none(v) is not None],
            }
        )

    return SongUploadRow(
        source_url=url,
        song=song,
        song_payload=song_payload,
        raw_payload=raw_payload,
        strummings=clean_strummings,
    )


def build_playlist_payload(row: sqlite3.Row, uploaded_at: str) -> dict[str, Any]:
    params = parse_json(row["params_json"], f"params_json for list {row['list_id']}")
    if not isinstance(params, dict):
        params = {}
    return {
        "id": str(row["list_id"]),
        "name": str(row["name"]),
        "source_template_url": str(row["source_template_url"]),
        "source_status": str(row["status"]),
        "source_created_at": row["created_at"],
        "source_finished_at": row["finished_at"],
        "stop_reason": row["stop_reason"],
        "url_count": int_or_none(row["url_count"]) or 0,
        "params_json": params,
        "updated_at": uploaded_at,
    }


def iter_playlist_batches(
    conn: sqlite3.Connection,
    batch_size: int,
    max_lists: int,
    finished_lists_only: bool,
) -> Iterator[list[sqlite3.Row]]:
    where = ""
    params: tuple[Any, ...] = ()
    if finished_lists_only:
        where = "WHERE status IN ('finished', 'finished_with_song_failures')"
    query = f"""
        SELECT list_id, name, source_template_url, status, created_at, finished_at,
               stop_reason, url_count, params_json
        FROM lists
        {where}
        ORDER BY created_at, name
    """
    seen = 0
    for batch in batched_rows(conn, query, batch_size, params):
        if max_lists <= 0:
            yield batch
            continue
        remaining = max_lists - seen
        if remaining <= 0:
            break
        trimmed = batch[:remaining]
        seen += len(trimmed)
        if trimmed:
            yield trimmed


def iter_playlist_items(
    conn: sqlite3.Connection,
    list_ids: list[str],
    batch_size: int,
) -> Iterator[list[dict[str, Any]]]:
    for list_id in list_ids:
        cursor = conn.execute(
            """
            SELECT list_id, ordinal, url
            FROM list_urls
            WHERE list_id = ?
            ORDER BY ordinal
            """,
            (list_id,),
        )
        while True:
            rows = cursor.fetchmany(batch_size)
            if not rows:
                break
            yield [
                {
                    "playlist_id": str(row["list_id"]),
                    "ordinal": int(row["ordinal"]),
                    "source_url": str(row["url"]),
                }
                for row in rows
            ]


def postgrest_filter_value(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def postgrest_in(values: list[str], quote: bool = True) -> str:
    parts = [postgrest_filter_value(value) if quote else value for value in values]
    return f"in.({','.join(parts)})"


def chunks(items: list[Any], size: int) -> Iterator[list[Any]]:
    step = max(1, size)
    for index in range(0, len(items), step):
        yield items[index:index + step]


class SupabaseRestClient:
    def __init__(self, config: SupabaseAdminConfig, timeout_seconds: int, retries: int) -> None:
        self.config = config
        self.timeout_seconds = timeout_seconds
        self.retries = retries

    def request(
        self,
        method: str,
        table: str,
        *,
        query: dict[str, str] | None = None,
        body: Any = None,
        prefer: str | None = None,
    ) -> Any:
        query_string = urllib.parse.urlencode(query or {}, safe="(),.*")
        url = f"{self.config.url}/rest/v1/{table}"
        if query_string:
            url = f"{url}?{query_string}"
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers = {
            "apikey": self.config.secret_key,
            "Authorization": f"Bearer {self.config.secret_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        req = urllib.request.Request(url, data=data, method=method, headers=headers)

        last_error = ""
        for attempt in range(1, self.retries + 2):
            try:
                with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as exc:
                raw = exc.read().decode("utf-8", errors="replace")
                last_error = self.format_http_error(exc.code, raw)
                if exc.code < 500 and exc.code != 429:
                    raise UploadError(last_error) from exc
            except urllib.error.URLError as exc:
                last_error = f"Supabase request failed: {exc.reason}"
            except (TimeoutError, socket.timeout) as exc:
                payload_bytes = len(data) if data is not None else 0
                last_error = (
                    f"Supabase request timed out after {self.timeout_seconds}s "
                    f"for {table} ({payload_bytes} bytes)"
                )
            if attempt <= self.retries:
                print(
                    f"[supabase {table}] retry {attempt}/{self.retries} after: {last_error}",
                    flush=True,
                )
                time.sleep(min(2.0 * attempt, 10.0))
        raise UploadError(last_error or "Supabase request failed")

    @staticmethod
    def format_http_error(status_code: int, raw: str) -> str:
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = {"message": raw[:500]}
        message = body.get("message") or body.get("error") or raw[:500]
        details = body.get("details")
        hint = body.get("hint")
        suffix = " ".join(str(v) for v in [details, hint] if v)
        return f"Supabase HTTP {status_code}: {message}{(' ' + suffix) if suffix else ''}"

    def upsert(self, table: str, rows: list[dict[str, Any]], on_conflict: str) -> None:
        if not rows:
            return
        self.request(
            "POST",
            table,
            query={"on_conflict": on_conflict},
            body=rows,
            prefer="resolution=merge-duplicates,return=minimal",
        )

    def insert(self, table: str, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        self.request("POST", table, body=rows, prefer="return=minimal")

    def delete_in(self, table: str, column: str, values: list[str], quote: bool = True) -> None:
        if not values:
            return
        self.request(
            "DELETE",
            table,
            query={column: postgrest_in(values, quote=quote)},
            prefer="return=minimal",
        )

    def song_ids_by_url(self, urls: list[str]) -> dict[str, str]:
        if not urls:
            return {}
        data = self.request(
            "GET",
            "songs",
            query={
                "select": "id,source_url",
                "source_url": postgrest_in(urls),
            },
        )
        result: dict[str, str] = {}
        for row in data or []:
            source_url = row.get("source_url")
            song_id = row.get("id")
            if source_url and song_id:
                result[str(source_url)] = str(song_id)
        return result

    def existing_source_urls(self, table: str, urls: list[str]) -> set[str]:
        existing: set[str] = set()
        for url_chunk in chunks(urls, 25):
            data = self.request(
                "GET",
                table,
                query={
                    "select": "source_url",
                    "source_url": postgrest_in(url_chunk),
                },
            )
            for row in data or []:
                source_url = row.get("source_url")
                if source_url:
                    existing.add(str(source_url))
        return existing


def upload_song_batch(
    *,
    client: SupabaseRestClient | None,
    rows: list[SongUploadRow],
    upload_raw: bool,
    dry_run: bool,
    song_batch_size: int,
    raw_batch_size: int,
    raw_only: bool,
    resend_songs: bool,
    resend_raw: bool,
) -> tuple[int, int, int, int]:
    if dry_run:
        songs = 0 if raw_only else len(rows)
        strummings = 0 if raw_only else sum(len(row.strummings) for row in rows)
        return songs, len(rows) if upload_raw else 0, strummings, 0
    if client is None:
        raise UploadError("Internal error: missing Supabase client")

    existing_songs = 0
    song_rows = rows
    if not raw_only:
        if not resend_songs:
            existing_song_urls = client.existing_source_urls("songs", [row.source_url for row in rows])
            song_rows = [row for row in rows if row.source_url not in existing_song_urls]
            existing_songs = len(rows) - len(song_rows)
        for song_chunk in chunks(song_rows, song_batch_size):
            client.upsert("songs", [row.song_payload for row in song_chunk], on_conflict="source_url")

    raw_uploaded = 0
    if upload_raw:
        raw_rows_by_url = {row.source_url: row.raw_payload for row in rows}
        if not resend_raw:
            existing_raw = client.existing_source_urls("ug_raw_song_snapshots", list(raw_rows_by_url))
            for source_url in existing_raw:
                raw_rows_by_url.pop(source_url, None)
        raw_rows = list(raw_rows_by_url.values())
        for raw_chunk in chunks(raw_rows, raw_batch_size):
            client.upsert("ug_raw_song_snapshots", raw_chunk, on_conflict="source_url")
            raw_uploaded += len(raw_chunk)

    if raw_only:
        return 0, raw_uploaded, 0, 0

    ids_by_url = client.song_ids_by_url([row.source_url for row in song_rows])
    missing = [row.source_url for row in song_rows if row.source_url not in ids_by_url]
    if missing:
        raise UploadError(f"Could not resolve uploaded song IDs for {len(missing)} URLs")

    song_ids = list(ids_by_url.values())
    client.delete_in("song_strummings", "song_id", song_ids, quote=False)
    strumming_rows: list[dict[str, Any]] = []
    for row in song_rows:
        song_id = ids_by_url[row.source_url]
        for item in row.strummings:
            strumming_rows.append({"song_id": song_id, **item})
    client.insert("song_strummings", strumming_rows)
    return len(song_rows), raw_uploaded, len(strumming_rows), existing_songs


def upload_songs(
    *,
    args: argparse.Namespace,
    songs_db: Path,
    client: SupabaseRestClient | None,
) -> dict[str, int]:
    stats = {"songs": 0, "existing_songs": 0, "raw_snapshots": 0, "strummings": 0}
    if args.skip_songs:
        return stats

    uploaded_at = now_stamp()
    conn = open_sqlite_readonly(songs_db)
    total = song_count(conn, args.max_songs)
    print(f"Uploading songs: {total}", flush=True)
    try:
        for batch_rows in iter_song_batches(conn, args.song_batch_size, args.max_songs):
            rows = [
                build_song_upload_row(
                    row,
                    args.content_version,
                    uploaded_at,
                    args.compact_raw_response,
                )
                for row in batch_rows
            ]
            songs, raw, strummings, existing_songs = upload_song_batch(
                client=client,
                rows=rows,
                upload_raw=not args.skip_raw,
                dry_run=args.dry_run,
                song_batch_size=args.song_batch_size,
                raw_batch_size=args.raw_batch_size,
                raw_only=args.raw_only,
                resend_songs=args.resend_songs,
                resend_raw=args.resend_raw,
            )
            stats["songs"] += songs
            stats["existing_songs"] += existing_songs
            stats["raw_snapshots"] += raw
            stats["strummings"] += strummings
            write_json(
                args.progress_path,
                {
                    "state": "uploading_songs",
                    "updated_at": now_stamp(),
                    "songs_total": total,
                    **stats,
                },
            )
            if args.raw_only:
                print(
                    f"[raw] {stats['raw_snapshots']}/{total} snapshots uploaded",
                    flush=True,
                )
            else:
                print(
                    f"[songs] {stats['songs']}/{total} rows, "
                    f"{stats['existing_songs']} existing, "
                    f"{stats['raw_snapshots']} raw snapshots, {stats['strummings']} strummings",
                    flush=True,
                )
    finally:
        conn.close()
    return stats


def delete_playlist_items(
    *,
    client: SupabaseRestClient | None,
    list_ids: list[str],
    dry_run: bool,
) -> None:
    if dry_run or not list_ids:
        return
    if client is None:
        raise UploadError("Internal error: missing Supabase client")
    client.delete_in("app_playlist_items", "playlist_id", list_ids)


def upload_lists(
    *,
    args: argparse.Namespace,
    lists_db: Path,
    client: SupabaseRestClient | None,
) -> dict[str, int]:
    stats = {"playlists": 0, "playlist_items": 0}
    if args.skip_lists or args.raw_only:
        return stats

    uploaded_at = now_stamp()
    conn = open_sqlite_readonly(lists_db)
    total = list_count(conn, args.max_lists)
    print(f"Uploading app playlists: {total}", flush=True)
    uploaded_list_ids: list[str] = []
    try:
        for batch_rows in iter_playlist_batches(
            conn,
            args.batch_size,
            args.max_lists,
            args.finished_lists_only,
        ):
            payloads = [build_playlist_payload(row, uploaded_at) for row in batch_rows]
            list_ids = [str(payload["id"]) for payload in payloads]
            if not args.dry_run:
                if client is None:
                    raise UploadError("Internal error: missing Supabase client")
                client.upsert("app_playlists", payloads, on_conflict="id")
            stats["playlists"] += len(payloads)
            uploaded_list_ids.extend(list_ids)
            write_json(
                args.progress_path,
                {
                    "state": "uploading_playlists",
                    "updated_at": now_stamp(),
                    "playlists_total": total,
                    **stats,
                },
            )
            print(f"[playlists] {stats['playlists']}/{total}", flush=True)

        delete_playlist_items(client=client, list_ids=uploaded_list_ids, dry_run=args.dry_run)
        for item_batch in iter_playlist_items(conn, uploaded_list_ids, args.batch_size):
            if not args.dry_run:
                if client is None:
                    raise UploadError("Internal error: missing Supabase client")
                client.insert("app_playlist_items", item_batch)
            stats["playlist_items"] += len(item_batch)
            write_json(
                args.progress_path,
                {
                    "state": "uploading_playlist_items",
                    "updated_at": now_stamp(),
                    **stats,
                },
            )
            print(f"[playlist items] {stats['playlist_items']}", flush=True)
    finally:
        conn.close()
    return stats


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Upload local UG fetch DBs to Supabase.")
    parser.add_argument("--songs-db", type=Path, default=DEFAULT_SONGS_DB)
    parser.add_argument("--lists-db", type=Path, default=DEFAULT_LISTS_DB)
    parser.add_argument("--progress-path", type=Path, default=DEFAULT_PROGRESS)
    parser.add_argument("--summary-path", type=Path, default=DEFAULT_SUMMARY)
    parser.add_argument("--content-version", type=int, default=DEFAULT_CONTENT_VERSION)
    parser.add_argument("--song-batch-size", type=int, default=DEFAULT_SONG_BATCH_SIZE)
    parser.add_argument("--batch-size", type=int, default=100)
    parser.add_argument("--raw-batch-size", type=int, default=DEFAULT_RAW_BATCH_SIZE)
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument("--max-songs", type=int, default=0)
    parser.add_argument("--max-lists", type=int, default=0)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--skip-songs", action="store_true")
    parser.add_argument("--skip-raw", action="store_true")
    parser.add_argument("--skip-lists", action="store_true")
    parser.add_argument("--raw-only", action="store_true")
    parser.add_argument("--resend-songs", action="store_true")
    parser.add_argument("--resend-raw", action="store_true")
    parser.add_argument("--full-raw-response", dest="compact_raw_response", action="store_false")
    parser.add_argument("--finished-lists-only", action="store_true")
    parser.add_argument("--no-snapshot", action="store_true")
    parser.set_defaults(compact_raw_response=True)
    return parser


def main() -> int:
    args = build_arg_parser().parse_args()
    if args.song_batch_size <= 0:
        raise SystemExit("--song-batch-size must be positive")
    if args.batch_size <= 0:
        raise SystemExit("--batch-size must be positive")
    if args.raw_batch_size <= 0:
        raise SystemExit("--raw-batch-size must be positive")
    if args.raw_only and args.skip_raw:
        raise SystemExit("--raw-only cannot be combined with --skip-raw")
    if args.raw_only and args.skip_songs:
        raise SystemExit("--raw-only cannot be combined with --skip-songs")

    client: SupabaseRestClient | None = None
    if not args.dry_run:
        config = load_supabase_admin_config()
        client = SupabaseRestClient(config, args.timeout_seconds, args.retries)

    started_at = now_stamp()
    write_json(
        args.progress_path,
        {
            "state": "starting",
            "updated_at": started_at,
            "dry_run": args.dry_run,
            "songs_db": str(args.songs_db),
            "lists_db": str(args.lists_db),
        },
    )

    with sqlite_sources(args) as (songs_db, lists_db):
        song_stats = upload_songs(args=args, songs_db=songs_db, client=client)
        list_stats = upload_lists(args=args, lists_db=lists_db, client=client)

    summary = {
        "state": "dry_run_finished" if args.dry_run else "finished",
        "started_at": started_at,
        "finished_at": now_stamp(),
        "dry_run": args.dry_run,
        "content_version": args.content_version,
        "songs_db": str(args.songs_db),
        "lists_db": str(args.lists_db),
        **song_stats,
        **list_stats,
    }
    write_json(args.summary_path, summary)
    write_json(args.progress_path, {**summary, "summary_path": str(args.summary_path)})
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except UploadError as exc:
        print(f"ERROR: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
