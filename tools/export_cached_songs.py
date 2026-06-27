#!/usr/bin/env python3
"""Export cached get-song results into one local dataset folder."""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except AttributeError:
    pass


ROOT = Path(__file__).resolve().parents[1]
FETCH_DIR = ROOT / "docs" / "fetches"
LOCAL_PROPERTIES = ROOT / "local.properties"


def read_local_properties() -> dict[str, str]:
    props: dict[str, str] = {}
    for raw_line in LOCAL_PROPERTIES.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = value.strip()
    return props


def read_urls_from_lists(lists_dir: Path) -> list[str]:
    def numeric_key(path: Path) -> tuple[int, str]:
        digits = "".join(ch if ch.isdigit() else " " for ch in path.stem).split()
        return (int(digits[-1]) if digits else 10**9, path.name)

    seen: set[str] = set()
    urls: list[str] = []
    for path in sorted([p for p in lists_dir.iterdir() if p.is_file()], key=numeric_key):
        for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
            url = raw.strip()
            if not url or url.startswith("#") or url in seen:
                continue
            seen.add(url)
            urls.append(url)
    return urls


def row_source_url(row: dict[str, Any]) -> str | None:
    url = row.get("url")
    if url:
        return str(url)
    song = row.get("song")
    if isinstance(song, dict) and song.get("source_url"):
        return str(song["source_url"])
    return None


