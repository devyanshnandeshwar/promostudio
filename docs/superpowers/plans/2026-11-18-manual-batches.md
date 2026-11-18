# Manual Batches Implementation Plan

**Goal:** User-started batches of three update a show-wide promo leaderboard.
**Architecture:** Reuse ScriptWorkbench's serial queue, combineResults and rankCandidates. Add a leaderboard mode alongside the current episode view.
**Tech Stack:** Next.js, React, TypeScript, Bun and existing browser checks.
**Spec:** ../specs/2026-11-18-manual-batches-design.md

## Constraints and review focus

- At most three episodes per bulk click; no automatic next batch.
- Preserve results and failed archives; do not rank partial failed analyses.
- Never reanalyse completed episodes from batch controls.
- Provider/network failure pauses; script-specific input errors remain per row.
- Episode inspection and show-wide ranking must both remain reachable.
- Keep cooldown, privacy boundaries, rubric and tab-only storage.

## Steps

- [x] Add failing batch helper tests for provider/network pause with archives retained, and failed-result ranking exclusion. Run `bun test tests/batch-upload.test.ts` to prove RED.
- [x] Extend AnalysisStep stop outcomes and exclude failed results from ranking; run the same tests to prove GREEN.
- [x] Cap run requests at three; replace Analyse all with Analyse next batch; cap selected batches; skip failed rows by default. Add leaderboard navigation and preserve results during failures.
- [x] Extend `e2e/promo-review.spec.ts` with four successful episodes over two clicks, intermediate leaderboard updates, cross-episode ranking and overload pause/archive/retry checks.
- [x] Update README, run `bun run verify` and `bun run test:e2e`, review the diff and leave a fresh local preview running.

## Verification

- Initial helper tests: four failures before implementation; GREEN after.
- Independent read-only reviewer found provider NETWORK_ERROR/TIMEOUT were not paused and leaderboard navigation could retain filters. Added two streamed failure tests and a browser navigation regression; reproduced RED and verified GREEN for both findings.
- `bun run verify`: PASS, 144 tests / 563 assertions, typecheck, production build and privacy guard.
- `bun run test:e2e`: PASS, including max-three batches, selected-batch cap, incremental cross-episode ranking, overload pause, preserved archives, explicit leaderboard navigation and mobile fit. Synthetic responses only; no live inference needed.
- The expanded browser code exceeded the OS argument limit. The test harness now uses Playwright CLI’s supported `--filename` input.
- Local preview restarted at http://127.0.0.1:3000; results remain tab-only and provider availability is not guaranteed.
