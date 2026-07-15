#!/usr/bin/env python3
"""Create browser-friendly problem data from the detailed A2Z CSV export."""
import csv, json, re, sys
from pathlib import Path

source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("output/a2z_sheet.csv")
target = Path("data/problems.json")
if not source.exists():
    raise SystemExit(f"Source CSV not found: {source}")

def clean(value): return (value or "").strip()
def url(value):
    value = clean(value)
    return f"https://takeuforward.org{value}" if value.startswith("/") else value

def repair_prose(value):
    """Undo line breaks introduced by article-page extraction without touching code."""
    value = clean(value).replace("\r\n", "\n")
    # Statements in the source often place every inline element on its own line.
    # Paragraph breaks remain useful; ordinary newlines become spaces.
    value = re.sub(r"(?<!\n)\n(?!\n)", " ", value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{2,}", "\n\n", value)
    # Restore common mathematical fragments split by extraction, e.g. i + \n th.
    value = re.sub(r"\b([a-zA-Z])\s+th\b", r"\1th", value)
    value = re.sub(r"\s+([,.;:!?])", r"\1", value)
    return value.strip()

def repair_constraints(value):
    value = repair_prose(value)
    # Superscripts such as 10^4 commonly arrive as a separate line from the page.
    value = re.sub(r"(10)\s+([0-9])\b", r"\1^\2", value)
    value = re.sub(r"\b2\s+31\b", "2^31", value)
    return value.replace("â", "−∞")

def core_section(value):
    """Convert curriculum labels into the short topics useful for revision."""
    value = clean(value)
    replacements = {
        "Learn the basics": "Fundamentals",
        "Learn Important Sorting Techniques": "Sorting",
        "Learn LinkedList": "Linked Lists",
        "Solve Problems on Arrays": "Arrays",
        "Sliding Window & Two Pointer": "Two Pointers & Sliding Window",
        "Stack and Queues": "Stacks & Queues",
        "Greedy Algorithms": "Greedy",
        "Graphs": "Graphs",
        "Binary Search Trees": "Binary Search Trees",
        "Binary Search": "Binary Search",
        "Binary Trees": "Binary Trees",
        "Dynamic Programming": "Dynamic Programming",
        "Bit Manipulation": "Bit Manipulation",
        "Heaps": "Heaps",
        "Recursion": "Recursion",
        "Strings": "Strings",
        "Tries": "Tries",
    }
    for prefix, topic in replacements.items():
        if value.startswith(prefix):
            return topic
    return re.sub(r"\s*\[.*?\]", "", value).replace("Learn ", "").strip()

with source.open(encoding="utf-8-sig", newline="") as handle:
    rows = list(csv.DictReader(handle))

problems = []
for row in rows:
    # Supports both the original scraper export and the richer CSV supplied with this project.
    statement = repair_prose(row.get("problem_statement")) or repair_prose(row.get("article_text"))
    hints = repair_prose(row.get("hints"))
    if not hints:
        hints = repair_prose(row.get("approach_1_description"))
    approaches = []
    for index in range(1, 5):
        name = clean(row.get(f"approach_{index}_name"))
        description = repair_prose(row.get(f"approach_{index}_description"))
        code = clean(row.get(f"approach_{index}_code_cpp"))
        if name or description or code:
            approaches.append({"name": name or f"Approach {index}", "description": description, "code": code})
    problems.append({
        "id": clean(row.get("problem_id")),
        "name": clean(row.get("problem_name")),
        "section": core_section(row.get("section")) or core_section(row.get("category_name")),
        "subcategory": clean(row.get("subcategory")) or clean(row.get("subcategory_name")),
        "difficulty": clean(row.get("difficulty")) or "Easy",
        "statement": statement,
        "hint": hints,
        "examples": clean(row.get("examples")),
        "constraints": repair_constraints(row.get("constraints")),
        "topics": [tag.strip() for tag in clean(row.get("topic_tags")).split(",") if tag.strip()],
        "approaches": approaches,
        "article": url(row.get("article_link")) or url(row.get("article_url")),
        "youtube": url(row.get("youtube_link")) or url(row.get("youtube_url")),
        "leetcode": url(row.get("leetcode_link")) or url(row.get("leetcode_url")),
        "practice": url(row.get("practice_url")) or url(row.get("plus_link")) or url(row.get("plus_url")),
    })

target.parent.mkdir(exist_ok=True)
target.write_text(json.dumps(problems, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Wrote {len(problems)} problems to {target}")
