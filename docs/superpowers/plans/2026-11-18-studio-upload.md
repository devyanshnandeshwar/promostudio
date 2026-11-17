# Studio Upload Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The local studio opens blank with skeletons and accepts a show folder or one `.txt`. It lists each script's parse and analysis status, and offers Analyse all, Analyse selected and single-row Analyse.

**Architecture:**
- A new server endpoint, `POST /api/parse`, checks one script without any model call. It reuses `boundedForm` and `parseEpisode`.
- A browser-safe helper module classifies `/api/analyze` responses for a queue, and merges per-episode `Results` into one re-ranked `Results`.
- A new client component, `ScriptWorkbench`, owns the file list and the queue.
- `PromoBrowser` shows the workbench in local mode. It shows the prepared run only on request (`?run=saved`). The public demo is unchanged.

**Tech Stack:** Next.js 16 app router, React 19, zod, bun:test, Playwright CLI e2e.

**Spec:** `docs/superpowers/specs/2026-11-18-studio-upload-design.md`

## Global Constraints

- Free plan only. `/api/analyze` and its lock and cooldown stay unchanged. One analysis at a time.
- `.txt` only, UTF-8, at most `MAX_SCRIPT_BYTES` (256 KiB) per file.
- Public demo (`PUBLIC_DEMO=true`): behaviour unchanged, and `e2e/public-demo.spec.ts` passes unmodified.
- Styling: only the tokens and plain classes in `src/app/globals.css`. Square corners, Arial UI, Georgia display.
- Finished results live in the tab only. Show a `beforeunload` warning while a queue is active.

## Review Focus

- Folder with non-`.txt` files and nested subfolders: non-`.txt` files are counted as ignored, and nested `.txt` files are listed.
- `429 UPLOAD_COOLDOWN` mid-queue: the row shows "Waiting Ns", then analysis continues without user action (test in Task 2).
- Credential, free-plan or quota error: the queue pauses with one message, and the remaining rows stay Queued (test in Task 2).
- A file over 256 KiB or with invalid UTF-8 in a folder: that row shows Parse failed, and the rest still parse.
- Reload with `?run=saved`: the saved run opens again. Without it, the studio opens blank.

---

### Task 1: Parse endpoint

**Files:** Modify `src/lib/upload.ts`. Create `src/app/api/parse/route.ts`. Test in `tests/analyze-route.test.ts`.

**Produces:**
- `handleScriptParse(request:Request,bodyTimeoutMs:number):Promise<Response>`
  - 200: `{title:string,events:number}`
  - errors: `{error:{code,message}}`, with the same codes and statuses as `/api/analyze` input errors
- The input-error mapping in `handleEpisodeUpload`'s catch moves into one shared `inputFailure(error)`.

- [ ] Test `parse checks a script without inference`:
  - the fixture text returns 200, and `title` equals the fixture's EPISODE NUMBER
  - `00:99.00` returns 400 with code `INVALID_SCRIPT` and a message starting `Line `
  - an `https://evil.example` origin returns 403
  - `.pdf` returns 415
  - `fixture.calls` has length 0
- [ ] Run `bun test tests/analyze-route.test.ts` and confirm it fails because `handleScriptParse` is not exported.
- [ ] Implement it. The route uses `dynamic="force-dynamic"`, `runtime="nodejs"` and `POST` with `handleScriptParse(request,30_000)`.
- [ ] Run the test again and confirm it passes.

### Task 2: Batch helpers

**Files:** Create `src/lib/batch-upload.ts`, which must stay browser-safe: no `node:` imports. Test in `tests/batch-upload.test.ts`.

**Produces:**
- `QUEUE_STOP_CODES: Set<string>` = ACCESS_DENIED, MISSING_CREDENTIAL, FREE_PLAN_REQUIRED, UPLOAD_STORAGE, RATE_LIMITED, AUTHENTICATION.
- `type AnalysisStep = {kind:"wait";seconds:number} | {kind:"stop";message:string} | {kind:"failed";message:string;outcome:UploadOutcome|null} | {kind:"done";outcome:UploadOutcome}`. "done" means the outcome succeeded.
- `analyzeOnce(file:File,fetcher?:typeof fetch):Promise<AnalysisStep>`. It POSTs FormData `file` to `/api/analyze`.
  - 429: wait `Retry-After` seconds, or 60 if the header is missing.
  - 409: wait 10 seconds.
  - Other non-OK responses: `stop` if the code is in `QUEUE_STOP_CODES`, otherwise `failed`.
  - OK responses go through `readUploadResponse`. A failed outcome whose code is in `QUEUE_STOP_CODES` becomes `stop`.
  - A thrown network or timeout error becomes `failed` with the existing connection message.
