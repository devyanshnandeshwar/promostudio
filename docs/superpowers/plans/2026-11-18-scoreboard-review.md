# Scoreboard and Review Implementation Plan

Goal: compare cuts without reading a long report; explicitly record human editorial decisions.
Spec: ../specs/2026-11-18-scoreboard-review-design.md

- [x] Test review-driven re-ranking, source-invalid and partial exclusions, and unchanged AI scores.
- [x] Implement shared review projection, upload review storage and local-only review route. Validate IDs/body, source records and review fields; reuse saved-show review writer.
- [x] Build full-width scoreboard and compact clip detail with full-analysis/source disclosures and local review form. Preserve model provenance and all substantive explanations.
- [x] Extend browser checks for scoreboard columns, disclosures, review status changes and mobile/keyboard behavior; keep public-demo checks read-only.
- [x] Update docs; run full verify, browser checks, mechanical design scan, desktop/mobile visual pass and independent review. Do not call a real model or record a real editorial approval during tests.

Verification: `bun run verify` passed (178 tests, typecheck, production build and privacy checks); production browser flow passed selection, filters, disclosures, saved/upload review decisions, reload persistence, exports, mobile layout, keyboard access and failure states. Desktop/mobile screenshots inspected; mechanical design detector returned no findings. Independent review found a saved partial-analysis ranking issue, fixed by projecting attempt completeness; the genuine interrupted-assessment regression failed before the fix and passed afterwards. Follow-up review found no remaining actionable issues. Public-demo browser verification also passed read-only controls, source evidence, exact exports, rejected-input recovery, mobile and keyboard checks. All inference fixtures are synthetic; no real provider calls or real editorial decisions were made.
