"""Keep a repeated source snippet only with its reviewed approach."""
import hashlib
import json
import re
from pathlib import Path

# Key by raw snippet so reordering the sheet or changing code cannot silently
# transfer a decision. The problem title is for human review only.
OWNERS = json.loads(Path(__file__).with_name("code_owners.json").read_text())


def normalize_codes(problems):
    for problem in problems:
        groups = {}
        for approach in problem["approaches"]:
            if approach["code"]:
                groups.setdefault(approach["code"], []).append(approach)
        for raw, matches in groups.items():
            code = re.sub(r"(?<=\};)\s*[0-9a-fA-F]+:T[0-9a-fA-F]+\s*$", "", raw)
            # Two exported classes stop before their implementation ends.
            if problem["name"] in {"Flattening of LL", "Expression Add Operators"} and not code.endswith("};"):
                code = ""
            if len(matches) > 1 and code:
                key = hashlib.sha256(raw.encode()).hexdigest()[:16]
                owner = OWNERS.get(key, [None, None])[1]
                if sum(a["name"] == owner for a in matches) != 1:
                    raise ValueError(f"Review repeated C++ {key} for {problem['name']}")
                for approach in matches:
                    approach["code"] = code if approach["name"] == owner else ""
            else:
                for approach in matches:
                    approach["code"] = code
        for approach in problem["approaches"]:
            key = (problem["name"], approach["name"])
            if not approach["code"] and key in SUPPLEMENTS:
                approach["code"] = "class Solution {\npublic:\n" + SUPPLEMENTS[key] + "\n};"
            if key in TIMES:
                approach["time"] = TIMES[key]


TIMES = {
    ("Two Sum", "Optimal"): "O(N log N)",
    ("3 Sum", "Optimal"): "O(N²)",
    ("Merge two sorted arrays without extra space", "Optimal-II"): "O((N + M) log(N + M))",
}

SUPPLEMENTS = {
    ("Largest Element", "Brute"): """    int largestElement(vector<int>& nums) {
        sort(nums.begin(), nums.end());
        return nums.back();
    }""",
    ("Second Largest Element", "Brute"): """    int secondLargestElement(vector<int>& nums) {
        sort(nums.begin(), nums.end());
        for (int i = int(nums.size()) - 2; i >= 0; --i) {
            if (nums[i] != nums.back()) return nums[i];
        }
        return -1;
    }""",
    ("Second Largest Element", "Better"): """    int secondLargestElement(vector<int>& nums) {
        if (nums.size() < 2) return -1;
        int largest = *max_element(nums.begin(), nums.end());
        int second = -1;
        bool found = false;
        for (int x : nums) {
            if (x < largest && (!found || x > second)) {
                second = x;
                found = true;
            }
        }
        return second;
    }""",
    ("Two Sum", "Brute"): """    vector<int> twoSum(vector<int>& nums, int target) {
        for (int i = 0; i < nums.size(); ++i) {
            for (int j = i + 1; j < nums.size(); ++j) {
                if (0LL + nums[i] + nums[j] == target) return {i, j};
            }
        }
        return {-1, -1};
    }""",
    ("Two Sum", "Better"): """    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<long long, int> seen;
        for (int i = 0; i < nums.size(); ++i) {
            auto match = seen.find(0LL + target - nums[i]);
            if (match != seen.end()) return {match->second, i};
            seen[nums[i]] = i;
        }
        return {-1, -1};
    }""",
}
