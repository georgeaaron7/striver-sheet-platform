# Recall — A2Z spaced repetition

A static spaced-repetition dashboard for the A2Z problem sheet. It works locally without an account and can optionally sync progress across devices with Google and Supabase.

## Build the problem data

The app includes a data builder that accepts the richer CSV export:

```bash
python3 scripts/build_problem_data.py /Users/aarongeorge/Desktop/Desktop/NITW/PlacementSeason/a2z_sheet_project/output/a2z_sheet.csv
```

It also supports a CSV placed at `output/a2z_sheet.csv` by default. The generated `data/problems.json` is what the app loads.

## Run locally

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

Without signing in, progress stays in the current browser. After Supabase setup, **Sync with Google** merges that local progress into the signed-in account and keeps it synchronized across devices.

## Enable cross-device sync

1. Run [`supabase/schema.sql`](supabase/schema.sql) once in **Supabase Dashboard → SQL Editor**.
2. In **Supabase Dashboard → Settings → API Keys**, copy the publishable key (or legacy `anon` key).
3. Paste that value into `supabase-config.js`. A publishable/anon key is safe to expose in a browser; never use the service-role key.
4. Keep both `http://localhost:8000` and `https://striver-sheet-platform.vercel.app/` in the Supabase redirect allow list.
5. Deploy, then sign in once on each device. Existing browser progress is merged rather than discarded.

The Gemini API key remains local to each browser and is never uploaded to Supabase.

## Keep the Free project active

The GitHub Actions workflow in `.github/workflows/supabase-keepalive.yml` makes a read-only request every Monday and Thursday. It uses the same browser-safe publishable key as the static app, so no additional repository secrets are required. Run the workflow manually once from the GitHub Actions page after pushing these files.