- `combineResults(input:{showTitle:string;runId:string;total:number;results:Results[];failures:{episode:string;code:string}[]}):Results`
  - Candidates are concatenated and re-ranked with `rankCandidates(candidates,[],10)`.
  - `coverage` is `{total, succeeded: count of results with a successful episode, failed: failures.length, pending: the rest}`.
  - `rankingStatus` is `final` if succeeded equals total, `incomplete` if succeeded is 0, and `provisional` otherwise.
  - `reportId` is null.
- `compareNames(a:string,b:string):number`, using `Intl.Collator(undefined,{numeric:true})`.

- [ ] Tests:
  - 429 with `Retry-After: 42` gives `{kind:"wait",seconds:42}`.
  - 409 gives a 10-second wait.
  - 503 `MISSING_CREDENTIAL` gives `stop`. 400 `INVALID_SCRIPT` gives `failed`.
  - A streamed failed outcome with code `RATE_LIMITED` gives `stop`.
  - `combineResults` on two copies of `public/demo/results.json`, with distinct episode and candidate ids and the second copy's scores raised, ranks the higher one first. Coverage is `{total:3,succeeded:2,failed:1,pending:0}` and the status is `provisional`.
  - `compareNames("episode-2","episode-10")<0`.
- [ ] Implement, then run `bun test tests/batch-upload.test.ts` and confirm it passes.

### Task 3: Workbench UI and studio wiring

**Files:**
- Create `src/components/script-workbench.tsx`.
- Modify `src/components/promo-browser.tsx`, `src/app/studio/page.tsx` and `src/app/globals.css`.

**Consumes:** Task 1 (`/api/parse`) and Task 2 (everything).

- `ScriptWorkbench({onResults,onBusyChange}:{onResults:(results:Results|null)=>void;onBusyChange:(busy:boolean)=>void})`
  - Folder input (`webkitdirectory`, aria-label "Show folder"), file input (aria-label "Episode file"), and drag-drop. Dropped folders are read through `webkitGetAsEntry`.
  - Show name: the first `webkitRelativePath` segment, or the dropped directory name.
  - Parsing runs sequentially. The browser checks size and UTF-8 before POSTing to `/api/parse`.
  - Rows contain:
    - a checkbox, folder only
    - the name
    - Parsing: Parsing… / Parsed / Parse failed + message
    - Analysis: Not started / Queued / Waiting Ns / Analysing… / Done · N cuts / Failed + message
    - Analyse or Retry
    - Download outputs, when an outcome exists
  - Bulk actions: "Analyse all", "Analyse selected (n)", and "Stop after current" or "Resume". There's an estimate line ("N episodes · at least N minutes"), and a paused message with `role="alert"`.
  - A polite live region announces status changes.
  - A `beforeunload` warning is active while any row is queued, waiting or running.
  - Calls `onResults(combineResults(...))` whenever outcomes change. Loading a new set while busy asks with `confirm` first.
- `PromoBrowser({publicDemo,savedRun})`:
  - Initial source is `prepared` when `publicDemo||savedRun`, otherwise `upload`.
  - `/api/results` is fetched only while the source is `prepared`.
  - In local mode, the switch buttons are "Open saved show run" and "Back to your scripts". Each one sets `?run=saved` or clears it with `history.replaceState`.
  - The workbench stays mounted and is hidden while the saved run shows.
  - With no results, an `aria-hidden` skeleton workspace shows, labelled "Upload scripts to start".
  - The demo keeps its current `EpisodeUpload` panel.
- `studio/page.tsx` reads `searchParams.run` and passes `savedRun`.
- CSS: `.workbench`, `.dropzone`, `.script-table`, `.status-pill` variants, and `.skeleton*` built from `--shelf` and `--line`.

- [ ] `bun run typecheck` passes.

### Task 4: End-to-end checks and docs

**Files:** Modify `e2e/promo-review.spec.ts` and `README.md`.

- [ ] Landing: after the click to `/studio`, assert the dropzone and skeleton are visible and no article is shown. Click "Open saved show run", then confirm `?run=saved` is in the URL. The existing reloads then keep the saved run.
- [ ] Replace the old upload block:
  - "Back to your scripts", then set the episode file to the example, then wait for "Parsed", then click "Analyse". The article heading is `Night Platform — Episode 1`, and there is exactly one upload.
  - The "Download outputs" archive equals the expected one.
  - Switching to the saved run and back keeps the uploaded candidate.
  - With a mocked 400 `INVALID_SCRIPT`, the row shows the line message.
  - With the provider failure body, the row shows the provider message and "Analysis is incomplete".
- [ ] Folder: a temp folder `Synthetic Show/` holding the example, `notes.md` and `broken.txt`. Assert the show name "Synthetic Show", "1 other file ignored", and a Parse failed row.
- [ ] README: the studio opens blank. Use **Open saved show run** for `RESULTS_RUN_DIRECTORY`.
- [ ] Run `bun run verify`, `bun run test:e2e` and `bun run test:demo`, and confirm all pass.
