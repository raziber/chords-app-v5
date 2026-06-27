#!/usr/bin/env python3
"""Fetch Ultimate Guitar explore pages and save their tab URL lists.

This intentionally uses the same curl + .js-store path as
tools/ug_batch_fetch_server.py. The rendered _9w4TK table is built from that
store data, so we can read tab_url values without browser automation.

Usage:
    python scripts/fetch-ug-explore-links.py 7
    python scripts/fetch-ug-explore-links.py 7-20 --skip-existing
    python scripts/fetch-ug-explore-links.py --start 7 --end 20
    python scripts/fetch-ug-explore-links.py 31 --until-empty --skip-existing
"""

from __future__ import annotations

import argparse
import importlib.util
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from types import ModuleType
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "docs" / "fetches" / "lists"
UG_BATCH_SERVER_PATH = ROOT / "tools" / "ug_batch_fetch_server.py"
EXPLORE_URL_TEMPLATE = "https://www.ultimate-guitar.com/explore?page={page}"
TAB_URL_PREFIX = "https://tabs.ultimate-guitar.com/tab/"
DEFAULT_DELAY_SECONDS = 3.0
DEFAULT_TIMEOUT_SECONDS = 60


class ExploreFetchError(Exception):
    """Expected fetch/parse failure surfaced to the caller."""


class StopFetching(Exception):
    """A normal open-ended crawl stop condition."""

    def __init__(self, page: int, reason: str) -> None:
        super().__init__(reason)
        self.page = page
        self.reason = reason


@dataclass(frozen=True)
class PageLinks:
    urls: list[str]
    total_pages: int | None


def load_ug_batch_server() -> ModuleType:
    if not UG_BATCH_SERVER_PATH.exists():
        raise ExploreFetchError(f"Missing helper script: {UG_BATCH_SERVER_PATH}")

    spec = importlib.util.spec_from_file_location("ug_batch_fetch_server", UG_BATCH_SERVER_PATH)
    if spec is None or spec.loader is None:
        raise ExploreFetchError(f"Could not load {UG_BATCH_SERVER_PATH}")

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def extract_tab_urls_from_store(store: dict[str, Any]) -> list[str]:
    tabs = (
        store.get("store", {})
        .get("page", {})
        .get("data", {})
        .get("data", {})
        .get("tabs")
    )
    if not isinstance(tabs, list):
        raise ExploreFetchError("UG .js-store payload did not contain store.page.data.data.tabs")

    urls: list[str] = []
    seen: set[str] = set()
    for tab in tabs:
        if not isinstance(tab, dict):
            continue
        url = tab.get("tab_url") or tab.get("url")
        if not isinstance(url, str) or not url.startswith(TAB_URL_PREFIX):
            continue
        if url not in seen:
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


def helper_error_to_fetch_error(error: Exception) -> ExploreFetchError:
    return ExploreFetchError(str(error))


def fetch_page_links(page: int, helper: ModuleType, timeout_seconds: int) -> PageLinks:
    url = EXPLORE_URL_TEMPLATE.format(page=page)
    try:
        curl_result = helper.run_curl(url, timeout_seconds)
    except Exception as error:
        if error.__class__.__name__ == "UgFetchError":
            raise helper_error_to_fetch_error(error) from error
        raise

    status_code = int(curl_result.get("status_code") or 0)
    if status_code in {404, 410}:
        raise StopFetching(page, f"HTTP {status_code}")
    if status_code >= 400:
        raise ExploreFetchError(f"UG returned HTTP {status_code} for {url}")

    try:
        store = helper.parse_js_store(curl_result["html"])
    except Exception as error:
        if error.__class__.__name__ == "UgFetchError":
            raise helper_error_to_fetch_error(error) from error
        raise

    urls = extract_tab_urls_from_store(store)
    if not urls:
        raise StopFetching(page, "no tab URLs")
    return PageLinks(urls=urls, total_pages=total_pages_from_store(store))


def parse_page_token(token: str) -> list[int]:
    if "-" in token and not token.startswith("-"):
        start_text, end_text = token.split("-", 1)
        start = int(start_text)
        end = int(end_text)
        if end < start:
            raise ValueError(f"Page range must count upward: {token}")
        return list(range(start, end + 1))
    return [int(token)]


def collect_pages(args: argparse.Namespace) -> list[int]:
    pages: list[int] = []
    for token in args.pages:
        pages.extend(parse_page_token(token))

    if args.start is not None or args.end is not None:
        if args.start is None or args.end is None:
            raise ValueError("Use both --start and --end, or pass page numbers positionally.")
        if args.end < args.start:
            raise ValueError("--end must be greater than or equal to --start.")
        pages.extend(range(args.start, args.end + 1))

    unique_pages: list[int] = []
    seen: set[int] = set()
    for page in pages:
        if page < 1:
            raise ValueError(f"Page numbers must be positive: {page}")
        if page not in seen:
            seen.add(page)
            unique_pages.append(page)

    if not unique_pages:
        raise ValueError("Pass at least one page number, range, or --start/--end.")
    return unique_pages