def read_song_rows_by_url(path: Path) -> dict[str, dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    if not path.exists():
        return rows
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(row, dict):
                continue
            url = row_source_url(row)
            if url:
                rows[url] = row
    return rows


def read_done_urls(path: Path) -> set[str]:
    return set(read_song_rows_by_url(path))


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def write_lines(path: Path, lines: list[str]) -> None:
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def jsonl_line(data: dict[str, Any]) -> str:
    return json.dumps(data, ensure_ascii=True, separators=(",", ":")) + "\n"


def append_jsonl(path: Path, data: dict[str, Any]) -> None:
    with path.open("a", encoding="utf-8") as handle:
        handle.write(jsonl_line(data))
        handle.flush()


def rewrite_songs_jsonl(path: Path, rows_by_url: dict[str, dict[str, Any]], urls: list[str]) -> None:
    if not rows_by_url:
        return
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        for url in urls:
            row = rows_by_url.get(url)
            if row:
                handle.write(jsonl_line(row))
    tmp_path.replace(path)


def tab_id_from_url(url: str) -> str | None:
    slug = url.rstrip("/").rsplit("/", 1)[-1].split("?", 1)[0]
    candidate = slug.rsplit("-", 1)[-1] if "-" in slug else ""
    return candidate if candidate.isdigit() else None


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


def post_get_song(
    config: dict[str, str],
    url: str,
    timeout_seconds: int,
    page_data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    endpoint = f"{config['SUPABASE_URL'].rstrip('/')}/functions/v1/get-song"
    body: dict[str, Any] = {"tab_url": url}
    if page_data is not None:
        tab = page_data.get("tab") if isinstance(page_data.get("tab"), dict) else {}
        body["votes"] = tab.get("votes") or 0
        body["page_data"] = json.dumps(page_data, ensure_ascii=False, separators=(",", ":"))
    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "apikey": config["SUPABASE_PUBLISHABLE_KEY"],
            "Authorization": f"Bearer {config['SUPABASE_PUBLISHABLE_KEY']}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        body = json.loads(raw) if raw else {}
        return {"status_code": resp.status, "body": body}


def fetch_cached_song(
    *,
    ordinal: int,
    total: int,
    url: str,
    config: dict[str, str],
    timeout_seconds: int,
    retries: int,
) -> dict[str, Any]:
    started = time.perf_counter()
    last_error = ""
    for attempt in range(1, retries + 2):
        try:
            response = post_get_song(config, url, timeout_seconds)
            body = response["body"]
            song = body.get("song") if isinstance(body, dict) else None
            if response["status_code"] == 200 and isinstance(song, dict):
                return {
                    "ok": True,
                    "ordinal": ordinal,
                    "total": total,
                    "url": url,
                    "source": body.get("source"),
                    "song": song,
                    "elapsed_ms": int((time.perf_counter() - started) * 1000),
                    "attempts": attempt,
                }
            last_error = body.get("error") if isinstance(body, dict) else "missing song body"
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                body = json.loads(raw)
                last_error = body.get("error") or raw[:300]
            except json.JSONDecodeError:
                last_error = raw[:300]
        except Exception as exc:
            last_error = f"{exc.__class__.__name__}: {exc}"
        if attempt <= retries:
            time.sleep(min(2.0 * attempt, 8.0))

    page_data = local_page_data_for_url(url)
    if page_data is not None:
        try:
            response = post_get_song(config, url, timeout_seconds, page_data=page_data)
            body = response["body"]
            song = body.get("song") if isinstance(body, dict) else None
            if response["status_code"] == 200 and isinstance(song, dict):
                return {
                    "ok": True,
                    "ordinal": ordinal,
                    "total": total,
                    "url": url,
                    "source": body.get("source"),
                    "song": song,
                    "elapsed_ms": int((time.perf_counter() - started) * 1000),
                    "attempts": retries + 2,
                    "local_page_data_fallback": True,
                }
            last_error = body.get("error") if isinstance(body, dict) else "local page_data fallback missing song body"
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                body = json.loads(raw)
                last_error = body.get("error") or raw[:300]
            except json.JSONDecodeError:
                last_error = raw[:300]
        except Exception as exc:
            last_error = f"{exc.__class__.__name__}: {exc}"

    return {
        "ok": False,
        "ordinal": ordinal,
        "total": total,
        "url": url,
        "error": last_error,
        "elapsed_ms": int((time.perf_counter() - started) * 1000),
        "attempts": retries + 1,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export all cached songs into one JSONL dataset.")
    parser.add_argument("--lists-dir", type=Path, default=FETCH_DIR / "lists")
    parser.add_argument("--out-dir", type=Path, default=FETCH_DIR / "consolidated")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--retries", type=int, default=2)
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    config = read_local_properties()
    if not config.get("SUPABASE_URL") or not config.get("SUPABASE_PUBLISHABLE_KEY"):
        raise SystemExit("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY missing in local.properties")

    urls = read_urls_from_lists(args.lists_dir)
    if args.limit > 0:
        urls = urls[: args.limit]

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    urls_path = out_dir / "all_urls.txt"
    songs_path = out_dir / "songs.jsonl"
    failed_path = out_dir / "failed_urls.txt"
    failures_path = out_dir / "failures.jsonl"
    progress_path = out_dir / "progress.json"
    summary_path = out_dir / "summary.json"

    write_lines(urls_path, urls)
    existing_rows = read_song_rows_by_url(songs_path)
    rewrite_songs_jsonl(songs_path, existing_rows, urls)
    done_urls = set(existing_rows)
    pending = [(i, url) for i, url in enumerate(urls, start=1) if url not in done_urls]

    started_at = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    write_json(
        progress_path,
        {
            "state": "starting",
            "total_urls": len(urls),
            "already_exported": len(done_urls),
            "pending": len(pending),
            "completed_this_run": 0,
            "failed_this_run": 0,
            "updated_at": started_at,
        },
    )
    print(f"Exporting {len(urls)} URLs to {out_dir}", flush=True)
    print(f"Already exported: {len(done_urls)}; pending: {len(pending)}", flush=True)

    completed = 0
    failed: list[str] = []
    started = time.perf_counter()
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
        futures = [
            executor.submit(
                fetch_cached_song,
                ordinal=ordinal,
                total=len(urls),
                url=url,
                config=config,
                timeout_seconds=args.timeout_seconds,
                retries=args.retries,
            )
            for ordinal, url in pending
        ]
        for future in as_completed(futures):
            row = future.result()
            completed += 1
            if row.get("ok"):
                append_jsonl(songs_path, row)
            else:
                failed.append(str(row.get("url")))
                append_jsonl(failures_path, row)

            if completed == 1 or completed % 25 == 0 or completed == len(pending):
                write_json(
                    progress_path,
                    {
                        "state": "exporting",
                        "total_urls": len(urls),
                        "already_exported": len(done_urls),
                        "pending_at_start": len(pending),
                        "completed_this_run": completed,
                        "failed_this_run": len(failed),
                        "exported_total_so_far": len(done_urls) + completed - len(failed),
                        "latest_url": row.get("url"),
                        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                    },
                )
                print(
                    f"[{completed}/{len(pending)}] ok={completed - len(failed)} fail={len(failed)}",
                    flush=True,
                )

    write_lines(failed_path, failed)
    elapsed_ms = int((time.perf_counter() - started) * 1000)
    final_done = read_done_urls(songs_path)
    summary = {
        "state": "finished",
        "source_lists_dir": str(args.lists_dir),
        "out_dir": str(out_dir),
        "all_urls": str(urls_path),
        "songs_jsonl": str(songs_path),
        "failed_urls": str(failed_path),
        "failures_jsonl": str(failures_path),
        "total_urls": len(urls),
        "exported_songs": len(final_done),
        "failed": len(failed),
        "workers": args.workers,
        "timeout_seconds": args.timeout_seconds,
        "retries": args.retries,
        "started_at": started_at,
        "finished_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "elapsed_ms": elapsed_ms,
    }
    write_json(summary_path, summary)
    write_json(
        progress_path,
        {
            **summary,
            "summary": str(summary_path),
            "updated_at": summary["finished_at"],
        },
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
