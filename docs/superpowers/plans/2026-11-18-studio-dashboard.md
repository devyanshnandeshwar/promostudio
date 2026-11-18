# Studio Dashboard Implementation Plan

> **For agentic workers:** Use native execution in this session for the approved layout change.

**Goal:** Keep episodes, candidate selection and clip evidence accessible together.
**Architecture:** Recompose existing components with CSS grid and a sticky inspector. Preserve state ownership and service contracts.
**Tech Stack:** Next.js, React, TypeScript, existing CSS.
**Spec:** docs/superpowers/specs/2026-11-18-studio-dashboard-design.md

## Global Constraints

No new dependencies, inference calls, data storage or API changes. Preserve public-demo restrictions, source separation, batch controls, loading/error states, exports and keyboard navigation. Existing uncommitted changes remain intact.

## Review Focus

- Long titles and model names must wrap inside narrow panels.
- Selecting a clip must update the inspector without removing the library.
- At mobile widths, selection focuses clip details and a return link reaches the library.
- Saved/upload source switching must retain the existing isolation.
- Expanded evidence/review controls must remain reachable in the sticky inspector.

## Tasks

- [x] Recompose the studio shell, upload/model toolbar and empty sidebar without changing handlers.
- [x] Split the scoreboard and detail into library/inspector columns. Keep rank, clip, total and human review in the table; the inspector retains detailed scores and model provenance.
- [x] Add scoped desktop/mobile CSS and direct list/detail navigation.
- [x] Extend the existing production browser flow with side-by-side, sticky inspector and mobile navigation assertions.
- [x] Run typecheck, tests, production build and browser flow. Inspect desktop/mobile captures; fix demonstrated defects in one batch.
