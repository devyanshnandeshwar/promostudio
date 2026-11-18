# Episode rail and progress bar — design

## Why
The studio's left episode rail is cramped: each row spends a line on a standalone "Analyse" button, two competing analyse buttons sit in separate blocks, and a sweeping indeterminate bar moves left–right in both the rail row and the centre panel. With a 50-episode show the rail shows ~4 episodes per screen and gives no sense of how far an analysis has got.

## Goals
- Wider rail, compact rows, one obvious primary action.
- Workflow buttons: filter chips, select all / clear, retry failed, re-analyse a finished episode, download all outputs.
- A determinate 0–100% progress bar, shown only in the centre panel.

## Non-goals / anti-goals
- No fake smooth progress: the bar moves only when a real step finishes.
- No zip or new dependency for "Download all outputs".
- No change to batch size (3), queue/pause rules, or the public demo flow.

## Approaches (progress source)
1. **Chosen:** server sends structured `{done,total}` with each progress event. Accurate, survives copy changes; touches the analyse → stream → client contract.
2. Client parses "window 1 of 2" from message text. No server change, but silently breaks when wording changes.

## Design
**Progress contract.** `analyzeEpisode`'s `onProgress` gains a fraction. Model windows cover 0–80% (`windowsDone/windows*0.8`), source checks 80–100% (`0.8+checksDone/checks*0.2`). The stream's progress event gets an optional `percent` (0–100 integer). Client stores it per row.

**Centre bar.** Replace the sweeping bar with `<progress>`-semantics (`role="progressbar"`, `aria-valuenow`). Episode view: that episode's percent. Leaderboard view while a batch runs: `(finished in batch + current percent/100) / batch size`, labelled "Episode 2 of 3 · 47%". Rail rows show no bar.

**Rail layout.**
- Width `clamp(360px,27vw,460px)`; 320px at the medium breakpoint.
- Header: show title, summary line.
- One primary button: "Analyse selected (n)" when any are ticked, else "Analyse next 3"; "Stop after current" beside it while running. "Retry failed (n)" appears when failures exist.
- Filter chips: All / To do / Done / Failed with counts (filters the list only).
- "Select all" checkbox + "Clear" button.
- Rows: checkbox · name + one status pill · trailing icon action on the same line — ▶ Analyse (idle), ↻ Retry (failed), ⋯ menu (done: Download outputs, Re-analyse). "Parsed" pill shows only while parsing or on parse failure.
- Footer: Leaderboard toggle and "Download all outputs" (one JSON file: `{runId, showTitle, episodes:[archive…]}`).

## Left to the builder
Exact icon choices, menu implementation (native `<details>` is fine), chip styling within the existing design tokens.
