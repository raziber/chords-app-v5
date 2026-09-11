#!/usr/bin/env python3
"""Replay ug_catalog_builder's SQLite songs through the deployed ingestion Lambda."""
from __future__ import annotations
import argparse, json, sqlite3, time
from pathlib import Path
from typing import Any

try:
    import boto3
except ImportError:
    boto3 = None


def load_checkpoint(path: Path) -> int:
    return int(json.loads(path.read_text()).get("last_rowid", 0)) if path.exists() else 0


def save_checkpoint(path: Path, rowid: int) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps({"last_rowid": rowid}, indent=2), encoding="utf-8")
    temp.replace(path)


def event(row: sqlite3.Row) -> dict[str, Any]:
    def decoded(name: str) -> Any:
        return json.loads(row[name]) if row[name] else None
    # This is the IAM-protected direct-invocation contract in aws/src/handler.js.
    # The Lambda reuses the normal page-data parser/persistence path.
    return {"operation": "ingest-song", "tab_url": row["url"], "votes": 0, "page_data": decoded("page_data_json")}


def main(args: argparse.Namespace, client: Any = None) -> int:
    if boto3 is None and client is None: raise RuntimeError("install migration/requirements.txt")
    client = client or boto3.session.Session(profile_name=args.profile, region_name=args.region).client("lambda")
    last, done, failures = load_checkpoint(args.checkpoint), 0, []
    conn = sqlite3.connect(args.songs_db); conn.row_factory = sqlite3.Row
    columns = {r[1] for r in conn.execute("PRAGMA table_info(songs)")}
    page_col = "page_data_json" if "page_data_json" in columns else "NULL AS page_data_json"
    for row in conn.execute(f"SELECT rowid, url, tab_id, song_json, response_json, summary_json, {page_col} FROM songs WHERE rowid > ? ORDER BY rowid", (last,)):
        body = json.dumps(event(row), separators=(",", ":")).encode()
        for attempt in range(args.attempts):
            try:
                result = client.invoke(FunctionName=args.function_name, InvocationType="RequestResponse", Payload=body)
                response = json.loads(result["Payload"].read() or "{}")
                if result.get("FunctionError") or response.get("errorMessage"):
                    raise RuntimeError(response.get("errorMessage", str(response)))
                save_checkpoint(args.checkpoint, row["rowid"]); done += 1
                break
            except Exception as exc:
                if attempt + 1 == args.attempts: failures.append({"rowid": row["rowid"], "url": row["url"], "error": str(exc)})
                else: time.sleep(min(30, 0.5 * 2 ** attempt))
        if args.limit and done >= args.limit: break
    report = {"invoked": done, "failures": failures, "checkpoint": str(args.checkpoint)}
    Path(args.report).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2)); return 1 if failures else 0


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--songs-db", type=Path, default=Path("docs/fetches/db/songs.sqlite")); p.add_argument("--function-name", required=True)
    p.add_argument("--checkpoint", type=Path, default=Path("ug-lambda-replay-checkpoint.json")); p.add_argument("--report", type=Path, default=Path("ug-lambda-replay-report.json"))
    p.add_argument("--region"); p.add_argument("--profile"); p.add_argument("--attempts", type=int, default=5); p.add_argument("--limit", type=int, default=0)
    raise SystemExit(main(p.parse_args()))
