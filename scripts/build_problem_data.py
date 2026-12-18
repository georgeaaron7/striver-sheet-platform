#!/usr/bin/env python3
"""Create browser-friendly problem data from the detailed A2Z CSV export."""
import csv, json, re, sys
from pathlib import Path
from approach_codes import normalize_codes
from lessons import fill_lessons
from repairs import repair_solutions

source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("output/a2z_sheet.csv")
target = Path("data/problems.json")
if not source.exists():
    raise SystemExit(f"Source CSV not found: {source}")

def clean(value): return (value or "").strip()
def url(value):
    value = clean(value)
    return f"https://takeuforward.org{value}" if value.startswith("/") else value

def repair_encoding(value):
    """Repair UTF-8 bytes that were decoded as Latin-1 by the source scraper."""
    value = value or ""
    mojibake = re.compile(r"(?:[ÂÃ][\x80-\xff]|â[\x80-\xff]{2}|ð[\x80-\xff]{3})")
    def decode(match):
        try:
            return match.group(0).encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            return match.group(0)
    return mojibake.sub(decode, value).replace("\u00a0", " ")

def repair_prose(value):
    """Undo line breaks introduced by article-page extraction without touching code."""
    value = clean(repair_encoding(value)).replace("\r\n", "\n")
    # Statements in the source often place every inline element on its own line.
    # Paragraph breaks remain useful; ordinary newlines become spaces.
    value = re.sub(r"(?<!\n)\n(?!\n)", " ", value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{2,}", "\n\n", value)
    # Restore common mathematical fragments split by extraction, e.g. i + \n th.
    value = re.sub(r"\b([a-zA-Z])\s+th\b", r"\1th", value)
    value = re.sub(r"\s+([,.;:!?])", r"\1", value)
    return value.strip()

def repair_examples(value):
    """Keep examples compact while putting their labels on predictable lines."""
    value = repair_prose(value)
    value = re.sub(r"\s*(Example\s*\d*|Input|Output|Explanation)\s*:\s*", r"\n\1: ", value, flags=re.I)
    return re.sub(r"\n{3,}", "\n\n", value).strip()

def repair_complexity(value):
    value = repair_prose(value)
    value = re.sub(r"<sup>(.*?)</sup>", r"^(\1)", value, flags=re.I)
    value = re.sub(r"<sub>(.*?)</sub>", r"_(\1)", value, flags=re.I)
    value = re.sub(r"<[^>]+>", "", value)
    value = re.sub(r"\^\(([0-9])\)", r"^\1", value)
    return value.strip(" ,.;")

def repair_explanation(value):
    """Keep the explanation, not code/comments accidentally copied into prose."""
    raw = clean(repair_encoding(value)).replace("\r\n", "\n")
    if not raw:
        return ""

    # Code exists in its own CSV field. These extraction markers introduce repeated
    # C++/Python/Java comments and should never appear in the explanation.
    cut_markers = (
        r"\n\s*Dry Run\b", r"\n\s*Solution\s*:\s*", r"\n\s*Code\s*:\s*",
        r"\n\s*//", r"\n\s*/\*", r"\n\s*#\s+", r"\n\s*(?:vector|ArrayList|List<)\s*<?",
        r"\b(?:Solution|Code)\s+Cpp\b",
        r"\n\s*Time and Space Complexity\b", r"\n\s*Complexity Analysis\b",
        r"\n\s*Time Complexity\s*:",
    )
    positions = [match.start() for marker in cut_markers if (match := re.search(marker, raw, flags=re.I))]
    if positions:
        raw = raw[:min(positions)]

    value = repair_prose(raw)
    value = re.sub(r"\s*\b(?:1d:T\d+|\d+[a-z]:T\d+)\b\s*$", "", value, flags=re.I)

    # Convert the most common article labels into actual visual sections.
    value = re.sub(r"^(Intuition|Approach|Algorithm|Steps)\s*:?\s*", r"\1\n", value, flags=re.I)
    value = re.sub(r"\s+(Approach|Algorithm|Steps)\s*:?\s+(?=[A-Z])", r"\n\n\1\n", value)
    return value.strip()

def repair_code(value):
    value = clean(repair_encoding(value))
    return re.sub(r"(?:\s*1d:T[a-z0-9]+)+\s*$", "", value, flags=re.I).strip()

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
seen_problem_ids = set()
for row in rows:
    # Supports both the original scraper export and the richer CSV supplied with this project.
    section = core_section(row.get("section")) or core_section(row.get("category_name"))
    if section == "Fundamentals":
        continue
    base_id = clean(row.get("problem_id")) or re.sub(r"[^a-z0-9]+", "-", clean(row.get("problem_name")).lower()).strip("-")
    problem_id = base_id
    if problem_id in seen_problem_ids:
        suffix = re.sub(r"[^a-z0-9]+", "-", clean(row.get("problem_name")).lower()).strip("-")
        problem_id = f"{base_id}-{suffix}"
        duplicate_number = 2
        while problem_id in seen_problem_ids:
            problem_id = f"{base_id}-{suffix}-{duplicate_number}"
            duplicate_number += 1
    seen_problem_ids.add(problem_id)
    statement = repair_prose(row.get("problem_statement")) or repair_prose(row.get("article_text"))
    hints = repair_explanation(row.get("hints"))
    if not hints:
        hints = repair_explanation(row.get("approach_1_description"))
    approaches = []
    for index in range(1, 5):
        name = clean(row.get(f"approach_{index}_name"))
        description = repair_explanation(row.get(f"approach_{index}_description"))
        time = repair_complexity(row.get(f"approach_{index}_time_complexity"))
        space = repair_complexity(row.get(f"approach_{index}_space_complexity"))
        code = repair_code(row.get(f"approach_{index}_code_cpp"))
        if name or description or code or time or space:
            approaches.append({"name": name or f"Approach {index}", "description": description, "time": time, "space": space, "code": code})
    problems.append({
        "id": problem_id,
        "name": clean(row.get("problem_name")),
        "section": section,
        "subcategory": clean(row.get("subcategory")) or clean(row.get("subcategory_name")),
        "difficulty": clean(row.get("difficulty")) or "Easy",
        "statement": statement,
        "hint": hints,
        "examples": repair_examples(row.get("examples")),
        "constraints": repair_constraints(row.get("constraints")),
        "topics": [tag.strip() for tag in clean(row.get("topic_tags")).split(",") if tag.strip()],
        "approaches": approaches,
        "article": url(row.get("article_link")) or url(row.get("article_url")),
        "youtube": url(row.get("youtube_link")) or url(row.get("youtube_url")),
        "leetcode": url(row.get("leetcode_link")) or url(row.get("leetcode_url")),
        "practice": url(row.get("practice_url")) or url(row.get("plus_link")) or url(row.get("plus_url")),
    })

normalize_codes(problems)
fill_lessons(problems)
repair_solutions(problems)
target.parent.mkdir(exist_ok=True)
target.write_text(json.dumps(problems, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Wrote {len(problems)} problems to {target}")
