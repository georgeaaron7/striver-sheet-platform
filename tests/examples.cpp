
// Namespace suffixes identify the sheet row and approach, both zero-based.
int main() {
    vector<int> nums{3,3};
    assert(P21_0::Solution().twoSum(nums, 6) == vector<int>({0,1}));
    assert(P21_1::Solution().twoSum(nums, 6) == vector<int>({0,1}));
    assert(P19_1::longestSubarray({4,-2,1}, 3) == 3);
    assert(P19_1::longestSubarray({1,-1,0,1,-1}, 0) == 5);
    assert(P90_0::exactlyK("abca", 2) == 3);
    assert(P90_0::exactlyK("aaaa", 1) == 10);
    assert(P90_0::exactlyK("", 0) == 0);
    auto expressions = P149_1::addOperators("105", 5);
    assert(set<string>(expressions.begin(), expressions.end()) == set<string>({"1*0+5","10-5"}));
    P123_1::ListNode a(1), b(2), c(3);
    a.next = &b;
    a.child = &c;
    assert(P123_1::flatten(&a) == &a && !a.next && a.child == &b && b.child == &c);
    assert(P215_0::kthSmallest({7,2,4,2}, 3) == 4);
    vector<int> almost{3,1,2,5,4};
    P216_0::sortNearly(almost,2);
    assert(is_sorted(almost.begin(), almost.end()));
    vector<vector<int>> edges{{0,1},{0,2},{1,3}};
    assert(P300_0::bfsOfGraph(4,edges) == vector<int>({0,1,2,3}));
    assert(P300_1::dfsOfGraph(4,edges) == vector<int>({0,1,3,2}));
    assert(P403_0::countSquares({{1,1},{1,1}}) == 5);
    assert(P403_0::countSquares({}) == 0);
    assert(P415_0::zFunction("ababa") == vector<int>({0,0,3,0,1}));
    assert(P417_0::shortestPalindrome("abcd") == "dcbabcd");
    assert(P417_0::shortestPalindrome("aacecaaa") == "aaacecaaa");
    assert(P417_0::shortestPalindrome("") == "");
}
