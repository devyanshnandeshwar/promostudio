# Global Leaderboard Focus Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The studio scoreboard and inspector always show the whole show; clicking a rail episode focuses (highlight + select its best clip) instead of filtering, and unanalysed episodes never hide the workspace.

**Architecture:** `ScriptWorkbench` reports the *user-focused* episode id through the existing `onFocusEpisode`; `PromoBrowser` turns that into a `highlightEpisode` state (no Episode filter); `ScoreboardWorkspace` highlights, selects and scrolls to that episode's rows. The workbench's centre column always renders an episode status bar above the workspace; the leaderboard toggle is deleted.

**Tech Stack:** Next 16 / React 19 client components, bun test, Playwright e2e script (`e2e/promo-review.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-11-19-global-leaderboard-design.md`

## Global Constraints

- No change to scoring, ranking rules, batch/queue/stop behaviour or export formats.
- View / Episode / Character emotion selects keep filtering when the user picks them.
- Keep surviving accessible names used by e2e: `Analyse this episode`, `Retry this episode`, `Download outputs for <name>`, `Analyse next batch (n)`, `Analyse selected (n)`, `Stop after current`, `Download all outputs`.
- Highlight uses existing tokens (`--amber-surface`); scrolling uses `block:"nearest"` and `behavior:"auto"` under `prefers-reduced-motion: reduce`.
- 44px minimum targets; no new dependencies; dense single-line code style as in the files.
- Do not commit (user commits manually). Note: another session is editing `src/lib/analysis-jobs.ts` / parts of `src/lib/analyze.ts`; `bun run typecheck` and `bun run build` may fail there — report it, don't touch those files.

## Review Focus

- Focused episode whose only clip has `checkFailures` (unverified): it must still be highlighted and selected (View "All candidates" includes it). → Task 1 unit test `bestClipFor falls back to unverified clips`.
- Episode finishes analysing *after* the user clicked it: highlight/selection must apply when its results arrive. → Task 2 e2e step.
- User picks an Episode filter while a highlight is active: highlight clears, filter wins. → Task 1 step.
- Loading a different folder: highlight clears. → Task 2 step (load() calls `onFocusEpisode("")`).
- Single-file mode: same always-visible layout, no rail checkboxes. → Task 2 e2e already covers single-file upload; keep it passing.

---

### Task 1: Highlight-and-select in the scoreboard

**Files:**
- Modify: `src/lib/review-results.ts` (add helper)
- Modify: `src/components/promo-browser.tsx:21,24` (`focusEpisode`, workspace props)
- Modify: `src/components/scoreboard-workspace.tsx` (props, `selected`, row markup, scroll effect)
- Modify: `src/app/studio/dashboard.css` (highlight row style)
- Test: `tests/review-results.test.ts`

**Interfaces:**
- Produces: `export function bestClipFor(candidates:CandidateView[],episodeId:string):CandidateView|null` — lowest non-null `shortlistRank` first, else highest `scoreTotal`, else earliest `segment.startMs`; includes clips with `checkFailures`; `null` when the episode has none.
- Produces: `ScoreboardWorkspace` props gain `highlightEpisode:string` and `setHighlightEpisode:(id:string)=>void`.
- Produces: `PromoBrowser.focusEpisode(id:string)`: `id` non-empty → `setHighlightEpisode(id); setEpisode(""); setEmotion(""); setView("all"); setSelectedId(null)`; empty → only `setHighlightEpisode("")` (selection, view and filters untouched).

- [ ] **Step 1: Failing tests** in `tests/review-results.test.ts`:
```ts
test("bestClipFor prefers shortlist rank, then score",()=>{ /* two clips of ep A: rank 3 score 20, rank null score 24 → returns rank-3 clip; no ranked clips → highest score */ });
test("bestClipFor falls back to unverified clips",()=>{ /* only clip has checkFailures:["X"] → returned */ });
test("bestClipFor returns null for an episode without clips",()=>{ expect(bestClipFor(clips,"missing")).toBeNull(); });
```
Build fixtures from `public/demo/results.json` via `ResultsSchema.parse` + `structuredClone`, overriding `episodeId`, `shortlistRank`, `scoreTotal`, `checkFailures`.
- [ ] **Step 2: Run** `bun test tests/review-results.test.ts` — FAIL (`bestClipFor` not exported).
- [ ] **Step 3: Implement** `bestClipFor`.
- [ ] **Step 4: Wire the workspace.** `selected = visible.find(id) ?? (highlightEpisode ? bestClipFor(visible,highlightEpisode) : null) ?? visible[0] ?? null`. Rows of `highlightEpisode` get `data-highlight` on the `<tr>` and a `<span className="sr-only"> (focused episode)</span>` after the clip title. Effect on `highlightEpisode`: scroll the first `tr[data-highlight]` inside `.scoreboard-scroll` into view (constraints above). Episode `<select>` onChange and selecting a row whose `episodeId !== highlightEpisode` call `setHighlightEpisode("")`. CSS: `.scoreboard-table tr[data-highlight]` background `var(--amber-surface)`; selected row styling must still read as selected on top of it.
- [ ] **Step 5: Run** `bun run test` — all PASS; `bun run typecheck` — no errors in files you touched.

### Task 2: Always-visible centre and episode status bar

**Files:**
- Modify: `src/components/script-workbench.tsx` (remove `leaderboard` state/`showLeaderboard`/footer Leaderboard button; centre column; focus reporting)
- Modify: `src/app/studio/dashboard.css`, `src/app/globals.css` only if `.episode-bar` needs status variants
- Modify: `e2e/promo-review.spec.ts` (flows that click `Show leaderboard` or expect the old full-width status panel)
- Modify: `DESIGN.md` (append a dated section describing the new behaviour)

**Interfaces:**
- Consumes: `onFocusEpisode(id)` semantics from Task 1 (empty id = clear highlight only).
- Produces: focus reporting rule — `const userFocused = focusKey!==null`; reported id = `userFocused && focus.outcome?.results.candidates.length ? focus.outcome.archive.episodeId : ""`, sent via the existing effect whenever it changes (so results arriving later apply the highlight). `load()` keeps calling `onFocusEpisode("")` and resets `focusKey`.

- [ ] **Step 1: Centre layout.** Folder and single-file mode render, in order: `.episode-bar` for `focus` → batch progress block (existing markup, shown while a row is running/waiting) → `children`. Delete the full-width `state-panel episode-panel` branch and the `showingLeaderboard` branch.
- [ ] **Step 2: Episode bar states** (left: label "Episode" + `<strong>{focus.name}</strong>`; right: status text + actions):
  - parse pending → "Checking this script…"; parse failed → parse error text
  - idle → "Not analysed yet." + button **Analyse this episode** (disabled while running)
  - queued → "Queued."; waiting → "Waiting {n}s for the free-plan cooldown."; running → `focus.progress` + the `AnalysisProgress` bar for that episode
  - failed → error text + **Retry this episode** + `download(focus)` when an outcome exists; keep the existing "Analysis is incomplete…" `run-notice` when the failed outcome has clips
  - done, 0 verified cuts → "No cut passed the source checks." + `download(focus)`
  - done with cuts → "{n} cuts · best #{rank}" (omit "· best #…" when none is ranked) + `download(focus)`
- [ ] **Step 3: Rail.** Row click and ▶/↻ set `focusKey`; remove every `showLeaderboard()`/`setLeaderboard` call; footer keeps only **Download all outputs** (full width). `aria-current` on the focused row's `rail-pick` whenever `focusKey` matches.
- [ ] **Step 4: e2e.** Replace `Show leaderboard` clicks with direct scoreboard assertions. Add: click a finished episode → its clip is selected in the inspector **and** another episode's row is still listed; click an unanalysed episode → scoreboard still visible and episode bar shows "Not analysed yet."; click an episode, then let it finish (existing mocked analyze route) → its rows get highlighted.
- [ ] **Step 5: Verify.** `bun run test`, `bun run typecheck`, `bun run build && bun run test:e2e`. If typecheck/build fail only in the other session's files (see Global Constraints), report that and run the e2e against the dev server instead is NOT acceptable — report the blocker.
