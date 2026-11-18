---
target: text descriptions too small and unreadable
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
target_identity: "file:/home/devyansh/projects/kukuai/src/components/clip-detail.tsx"
target_fingerprint: "sha256:a8d8d2385c3e153075f49caef72415cf7955aa496f260db653c2d7064dd5e845"
target_path: /home/devyansh/projects/kukuai/src/components/clip-detail.tsx
timestamp: 2026-11-18T07-55-47Z
slug: src-components-clip-detail-tsx
---
# Promo Studio readability evaluation

Target: src/components/clip-detail.tsx, scoreboard-workspace.tsx and globals.css; Operate/Read surface.
Two independent assessments: visual design and detector/browser measurements, isolated until synthesis.

The warm paper palette, serif editorial titles and hook/ending rubric suit a script-review workspace. Reading scale favors headings and scores over sustained editorial judgment. Existing grouping, native filters, generous desktop spacing and mobile detail stacking work well.

## Priority issues

1. P1: Reading scale and truncation. Main decision descriptions are 13px (globals.css:142), headings 12px (:141); hook/ending paragraphs clamp to two lines (:143). Emotional explanations are 12px (:79), extended reasoning 13px (:83), heatmap caption 11px (:333). Status/model/timestamp text is 10–11px (:112, :120, :125, :126), with mobile candidate status 9px (:207). Use 16px/1.6–1.7 descriptions and analysis, 14px headings/captions, 13–14px meaningful metadata/status; remove decision-description truncation; keep readable paragraphs near 60–65ch. Suggested treatment: typeset.
2. P2: Mobile comparison. A 720px table (:110) sits inside roughly 310px of visible content at 390px viewport. Score is partially shown; later columns require horizontal scroll with little visual cue. Do not shrink type to fit. Keep clip, total and review state visible together or add explicit scrolling guidance; recheck the five-column rubric when increasing sizes. Suggested treatment: adapt.

## Contrast and detector

WCAG sRGB token contrast calculations for normal opaque text: muted on paper 5.36:1, surface 5.60:1, shelf 4.98:1. Accent: 5.48/5.73/5.10; ink: 13.35/13.94/12.41. These pass AA 4.5:1; small font size is not itself a contrast failure. Detector exited 0 with [] across clip-detail, scoreboard-workspace and script-workbench; it did not identify manually observed typography defects.

## Heuristics (provisional presentation assessment)

Visibility 3; real-world match 3; control 3; consistency 3; prevention 3; recognition 2; efficiency 2; minimalist design 3; error recovery 2; help 2. Total 26/40. These are design judgments, not measured usability results or a full interaction/accessibility audit.

## Persona flags

Low-vision reviewer: 9–13px explanations/states increase reading effort; mobile status shrinks further.
Distracted mobile editor: comparison information is outside the initial viewport, and clamped descriptions hide decision context.

## Scope and limits

Source and supplied synthetic desktop/mobile screenshots inspected. Fresh live tabs verified empty/unavailable states at desktop/mobile; saved populated results were unavailable. Live populated computed styles, expanded long-content cases, zoom/text-spacing and overlay injection were not verified; no overlay exists. No critique-only server started. No UI files edited, provider calls or review decisions submitted.

Questions skipped: 2 Priority Issues; user requested evaluation, and the readability direction is clear.
