# Studio upload workflow — design

Date: 2026-11-18 · Status: draft, awaiting approval

## Intent

Today `/studio` opens straight into a saved show run, read from `RESULTS_RUN_DIRECTORY`. Its upload box takes one `.txt` episode at a time. The new studio starts empty. The person brings their own scripts, either a whole show folder or one episode. They see whether each script loaded, then choose what to analyse. Promo cuts appear as analyses finish.

## What the person sees

Approved mockup: `.superpowers/brainstorm/621126-1794941016/content/studio-flow.html`.

### 1. Studio opens, nothing uploaded

- The upload area is the only live control. It reads "Drop a show folder or one .txt episode", with two buttons: **Choose folder** and **Choose file**. Drag and drop works for both.
- The rest of the workspace (episode list, promo shortlist, cut details) is skeleton blocks. These are grey placeholder shapes laid out where the real sections will load.
- Nothing is fetched from `/api/results` on open.

### 2. A folder is loaded

- **Show name** = the folder's name, taken from the first segment of `webkitRelativePath`. The scripts don't contain a show name. The real show only says `EPISODE NUMBER: Episode 5`.
- Under the name: a summary line, for example "50 files · 49 parsed · 1 failed".
- One row per `.txt` file, in natural filename order (`episode-2` before `episode-10`). Each row has:
  - a checkbox
  - the episode name, from the `EPISODE NUMBER` line, or the filename if parsing failed
  - **Parsing** status: Parsing… / Parsed / Parse failed. A failure shows the first diagnostic, for example "Line 41: missing timestamp".
  - **Analysis** status: Not started / Queued / Waiting for cooldown (with seconds left) / Analysing… / Done · N cuts / Failed, with its message
  - a row action: **Analyse** when not started, **Retry** when failed
- Bulk actions: **Analyse all** (every parsed episode not already done), **Analyse selected (n)**, and **Stop after current**.
- A file that failed to parse can't be selected or analysed.
- Non-`.txt` files in the folder are skipped and counted, for example "3 other files ignored".

### 3. A single `.txt` is loaded

- The episode name from `EPISODE NUMBER`, its parse status, and one **Analyse** button.
- No show name and no list.

### 4. As analyses finish

- The existing studio views take over the skeletons: the candidate library, filters, cut details and **Download review JSON**.
- They show one combined result for everything analysed so far in this upload. The shortlist is re-ranked across episodes with the existing `rankCandidates` (`src/lib/rank.ts`), with limit 10, the same as single uploads.
- Coverage reads "succeeded / total parsed".

Loading a new folder or file replaces the current one. If analysis is running, ask first.

## How it works (decided)

- **Parsing is a server check with no model call.** `parseEpisode` uses `node:crypto`, so it can't run in the browser. Add a parse-only endpoint, `POST /api/parse`. It reuses `boundedForm` and the access check from `src/lib/upload.ts`, then calls `parseEpisode`. It returns the episode title, or the first three diagnostics in the same format `/api/analyze` already uses. The browser keeps the existing size and UTF-8 checks before sending. There's no lock or cooldown, because it makes no model call.
- **Analysis reuses `/api/analyze` unchanged, one episode at a time.** The server already allows one analysis at a time (`409 UPLOAD_BUSY`) and enforces a 60-second gap between starts (`429 UPLOAD_COOLDOWN` with `Retry-After`). The browser runs a queue:
  - send the next episode
  - on 429, show the countdown, wait `Retry-After`, and send again
  - on 409, wait and retry
  - on any other failure, mark the row Failed and move on
  - one failed episode never stops the queue and never discards finished results
- **The time cost is shown before starting.** Each episode takes at least about a minute because of the cooldown, plus its analysis time. **Analyse all** states the estimate ("50 episodes · at least 50 minutes") before it starts.
- **Styling follows the current studio.** Use the tokens in `src/app/globals.css` (`--paper`, `--ink`, `--muted`, `--line`, `--accent`, `--surface`, `--shelf`) and the existing plain-class CSS in that file. Use Arial for UI, Georgia for display emphasis, square corners, and the existing button and `quiet-button` styles. Skeletons use `--shelf` with a `--line` edge. Any shimmer is already switched off by the existing `prefers-reduced-motion` rule.
- **Accessibility:** status changes go to a polite live region. The row checkboxes and actions are real form controls. Skeletons are `aria-hidden` with one visible "Upload scripts to start" label.

## Goals

- From an empty studio to seeing which scripts loaded takes one action.
- The person controls what is analysed: all, a chosen set, or one at a time.
- Every file's parse and analysis state is visible at all times.

## Non-goals

- Detecting scripts from two different shows. The user ruled this out.
- Running analyses in parallel or bypassing the free-plan cooldown.
- PDF, DOCX or subtitle input.
- Editing scripts in the app.

## Anti-goals (a failure even if it works)

- Any paid inference, or any change to the free-plan guard.
- Private scripts leaving this computer, or showing up in build output.
- Losing finished episode results because a later episode failed.

## Constraints

- 256 KiB per file, UTF-8 `.txt` only (`MAX_SCRIPT_BYTES`).
- Groq Free Plan: one analysis at a time, 60-second cooldown, several minutes per episode.
- Uploaded run artifacts are kept 24 hours under `runs/uploads` (existing behaviour).

## Left to the builder

- Component split. `promo-browser.tsx` is already dense, so a separate upload/queue component like `episode-upload.tsx` fits.
- Exact skeleton shapes and copy wording, within the mockup.
- Natural-sort implementation (`Intl.Collator` with `numeric:true` is enough).

## Calls made by Claude (check these)

- **Per-episode raw download stays.** Each Done or Failed row keeps a "Download outputs" action for that episode's `outcome.archive`. The `INVALID_STRUCTURED_OUTPUT` message promises this file, so dropping it would break that promise.
- **Errors that hit every episode pause the queue.** These are `MISSING_CREDENTIAL`, `FREE_PLAN_REQUIRED`, `RATE_LIMITED` and `AUTHENTICATION`. The queue shows one message, and remaining rows stay Queued. **Resume** continues the queue. Only failures specific to one episode mark that row Failed and move on.
- **The combined review JSON is built in the browser.** It has a generated `runId` and `reportId: null`, and no server copy. `rankingStatus` is `final` only when every parsed episode succeeded, and `provisional` otherwise, so the banner says "This is not a complete-show ranking".
- **Files in subfolders are included.** A dropped folder takes its name from the dropped directory entry.

## Decided by the user (2026-11-18)

- **Saved show run: keep it, behind a button.** The local studio opens blank. A small "Open saved show run" control loads the prepared run from `/api/results`. It reuses the existing loading, empty and error states and the existing switch back to the upload. `/api/results` stays, since the `render.yaml` health check uses it. The README and `e2e/promo-review.spec.ts` gain one click to reach the saved run.
- **Public demo: keep it as it is.** With `PUBLIC_DEMO=true`, the studio still opens on the recorded Night Platform result, and the existing single-example upload stays. The blank start, folder upload and `/api/parse` apply only to the local app. `e2e/public-demo.spec.ts` should pass unchanged.
- **Reload during analysis: warn, and results are lost.** While any analysis is queued or running, a `beforeunload` warning asks before leaving. Finished results live only in the open tab. The per-episode raw downloads and the server's 24-hour `runs/uploads` copies are the only record. Restoring results after a reload is a non-goal.
