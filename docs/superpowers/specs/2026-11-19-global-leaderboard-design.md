# Global leaderboard focus — design

## Why
The brief asks to "find the promos across all episodes" and "rank them: which promos would you post first". Ranking is already show-wide (`combineResults` → `applyReviews` assigns global `shortlistRank`), but the studio hides that: clicking a rail episode filters the scoreboard to that episode, and clicking an episode with no clips (e.g. not analysed) replaces the whole centre with a status panel. The editor loses the show-wide comparison exactly when they inspect an episode.

## Goal
The scoreboard and inspector are always visible and always show the whole show. Clicking an episode changes focus, never the list.

## Non-goals / anti-goals
- No change to scoring, ranking rules, batch/queue/stop behaviour or exports.
- Don't remove deliberate filtering: the scoreboard's View / Episode / Character emotion selects keep working.
- Anti-goal: a rail click that silently narrows the list (the current bug).

## Approaches
- **A (chosen):** leaderboard always global; a rail click focuses: selects that episode's best clip in the inspector and highlights + scrolls to its rows. Unanalysed episodes show status without hiding anything.
- B: keep click-to-filter with a removable "Episode N ×" chip and an in-scoreboard empty state. Rejected: still needs a manual step to compare.
- C: click only changes the inspector. Rejected: the editor has to hunt for the episode's rows.

## Design
**Centre layout (folder mode).** Always: episode bar → (batch progress while running) → scoreboard workspace (inspector left, scoreboard right). The `leaderboard` toggle state and the "Leaderboard" footer button are removed; "Download all" stays.

**Episode bar** (existing `.episode-bar`, always shown once a folder is loaded) describes the focused rail episode: name, status, and its actions —
- not analysed: "Not analysed yet" + **Analyse this episode**
- queued / waiting / running: status text and the episode's determinate progress bar (moved here from the old status panel)
- failed: error message + **Retry this episode** (+ Download outputs if a partial outcome exists)
- done, no verified cut: "No cut passed the source checks" + Download outputs
- done with cuts: "N cuts · best #rank" + Download outputs
- parse failed: the parse error.
Before any rail click, focus is the first finished episode, else the first script (current rule).

**Click behaviour.** Clicking a rail row (or its ▶/↻) sets the focused episode. If that episode has clips in the results: the scoreboard switches View to "All candidates" (so non-shortlisted clips are present), clears the Episode filter, selects the episode's best clip (lowest shortlistRank, else highest score), marks all its rows with a highlight, and scrolls the first highlighted row into view inside the scoreboard. If it has no clips, the scoreboard and inspector keep their current selection; only the episode bar changes.

**Highlight.** Rows of the focused episode get a quiet background (existing `--amber-surface`) and `aria-current="true"` is NOT used (selection already uses `aria-pressed`); add a visually-hidden "(focused episode)" suffix for screen readers. Highlight clears when the user picks an Episode filter or clicks a row from another episode.

**Single-file mode** is unchanged except it uses the same always-visible layout.

## Data flow
`ScriptWorkbench` reports the focused episode id via the existing `onFocusEpisode`. `PromoBrowser.focusEpisode` stops setting the Episode filter; it sets a new `highlightEpisode` state, `view="all"`, and the selected clip id. `ScoreboardWorkspace` takes `highlightEpisode`, applies the row highlight, and scrolls to it.

## Tests
- e2e: replace `Show leaderboard` clicks; assert that clicking an analysed episode keeps other episodes' rows visible and selects that episode's clip; clicking an unanalysed episode keeps the scoreboard visible and shows "Not analysed yet" in the episode bar.
- Unit: the "best clip for an episode" picker (rank first, then score).

## Left to the builder
Exact highlight styling within tokens; scroll behaviour details (`block:"nearest"`, respect reduced motion).
