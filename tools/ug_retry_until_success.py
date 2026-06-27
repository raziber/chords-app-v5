#!/usr/bin/env python3
"""Retry a URL file for several rounds, shrinking the failure set each round."""

from __future__ import annotations

import argparse
import json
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
from ug_batch_fetch_lists import compact_result  # noqa: E402


def read_urls(path: Path) -> list[str]:
    seen: set[str] = set()
    urls: list[str] = []
    for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
        url = raw.strip()
        if not url or url.startswith("#") or url in seen:
            continue
        seen.add(url)
        urls.append(url)
    return urls


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def write_lines(path: Path, lines: list[str]) -> None:
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def append_jsonl(path: Path, data: dict[str, Any]) -> None:
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
        handle.flush()


def write_progress(run_dir: Path, data: dict[str, Any]) -> None:
    write_json(
        run_dir / "progress.json",
        {
            **data,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        },
    )


def sleep_between(seconds: float) -> None:
    if seconds > 0:
        time.sleep(seconds)


def main() -> int:
    parser = argparse.ArgumentParser(description="Retry failed UG URLs for up to N rounds.")
    parser.add_argument("--urls-file", type=Path, required=True)
    parser.add_argument("--run-name", default=time.strftime("ug-failure-retry-%Y%m%d-%H%M%S"))
    parser.add_argument("--max-rounds", type=int, default=5)
    parser.add_argument("--gap-seconds", type=float, default=3.0)
    parser.add_argument("--timeout-seconds", type=int, default=60)
    parser.add_argument("--cache-first", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--save-artifacts", action=argparse.BooleanOptionalAction, default=False)
    parser.add_argument("--save-html", action=argparse.BooleanOptionalAction, default=False)
    args = parser.parse_args()

    all_urls = read_urls(args.urls_file)
    run_dir = FETCH_DIR / "runs" / args.run_name
    run_dir.mkdir(parents=True, exist_ok=True)
    records_path = run_dir / "records.jsonl"

    manifest = {
        "run_name": args.run_name,
        "urls_file": str(args.urls_file),
        "url_count": len(all_urls),
        "max_rounds": args.max_rounds,
        "gap_seconds": args.gap_seconds,
        "timeout_seconds": args.timeout_seconds,
        "cache_first": args.cache_first,
        "save_artifacts": args.save_artifacts,
        "save_html": args.save_html,
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }
    write_json(run_dir / "manifest.json", manifest)
    write_lines(run_dir / "all_urls.txt", all_urls)
    write_progress(
        run_dir,
        {
            "state": "starting",
            "round": None,
            "round_number": 0,
            "index": 0,
            "total": len(all_urls),
            "remaining": len(all_urls),
            "current_url": None,
        },
    )

    remaining = list(all_urls)
    recovered_total: list[str] = []
    round_summaries: list[dict[str, Any]] = []

    print(f"Run dir: {run_dir}", flush=True)
    print(f"URLs: {len(all_urls)}", flush=True)
    print(f"Max rounds: {args.max_rounds}; gap: {args.gap_seconds}s", flush=True)

    for round_number in range(1, args.max_rounds + 1):
        if not remaining:
            break
        round_name = f"round{round_number}"
        current = list(remaining)
        next_remaining: list[str] = []
        round_ok = 0

        print(f"[{round_name}] starting {len(current)} URL(s)", flush=True)
        write_progress(
            run_dir,
            {
                "state": "round_start",
                "round": round_name,
                "round_number": round_number,
                "index": 0,
                "total": len(current),
                "round_ok": 0,
                "round_fail": 0,
                "remaining": len(current),
                "current_url": None,
            },
        )
        for index, url in enumerate(current, start=1):
            write_progress(
                run_dir,
                {
                    "state": "fetching",
                    "round": round_name,
                    "round_number": round_number,
                    "index": index,
                    "total": len(current),
                    "round_ok": round_ok,
                    "round_fail": len(next_remaining),
                    "remaining": len(next_remaining) + (len(current) - index + 1),
                    "current_url": url,
                },
            )
            started = time.perf_counter()
            record: dict[str, Any] = {
                "round": round_name,
                "round_number": round_number,
                "index": index,
                "total": len(current),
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
            except Exception as exc:
                record.update({
                    "ok": False,
                    "error": f"{exc.__class__.__name__}: {exc}",
                    "error_type": exc.__class__.__name__,
                    "traceback": traceback.format_exc(limit=6),
                })

            record["elapsed_ms"] = int((time.perf_counter() - started) * 1000)
            record["finished_at"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
            append_jsonl(records_path, record)

            title = " - ".join(part for part in [record.get("title"), record.get("artist")] if part)
            if record.get("ok"):
                round_ok += 1
                recovered_total.append(url)
                print(f"[{round_name} {index}/{len(current)}] ok {title or url} ({record['elapsed_ms']} ms)", flush=True)
            else:
                next_remaining.append(url)
                print(f"[{round_name} {index}/{len(current)}] fail {url} ({record['elapsed_ms']} ms)", flush=True)

            write_json(
                run_dir / "progress.json",
                {
                    "state": "recorded",
                    "round": round_name,
                    "round_number": round_number,
                    "index": index,
                    "total": len(current),
                    "round_ok": round_ok,
                    "round_fail": len(next_remaining),
                    "remaining": len(next_remaining) + (len(current) - index),
                    "remaining_after_successes": len(next_remaining) + (len(current) - index),
                    "current_url": url,
                    "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                },
            )
            if index < len(current):
                sleep_between(args.gap_seconds)

        remaining = next_remaining
        write_lines(run_dir / f"failures_after_{round_name}.txt", remaining)
        round_summaries.append({
            "round": round_name,
            "attempted": len(current),
            "recovered": round_ok,
            "remaining": len(remaining),
        })
        write_json(run_dir / "rounds.json", {"rounds": round_summaries})
        write_progress(
            run_dir,
            {
                "state": "round_finished",
                "round": round_name,
                "round_number": round_number,
                "index": len(current),
                "total": len(current),
                "round_ok": round_ok,
                "round_fail": len(remaining),
                "remaining": len(remaining),
                "current_url": None,
            },
        )
        if remaining:
            sleep_between(args.gap_seconds)

    write_lines(run_dir / "failures_final.txt", remaining)
    summary = {
        **manifest,
        "finished_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "rounds": round_summaries,
        "recovered": len(set(recovered_total)),
        "final_failures": len(remaining),
        "records": str(records_path),
        "failures_final": str(run_dir / "failures_final.txt"),
    }
    write_json(run_dir / "summary.json", summary)
    write_progress(
        run_dir,
        {
            "state": "finished",
            "round": round_summaries[-1]["round"] if round_summaries else None,
            "round_number": len(round_summaries),
            "index": 0,
            "total": len(all_urls),
            "recovered": len(set(recovered_total)),
            "final_failures": len(remaining),
            "remaining": len(remaining),
            "current_url": None,
            "summary": str(run_dir / "summary.json"),
            "failures_final": str(run_dir / "failures_final.txt"),
        },
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return 0 if not remaining else 1


if __name__ == "__main__":
    raise SystemExit(main())
