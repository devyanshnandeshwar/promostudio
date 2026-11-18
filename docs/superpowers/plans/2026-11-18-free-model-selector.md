# Free Model Selector Implementation Plan

Goal: use Gemini or compatible OpenRouter free models from the local studio.
Spec: ../specs/2026-11-18-free-model-selector-design.md

- [x] Add tests proving catalog excludes paid, incompatible and undersized models, selection rejects missing/unlisted models, and OpenRouter requests require zero prices and strict JSON.
- [x] Add shared picker contract, server catalog resolver and local-only models endpoint. Extend the model adapter/archive contract for OpenRouter free variants.
- [x] Add picker UI and pass the frozen selection with each batch request. Record per-candidate model and mixed-run identity without altering ranking.
- [x] Update environment template, privacy guard and setup instructions. Run unit/type/build/privacy checks and deterministic browser workflow. No live model call or credential creation.

Review focus: forged paid IDs, changed prices, catalog errors, missing keys, model identity mismatches, mixed-model leaderboard provenance and selector changes mid-batch.

Verification: catalog tests RED before implementation; focused tests GREEN. Full verify/build/privacy and production browser workflow PASS with synthetic model responses. Live public catalog lookup returned six compatible free models plus Gemini. Independent read-only review found no actionable issues. No live inference or credential creation performed; provider advertised capabilities and capacity remain unverified until a user-selected call. Local preview restarted on port 3000.

## Reasoning-only response follow-up

Baidu returned HTTP 200 with finish_reason length, null content, 4,096 completion/reasoning tokens and zero visible tokens. The adapter had misclassified this as refusal. Live catalog marks Baidu and Liquid mandatory reasoning; exclude those from this bounded workflow, disable optional reasoning when supported, and classify truncated empty output as INCOMPLETE_OUTPUT with an actionable paused-batch message. Four regression tests RED before the fix, GREEN after; full verify passes 153 tests, build/privacy and browser workflow. One bounded live invented JSON protocol check with inclusionai/ling-3.2-flash:free succeeded, finish_reason stop, zero reasoning tokens, provider-recorded cost 0; artifacts in ignored runs/free-protocol/683a3985-936b-4d51-826e-799908adfd6b. No private screenplay was transmitted by this check and full-episode editorial quality is not established.
