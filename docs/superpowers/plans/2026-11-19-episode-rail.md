# Episode Rail and Progress Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compact, wider studio episode rail with workflow buttons, and a real 0–100% progress bar shown only in the centre panel.

**Architecture:** `analyzeEpisode` reports a step-based percent alongside its message; the NDJSON progress event carries it to the browser; `ScriptWorkbench` stores it per row and renders one determinate bar in the centre (episode or batch). Rail markup and CSS are reorganised in place.

**Tech Stack:** Next 16 / React 19 client component, zod 4, bun test, Playwright e2e script.

**Spec:** `docs/superpowers/specs/2026-11-19-episode-rail-design.md`

## Global Constraints

- Model windows cover 0–80%, source checks 80–100%; percent is an integer 0–100.
- No fake/animated progress; bar moves only when a step completes.
- No new dependencies. "Download all outputs" is one JSON file `{runId, showTitle, episodes:[archive…]}`.
- Batch size stays `MANUAL_BATCH_SIZE` (3). Queue/pause/stop behaviour unchanged.
- Rail width `clamp(360px,27vw,460px)`; 320px at the medium breakpoint (`dashboard.css:103`).
- Keep accessible names the e2e uses where the control survives: `Analyse next batch (n)`, `Analyse selected (n)`, `Show leaderboard`, `Download outputs for <name>`, `Stop after current`.
- Do not commit (user commits manually).

## Review Focus

- Episode with zero proposals: bar must reach 100% on result, not stick at 80%. → Task 1 test `progressPercent handles zero checks`.
- Old servers/streams without `percent`: client must still parse (field optional) and bar shows 0%. → Task 1 test in `analyze-route.test.ts`.
- Filter hides the focused/running episode: running row must still drive the centre bar. → Task 3 note; bar reads from `current`, not the filtered list.
- Re-analyse a done episode while results exist: its old outcome stays until the new run finishes or fails. → Task 3 step.
- "Download all outputs" with failed episodes: include their partial archives (outcome present), skip rows without an outcome.

---

### Task 1: Structured progress percent

**Files:**
- Modify: `src/lib/analyze.ts:80-140`
- Modify: `src/lib/upload-contract.ts:13,19,23`
- Modify: `src/lib/upload.ts:102`
- Modify: `src/lib/batch-upload.ts:12,23`
- Test: `tests/analyze-route.test.ts`, `tests/batch-upload.test.ts`, new `tests/progress.test.ts`

**Interfaces:**
- Produces: `export function progressPercent(phase:"window"|"check",done:number,total:number):number` in `src/lib/analyze.ts`.
- Produces: `analyzeEpisode` context `onProgress?:(message:string,percent:number)=>void`.
- Produces: `UploadEventSchema` progress variant gains `percent:z.number().int().min(0).max(100).optional()`.
- Produces: `readUploadResponse(response,onAnalyzing:(message?:string,percent?:number)=>void)`.
- Produces: `analyzeOnce(file,fetcher,model,onProgress?:(message:string,percent?:number)=>void)`.

- [ ] **Step 1: Write failing tests**

`tests/progress.test.ts`:
```ts
test("progressPercent maps windows to 0–80 and checks to 80–100",()=>{
  expect(progressPercent("window",0,2)).toBe(0);
  expect(progressPercent("window",1,2)).toBe(40);
  expect(progressPercent("check",0,4)).toBe(80);
  expect(progressPercent("check",3,4)).toBe(95);
});
test("progressPercent handles zero checks",()=>{expect(progressPercent("check",0,0)).toBe(100);});
```
In `tests/analyze-route.test.ts` ("upload progress names…"), also collect percents and assert `percents[0]===0`, every value is an integer in 0–100, and the sequence is non-decreasing. Add: `readUploadResponse` of a stream whose progress line has no `percent` still resolves (reuse the existing "final result" fixture shape).
In `tests/batch-upload.test.ts` quota test: add `percent:40` to the progress event and assert the callback received `("Analysing script window 1 of 2.",40)`.

- [ ] **Step 2: Run** `bun test tests/progress.test.ts tests/analyze-route.test.ts tests/batch-upload.test.ts` — Expected: FAIL (`progressPercent` not exported / percent undefined).

- [ ] **Step 3: Implement.** `progressPercent` = `Math.round(done/total*80)` for window, `total? 80+Math.round(done/total*20) : 100` for check. Call sites in `analyzeEpisode`: window message → `progressPercent("window",windowIndex,windows.length)`; clip message → `progressPercent("check",index,proposals.length)`. `upload.ts` forwards `percent`. `readUploadResponse` passes `event.percent`. `analyzeOnce` passes it through. `episode-upload.tsx` callback is unaffected.

- [ ] **Step 4: Run** `bun test` — Expected: all PASS.

### Task 2: Determinate centre bar

**Files:**
- Modify: `src/components/script-workbench.tsx` (`Row` type, `AnalysisProgress`, `run`, rail `<li>`, `episode-view`)
- Modify: `src/lib/batch-upload.ts`
- Modify: `src/app/globals.css:306-312`
- Test: `tests/batch-upload.test.ts`

