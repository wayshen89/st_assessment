# Demo Script

A step-by-step walkthrough of the live demo. Each step maps to a core
requirement and should take about 30 seconds to show.

**Prerequisites:** Docker Desktop running, port 8080 free, two browser
windows side by side.

---

## Step 1 — Start the application

```sh
docker compose up --build
```

Wait for all three containers to report healthy (~30 s on first build).
Open **http://localhost:8080** in **Window A** and **Window B**, side by
side.

Both windows show an empty table and a green "Connected" indicator.

---

## Step 2 — Upload the original dataset (Window A)

In Window A, click **Upload CSV** and select `data/data.csv` (500 rows).

**What to show:**
- Progress bar fills during transfer, then processing stages appear
  (parsing → validating → storing).
- Summary: "500 imported, 0 unchanged, 0 conflicts."
- Window B refreshes automatically — same 500 rows visible within
  3 seconds.

---

## Step 3 — Browse the data table

In either window:
- Scroll through paginated rows (default 25 per page).
- Switch to 50 per page — page resets to 1.
- Click a row with a long body — it expands to show the full text.
- Click again to collapse.

---

## Step 4 — Search

In Window A, type into the search box:

| Query          | Expected result                                        |
|----------------|--------------------------------------------------------|
| `Eliseo`       | Row id 1 appears (name match).                         |
| `42`           | Row id 42 appears (numeric exact match on id/postId).  |
| `tempora quo`  | Rows whose body contains both words appear — even when |
|                | the words are separated by a line break.               |

Clear the search to restore the full listing.

---

## Step 5 — Inline edit with live sync

1. In **Window A**, click the pencil icon on row id 1.
2. Change the Name field to something visible (e.g., "DEMO EDIT").
3. Click Save.
4. **Window B** updates within 3 seconds — row 1 now shows "DEMO EDIT".

**Edge case to show:** In Window B, click the pencil icon on the same
row 1 and try to save. The edit succeeds because B fetched the latest
version after A's change.

---

## Step 6 — Upload a conflicting CSV (Window B)

In Window B, upload `data/data-modified.csv` (15 rows overlap with
changed fields, 5 new rows).

**What to show:**
- Window B summary: "5 imported, 0 unchanged, 15 conflicts."
- **Both windows** show the conflict panel with 15 pending conflicts.
- Each conflict card shows field-level diffs: changed fields
  highlighted in red (current) and green (incoming), unchanged fields
  in grey.

---

## Step 7 — Simultaneous conflicting uploads (supersede)

While conflicts from Step 6 are still pending, upload
`data/data-modified.csv` again from **Window A**.

**What to show:**
- The 15 existing pending conflicts are superseded in place — no
  stacking, no duplicate cards.
- Both windows see the updated conflict panel refresh (the conflict
  count stays ≤ 20, not doubling).
- This demonstrates the "latest candidate wins" policy: only one
  pending conflict per record, enforced by a partial unique index.

---

## Step 8 — Resolve conflicts

In **Window A**, resolve a few conflicts:

1. Pick one conflict and click **Keep Current** — the card disappears,
   the table row keeps its original value.
2. Pick another conflict and click **Keep Incoming** — the card
   disappears, the table row updates to the incoming value.
3. **Window B** sees each resolution reflected within 3 seconds (card
   disappears, table refreshes).

**Edge case:** A row with a pending conflict has its edit button
disabled (tooltip: "Resolve conflict first").

---

## Step 9 — Concurrent edit conflict

1. In **Window A**, edit row id 2 (change the Name).
2. Before saving, also open the edit dialog for row id 2 in **Window B**
   and change the Name to something different.
3. Save in **Window A** first — succeeds.
4. Save in **Window B** — receives a 409 "modified by another session"
   error showing the current database values. The user can re-apply
   their edit on top of the latest version.

---

## Step 10 — Disconnect and reconnect

1. Stop the backend container: `docker compose stop backend`
2. Both windows show a red "Disconnected" indicator.
3. Restart: `docker compose start backend`
4. Both windows automatically reconnect, show green "Connected", and
   refresh their data — no manual reload needed.

---

## Talking points during the demo

- **One-command startup:** `docker compose up --build` — no `.env`
  file, no seed script, no manual migration.
- **Real progress:** Upload progress comes from actual processing
  stages, not fake timers.
- **Conflict strategy:** Supersede-in-place keeps the UI simple — one
  card per record, always "current vs latest candidate."
- **Optimistic locking:** Edits use a `version` column — no lock
  timeouts, no deadlocks, graceful 409 recovery.
- **Search across line breaks:** Term-split AND semantics mean
  `tempora quo` matches even when separated by a newline in the body.
