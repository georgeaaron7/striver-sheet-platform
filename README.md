# Recall — A2Z spaced repetition

A private, static spaced-repetition dashboard for the A2Z problem sheet. It stores review intervals, history, and streak on the device in browser `localStorage`, so no login or server is needed.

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

Progress is saved separately by each browser and device. Use **Reset progress** in the header to clear it.