**Interfaces:**
- Consumes: `analyzeOnce` `onProgress(message,percent)` from Task 1.
- Produces: `export function batchPercent(finished:number,size:number,currentPercent:number):number` in `batch-upload.ts` = `Math.round((finished+currentPercent/100)/size*100)`, clamped 0–100; `size===0` → 0.
- Produces: `Row.percent:number` (0 on queue/retry start, 100 on done/failed).

- [ ] **Step 1: Failing test** `batchPercent(0,3,0)===0`, `batchPercent(1,3,50)===50`, `batchPercent(3,3,0)===100`, `batchPercent(0,0,0)===0`.
- [ ] **Step 2: Run** `bun test tests/batch-upload.test.ts` — FAIL.
- [ ] **Step 3: Implement.** `AnalysisProgress({label,percent})` renders `role="progressbar" aria-valuemin=0 aria-valuemax=100 aria-valuenow={percent} aria-valuetext={label}` with inner span `style={{width:percent+"%"}}`, plus a visible `{percent}%`. `run()` tracks the batch's keys and finished count in state (`batch:{keys:string[];finished:number}|null`) so the leaderboard bar shows "Episode {finished+1} of {keys.length} · {batchPercent}%". Delete the compact rail bar (`row.analysis==="running"&&<span className="analysis-progress is-compact"…>`). CSS: remove `analysis-sweep` keyframes/animation and `.is-compact`; inner span gets `width` transition `var(--duration-fast)`, none under reduced motion.
- [ ] **Step 4: Run** `bun test && bun run typecheck` — PASS.

### Task 3: Rail layout and workflow buttons

**Files:**
- Modify: `src/components/script-workbench.tsx` (the `episode-rail` aside)
- Modify: `src/app/studio/dashboard.css:25,103,155-169`
- Modify: `e2e/promo-review.spec.ts:191-225` (labels/flows below)

**Interfaces:**
- Consumes: `Row.percent`, `batchPercent` from Task 2; `UiIcon` names (check `src/components/ui-icon.tsx` for available ones; add `retry`/`more`/`download` paths there only if missing).

- [ ] **Step 1: Width.** `.studio-split` columns → `clamp(360px,27vw,460px) minmax(0,1fr)`; medium breakpoint → `320px`.
- [ ] **Step 2: Action bar.** Replace `.batch-buttons` + `.rail-selection` button with one primary: `selected.length ? "Analyse selected (min(n,3))" : "Analyse next batch (next.length)"`; `Stop after current` beside it while running; `Retry failed (n)` (runs failed parsed rows, max 3) when `failedCount>0 && !running`. Drop the "Up to 3 episodes…" paragraph to a single fine-print line under the bar.
- [ ] **Step 3: Filter + selection row.** `filter` state `"all"|"todo"|"done"|"failed"`, chips as `aria-pressed` buttons labelled `All 5`, `To do 3`, … ("todo" = parsed && analysis not done/failed). Then `Select all` checkbox (selects all *visible* selectable rows) and `Clear` button (disabled when none selected). Running row always stays visible regardless of filter.
- [ ] **Step 4: Rows.** One line: checkbox · name + one pill · trailing action. Pills: show `Parsing…`/`Parse failed` only for those states, else only the analysis pill. Trailing action: idle → icon button `aria-label="Analyse <name>"`; failed → `aria-label="Retry <name>"`; done → `<details className="row-menu">` with `aria-label="More actions for <name>"` summary, containing `Download outputs` and `Re-analyse` (calls `analyse(row)`; checkbox for done rows stays disabled). Re-analyse keeps the old `outcome` until the new step resolves (only set `analysis/progress/percent` at start).
- [ ] **Step 5: Footer.** `Show leaderboard` (aria-pressed) moves to the bottom beside `Download all outputs` (disabled when no row has an outcome; file `promo-studio-${loaded.runId}-all-outputs.json`, body `{runId,showTitle,episodes:rows.flatMap(r=>r.outcome?[r.outcome.archive]:[])}`; reuse the Blob/link pattern from `downloadOutputs`).
- [ ] **Step 6: CSS** for `.rail-filters`, `.row-menu`, single-line rows (`grid-template-columns:auto minmax(0,1fr) auto`, actions 44×44 hit area), using existing tokens only.
- [ ] **Step 7: Update e2e.** `Select all left to analyse` → `Select all`; "Analyse selected" is now only rendered when something is selected — adjust the check at line 210; any `.rail-action` text clicks → the new aria-labels.
- [ ] **Step 8: Verify.** `bun run typecheck && bun test && bun run test:e2e` — all PASS. Then open `/studio` (run skill), load the 5-episode Soldier zip folder, confirm: ~8+ rows visible at 1080p, no bar in the rail, centre bar shows a % and only moves on step changes, mobile 390px has no horizontal scroll.
