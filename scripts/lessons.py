"""Original examples for curriculum entries that have no article export."""

def fill_lessons(problems):
    for p in problems:
        if p["id"] not in LESSONS or p["approaches"]:
            continue
        question, constraints, example, method, explanation, time, space, code = LESSONS[p["id"]]
        p.update(statement=question, constraints=constraints, examples=example,
                 hint=explanation, topics=[p["section"], method],
                 approaches=[dict(name=method, description=explanation, time=time, space=space,
                                  language="Java" if "Java" in p["name"] else "C++", code=code)])


LESSONS = {
"2394": ("Count nonempty substrings containing exactly k distinct characters. Count different positions separately.",
"Byte string, k ≥ 0.", "s = abca, k = 2 → 3 (ab, bc, ca)", "Two sliding windows",
"Subtract the number with at most k−1 distinct characters from the number with at most k. For each right endpoint, shrink the left edge until the window is valid. Every suffix starting inside that window is valid too, giving right − left + 1 choices.",
"O(n)", "O(1) for bytes", """long long atMost(const string& s, int k) {
    if (k < 0) return 0;
    int count[256] = {}, left = 0;
    long long total = 0;
    for (int r = 0; r < s.size(); ++r) {
        if (++count[(unsigned char)s[r]] == 1) --k;
        while (k < 0)
            if (--count[(unsigned char)s[left++]] == 0) ++k;
        total += r - left + 1;
    }
    return total;
}
long long exactlyK(const string& s, int k) {
    return k <= 0 ? 0 : atMost(s, k) - atMost(s, k - 1);
}"""),
"1237": ("Traverse a singly linked list and return its length without changing the head.",
"Acyclic list. The head may be null.", "4 → 9 → 2 → null gives 3", "Forward traversal",
"Each node owns a value and a link to its successor. Walk a local pointer until it reaches null. Count each node before following its link. An empty list never enters the loop.",
"O(n)", "O(1)", """struct Link { int value; Link* next; };
int length(const Link* head) {
    int n = 0;
    for (auto p = head; p; p = p->next) ++n;
    return n;
}"""),
"1234": ("Insert a new node at the head of a doubly linked list.",
"The new node is detached and non-null.", "Prepend 2 to 4 ↔ 7 → 2 ↔ 4 ↔ 7", "Bidirectional links",
"The first node has no predecessor. Link the new node forward to the old head and update the old head’s backward link if it exists. Return the new head.",
"O(1)", "O(1)", """struct Link { int value; Link *prev, *next; };
Link* prepend(Link* head, Link* node) {
    node->prev = nullptr;
    node->next = head;
    if (head) head->prev = node;
    return node;
}"""),
"2400": ("Print every subsequence of a string, preserving the order of chosen characters.",
"Small n. Equal characters at different positions are separate choices.", "ab → ab, a, b, empty", "Take or skip",
"At index i, the current string represents choices for positions before i. Include the character, recurse, then undo that choice before skipping it. At a leaf, print the result. To count solutions, return counts from both branches and add them.",
"O(n · 2ⁿ)", "O(n)", """void subsets(const string& s, int i, string& path) {
    if (i == s.size()) { cout << path << '\\n'; return; }
    path.push_back(s[i]);
    subsets(s, i + 1, path);
    path.pop_back();
    subsets(s, i + 1, path);
}
// Start with i = 0 and an empty path."""),
"1155": ("Test, set, clear and toggle bit i. Number bits from the least significant bit.",
"Unsigned 32-bit x, 0 ≤ i < 32.", "x = 5, i = 1 → test 0, set 7, clear 5, toggle 7", "Bit masks",
"Shift a single unsigned 1 into position i. AND isolates that bit, OR sets it, AND with the inverted mask clears it, and XOR flips it. Other bits stay unchanged.",
"O(1)", "O(1)", """array<uint32_t, 4> bits(uint32_t x, unsigned i) {
    uint32_t mask = uint32_t{1} << i;
    return {uint32_t(bool(x & mask)), x | mask, x & ~mask, x ^ mask};
}"""),
"2410": ("Set the rightmost zero bit of x. Also compute the result of clearing its rightmost one bit independently.",
"Unsigned 32-bit arithmetic. Leave x unchanged if no matching bit exists.", "x = 11 (1011) → set 15, clear 10", "Carry and borrow",
"Adding one carries through trailing ones into the first zero. OR keeps the original ones. Subtracting one borrows through trailing zeros from the first one. AND keeps the other original ones.",
"O(1)", "O(1)", """pair<unsigned, unsigned> changeBits(unsigned x) {
    return {x | (x + 1u), x & (x - 1u)};
}"""),
"1223": ("Build a max heap and remove its maximum.",
"Nonempty array.", "[3, 8, 2] → 8, remaining heap [3, 2]", "Binary heap",
"In a zero-based complete tree the children of i are 2i+1 and 2i+2. Every parent dominates its children. Build bottom-up, then swap the root to the end and repair the remaining heap before removing the last element.",
"O(n) build, O(log n) removal", "O(1) auxiliary", """int extractMax(vector<int>& a) {
    make_heap(a.begin(), a.end());
    pop_heap(a.begin(), a.end());
    int result = a.back();
    a.pop_back();
    return result;
}"""),
"2840": ("Return the kth smallest element, counting duplicates.",
"1 ≤ k ≤ n.", "[7, 2, 4, 2], k = 3 → 4", "Bounded max heap",
"Keep the k smallest values seen so far. Each extra insertion evicts the largest candidate. The largest survivor is exactly the kth smallest.",
"O(n log(k+1))", "O(k)", """int kthSmallest(const vector<int>& a, int k) {
    priority_queue<int> heap;
    for (int x : a) {
        heap.push(x);
        if (heap.size() > k) heap.pop();
    }
    return heap.top();
}"""),
"2409": ("Sort an array in which each element is at most k places from its sorted position.",
"0 ≤ k ≤ n.", "[3, 1, 2, 5, 4], k = 2 → [1, 2, 3, 4, 5]", "Min heap",
"The next smallest element must already be among the next k+1 candidates. Push until that many are available, emit the minimum, then repeat. Drain the remaining heap in order.",
"O(n log(k+2))", "O(k+1)", """void sortNearly(vector<int>& a, int k) {
    priority_queue<int, vector<int>, greater<int>> q;
    int out = 0;
    for (int x : a) {
        q.push(x);
        if (q.size() > k) { a[out++] = q.top(); q.pop(); }
    }
    while (!q.empty()) { a[out++] = q.top(); q.pop(); }
}"""),
"2865": ("Count the nodes of a rooted tree with any number of children per node.",
"Each non-root node has one parent. No cycles.", "Root with two leaf children → 3", "Depth-first traversal",
"Every node contributes one plus the sizes of its child subtrees. These subtrees are disjoint. A leaf contributes one and an empty tree contributes zero.",
"O(n)", "O(height)", """struct Vertex { vector<Vertex*> children; };
int sizeOfTree(const Vertex* root) {
    if (!root) return 0;
    int n = 1;
    for (auto child : root->children) n += sizeOfTree(child);
    return n;
}"""),
"2864": ("Represent a binary tree in Java and build a root with two children.",
"Each node has at most two children.", "Root 2, left 1, right 3 → inorder 1, 2, 3", "Child references",
"Keep separate left and right references so the side of a single child is unambiguous. New reference fields default to null. Building n nodes takes linear time and storage.",
"O(n)", "O(n)", """class BinaryTree {
    static class Node {
        int value;
        Node left, right;
        Node(int x) { value = x; }
    }
    static Node build() {
        Node root = new Node(2);
        root.left = new Node(1);
        root.right = new Node(3);
        return root;
    }
}"""),
"1153": ("Determine whether a binary search tree contains a key.",
"Distinct keys. TreeNode has val, left and right.", "Root 5 with children 2 and 8, key 8 → true", "Ordered search",
"All keys in the left subtree are smaller and all keys on the right are larger. Each comparison rules out an entire subtree. Height is logarithmic when balanced and can reach n in a chain.",
"O(height)", "O(1)", """bool contains(TreeNode* root, int key) {
    while (root && root->val != key)
        root = key < root->val ? root->left : root->right;
    return root != nullptr;
}"""),
"2398": ("Return the minimum and maximum keys in a binary search tree.",
"Nonempty BST with val, left and right fields.", "Root 5 with children 2 and 8 → (2, 8)", "Extreme paths",
"Follow left links to the smallest key and right links to the largest. Stop before stepping onto null. A single root is both extrema.",
"O(height)", "O(1)", """pair<int,int> extrema(TreeNode* root) {
    auto lo = root, hi = root;
    while (lo->left) lo = lo->left;
    while (hi->right) hi = hi->right;
    return {lo->val, hi->val};
}"""),
"1222": ("Compute the degree of each vertex in an undirected graph.",
"Vertices 0 through n−1. Count both ends of a self-loop.", "n = 3, edges (0,1), (1,2) → [1,2,1]", "Edge counting",
"A vertex represents an object and an edge relates two vertices. Increment both endpoints once per edge. As a check, the sum of all degrees must equal twice the edge count.",
"O(V+E)", "O(V)", """vector<int> degrees(int n, const vector<pair<int,int>>& edges) {
    vector<int> degree(n);
    for (auto [u,v] : edges) { ++degree[u]; ++degree[v]; }
    return degree;
}"""),
"1221": ("Find the total weight of a minimum spanning tree of an undirected weighted graph.",
"Connected graph, V ≥ 1. Store both directions as (neighbor, weight).", "Edges 0–1 (2), 1–2 (3), 0–2 (9) → 5", "Prim’s algorithm",
"Start at vertex zero. Repeatedly select the cheapest edge crossing from the growing tree to an unseen vertex. The cut property guarantees that edge is safe. Ignore stale edges to visited vertices to prevent cycles.",
"O((V+E) log(E+2))", "O(V+E)", """long long mst(const vector<vector<pair<int,int>>>& adj) {
    using Edge = pair<int,int>;
    priority_queue<Edge, vector<Edge>, greater<Edge>> q;
    vector<bool> used(adj.size());
    q.emplace(0, 0);
    long long total = 0;
    while (!q.empty()) {
        auto [cost,u] = q.top(); q.pop();
        if (used[u]) continue;
        used[u] = true;
        total += cost;
        for (auto [v,w] : adj[u]) if (!used[v]) q.emplace(w,v);
    }
    return total;
}"""),
"1195": ("Compute Fibonacci number F(n), where F(0) = 0 and F(1) = 1.",
"0 ≤ n ≤ 92.", "n = 6 → 8", "Rolling dynamic programming",
"Naive recursion repeatedly solves the same subproblems. Compute F(i) from F(i−1) and F(i−2) in increasing order. Only the previous two values are needed, so discard older states.",
"O(n)", "O(1)", """long long fib(int n) {
    if (n < 2) return n;
    long long a = 0, b = 1;
    for (int i = 2; i <= n; ++i) {
        long long next = a + b;
        a = b;
        b = next;
    }
    return b;
}"""),
"2395": ("Count all square submatrices containing only ones.",
"Rectangular binary matrix, including empty input.", "[[1,1],[1,1]] → 5 (four unit squares and one larger square)", "Rolling row DP",
"At each one, the largest square ending here extends the smallest square above, left and diagonally above-left. Its side length counts every valid size ending here. Save the previous row’s diagonal before overwriting it.",
"O(rows × columns)", "O(columns)", """long long countSquares(const vector<vector<int>>& a) {
    if (a.empty()) return 0;
    vector<int> dp(a[0].size() + 1);
    long long total = 0;
    for (const auto& row : a) {
        int diagonal = 0;
        for (int j = 1; j <= row.size(); ++j) {
            int above = dp[j];
            dp[j] = row[j-1] ? 1 + min({above, dp[j-1], diagonal}) : 0;
            total += dp[j];
            diagonal = above;
        }
    }
    return total;
}"""),
"2390": ("Extract a number’s bits from most to least significant for insertion into a binary trie.",
"Unsigned 32-bit keys.", "5 → 29 leading zeros followed by 101", "Fixed-width path",
"Each node has a branch for zero and one. Include leading zeros so all paths have equal depth. In maximum XOR queries an opposite bit at a higher position outweighs every lower bit combined.",
"O(W)", "O(W) output", """vector<int> path(uint32_t x) {
    vector<int> bits;
    for (int i = 31; i >= 0; --i) bits.push_back((x >> i) & 1u);
    return bits;
}"""),
"2399": ("Compute a polynomial hash for a byte string.",
"Use base 257, modulus 1,000,000,007 and byte value + 1.", "A → 66, AB → 17029", "Prefix hashing",
"Multiplying by the base shifts earlier symbols one position. Add the next symbol and reduce modulo the prime to keep values bounded. Unequal hashes prove inequality, but collisions are possible, so verify matching strings directly.",
"O(n)", "O(1)", """long long fingerprint(const string& s) {
    long long h = 0;
    for (unsigned char c : s) h = (h * 257 + c + 1) % 1000000007;
    return h;
}"""),
"981": ("For each position i, compute the length of the longest common prefix of s and the suffix starting at i.",
"Define z[0] = 0 for nonempty input.", "ababa → [0,0,3,0,1]", "Z algorithm",
"Maintain the rightmost interval [l,r) matching a prefix. Inside it, reuse the earlier match at i−l up to the interval boundary. Extend with direct comparisons and update the interval. Successful comparisons beyond the boundary advance r at most n times.",
"O(n)", "O(n) output", """vector<int> zFunction(const string& s) {
    int n = s.size();
    vector<int> z(n);
    for (int i = 1, l = 0, r = 0; i < n; ++i) {
        if (i < r) z[i] = min(r - i, z[i-l]);
        while (i + z[i] < n && s[z[i]] == s[i + z[i]]) ++z[i];
        if (i + z[i] > r) { l = i; r = i + z[i]; }
    }
    return z;
}"""),
"980": ("Prepend as few characters as possible to make s a palindrome.",
"Lowercase English letters, possibly empty.", "abcd → dcbabcd", "KMP prefix function",
"Find the longest palindromic prefix. In s + # + reverse(s), the longest proper prefix matching a suffix is exactly that prefix because # cannot occur in s. Prepend the reversed unmatched tail. Any shorter addition would require a longer palindromic prefix.",
"O(n)", "O(n)", """string shortestPalindrome(const string& s) {
    string rev(s.rbegin(), s.rend());
    string t = s + "#" + rev;
    vector<int> pi(t.size());
    for (int i = 1; i < t.size(); ++i) {
        int j = pi[i-1];
        while (j && t[i] != t[j]) j = pi[j-1];
        if (t[i] == t[j]) ++j;
        pi[i] = j;
    }
    return rev.substr(0, s.size() - pi.back()) + s;
}"""),
}
GRAPH = ("Build an adjacency list for an undirected graph.", "Vertices 0 through n−1.",
         "n = 3, edges (0,1), (1,2) → [[1],[0,2],[1]]", "Adjacency lists",
         "Allocate an empty list for every vertex, including isolated ones. Append each edge in both directions. For directed edges only append the destination to the source list.",
         "O(V+E)", "O(V+E)")
LESSONS["2870"] = (*GRAPH, """vector<vector<int>> graph(int n, const vector<pair<int,int>>& edges) {
    vector<vector<int>> adj(n);
    for (auto [u,v] : edges) {
        adj[u].push_back(v);
        adj[v].push_back(u);
    }
    return adj;
}""")
LESSONS["2871"] = (*GRAPH, """import java.util.*;
class Graph {
    static List<List<Integer>> graph(int n, int[][] edges) {
        List<List<Integer>> adj = new ArrayList<>();
        for (int i = 0; i < n; i++) adj.add(new ArrayList<>());
        for (int[] e : edges) {
            adj.get(e[0]).add(e[1]);
            adj.get(e[1]).add(e[0]);
        }
        return adj;
    }
}""")
