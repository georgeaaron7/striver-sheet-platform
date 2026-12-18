"""Repairs for incomplete article exports and non-standard C++ arrays."""
import re


def portable_cpp(code):
    code = code.replace("int HashLen = 256;", "constexpr int HashLen = 256;")
    code = code.replace("hash[s[r]]", "hash[static_cast<unsigned char>(s[r])]")
    code = code.replace("int vis[n][m];", "vector<vector<int>> vis(n, vector<int>(m));")
    code = code.replace("memset(vis, 0, sizeof vis);", "")
    for name in ("vis", "color"):
        if f"int {name}[V]" in code:
            code = code.replace(f"int {name}[]", f"vector<int>& {name}")
            code = re.sub(rf"int {name}\[V\]( = \{{0\}})?;", f"vector<int> {name}(V);", code)
    for name in ("adj", "adjLs", "adjRev", "adjT", "mergedMail"):
        pattern = rf"(vector\s*<(?:int|string|pair<int,int>)>) {name}\[([nNVK])\];"
        if re.search(pattern, code):
            code = re.sub(pattern, rf"vector<\1> {name}(\2);", code)
            param = "adj" if name == "adjRev" else name
            code = re.sub(rf"(vector\s*<(?:int|pair<int,int>)>) {param}\[\]", rf"vector<\1>& {param}", code)
    return code


def repair_solutions(problems):
    for p in problems:
        for a in p["approaches"]:
            if a.get("language") == "Java":
                continue
            a["code"] = portable_cpp(a["code"])
            if p["name"] == "Longest subarray with sum K":
                if a["name"] == "Optimal (Positives + Negatives)":
                    a.update(code=PREFIX, time="O(n) expected")
                elif a["name"] == "Optimal (Only positives)":
                    a["code"] = a["code"].replace("int sum = nums[0];", "long long sum = nums[0];")
                    a["description"] = "Only valid for nonnegative elements. With negatives, removing a prefix can discard a future answer. Use prefix sums for the full constraints.\n\n" + a["description"]
            if p["name"] == "Two Sum":
                a["name"] = {"Better": "Hash map", "Optimal": "Sort and scan"}.get(a["name"], a["name"])
            if p["name"] == "Flattening of LL":
                if a["name"] == "Optimal":
                    a.update(code=FLATTEN, description="Recursively flatten the remaining heads. Detach the current head’s next link, then merge the two sorted child chains by repeatedly taking the smaller node. Reuse the original nodes. For N heads of at most M nodes each, each merge scans the accumulated suffix.")
                else:
                    a["time"] = "O(NM log(NM))"
            if p["name"] == "Expression Add Operators":
                if a["name"] == "Optimal":
                    a.update(code=OPERATORS, description="Extend a decimal operand one digit at a time, stopping before a leading zero becomes a multi-digit number. Carry the total and the signed last term. For multiplication replace that term with its product, preserving precedence. Accept only complete expressions equal to the target.", time="O(L · 4ᴸ)", space="O(L) excluding output")
                else:
                    a.update(description="Try every legal gap choice between consecutive digits. Join them or insert +, − or *. Reject operands with leading zeros. Evaluate each completed expression using multiplication before addition and subtraction, keeping only matches.", time="O(L · 4ᴸ)")
            if p["name"] == "Traversal Techniques":
                a["code"] = TRAVERSALS[a["name"]]


PREFIX = """int longestSubarray(const vector<int>& nums, int k) {
    unordered_map<long long, int> first = {{0, -1}};
    long long sum = 0;
    int best = 0;
    for (int i = 0; i < nums.size(); ++i) {
        sum += nums[i];
        auto start = first.find(sum - k);
        if (start != first.end()) best = max(best, i - start->second);
        first.emplace(sum, i); // Earliest occurrence gives maximum length.
    }
    return best;
}"""

FLATTEN = """// ListNode has val, next and child fields.
ListNode* flatten(ListNode* head) {
    if (!head || !head->next) return head;
    ListNode* other = flatten(head->next);
    head->next = nullptr;
    ListNode* result = nullptr;
    ListNode** tail = &result;
    while (head && other) {
        ListNode*& smaller = head->val <= other->val ? head : other;
        *tail = smaller;
        smaller = smaller->child;
        tail = &(*tail)->child;
    }
    *tail = head ? head : other;
    return result;
}"""

OPERATORS = """vector<string> addOperators(const string& digits, int target) {
    vector<string> result;
    string path;
    auto search = [&](auto&& self, int i, long long total, long long last) -> void {
        if (i == digits.size()) {
            if (i && total == target) result.push_back(path);
            return;
        }
        long long x = 0;
        size_t base = path.size();
        for (int j = i; j < digits.size(); ++j) {
            if (j > i && digits[i] == '0') break;
            x = x * 10 + digits[j] - '0';
            if (i == 0) {
                path.append(digits, i, j-i+1);
                self(self, j+1, x, x);
            } else {
                path += '+';
                path.append(digits, i, j-i+1);
                self(self, j+1, total+x, x);
                path[base] = '-';
                self(self, j+1, total-x, -x);
                path[base] = '*';
                self(self, j+1, total-last+last*x, last*x);
            }
            path.resize(base);
        }
    };
    search(search, 0, 0, 0);
    return result;
}"""

TRAVERSALS = {
    "BFS": """vector<int> bfsOfGraph(int n, const vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    for (const auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        adj[e[1]].push_back(e[0]);
    }
    vector<bool> seen(n);
    vector<int> order;
    queue<int> q;
    for (int start = 0; start < n; ++start) {
        if (seen[start]) continue;
        seen[start] = true;
        q.push(start);
        while (!q.empty()) {
            int u = q.front(); q.pop();
            order.push_back(u);
            for (int v : adj[u]) if (!seen[v]) {
                seen[v] = true;
                q.push(v);
            }
        }
    }
    return order;
}""",
    "DFS": """vector<int> dfsOfGraph(int n, const vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    for (const auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        adj[e[1]].push_back(e[0]);
    }
    vector<bool> seen(n);
    vector<int> order;
    auto visit = [&](auto&& self, int u) -> void {
        seen[u] = true;
        order.push_back(u);
        for (int v : adj[u]) if (!seen[v]) self(self, v);
    };
    for (int u = 0; u < n; ++u) if (!seen[u]) visit(visit, u);
    return order;
}"""
}