def collect_until_empty_start(args: argparse.Namespace) -> int:
    if args.end is not None:
        raise ValueError("Do not use --end with --until-empty.")
    if args.start is not None:
        start = args.start
    else:
        if len(args.pages) != 1:
            raise ValueError("Use a single start page or --start with --until-empty.")
        parsed_pages = parse_page_token(args.pages[0])
        if len(parsed_pages) != 1:
            raise ValueError("Use a single start page, not a range, with --until-empty.")
        start = parsed_pages[0]
    if start < 1:
        raise ValueError(f"Page numbers must be positive: {start}")
    return start


def output_path_for_page(output_dir: Path, page: int) -> Path:
    return output_dir / f"top_songs_page_{page}.txt"


def display_path(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def write_links(path: Path, urls: list[str]) -> None:
    path.write_text("\n".join(urls) + "\n", encoding="utf-8")


def wait_before_fetch(fetched_count: int, delay_seconds: float) -> None:
    if fetched_count > 0 and delay_seconds > 0:
        print(f"Waiting {delay_seconds:g} seconds before the next fetch...")
        time.sleep(delay_seconds)


def fetch_and_write_page(
    page: int,
    helper: ModuleType,
    output_dir: Path,
    timeout_seconds: int,
    delay_seconds: float,
    fetched_count: int,
    overwrite: bool,
    skip_existing: bool,
) -> tuple[PageLinks | None, int]:
    output_path = output_path_for_page(output_dir, page)
    if output_path.exists() and skip_existing and not overwrite:
        print(f"Skipping page {page}: {display_path(output_path)} already exists.")
        return None, fetched_count
    if output_path.exists() and not overwrite:
        raise ExploreFetchError(f"{display_path(output_path)} already exists. Use --overwrite or --skip-existing.")

    wait_before_fetch(fetched_count, delay_seconds)
    print(f"Fetching page {page}...")
    page_links = fetch_page_links(page, helper, timeout_seconds)
    write_links(output_path, page_links.urls)
    fetched_count += 1
    print(f"Wrote {len(page_links.urls)} links to {display_path(output_path)}")
    if page_links.total_pages is not None:
        print(f"UG pagination: page {page} of {page_links.total_pages}")
    return page_links, fetched_count


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch UG explore pages and save unique tab URL lists.")
    parser.add_argument("pages", nargs="*", help="Page numbers or inclusive ranges, for example 7 or 7-20.")
    parser.add_argument("--start", type=int, help="First page in an inclusive page range.")
    parser.add_argument("--end", type=int, help="Last page in an inclusive page range.")
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DIR, help="Directory for top_songs_page_N.txt files.")
    parser.add_argument("--delay-seconds", type=float, default=DEFAULT_DELAY_SECONDS, help="Delay between page fetches.")
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT_SECONDS, help="Fetch timeout per page.")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing list files.")
    parser.add_argument("--skip-existing", action="store_true", help="Skip pages whose output file already exists.")
    parser.add_argument("--until-empty", action="store_true", help="Fetch consecutive pages until no links or a missing page.")
    parser.add_argument("--max-pages", type=int, help="Safety cap for --until-empty; counts attempted page numbers.")
    args = parser.parse_args()

    try:
        start_page = collect_until_empty_start(args) if args.until_empty else None
        pages = [] if args.until_empty else collect_pages(args)
        if args.delay_seconds < 0:
            raise ValueError("--delay-seconds cannot be negative.")
        if args.timeout < 1:
            raise ValueError("--timeout must be at least 1 second.")
        if args.max_pages is not None and args.max_pages < 1:
            raise ValueError("--max-pages must be at least 1.")

        helper = load_ug_batch_server()
        args.output_dir.mkdir(parents=True, exist_ok=True)

        fetched_count = 0
        if args.until_empty:
            assert start_page is not None
            attempted_pages = 0
            page = start_page
            while True:
                if args.max_pages is not None and attempted_pages >= args.max_pages:
                    print(f"Stopping after {attempted_pages} attempted pages because --max-pages was reached.")
                    break
                attempted_pages += 1

                try:
                    page_links, fetched_count = fetch_and_write_page(
                        page=page,
                        helper=helper,
                        output_dir=args.output_dir,
                        timeout_seconds=args.timeout,
                        delay_seconds=args.delay_seconds,
                        fetched_count=fetched_count,
                        overwrite=args.overwrite,
                        skip_existing=args.skip_existing,
                    )
                except StopFetching as stop:
                    print(f"Stopping at page {stop.page}: {stop.reason}.")
                    break

                if page_links is not None and page_links.total_pages is not None and page >= page_links.total_pages:
                    print(f"Stopping after page {page}: UG pagination reports {page_links.total_pages} pages.")
                    break
                page += 1
        else:
            for page in pages:
                _, fetched_count = fetch_and_write_page(
                    page=page,
                    helper=helper,
                    output_dir=args.output_dir,
                    timeout_seconds=args.timeout,
                    delay_seconds=args.delay_seconds,
                    fetched_count=fetched_count,
                    overwrite=args.overwrite,
                    skip_existing=args.skip_existing,
                )
    except StopFetching as stop:
        print(f"Stopping at page {stop.page}: {stop.reason}.")
        return 0
    except (ExploreFetchError, OSError, ValueError, AttributeError) as error:
        print(error, file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
