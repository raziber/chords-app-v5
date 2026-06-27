#!/usr/bin/env python3
"""Extract Ultimate Guitar tab URLs from HTML.

Usage:
    python scripts/extract-song-urls.py page.html
    Get-Clipboard | python scripts/extract-song-urls.py
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin


TAB_URL_PREFIX = "https://tabs.ultimate-guitar.com/tab/"


class AnchorHrefParser(HTMLParser):
    def __init__(self, base_url: str | None) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.hrefs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "a":
            return
        for key, value in attrs:
            if key.lower() == "href" and value:
                href = value.strip()
                self.hrefs.append(urljoin(self.base_url, href) if self.base_url else href)
                return

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)


def unique_in_order(values: list[str]) -> list[str]:
    seen: set[str] = set()
    unique_values: list[str] = []
    for value in values:
        if value not in seen:
            seen.add(value)
            unique_values.append(value)
    return unique_values


def extract_song_urls(html: str, base_url: str | None = None) -> str:
    parser = AnchorHrefParser(base_url=base_url)
    parser.feed(html)
    urls = [href for href in parser.hrefs if href.startswith(TAB_URL_PREFIX)]
    return "\n".join(unique_in_order(urls))


def copy_to_clipboard(text: str) -> bool:
    command = (
        shutil.which("clip.exe")
        or shutil.which("pbcopy")
        or shutil.which("xclip")
        or shutil.which("xsel")
    )
    if command is None:
        return False

    args = [command]
    if Path(command).name == "xclip":
        args.extend(["-selection", "clipboard"])
    elif Path(command).name == "xsel":
        args.append("--clipboard")

    try:
        subprocess.run(args, input=text, text=True, check=True)
    except (OSError, subprocess.CalledProcessError):
        return False
    return True


def read_html(path: Path | None) -> str:
    if path is None:
        if sys.stdin.isatty():
            raise ValueError("Provide an HTML file or pipe HTML into stdin.")
        return sys.stdin.read()
    return path.read_text(encoding="utf-8", errors="replace")


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract unique Ultimate Guitar tab URLs from HTML.")
    parser.add_argument("html_file", nargs="?", type=Path, help="HTML file to parse. Reads stdin when omitted.")
    parser.add_argument("--base-url", help="Resolve relative href values before filtering.")
    parser.add_argument("--no-copy", action="store_true", help="Do not copy the output to the clipboard.")
    args = parser.parse_args()

    try:
        output = extract_song_urls(read_html(args.html_file), base_url=args.base_url)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 2

    print(output)

    if not args.no_copy and output and not copy_to_clipboard(output):
        print("Clipboard copy skipped: no supported clipboard command was available.", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
