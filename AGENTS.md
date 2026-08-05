# AI Agent Project Map

This file is a fast-start map for AI agents working in this repository.

## What this project is
- A static browser app for Striver A2Z spaced-repetition review.
- No bundler/framework runtime; scripts are loaded directly from HTML.

## Runtime load order (important)
1. `index.html`
2. Supabase CDN script
3. `supabase-config.js`
4. `sync.js`
5. `app.js`

If script order changes, auth/sync/runtime behavior can break.

## Core files and ownership
- `index.html`: app shell, sections, dialogs, script includes.
- `styles.css`: complete UI styling + responsive behavior.
- `app.js`: primary app logic (rendering, filtering, review flow, quick read mode, notes/tags/bookmarks, keyboard shortcuts, recommendation flow, Gemini integration).
- `sync.js`: Supabase client setup, Google OAuth, local/cloud merge strategy, debounced sync queue, offline/online handling.
- `supabase-config.js`: public Supabase URL + publishable key (never service-role key).
- `data/problems.json`: runtime dataset consumed by `app.js`.
- `scripts/build_problem_data.py`: CSV -> normalized frontend JSON pipeline.
- `scraper.py`: source sheet/article scraping to CSV.
- `supabase/schema.sql`: `user_sync` table + RLS policies expected by `sync.js`.
- `.github/workflows/supabase-keepalive.yml`: scheduled keepalive request.

## Persistence model (localStorage)
Main keys:
- progress: `recall-a2z-progress-v1`
- notes: `recall-a2z-notes-v1`
- note times: `recall-a2z-note-times-v1`
- quick order/cursor: `recall-quick-read-order-v1`, `recall-quick-read-cursor-v1`
- reader mode: `recall-reader-mode-v1`
- cleared watermark: `recall-a2z-cleared-at-v1`
- settings timestamp: `recall-a2z-settings-updated-v1`
- optional Gemini key: `recall-gemini-api-key-v1`

When editing behavior that mutates synced keys, ensure `window.recallSync?.queue()` paths stay intact.

## Data contract assumptions
`app.js` assumes each problem includes:
- identity/metadata: `id`, `name`, `section`, `subcategory`, `difficulty`
- content: `statement`, `examples`, `constraints`, `hint`
- arrays: `topics`, `approaches`
- links: `practice`, `leetcode`, `article`, `youtube`

If you change pipeline output, verify UI readers, filters, and recommendation logic still work.

## High-risk coupling zones
- Review rating/scheduling (`setRating`, due filtering, dashboard counts).
- Quick read sequencing (`QUICK_ORDER`, `QUICK_CURSOR`, swipe/next behavior).
- Reset behavior (`CLEARED_AT`) and sync merge pruning.
- Sync merge rules in `sync.js` (`mergeProgress`, `mergeNotes`, settings merge).
- Reader vs library mode toggles (`READER_MODE` + hidden section logic).

## Where to edit for common requests
- UI text/layout: `index.html`, `app.js` render functions, `styles.css`.
- Visual styling only: `styles.css`.
- Review intervals or rating semantics: `reviewPlan` and `setRating` in `app.js`.
- Filters/search/status logic: `allFiltered` in `app.js`.
- Sync/auth behavior: `sync.js` + `supabase/schema.sql` (if backend contract changes).
- Dataset quality/shape: `scripts/build_problem_data.py` (and `scraper.py` if source extraction changes).

## Minimal validation checklist after edits
1. App loads with `python3 -m http.server 8000`.
2. Problem list renders and filtering works.
3. Rating a problem updates queue/dashboard and schedules next review.
4. Notes/bookmarks/tags persist after refresh.
5. Reader mode toggle + quick read navigation still work.
6. If sync-related edits were made, test sign-in/sign-out and a local->cloud merge path.

## Source of truth docs
- `README.md` for setup and operational steps.
- `supabase/schema.sql` for sync table and RLS policies.
