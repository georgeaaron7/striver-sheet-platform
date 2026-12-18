# Regression checks

Run from the repository root.

- `python3 tests/solutions.py` checks lesson coverage, duplicate implementations, C++17 and Java compilation, and selected algorithm outputs. Requires clang++ and javac.
- `node tests/review.cjs` exercises the study interface with jsdom 20. Install it locally with `npm install --no-save --no-package-lock jsdom@20` in a temporary directory and set NODE_PATH to its node_modules directory.

The DOM tests use isolated storage and do not contact Supabase. They do not verify visual layout or live authentication.
