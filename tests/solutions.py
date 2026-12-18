"""Run from the repository root with Python 3, clang++ and javac."""
import json
import re
import subprocess
import tempfile
from pathlib import Path

problems = json.loads(Path("data/problems.json").read_text())
assert len({p["id"] for p in problems}) == len(problems) == 420
units = []
java = []
for i, p in enumerate(problems):
    assert all(p[k] for k in ("statement", "examples", "constraints", "approaches")), p["name"]
    seen = set()
    for j, a in enumerate(p["approaches"]):
        assert a["description"]
        code = a["code"]
        if not code:
            continue
        assert code not in seen, p["name"]
        seen.add(code)
        if a.get("language") == "Java":
            java.append(code)
            continue
        code = re.sub(r"#include[^\n]*", "", code)
        unit = [f'namespace P{i}_{j} {{', f'#line 1 "P{i}_{j}"']
        # Stand-ins for judge-provided nodes. Skip definitions in comments.
        source = re.sub(r"/\*.*?\*/|//[^\n]*", "", code, flags=re.S)
        for name in ("Node", "ListNode", "TreeNode"):
            if re.search(rf"\b(?:class|struct) {name}\b", source):
                continue
            unit.append(f"""struct {name} {{
                int val,data,key;
                {name} *next=nullptr,*prev=nullptr,*left=nullptr,*right=nullptr,
                    *child=nullptr,*random=nullptr,*bottom=nullptr;
                {name}(int x=0, {name}* a=nullptr, {name}* b=nullptr):
                    val(x),data(x),key(x),next(b),prev(a) {{}}
            }};""")
        # Demo entry points are not part of the judge function.
        unit.append(re.sub(r"\bint main\(\).*", "", code, flags=re.S))
        unit.extend(["}", "#undef P"])
        units.append("\n".join(unit))
    assert seen, p["name"]

headers = """iostream vector algorithm cstdint unordered_map unordered_set map queue stack
numeric limits climits cmath list set string sstream cstring utility functional array cassert
bitset tuple deque cstdlib iomanip""".split()
with tempfile.TemporaryDirectory() as directory:
    folder = Path(directory)
    for i, code in enumerate(java):
        (folder / f"Demo{i}.java").write_text(code)
    subprocess.run(["javac", *folder.glob("*.java")], check=True)
    cpp = folder / "check.cpp"
    cpp.write_text("".join(f"#include <{header}>\n" for header in headers)
                   + "using namespace std;\n" + "\n".join(units)
                   + Path("tests/examples.cpp").read_text())
    subprocess.run(["clang++", "-std=c++17", "-pedantic-errors", cpp, "-o", folder / "check"], check=True)
    subprocess.run([folder / "check"], check=True)
print(f"Passed {len(units)} C++ and {len(java)} Java compilation checks and selected examples.")
