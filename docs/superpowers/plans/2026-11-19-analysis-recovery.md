# Analysis Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Automatically recover episode analysis across three configured Gemini projects, Groq and free OpenRouter models, with reconnectable jobs and preserved completed calls.

**Architecture:** Reuse the existing analysis pipeline through a structural model-run interface. A recovery run checkpoints validated requests and routes unavailable calls across approved providers; authenticated file-backed jobs expose create/status/resume/result endpoints. The workbench polls and stores only job IDs for recovery after reload.

**Tech Stack:** Existing Next.js 16.4.6, TypeScript, Bun, Zod, filesystem atomic writes/locks; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-19-analysis-recovery-design.md` (approved by user in chat).

## Global Constraints

- Free-only web inference; preserve legacy CLI defaults and public demo restrictions.
- Keep `GEMINI_API_KEY` backward compatible; slots 2/3 have independent project metadata and free confirmations.
- Keys never enter status responses, browser storage or artifacts.
- Two transport retries, two repairs per episode across routes; switching routes is separate and bounded by `(9 * W + 2) * R + 2` dispatches.
- Nine minutes of active work, 24-hour retention, one filesystem worker at a time.
- Refresh recovery depends on remaining local files; no new hosting purchases/deployment.
- Preserve the user's existing dirty work; no automatic commits or branch integration.

## Review Focus

- Concurrent duplicate creates/resumes must never dispatch twice; exercise real file locks.
- Unknown 429 metadata must not assert exhausted daily quota or invent a reset.
- Mixed-model assessment must preserve generation and assessment provenance through reviews/exports.
- Reload recovery must not lose previous completed episodes or require their source files in browser storage.
- Missing ephemeral files and credential changes must recover honestly without leaking secrets.

## Task 1: Recovery provider execution

Files: `src/lib/recovery-provider.ts`, `src/lib/model.ts`, `src/lib/model-catalog.ts`, `src/lib/model-options.ts`, provider tests.

Interfaces: expose `readRecoveryRoutes(preferred, env?)`; `RecoveryRun.create({directory, routes, availabilityDirectory, maxDispatches, onProgress?})`; structural run fields `id`, `artifactDirectory`, `failures`, `usage`, `save`, generic `request`; `lastRoute` for provenance; `RecoveryWaitingError` with sanitized message, `retryAt:number|null`, `requiresAction:boolean`. Checkpoints survive process reload, bind prompt/schema/messages and persist global budgets. Routes contain only env references and safe project identities, never secrets.

- [x] Add failing tests for three Gemini slots/project grouping, missing setup/duplicate keys, fallback, unknown 429, auth disable, preserved cached requests, global retry/repair/dispatch/active-time budgets and no fallback on terminal errors.
- [x] Run tests to establish expected failure.
- [x] Implement the minimal provider/configuration/checkpoint changes, reuse HostedModelRun and existing catalog validation.
- [x] Run provider tests and existing model/catalog tests; expect green.

## Task 2: File-backed episode jobs and provenance

Files: `src/lib/analysis-jobs.ts`, `src/lib/job-contract.ts`, `src/app/api/jobs/**`, `src/lib/analyze.ts`, `src/lib/contracts.ts`, `src/lib/upload.ts`, candidate detail/results readers as required, `tests/analysis-jobs.test.ts`.

Consumes Task 1's recovery run. Produces POST `/api/jobs?model=auto` with multipart file + `Idempotency-Key`; GET `/api/jobs/:id`; POST `/api/jobs/:id` to resume; DELETE `/api/jobs/:id` to stop dispatch; GET `/api/jobs/:id/result` for existing UploadOutcome. Status contract: version `analysis-job-v1`, id UUID, title, state queued/running/waiting/succeeded/failed/expired, message, percent, retryAt nullable timestamp milliseconds, requiresAction, expiresAt timestamp, error nullable. No full source in status.

- [x] Add failing tests for idempotent create/conflict, auth, invalid uploads, waiting/resume, concurrent worker exclusion, expiration, missing files and separate final outcome.
- [x] Run and confirm failure.
- [x] Implement authenticated routes and persisted state with existing upload checks, atomicJson/lockRun, and recovery run injection into analyzeEpisode; preserve old streaming caller.
- [x] Add backwards-compatible per-candidate generation/assessment provenance; verify saved-run/review/export integrity.
- [x] Run jobs/analyze/upload/review tests; expect green.

## Task 3: Browser recovery, setup instructions and integration

Files: `src/lib/job-client.ts`, `src/components/script-workbench.tsx`, `src/components/model-picker.tsx`, `src/components/candidate-detail.tsx`, client tests, e2e recovery test, `.env.example`, `scripts/check-build-privacy.ts`, `docs/hosted-studio.md`, `docs/gemini-keys.md`.

Consumes Task 2's job endpoints/contracts. Expose create/watch/reconnect/cancel client functions with bounded individual fetch timeouts. Persist only a bounded list of job IDs, restore server title/outcomes without Files, retain queued reload recovery and existing manual batch behavior. Manual selection is preferred first provider; Auto is default. Explain data can route to configured providers and show state/provenance accessibly.

- [x] Add failing client tests for poll/wait/resume/result, network disconnect/reconnect and expired records.
- [x] Implement browser job use and restore without changing the public demo streaming flow.
- [x] Document exact three-key/project/free-tier environment configuration, restart steps, provider fallbacks and ephemeral-host limitation; include every key slot in build privacy checks.
- [x] Run targeted tests, `bun run verify`, and browser flow with synthetic provider failure/recovery and reload; report any failures by name.
- [x] Obtain a fresh final review against the approved spec, resolve material findings and reverify changed behavior.

## Execution record

Ruling: execute in the current `codex/editorial-landing` workspace because approved behavior depends on substantial existing uncommitted changes; snapshot touched source before work and preserve all unrelated edits. Do not stash, create an incomplete worktree, commit or deploy.

Ruling: independent provider, jobs and browser file sets can be assigned separately under parallel-agent workflow with fixed contracts; dependencies integrate sequentially. No agent may edit another owner's files or perform git mutations.


## Verification and review record

- Baseline: 199 tests passed before implementation; existing user edits preserved.
- Provider/job/client regressions written and observed failing before fixes.
- Full suite, typecheck, production build and privacy guard pass; final command logs kept under `/tmp/kukuai-recovery-baseline/`.
- `e2e/analysis-recovery.spec.ts`: real synthetic Gemini generation, assessment rate limit, fallback Groq assessment, browser reload, one job/no repeated generation, model provenance and mobile layout pass.
- Existing `test:e2e` migrated its inference fixtures to job contracts and updated the inspector-side assertion to match current layout; passes.
- Fresh independent review found mixed known/unknown retry scheduling and model-scoped cooldown issues. Both fixed with red/green regressions and scoped re-review clean.
- Ruling: keep provider-supplied `retryAt` separate from scheduled `recheckAt`, so unknown resets recover automatically without an invented reset promise.
- Ruling: revalidate free-plan confirmation for saved jobs at execution; changed server setup cannot retain a stale free-only approval.
- No live inference, secret changes, commits, hosting purchases or deployment performed.

Final evidence: 236 tests passed; typecheck, production build/privacy guard, existing review browser flow, public demo browser flow and the synthetic refresh/fallback flow passed. Keys were not added and the service was not deployed.
