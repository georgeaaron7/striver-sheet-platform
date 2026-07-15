#!/usr/bin/env python3
"""Export the structured problem list from TakeUForward's Striver A2Z sheet.

The page is a Next.js application. Its server-rendered HTML contains the
complete tracker dataset, so this script makes one public page request and
does not require a login, cookie, or private API endpoint.
"""

from __future__ import annotations

import argparse
import csv
import html as html_module
import json
import re
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen


DEFAULT_URL = "https://takeuforward.org/dsa/strivers-a2z-sheet-learn-dsa-a-to-z"
BASE_URL = "https://takeuforward.org"
CSV_COLUMNS = [
    "category_id",
    "category_name",
    "subcategory_id",
    "subcategory_name",
    "problem_id",
    "problem_name",
    "difficulty",
    "article_url",
    "youtube_url",
    "leetcode_url",
    "practice_url",
    "plus_url",
    "editorial_url",
    "source_url",
    "scraped_at_utc",
    "article_fetch_status",
    "article_text",
    "problem_statement",
    "examples",
    "approaches_json",
    "code_json",
    "complexity_analysis",
]


def fetch_html(url: str, timeout: int) -> str:
    """Fetch the publicly available tracker page."""
    request = Request(
        url,
        headers={
            "Accept": "text/html,application/xhtml+xml",
            "User-Agent": "a2z-sheet-csv-exporter/1.0 (+personal data export)",
        },
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read().decode(charset, errors="replace")
    except HTTPError as error:
        raise RuntimeError(f"The site returned HTTP {error.code}.") from error
    except URLError as error:
        raise RuntimeError(f"Could not reach the site: {error.reason}") from error


def decode_next_flight_chunks(page_html: str) -> str:
    """Join Next.js Flight payload chunks embedded in script elements."""
    chunks: list[str] = []
    pattern = re.compile(r"<script>(self\.__next_f\.push\(\[1,.*?\]\))</script>", re.DOTALL)
    for match in pattern.finditer(page_html):
        call = match.group(1)
        encoded_argument = call[call.index("(") + 1 : -1]
        try:
            value = json.loads(encoded_argument)
        except json.JSONDecodeError:
            continue
        if isinstance(value, list) and len(value) == 2 and isinstance(value[1], str):
            chunks.append(value[1])
    if not chunks:
        raise ValueError("No Next.js data payload was found in the page.")
    return "".join(chunks)


def extract_json_array(text: str, property_name: str) -> list[dict[str, Any]]:
    """Extract a JSON array value while respecting brackets inside JSON strings."""
    marker = f'"{property_name}":'
    marker_position = text.find(marker)
    if marker_position < 0:
        raise ValueError(f'Could not find the "{property_name}" dataset in the page.')

    start = text.find("[", marker_position + len(marker))
    if start < 0:
        raise ValueError(f'The "{property_name}" dataset is not an array.')

    depth = 0
    in_string = False
    escaped = False
    for end in range(start, len(text)):
        character = text[end]
        if in_string:
            if escaped:
                escaped = False
            elif character == "\\":
                escaped = True
            elif character == '"':
                in_string = False
            continue
        if character == '"':
            in_string = True
        elif character == "[":
            depth += 1
        elif character == "]":
            depth -= 1
            if depth == 0:
                return json.loads(text[start : end + 1])
    raise ValueError(f'The "{property_name}" dataset is incomplete.')


def clean_url(value: Any) -> str:
    """Convert absent values to blanks and make site-relative links absolute."""
    if not value or value == "$undefined":
        return ""
    value = html_module.unescape(str(value)).strip()
    return urljoin(BASE_URL, value)


def build_rows(sections: list[dict[str, Any]], source_url: str, scraped_at: str) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for category in sections:
        for subcategory in category.get("subcategories", []):
            for problem in subcategory.get("problems", []):
                rows.append(
                    {
                        "category_id": str(category.get("category_id", "")),
                        "category_name": str(category.get("category_name", "")).strip(),
                        "subcategory_id": str(subcategory.get("subcategory_id", "")),
                        "subcategory_name": str(subcategory.get("subcategory_name", "")).strip(),
                        "problem_id": str(problem.get("problem_id", "")),
                        "problem_name": str(problem.get("problem_name", "")).strip(),
                        "difficulty": str(problem.get("difficulty", "")).strip(),
                        "article_url": clean_url(problem.get("article")),
                        "youtube_url": clean_url(problem.get("youtube")),
                        "leetcode_url": clean_url(problem.get("leetcode")),
                        "practice_url": clean_url(problem.get("link")),
                        "plus_url": clean_url(problem.get("plus")),
                        "editorial_url": clean_url(problem.get("editorial")),
                        "source_url": source_url,
                        "scraped_at_utc": scraped_at,
                    }
                )
    if not rows:
        raise ValueError("The tracker dataset contains no problems.")
    return rows


def write_csv(rows: list[dict[str, str]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8-sig", newline="") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=CSV_COLUMNS, extrasaction="raise")
        writer.writeheader()
        writer.writerows(rows)


def html_to_text(fragment: str) -> str:
    """Turn an article HTML fragment into readable single-line text."""
    fragment = re.sub(r"<(?:script|style)\b.*?</(?:script|style)>", " ", fragment, flags=re.IGNORECASE | re.DOTALL)
    fragment = re.sub(r"<br\s*/?>", "\n", fragment, flags=re.IGNORECASE)
    fragment = re.sub(r"</(?:p|div|li|pre|h[1-6]|details|summary)\s*>", "\n", fragment, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", fragment)
    return re.sub(r"\s+", " ", html_module.unescape(text)).strip()


def details_blocks(article_html: str) -> list[tuple[str, str]]:
    """Return summary/body pairs for the non-nested <details> article blocks."""
    blocks: list[tuple[str, str]] = []
    for match in re.finditer(r"<details\b.*?</details>", article_html, re.IGNORECASE | re.DOTALL):
        block = match.group(0)
        summary = re.search(r"<summary\b.*?</summary>", block, re.IGNORECASE | re.DOTALL)
        title = html_to_text(summary.group(0)) if summary else ""
        body = block[: summary.start()] + block[summary.end() :] if summary else block
        blocks.append((title, body))
    return blocks


def article_html_from_page(page_html: str) -> str:
    """Extract the length-prefixed article HTML embedded in a Next.js Flight stream."""
    payload = decode_next_flight_chunks(page_html)
    statement = payload.find("<p><strong>Problem Statement:")
    if statement < 0:
        raise ValueError("This page does not expose a TakeUForward article body.")
    prefix = payload[max(0, statement - 64) : statement]
    length_match = re.search(r"T([0-9a-fA-F]+),$", prefix)
    if not length_match:
        raise ValueError("Could not read the article body length.")
    length = int(length_match.group(1), 16)
    article_html = payload[statement : statement + length]
    if len(article_html) != length:
        raise ValueError("The article body is incomplete.")
    return article_html


def extract_code(block_html: str) -> list[dict[str, str]]:
    code: list[dict[str, str]] = []
    pattern = re.compile(r"<code\b(?P<attrs>[^>]*)>(?P<source>.*?)</code>", re.IGNORECASE | re.DOTALL)
    for match in pattern.finditer(block_html):
        language_match = re.search(r'(?:lang|data-lang)=["\']([^"\']+)["\']', match.group("attrs"), re.IGNORECASE)
        language = language_match.group(1) if language_match else "unknown"
        source = html_module.unescape(match.group("source")).strip()
        if source:
            code.append({"language": language, "source": source})
    return code


def extract_article_details(article_html: str) -> dict[str, str]:
    """Extract the requested problem, approach, code, and complexity data."""
    example_start = article_html.find('<div id="article_examples">')
    statement_html = article_html[:example_start] if example_start >= 0 else article_html
    details = details_blocks(article_html)

    examples = ""
    approaches: list[dict[str, Any]] = []
    all_code: list[dict[str, str]] = []
    complexity: list[dict[str, str]] = []
    current_approach: dict[str, Any] | None = None

    for title, body in details:
        normalized_title = title.lower()
        if normalized_title == "examples":
            examples = html_to_text(body)
        elif normalized_title in {"code", "complexity analysis"}:
            if normalized_title == "code":
                snippets = extract_code(body)
                all_code.extend(snippets)
                if current_approach is not None:
                    current_approach["code"] = snippets
            else:
                analysis = html_to_text(body)
                item = {"approach": current_approach["title"] if current_approach else "", "analysis": analysis}
                complexity.append(item)
                if current_approach is not None:
                    current_approach["complexity_analysis"] = analysis
        elif title and normalized_title != "video explanation":
            current_approach = {"title": title, "description": html_to_text(body), "code": [], "complexity_analysis": ""}
            approaches.append(current_approach)

    return {
        "article_fetch_status": "ok",
        "article_text": html_to_text(article_html),
        "problem_statement": html_to_text(statement_html),
        "examples": examples,
        "approaches_json": json.dumps(approaches, ensure_ascii=False, separators=(",", ":")),
        "code_json": json.dumps(all_code, ensure_ascii=False, separators=(",", ":")),
        "complexity_analysis": json.dumps(complexity, ensure_ascii=False, separators=(",", ":")),
    }


def load_cache(cache_path: Path) -> dict[str, dict[str, str]]:
    if not cache_path.exists():
        return {}
    try:
        with cache_path.open(encoding="utf-8") as cache_file:
            cache = json.load(cache_file)
    except (OSError, json.JSONDecodeError):
        return {}
    return cache if isinstance(cache, dict) else {}


def save_cache(cache: dict[str, dict[str, str]], cache_path: Path) -> None:
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = cache_path.with_suffix(cache_path.suffix + ".tmp")
    with temporary_path.open("w", encoding="utf-8") as cache_file:
        json.dump(cache, cache_file, ensure_ascii=False, separators=(",", ":"))
    temporary_path.replace(cache_path)


def enrich_with_article_details(
    rows: list[dict[str, str]], cache_path: Path, timeout: int, delay: float, max_new_articles: int
) -> None:
    """Fetch linked articles sequentially, caching each completed result for resume safety."""
    cache = load_cache(cache_path)
    article_rows = [row for row in rows if row["article_url"]]
    newly_fetched = 0
    for index, row in enumerate(article_rows, start=1):
        article_url = row["article_url"]
        if article_url not in cache:
            if max_new_articles and newly_fetched >= max_new_articles:
                break
            try:
                details = extract_article_details(fetch_html(article_url, timeout))
            except (RuntimeError, ValueError) as error:
                details = {column: "" for column in CSV_COLUMNS if column in {
                    "article_text", "problem_statement", "examples", "approaches_json", "code_json", "complexity_analysis"
                }}
                details["article_fetch_status"] = f"error: {error}"
            cache[article_url] = details
            save_cache(cache, cache_path)
            newly_fetched += 1
            if delay > 0 and index < len(article_rows):
                time.sleep(delay)
        row.update(cache[article_url])
        print(f"Article {index}/{len(article_rows)}: {row['problem_name']}", file=sys.stderr)

    for row in rows:
        if row["article_url"] in cache:
            row.update(cache[row["article_url"]])
        elif row["article_url"]:
            row.update({column: "" for column in CSV_COLUMNS if column in {
                "article_text", "problem_statement", "examples", "approaches_json", "code_json", "complexity_analysis"
            }})
            row["article_fetch_status"] = "not fetched yet"
        elif not row["article_url"]:
            row.update({column: "" for column in CSV_COLUMNS if column in {
                "article_text", "problem_statement", "examples", "approaches_json", "code_json", "complexity_analysis"
            }})
            row["article_fetch_status"] = "no article URL"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export TakeUForward's Striver A2Z sheet to CSV.")
    parser.add_argument("--url", default=DEFAULT_URL, help="Tracker page URL to scrape.")
    parser.add_argument("--output", type=Path, default=Path("output/strivers_a2z_sheet.csv"), help="CSV destination.")
    parser.add_argument("--timeout", type=int, default=30, help="HTTP request timeout in seconds.")
    parser.add_argument("--include-details", action="store_true", help="Fetch public linked articles and export their text, approaches, code, and complexity.")
    parser.add_argument("--cache", type=Path, default=Path("output/article_details_cache.json"), help="Resume cache for --include-details.")
    parser.add_argument("--delay", type=float, default=0.35, help="Delay in seconds between article requests.")
    parser.add_argument("--max-new-articles", type=int, default=0, help="Fetch at most this many uncached articles (0 fetches all).")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        page_html = fetch_html(args.url, args.timeout)
        payload = decode_next_flight_chunks(page_html)
        sections = extract_json_array(payload, "sections")
        scraped_at = datetime.now(UTC).replace(microsecond=0).isoformat()
        rows = build_rows(sections, args.url, scraped_at)
        if args.include_details:
            enrich_with_article_details(rows, args.cache, args.timeout, args.delay, args.max_new_articles)
        else:
            for row in rows:
                row.update({column: "" for column in CSV_COLUMNS if column in {
                    "article_fetch_status", "article_text", "problem_statement", "examples", "approaches_json", "code_json", "complexity_analysis"
                }})
        write_csv(rows, args.output)
    except (RuntimeError, ValueError, OSError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    print(f"Wrote {len(rows)} problems to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
