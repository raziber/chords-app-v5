#!/usr/bin/env python3
"""Offline, allowlisted Supabase SQL/COPY backup importer for DynamoDB and S3.

The input is a gzip-compressed *plain* PostgreSQL dump.  It deliberately never
opens a Postgres or Supabase connection.  Run without --apply to audit only.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import random
import re
import sys
import time
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from collections import Counter, defaultdict
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable, Iterator, TextIO

try:
    import boto3
    from boto3.dynamodb.types import TypeSerializer
    from botocore.config import Config
except ImportError:  # permits parser/unit-test use before AWS dependencies are installed
    boto3 = None
    TypeSerializer = None
    Config = None


ALLOWED_PUBLIC = {
    "songs", "song_strummings", "playlists", "playlist_items",
    "chord_shape_catalog", "app_playlists", "app_playlist_items",
    "ug_raw_song_snapshots",
}
STACK_TABLE_OUTPUTS = {
    "Songs": "SongsTableName",
    "SongAliases": "SongAliasesTableName",
    "SongSearch": "SongSearchTableName",
    "ChordShapes": "ChordShapesTableName",
    "UserLibrary": "UserLibraryTableName",
    "CatalogPlaylists": "CatalogPlaylistsTableName",
    "IngestionState": "IngestionStateTableName",
}
AWS_CLIENT_CONFIG = (
    Config(
        connect_timeout=10,
        read_timeout=30,
        retries={"mode": "standard", "max_attempts": 3},
    )
    if Config else None
)
COPY_RE = re.compile(r"^COPY\s+([\w]+)\.([\w]+)\s+\((.+)\)\s+FROM stdin;$")


def allowed_table(schema: str, table: str) -> bool:
    return (schema == "auth" and table == "identities") or (
        schema == "public" and (table in ALLOWED_PUBLIC or table.startswith("collector_"))
    )


def unescape_copy_field(value: str) -> str | None:
    """Decode PostgreSQL COPY text escaping, including NULL and octal bytes."""
    if value == r"\N":
        return None
    out: list[str] = []
    i = 0
    simple = {"b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "v": "\v", "\\": "\\"}
    while i < len(value):
        char = value[i]
        if char != "\\" or i + 1 == len(value):
            out.append(char)
            i += 1
            continue
        nxt = value[i + 1]
        if nxt in simple:
            out.append(simple[nxt]); i += 2
        elif nxt in "01234567":
            digits = value[i + 1:i + 4]
            digits = "".join(c for c in digits if c in "01234567")
            out.append(chr(int(digits, 8))); i += 1 + len(digits)
        else:  # COPY accepts \x as x for arbitrary escaped characters.
            out.append(nxt); i += 2
    return "".join(out)


def parse_copy_row(columns: list[str], line: str) -> dict[str, str | None]:
    fields = line.rstrip("\r\n").split("\t")
    if len(fields) != len(columns):
        raise ValueError(f"COPY column count {len(columns)} does not match field count {len(fields)}")
    return dict(zip(columns, (unescape_copy_field(field) for field in fields)))


def iter_copy_rows(handle: TextIO) -> Iterator[tuple[str, str, list[str], dict[str, str | None]]]:
    """Yield only explicit allowlisted COPY rows; all other dump contents are skipped."""
    active: tuple[str, str, list[str], bool] | None = None
    for line in handle:
        if active is None:
            match = COPY_RE.match(line.rstrip("\r\n"))
            if match:
                schema, table, column_text = match.groups()
                columns = [c.strip().strip('"') for c in column_text.split(",")]
                active = (schema, table, columns, allowed_table(schema, table))
            continue
        schema, table, columns, emit = active
        if line.rstrip("\r\n") == r"\.":
            active = None
        elif emit:
            yield schema, table, columns, parse_copy_row(columns, line)
    if active is not None:
        raise ValueError("backup ended inside a COPY block")


def json_value(value: str | None) -> Any:
    if value is None:
        return None
    try:
        return json.loads(value)
    except json.JSONDecodeError:
        return value


def int_value(value: str | None) -> int | None:
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


def pg_int_array(value: str | None) -> list[int]:
    if not value or value == "{}":
        return []
    return [int(x) for x in value.strip("{}").split(",") if x and x != "NULL"]


def normalized(value: str | None) -> str:
    """Python equivalent of aws/src/domain/normalize.js::normalizeText."""
    decomposed = unicodedata.normalize("NFKD", str(value or ""))
    without_marks = "".join(char for char in decomposed if unicodedata.category(char) != "Mn")
    return " ".join("".join(char.lower() if char.isalnum() else " " for char in without_marks).split())


def canonical_source_url(value: str) -> str:
    parsed = urlsplit(value.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("source_url must be an absolute HTTP(S) URL")
    host = parsed.hostname.lower() if parsed.hostname else ""
    if parsed.port:
        host = f"{host}:{parsed.port}"
    path = parsed.path.rstrip("/") if len(parsed.path) > 1 else parsed.path
    pairs = [(key, item) for key, item in parse_qsl(parsed.query, keep_blank_values=True) if not (key.startswith("utm_") or key in {"ref", "app"})]
    return urlunsplit((parsed.scheme, host, path, urlencode(sorted(pairs)), ""))


def source_alias_key(source_url: str) -> str:
    return "SOURCE_URL#" + hashlib.sha256(canonical_source_url(source_url).encode()).hexdigest()


def search_terms(value: str | None) -> list[str]:
    text = normalized(value)
    return [text[index:].strip() for index in range(len(text)) if (index == 0 or text[index - 1] == " ") and len(text[index:].strip()) >= 2]


def safe_json(value: Any) -> Any:
    """Convert values to DynamoDB-safe JSON values, retaining only finite data."""
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, list):
        return [safe_json(v) for v in value]
    if isinstance(value, dict):
        return {str(k): safe_json(v) for k, v in value.items()}
    return str(value)


def gzip_bytes(value: Any) -> bytes:
    import io
    stream = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=stream, mtime=0) as archive:
        archive.write(json.dumps(safe_json(value), ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    return stream.getvalue()


@dataclass(frozen=True)
class Write:
    table: str
    item: dict[str, Any]
    source_table: str
    row_number: int


def merge_chord_shape_writes(existing: Write, incoming: Write) -> Write:
    """Collapse legacy observations that map to the same physical shape."""
    if existing.table != "ChordShapes" or incoming.table != "ChordShapes":
        raise ValueError("only ChordShapes writes can be merged")
    if existing.item.get("shapeId") != incoming.item.get("shapeId"):
        raise ValueError("cannot merge different chord shapes")
    item = dict(existing.item)
    item["seen_count"] = (int_value(existing.item.get("seen_count")) or 0) + (int_value(incoming.item.get("seen_count")) or 0)
    first_seen = [value for value in (existing.item.get("first_seen_at"), incoming.item.get("first_seen_at")) if value]
    last_seen = [value for value in (existing.item.get("last_seen_at"), incoming.item.get("last_seen_at")) if value]
    item["first_seen_at"] = min(first_seen) if first_seen else None
    item["last_seen_at"] = max(last_seen) if last_seen else None
    return Write("ChordShapes", item, existing.source_table, max(existing.row_number, incoming.row_number))


class Checkpoint:
    def __init__(self, path: Path, migration_id: str, enabled: bool):
        self.path, self.migration_id = path, migration_id
        self.enabled = enabled
        self.data: dict[str, Any] = {"migration_id": migration_id, "cursors": {}, "counts": {}}
        if enabled and path.exists():
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if loaded.get("migration_id") != migration_id:
                raise ValueError("checkpoint belongs to a different --migration-id")
            self.data = loaded

    def seen(self, table: str) -> int:
        return int(self.data.get("cursors", {}).get(table, 0))

    def commit(self, cursors: dict[str, int], counts: Counter[str]) -> None:
        if not self.enabled:
            return
        self.data.setdefault("cursors", {}).update(cursors)
        self.data["counts"] = dict(counts)
        temporary = self.path.with_suffix(self.path.suffix + ".tmp")
        temporary.write_text(json.dumps(self.data, indent=2, sort_keys=True), encoding="utf-8")
        temporary.replace(self.path)


class DynamoWriter:
    def __init__(self, client: Any, apply: bool, table_names: dict[str, str] | None = None, attempts: int = 8, sleeper: Callable[[float], None] = time.sleep):
        self.client, self.apply, self.attempts, self.sleeper = client, apply, attempts, sleeper
        self.table_names = table_names or {name: name for name in STACK_TABLE_OUTPUTS}
        # The fallback is used only by offline fake clients in unit tests.
        self.serializer = TypeSerializer() if TypeSerializer else None
        self.written = Counter()

    def _serialize(self, item: dict[str, Any]) -> dict[str, Any]:
        if not self.serializer:
            return item
        def compatible(value: Any) -> Any:
            if isinstance(value, float):
                if not math.isfinite(value):
                    raise ValueError("DynamoDB cannot store non-finite numbers")
                return Decimal(str(value))
            if isinstance(value, list):
                return [compatible(child) for child in value]
            if isinstance(value, dict):
                return {str(key): compatible(child) for key, child in value.items()}
            return value

        return {
            key: self.serializer.serialize(compatible(value))
            for key, value in item.items()
            if value is not None
        }

    def write(self, writes: list[Write]) -> None:
        if not writes:
            return
        if not self.apply:
            self.written.update(w.table for w in writes)
            return
        pending: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for write in writes:
            pending[self.table_names[write.table]].append({"PutRequest": {"Item": self._serialize(write.item)}})
        for attempt in range(self.attempts):
            response = self.client.batch_write_item(RequestItems=dict(pending))
            pending = response.get("UnprocessedItems", {})
            if not pending:
                self.written.update(w.table for w in writes)
                return
            self.sleeper(min(20.0, (0.25 * (2 ** attempt)) + random.random() * 0.25))
        remaining = sum(len(v) for v in pending.values())
        raise RuntimeError(f"DynamoDB left {remaining} unprocessed writes after {self.attempts} attempts")


class S3Writer:
    def __init__(self, client: Any, bucket: str | None, apply: bool):
        self.client, self.bucket, self.apply = client, bucket, apply
        self.keys: list[str] = []

    def put_json(self, key: str, value: Any) -> str:
        if self.apply and not self.bucket:
            raise ValueError("--s3-bucket is required when backup rows contain raw payloads")
        if self.apply:
            self.client.put_object(Bucket=self.bucket, Key=key, Body=gzip_bytes(value), ContentType="application/json", ContentEncoding="gzip")
        self.keys.append(key)
        return key


def song_writes(row: dict[str, str | None], s3: S3Writer, source_table: str, number: int, strummings: list[dict[str, Any]], content_version: int) -> tuple[str, list[Write]]:
    """Build the exact backend cache shape, then its DynamoDB metadata/index records."""
    legacy_id, raw_url = row.get("id"), row.get("source_url")
    if not legacy_id or not raw_url:
        raise ValueError("songs.id and songs.source_url are required")
    source_url = canonical_source_url(raw_url)
    # Supabase UUIDs are retained for this historical import.  New runtime
    # songs use the backend's deterministic source-URL ID scheme instead.
    song_id = legacy_id
    content = {
        "id": song_id, "ug_tab_id": row.get("ug_tab_id"), "title": row.get("title") or "", "artist": row.get("artist") or "",
        "tonality": row.get("tonality"), "capo": int_value(row.get("capo")), "tuning": row.get("tuning"),
        "difficulty": row.get("difficulty"), "sections": json_value(row.get("parsed_content")) or [],
        "chord_shapes": json_value(row.get("chord_shapes")) or {}, "raw_content": row.get("raw_content") or "",
        "source_url": source_url, "bpm": int_value(row.get("bpm")), "album_cover_url": row.get("album_cover_url"),
        "artist_cover_url": row.get("artist_cover_url"), "strummings": strummings,
        "versions": json_value(row.get("other_versions")) or [], "stats": json_value(row.get("song_stats")),
        "votes": int_value(row.get("votes")) or 0,
    }
    content_key = f"songs/{song_id}/v{content_version}.json.gz"
    s3.put_json(content_key, content)
    title, artist = content["title"], content["artist"]
    metadata = {
        "songId": song_id, "title": title, "titleNormalized": normalized(title),
        "artist": artist, "artistKey": normalized(artist) or "unknown", "artistSongKey": f"{normalized(title)}#{song_id}",
        "ug_tab_id": row.get("ug_tab_id"), "source_url": source_url, "content_version": content_version,
        "contentKey": content_key, "tonality": content["tonality"], "capo": content["capo"], "tuning": content["tuning"],
        "difficulty": content["difficulty"], "bpm": content["bpm"], "album_cover_url": content["album_cover_url"],
        "artist_cover_url": content["artist_cover_url"], "votes": content["votes"], "hydrated": True,
        "ingestion_complete": True,
        "created_at": row.get("created_at"), "updated_at": row.get("created_at"),
    }
    writes = [Write("Songs", safe_json(metadata), source_table, number), Write("SongAliases", {"aliasKey": source_alias_key(source_url), "aliasType": "source_url", "aliasValue": source_url, "songId": song_id}, source_table, number)]
    ug_id = row.get("ug_tab_id")
    if ug_id:
        writes.append(Write("SongAliases", {"aliasKey": f"UG_TAB#{ug_id}", "aliasType": "ug_tab_id", "aliasValue": ug_id, "songId": song_id}, source_table, number))
    for field, value in (("title", title), ("artist", artist)):
        for term in search_terms(value):
            writes.append(Write("SongSearch", {"bucket": term[:2], "searchKey": f"{term}#{field}#{song_id}", "songId": song_id, "title": title, "artist": artist, "type": "Chords", "votes": content["votes"], "source_url": source_url, "content_version": content_version, "album_cover_url": content["album_cover_url"]}, source_table, number))
    return song_id, writes


def convert_row(table: str, row: dict[str, str | None], identities: dict[str, str], s3: S3Writer, number: int, migration_id: str, legacy_song_ids: dict[str, str], strummings: dict[str, list[dict[str, Any]]], content_version: int) -> list[Write]:
    if table == "songs":
        song_id, writes = song_writes(row, s3, table, number, strummings.get(row.get("id") or "", []), content_version)
        legacy_song_ids[row["id"] or ""] = song_id
        return writes
    if table == "song_strummings":
        return []  # buffered before songs and folded into the S3 ParsedSong document
    if table == "playlists":
        user = identities.get(row.get("user_id") or "")
        if not user: raise ValueError(f"playlist {row.get('id')} has no Google identity mapping")
        return [Write("UserLibrary", {"userId": user, "libraryKey": f"PLAYLIST#{row.get('id')}", "entityType": "PLAYLIST", "playlistId": row.get("id"), "name": row.get("name"), "kind": row.get("kind"), "created_at": row.get("created_at"), "updated_at": row.get("updated_at")}, table, number)]
    if table == "playlist_items":
        # Owner is resolved after the playlist row by a small importer map below.
        return []
    if table == "chord_shape_catalog":
        shape_key = row.get("shape_key")
        if not shape_key: raise ValueError("chord_shape_catalog.shape_key is required")
        tuning_key = row.get("tuning_key") or "standard"
        lookup = f"{normalized(row.get('normalized_chord_name') or row.get('chord_name')).replace(' ', '')}|{row.get('instrument') or 'guitar'}|{normalized(row.get('tuning') or 'Standard')}"
        shape_id = hashlib.sha256(f"{lookup}|{shape_key}".encode()).hexdigest()
        return [Write("ChordShapes", {"shapeId": shape_id, "lookupKey": lookup, "shapeSortKey": shape_id, "chord_name": row.get("chord_name"), "normalized_chord_name": row.get("normalized_chord_name"), "instrument": row.get("instrument"), "tuning": row.get("tuning"), "tuning_key": tuning_key, "shape_key": shape_key, "frets": pg_int_array(row.get("frets")), "fingers": pg_int_array(row.get("fingers")), "base_fret": int_value(row.get("base_fret")), "shape_type": row.get("shape_type"), "note_index": int_value(row.get("note_index")), "notes": pg_int_array(row.get("notes")), "list_capos": json_value(row.get("list_capos")) or [], "base_display_note": row.get("base_display_note"), "source_song_id": row.get("source_song_id"), "source_url": row.get("source_url"), "first_seen_at": row.get("first_seen_at"), "last_seen_at": row.get("last_seen_at"), "seen_count": int_value(row.get("seen_count")), "string_order": "treble_to_bass"}, table, number)]
    if table == "app_playlists":
        return [Write("CatalogPlaylists", {"catalogPlaylistId": row.get("id"), "catalogKey": "META", "entityType": "PLAYLIST", "name": row.get("name"), "source_template_url": row.get("source_template_url"), "source_status": row.get("source_status"), "source_created_at": row.get("source_created_at"), "source_finished_at": row.get("source_finished_at"), "stop_reason": row.get("stop_reason"), "url_count": int_value(row.get("url_count")), "params_json": json_value(row.get("params_json")) or {}, "created_at": row.get("created_at"), "updated_at": row.get("updated_at")}, table, number)]
    if table == "app_playlist_items":
        return [Write("CatalogPlaylists", {"catalogPlaylistId": row.get("playlist_id"), "catalogKey": f"ITEM#{int_value(row.get('ordinal')) or 0:08d}", "entityType": "ITEM", "ordinal": int_value(row.get("ordinal")), "source_url": row.get("source_url"), "added_at": row.get("added_at")}, table, number)]
    if table == "ug_raw_song_snapshots":
        url = row.get("source_url") or ""
        digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
        snapshot = (
            {name: json_value(value) for name, value in row.items()}
            if s3.apply else {}
        )
        key = s3.put_json(f"ug-snapshots/{digest}.json.gz", snapshot)
        return [Write("IngestionState", {"ingestionKey": f"MIGRATION#{migration_id}#SNAPSHOT#{digest}", "source_url": url, "s3_key": key, "record_type": "raw_snapshot"}, table, number)]
    if table.startswith("collector_"):
        digest = hashlib.sha256(json.dumps(row, sort_keys=True).encode("utf-8")).hexdigest()
        key = s3.put_json(f"collectors/{table}/{digest}.json.gz", row if s3.apply else {})
        return [Write("IngestionState", {"ingestionKey": f"MIGRATION#{migration_id}#COLLECTOR#{table}#{digest}", "s3_key": key, "record_type": "collector_row"}, table, number)]
    return []


def stack_outputs(cloudformation_client: Any, stack_name: str) -> dict[str, str]:
    response = cloudformation_client.describe_stacks(StackName=stack_name)
    stacks = response.get("Stacks", [])
    if len(stacks) != 1:
        raise ValueError(f"could not resolve CloudFormation stack: {stack_name}")
    return {
        output["OutputKey"]: output["OutputValue"]
        for output in stacks[0].get("Outputs", [])
        if output.get("OutputKey") and output.get("OutputValue")
    }


def import_backup(args: argparse.Namespace, dynamo_client: Any = None, s3_client: Any = None) -> dict[str, Any]:
    checkpoint = Checkpoint(Path(args.checkpoint), args.migration_id, enabled=args.apply)
    if args.apply and boto3 is None and dynamo_client is None:
        raise RuntimeError("install migration/requirements.txt before using --apply")
    session = boto3.session.Session(profile_name=args.profile, region_name=args.region) if args.apply and boto3 else None
    table_names = {name: name for name in STACK_TABLE_OUTPUTS}
    content_bucket = args.s3_bucket
    if args.apply and dynamo_client is None:
        if not args.stack_name:
            raise ValueError("--stack-name is required with --apply")
        outputs = stack_outputs(session.client("cloudformation", config=AWS_CLIENT_CONFIG), args.stack_name)
        missing = [output for output in STACK_TABLE_OUTPUTS.values() if output not in outputs]
        if missing:
            raise ValueError(f"stack is missing outputs: {', '.join(missing)}")
        table_names = {logical: outputs[output] for logical, output in STACK_TABLE_OUTPUTS.items()}
        content_bucket = content_bucket or outputs.get("ContentBucketName")
    writer = DynamoWriter(
        dynamo_client or (session.client("dynamodb", config=AWS_CLIENT_CONFIG) if session else None),
        args.apply,
        table_names=table_names,
    )
    s3 = S3Writer(s3_client or (session.client("s3", config=AWS_CLIENT_CONFIG) if session else None), content_bucket, args.apply)
    identities: dict[str, str] = {}
    playlist_owners: dict[str, str] = {}
    legacy_song_ids: dict[str, str] = {}
    strummings: dict[str, list[dict[str, Any]]] = defaultdict(list)
    pending_playlist_items: list[tuple[int, dict[str, str | None]]] = []
    rows, failures, cursors = Counter(), [], {k: checkpoint.seen(k) for k in ALLOWED_PUBLIC}
    batch: list[Write] = []
    shape_aggregates: dict[str, Write] = {}
    shape_catalog_active = False

    def flush(commit: bool = True) -> None:
        nonlocal batch
        if not batch: return
        writer.write(batch)
        for write in batch:
            cursors[write.source_table] = max(cursors.get(write.source_table, 0), write.row_number)
        if commit:
            checkpoint.commit(cursors, rows)
        batch = []

    def flush_chord_shape_aggregates() -> None:
        """Write one item per physical shape, including all legacy observations.

        This intentionally rebuilds the entire chord-shape catalog on resume:
        early attempts could have written a partial catalog before a duplicate
        shape key was encountered in a DynamoDB batch.
        """
        nonlocal shape_catalog_active
        for write in sorted(shape_aggregates.values(), key=lambda value: value.row_number):
            batch.append(write)
            if len(batch) == 25:
                flush()
        flush()
        shape_aggregates.clear()
        shape_catalog_active = False

    with gzip.open(args.backup, "rt", encoding="utf-8", errors="surrogateescape", newline="") as handle:
        per_table = Counter()
        for schema, table, _, row in iter_copy_rows(handle):
            per_table[table] += 1
            number = per_table[table]
            if shape_catalog_active and table != "chord_shape_catalog":
                flush_chord_shape_aggregates()
            if table == "identities":
                if row.get("provider") == "google" and row.get("user_id"):
                    identity_data = json_value(row.get("identity_data"))
                    # Google JWT `sub` is the UserLibrary key.  provider_id is
                    # the compatible fallback in older Supabase identity rows.
                    google_sub = identity_data.get("sub") if isinstance(identity_data, dict) else None
                    google_sub = google_sub or row.get("provider_id")
                    if google_sub:
                        identities[row["user_id"]] = str(google_sub)
                continue
            if table == "song_strummings":
                # This COPY block is before songs in the supplied dump.  Keep
                # just its compact child DTO so the song's cache object is complete.
                song = row.get("song_id")
                if song:
                    strummings[song].append({"part": row.get("part") or "", "denominator": int_value(row.get("denominator")) or 16, "bpm": int_value(row.get("bpm")) or 0, "is_triplet": row.get("is_triplet") == "t", "measures": pg_int_array(row.get("measures"))})
                cursors[table] = number
            if table == "songs" and row.get("id") and row.get("source_url"):
                # Needed on resume to map later playlist/chord foreign keys,
                # even when the song's Dynamo/S3 writes are checkpointed.
                legacy_song_ids[row["id"]] = row["id"]
            # Rebuild the relationship map even when this row was already
            # checkpointed: playlist_items are emitted in a later COPY block.
            if table == "playlists":
                owner = identities.get(row.get("user_id") or "")
                if owner:
                    playlist_owners[row.get("id") or ""] = owner
            if table == "chord_shape_catalog":
                # Do not honor this table's cursor here.  The aggregate must
                # include every historical observation to make its seen_count
                # and first/last timestamps correct after a resumed import.
                rows[table] += 1
                try:
                    converted = convert_row(table, row, identities, s3, number, args.migration_id, legacy_song_ids, strummings, args.content_version)
                    if len(converted) != 1:
                        raise ValueError("chord shape conversion must produce exactly one write")
                    write = converted[0]
                    shape_id = str(write.item["shapeId"])
                    shape_aggregates[shape_id] = merge_chord_shape_writes(shape_aggregates[shape_id], write) if shape_id in shape_aggregates else write
                    shape_catalog_active = True
                except Exception as error:
                    failures.append({"table": table, "row": number, "error": str(error)})
                    if args.fail_fast: raise
                continue
            if number <= checkpoint.seen(table):
                continue
            rows[table] += 1
            try:
                if table == "playlist_items":
                    pending_playlist_items.append((number, row)); cursors[table] = number
                    continue
                converted = convert_row(table, row, identities, s3, number, args.migration_id, legacy_song_ids, strummings, args.content_version)
                # A long title can produce over 25 search suffix records.
                # Flush partial chunks without advancing its checkpoint until
                # the whole source row has been handed to DynamoDB.
                while converted:
                    space = 25 - len(batch)
                    batch.extend(converted[:space]); converted = converted[space:]
                    if len(batch) == 25:
                        flush(commit=not converted)
            except Exception as error:
                failures.append({"table": table, "row": number, "error": str(error)})
                if args.fail_fast: raise
        if shape_catalog_active:
            flush_chord_shape_aggregates()
        flush()
    for number, row in pending_playlist_items:
        owner = playlist_owners.get(row.get("playlist_id") or "")
        if not owner:
            failures.append({"table": "playlist_items", "row": number, "error": "playlist owner has no Google identity mapping"})
            continue
        legacy_song = row.get("song_id") or ""
        song_id = legacy_song_ids.get(legacy_song)
        if not song_id:
            failures.append({"table": "playlist_items", "row": number, "error": f"missing migrated song mapping for {legacy_song}"})
            continue
        batch.append(Write("UserLibrary", {"userId": owner, "libraryKey": f"ITEM#{row.get('playlist_id')}#{song_id}", "entityType": "ITEM", "playlistId": row.get("playlist_id"), "songId": song_id, "added_at": row.get("added_at")}, "playlist_items", number))
        if len(batch) >= 25: flush()
    flush()
    report = {"mode": "apply" if args.apply else "dry-run", "migration_id": args.migration_id, "rows": dict(rows), "dynamodb_writes": dict(writer.written), "s3_objects": len(s3.keys), "failures": failures, "unmapped_google_users": len({f.get('error') for f in failures if 'Google identity' in f.get('error', '')})}
    Path(args.report).write_text(json.dumps(report, indent=2, sort_keys=True), encoding="utf-8")
    return report


def arguments() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backup", required=True, type=Path)
    parser.add_argument("--migration-id", default="supabase-backup-2026-08-27")
    parser.add_argument("--checkpoint", type=Path, default=Path("migration-checkpoint.json"))
    parser.add_argument("--report", type=Path, default=Path("migration-report.json"))
    parser.add_argument("--s3-bucket")
    parser.add_argument("--stack-name", help="deployed SAM/CloudFormation stack; required with --apply")
    parser.add_argument("--region", default=None); parser.add_argument("--profile", default=None)
    parser.add_argument("--content-version", type=int, default=2, help="must match aws/src/domain/ug.js CONTENT_VERSION")
    parser.add_argument("--apply", action="store_true", help="perform AWS writes; dry-run is the default")
    parser.add_argument("--fail-fast", action="store_true")
    return parser


if __name__ == "__main__":
    parsed = arguments().parse_args()
    try:
        result = import_backup(parsed)
        print(json.dumps(result, indent=2))
        raise SystemExit(1 if result["failures"] else 0)
    except Exception as exc:
        print(f"migration failed: {exc}", file=sys.stderr)
        raise SystemExit(2)
