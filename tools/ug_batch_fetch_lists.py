#!/usr/bin/env python3
"""Run UG batch fetches from docs/fetches/lists with one retry pass."""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import traceback
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except AttributeError:
    pass

from ug_batch_fetch_server import FETCH_DIR, ROOT, UgFetchError, fetch_one  # noqa: E402


LISTS_DIR = FETCH_DIR / "lists"


def numeric_list_key(path: Path) -> tuple[int, str]:
    match = re.search(r"(\d+)(?=\D*$)", path.stem)
    return (int(match.group(1)) if match else 10**9, path.name)


def read_urls(lists_dir: Path) -> tuple[list[str], dict[str, int]]:
    files = sorted([path for path in lists_dir.iterdir() if path.is_file()], key=numeric_list_key)
    counts: dict[str, int] = {}
    seen: set[str] = set()
    urls: list[str] = []
    for path in files:
        lines = [
            line.strip()
            for line in path.read_text(encoding="utf-8", errors="replace").splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        counts[str(path.relative_to(ROOT))] = len(lines)
        for url in lines:
            if url in seen:
                continue
            seen.add(url)
            urls.append(url)
    return urls, counts


def read_urls_file(urls_file: Path) -> tuple[list[str], dict[str, int]]:
    lines = [
        line.strip()
        for line in urls_file.read_text(encoding="utf-8", errors="replace").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    seen: set[str] = set()
    urls: list[str] = []
    for url in lines:
        if url in seen:
            continue
        seen.add(url)
        urls.append(url)
    return urls, {str(urls_file.relative_to(ROOT)): len(lines)}


def append_jsonl(path: Path, data: dict[str, Any]) -> None:
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
        handle.flush()


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def write_lines(path: Path, lines: list[str]) -> None:
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def compact_result(result: dict[str, Any]) -> dict[str, Any]:
    summary = result.get("summary") if isinstance(result.get("summary"), dict) else {}
    curl = result.get("curl") if isinstance(result.get("curl"), dict) else {}
    get_song = result.get("get_song") if isinstance(result.get("get_song"), dict) else {}
    cache_probe = result.get("cache_probe") if isinstance(result.get("cache_probe"), dict) else {}
    return {
        "ok": bool(result.get("ok")),
        "url": result.get("url"),
        "source": result.get("source"),
        "skipped_ug": bool(result.get("skipped_ug")),
        "title": summary.get("title"),
        "artist": summary.get("artist"),
        "song_id": summary.get("song_id") or summary.get("tab_id"),
        "sections": summary.get("sections"),
        "chord_shape_names": summary.get("chord_shape_names"),
        "cache_probe": {
            "status_code": cache_probe.get("status_code"),
            "source": cache_probe.get("source"),
            "error": cache_probe.get("error"),
        } if cache_probe else None,
        "curl": {
            "status_code": curl.get("status_code"),
            "elapsed_ms": curl.get("elapsed_ms"),
            "size": curl.get("size"),
            "looks_like_cloudflare": curl.get("looks_like_cloudflare"),
        } if curl else None,
        "get_song": {
            "status_code": get_song.get("status_code"),
            "source": get_song.get("source"),
            "error": get_song.get("error"),
        } if get_song else None,
    }


def already_successful(records_path: Path) -> set[str]:
    successful: set[str] = set()
    if not records_path.exists():
        return successful
    for line in records_path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if row.get("ok") and row.get("url"):
            successful.add(str(row["url"]))
    return successful


def prior_round1_state(records_path: Path) -> tuple[set[str], list[str]]:
    attempted: set[str] = set()
    failures: list[str] = []
    if not records_path.exists():
        return attempted, failures
    for line in records_path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if row.get("round") != "round1" or not row.get("url"):
            continue
        url = str(row["url"])
        if url in attempted:
            continue
        attempted.add(url)
        if not row.get("ok"):
            failures.append(url)
    return attempted, failures


def run_url(
    *,
    url: str,
    round_name: str,
    index: int,
    total: int,
    args: argparse.Namespace,
    records_path: Path,
) -> tuple[bool, dict[str, Any]]:
    started = time.perf_counter()
    record: dict[str, Any] = {
        "round": round_name,
        "index": index,
        "total": total,
        "url": url,
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }
    try:
        result = fetch_one(
            {
                "url": url,
                "cacheFirst": args.cache_first,
                "saveArtifacts": args.save_artifacts,
                "saveHtml": args.save_html,
                "timeoutSeconds": args.timeout_seconds,
            }
        )
        record.update(compact_result(result))
    except UgFetchError as exc:
        record.update({"ok": False, "error": str(exc), "error_type": exc.__class__.__name__})
    except Exception as exc:  # keep the unattended job moving
        record.update({
            "ok": False,
            "error": f"{exc.__class__.__name__}: {exc}",
            "error_type": exc.__class__.__name__,
            "traceback": traceback.format_exc(limit=6),
        })

    record["elapsed_ms"] = int((time.perf_counter() - started) * 1000)
    record["finished_at"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    append_jsonl(records_path, record)
    return bool(record.get("ok")), record


def sleep_between(seconds: float) -> None:
    if seconds > 0:
        time.sleep(seconds)


def run_round(
    *,
    urls: list[str],
    round_name: str,
    args: argparse.Namespace,
    run_dir: Path,
    records_path: Path,
    skip_success: set[str] | None = None,
    skip_urls: set[str] | None = None,
) -> list[str]:
    failures: list[str] = []
    skip_success = skip_success or set()
    skip_urls = skip_urls or set()
    total = len(urls)
    for offset, url in enumerate(urls, start=1):
        if url in skip_urls:
            print(f"[{round_name} {offset}/{total}] skip attempted {url}", flush=True)
            continue
        if url in skip_success:
            print(f"[{round_name} {offset}/{total}] skip success {url}", flush=True)
            continue

        ok, record = run_url(
            url=url,
            round_name=round_name,
            index=offset,
            total=total,
            args=args,
            records_path=records_path,
        )
        title = " - ".join(part for part in [record.get("title"), record.get("artist")] if part)
        print(
            f"[{round_name} {offset}/{total}] {'ok' if ok else 'fail'} "
            f"{title or url} ({record.get('elapsed_ms')} ms)",
            flush=True,
        )
        if not ok:
            failures.append(url)

        write_json(
            run_dir / "progress.json",
            {
                "round": round_name,
                "index": offset,
                "total": total,
                "ok_count": offset - len(failures),
                "failure_count": len(failures),
                "current_url": url,
                "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            },
        )
        if offset < total:
            sleep_between(args.gap_seconds)
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch every UG URL in docs/fetches/lists and retry failures once.")
    parser.add_argument("--lists-dir", type=Path, default=LISTS_DIR)
    parser.add_argument("--urls-file", type=Path, default=None)
    parser.add_argument("--run-name", default=time.strftime("ug-batch-%Y%m%d-%H%M%S"))
    parser.add_argument("--gap-seconds", type=float, default=8.0)
    parser.add_argument("--retry-gap-seconds", type=float, default=None)
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--cache-first", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--save-artifacts", action=argparse.BooleanOptionalAction, default=False)
    parser.add_argument("--save-html", action=argparse.BooleanOptionalAction, default=False)
    parser.add_argument("--final-retry", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    urls, counts = read_urls_file(args.urls_file) if args.urls_file else read_urls(args.lists_dir)
    if args.limit > 0:
        urls = urls[: args.limit]
    run_dir = FETCH_DIR / "runs" / args.run_name
    run_dir.mkdir(parents=True, exist_ok=True)
    records_path = run_dir / "records.jsonl"

    successful_before = already_successful(records_path) if args.resume else set()
    attempted_before, previous_round1_failures = prior_round1_state(records_path) if args.resume else (set(), [])
    manifest = {
        "run_name": args.run_name,
        "lists_dir": str(args.lists_dir),
        "files": counts,
        "url_count": len(urls),
        "unique_url_count": len(set(urls)),
        "gap_seconds": args.gap_seconds,
        "retry_gap_seconds": args.retry_gap_seconds if args.retry_gap_seconds is not None else args.gap_seconds,
        "timeout_seconds": args.timeout_seconds,
        "cache_first": args.cache_first,
        "save_artifacts": args.save_artifacts,
        "save_html": args.save_html,
        "final_retry": args.final_retry,
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }
    write_json(run_dir / "manifest.json", manifest)
    write_lines(run_dir / "all_urls.txt", urls)

    print(f"Run dir: {run_dir}", flush=True)
    print(f"URLs: {len(urls)} from {len(counts)} files", flush=True)
    retry_note = "retry failed once at end" if args.final_retry else "single pass, no final retry"
    print(f"Gap: {args.gap_seconds}s; {retry_note}", flush=True)

    new_round1_failures = run_round(
        urls=urls,
        round_name="round1",
        args=args,
        run_dir=run_dir,
        records_path=records_path,
        skip_success=successful_before,
        skip_urls=attempted_before,
    )
    round1_failures = previous_round1_failures + [
        url for url in new_round1_failures if url not in set(previous_round1_failures)
    ]
    write_lines(run_dir / "failures_round1.txt", round1_failures)

    if args.final_retry:
        retry_gap = args.retry_gap_seconds if args.retry_gap_seconds is not None else args.gap_seconds
        retry_args = argparse.Namespace(**{**vars(args), "gap_seconds": retry_gap})
        retry_failures = run_round(
            urls=round1_failures,
            round_name="retry",
            args=retry_args,
            run_dir=run_dir,
            records_path=records_path,
        ) if round1_failures else []
    else:
        retry_failures = round1_failures
    write_lines(run_dir / "failures_final.txt", retry_failures)

    summary = {
        **manifest,
        "finished_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "round1_failures": len(round1_failures),
        "final_failures": len(retry_failures),
        "successes_after_retry": len(urls) - len(retry_failures),
        "records": str(records_path),
        "failures_round1": str(run_dir / "failures_round1.txt"),
        "failures_final": str(run_dir / "failures_final.txt"),
    }
    write_json(run_dir / "summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return 0 if not retry_failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
