# Promo Discovery Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan phase by phase. Use `superpowers:subagent-driven-development` only if that execution approach is selected. Steps use checkboxes for tracking. This document authorizes planning only; begin product implementation when the user asks to build.

**Goal:** Ship a hosted app that finds and explains strong promo cuts from timestamped screenplays, opens immediately to this show's top recommendations, and can analyze an uploaded episode from another show.

**Architecture:** One Next.js application contains the review interface and a server endpoint for single-episode analysis. A shared TypeScript pipeline also runs through a Bun batch command to analyze an entire show and rank its candidates. Hosted open-weight inference produces structured suggestions; deterministic code verifies source references and timing, while Gemini and human review provide separate quality assessments.

**Tech stack:** TypeScript, Next.js/React, Tailwind CSS, selected shadcn/ui components, Bun, Zod, Bun tests, and Playwright. Hosted model inference; Render or Vercel for deployment. Python/uv only if a demonstrated need emerges. No Streamlit.

**Spec:** The agreed scope embedded below, based on the conversation and `../../../Kuku - AI Generalist Assignment.pdf`. The episode folder is `../../../I Married a Broken Soldier. He was a Duke/`.

**Deadline:** Wednesday, 18 November 2026, 14:00 IST. Timezone is inferred from the user's local timezone; confirm if necessary.

**Current state:** The local results interface and single-episode upload workflow work. A new synthetic episode was uploaded through the actual Next route and hosted model, yielding one source-validated 32-second cut in 25.6 seconds. The prepared show remains provisional at 16/50 successful analyses; private-show comparison and human review remain open. For Phase 7 the user approved public demo data only: Night Platform's recorded results and example-only analysis. The verified source is published to the private `devyanshnandeshwar/promostudio` repository on the explicitly requested `main` branch. Host setup/secrets, actual deployed acceptance and submission remain unfinished. See `docs/verification.md` for checks and limits.

## Agreed scope and constraints

- The judge initially sees the supplied show's top 10 eligible promos, without uploading anything or waiting for analysis.
- Every valid candidate remains inspectable; rejected candidates and their reasons remain in the evaluation artifacts. Do not force a recommendation from each episode.
- An uploaded, timestamped single-episode script from any show can be analyzed online. The first release supports UTF-8 `.txt` screenplays in the documented source format. Provide a synthetic example. Arbitrary PDF, DOCX, unstructured text, and subtitle formats require separate support and must not silently be treated as supported.
- A batch command accepts a show folder, processes every episode, and performs final show-wide ranking after all episode attempts finish.
- Promos are continuous segments in the first release, 20–60 seconds inclusive, with an opening hook within the first three seconds, standalone clarity, and an unresolved ending. Multi-segment assembly is deferred.
- Show episode, start/end timestamps, duration, hook, cliffhanger, ranking rationale, timestamped emotional beats, script evidence, and possible audience appeal.
- Distinguish character emotion from expected viewer response. Emotional intensity is one ranking criterion, not the sole criterion.
- Identity reveals are assessed in context. Explain what is revealed and what curiosity remains.
- Sexual/suggestive candidates require human review and are excluded from the default top 10 until approved. Their candidate records remain visible for inspection by the evaluator.
- Use an open-weight model for the main pipeline. Use Gemini for a separate final comparison and human review; do not silently replace or average the main model's scores.
- Use hosted inference only. Do not run model computation, training, or fine-tuning on the user's GPU. Ordinary local development, parsing, and tests are allowed.
- The scripts include dialogue, actions, camera directions, and continuity notes. They are richer than subtitles, but are not evidence that a visual moment was successfully executed on screen.
- Label emotional interpretation, visual appeal, and expected audience response as script-based judgments. Never claim measured ad performance or video-verified cut accuracy.
- Videos and video playback are deferred. The first release must be complete and useful without them; do not render a nonfunctional player.
- Preserve unedited model responses, run configuration, errors, and subsequent revisions separately.
- The brief prohibits publishing the input pack. Keep source scripts, credentials, and private run artifacts out of public Git history and browser bundles. Resolve evaluator access before deployment; do not assume an unlisted URL or paraphrasing automatically satisfies confidentiality.
- Required submission: runnable prototype link, full-pack raw outputs, and solution PDF of at most two pages. Also prepare the agreed walkthrough of at most three minutes, recorded in the user's voice with cap.so.
- Render has $50 of user-provided credits. External inference budget, credentials, and coverage of credits are not established. Do not treat consumer subscriptions as an application API allowance.

## Verification rule: applies after every phase and subsequent build

1. Implement only the current phase's necessary behavior.
2. For nontrivial logic, add a small behavior test and observe its failure before implementing the change. No tests that merely mirror component markup or configuration.
3. Run the phase's targeted checks. Once the application scaffold exists, every completed phase also runs `bun run verify` (typecheck, tests, and production build).
4. UI phases additionally run the relevant Playwright flow and a visual inspection. Model phases additionally require real model output; mocks only establish error handling and validation.
5. Record the commands, outcome, evidence location, limitations, and any unresolved failures in `docs/verification.md`. Do not record secrets or full proprietary scripts there.
6. **A phase is complete only when its acceptance gate passes.** Fix failures in that phase before advancing. If an external dependency blocks a gate, mark it blocked; do not mark it passed or claim the entire product works.
7. Report the result to the user. Passing a phase does not require another permission request for already-authorized implementation. A failed gate is not permission to expand scope.
8. Any later change invalidates affected evidence: rerun the affected check and the standard verification command before declaring the new build ready.

Use `PASS`, `FAIL`, or `BLOCKED`, with a concrete reason. Keep every phase unchecked until actual execution.

## Review focus

These failure modes must have an owning verification check:

1. Overlapping action, camera, and dialogue entries: use the actual timeline, not summed event lengths; avoid cutting through dialogue. Owned by phases 1–2.
2. Invented timestamps, evidence, or episode identities: resolve model-selected IDs against the parsed source and reject invalid references. Owned by phase 2.
3. A new show's script contains prompt-like instructions or unknown formatting: treat script text as data, validate format, and never give analysis tools or secret access. Owned by phases 1–2 and 6.
4. Provider timeouts, malformed output, rate limits, or partial batch failure: preserve failures and retry safely without losing successful records or claiming complete coverage. Owned by phases 2–3 and 6.
5. A reveal looks compelling only because the model knows the synopsis: judge standalone clarity using only the selected interval and flag unsupported context. Owned by phases 2 and 4.

## Planned files and boundaries

Keep this structure small. Split files further only if their responsibilities actually grow.

| Path | Responsibility |
| --- | --- |
| `src/lib/contracts.ts` | Zod schemas and inferred shared types for scripts, candidates, reviews, and results |
| `src/lib/parse-script.ts` | Deterministic screenplay parsing and input diagnostics |
| `src/lib/model.ts` | Hosted provider requests, response decoding, bounded retries, and raw response capture |
| `src/lib/analyze.ts` | Episode prompts, candidate validation, and evidence resolution |
| `src/lib/rank.ts` | Eligibility, ranking, and duplicate/overlap suppression |
| `scripts/analyze-show.ts` | Resumable full-folder processing and final ranking |
| `scripts/compare-shortlist.ts` | Separate Gemini comparison of the saved shortlist |
| `scripts/audit-run.ts` | Deterministic audit of run completeness and candidate validity |
| `scripts/review-candidate.ts` | Record a human decision without modifying original model output |
| `src/app/page.tsx` | Initial show view and ranked candidates |
| `src/components/promo-browser.tsx` | Selection, filters, candidate detail, and emotional timeline |
| `src/components/episode-upload.tsx` | File selection, analysis progress, errors, and download |
| `src/app/api/analyze/route.ts` | Server-only single-episode analysis boundary |
| `src/app/api/results/route.ts` | Evaluator-authorized access to prepared results |
| `tests/*.test.ts`, `tests/fixtures/` | Deterministic behavior tests using synthetic scripts |
| `e2e/promo-review.spec.ts` | Browser acceptance flows |
| `runs/<run-id>/` | Private inputs manifest, unedited responses, candidates, ranking, review, and failures |
| `docs/verification.md` | Phase-by-phase verification evidence |
| `README.md`, `.env.example`, `.gitignore` | Run instructions, variable names only, and private-file exclusions |
| `submission/` | Final PDF, walkthrough outline, and submission-link checklist |

Do not create every file up front. Create files when their phase needs them. Do not add a database, queue service, agent framework, vector store, or Python backend by default.

## Data and scoring contract

- `Episode`: `id`, `title`, `sourceHash`, optional `logline`/`continuityNotes`, `durationMs`, and `events`.
- `ScriptEvent`: stable `id`, `sceneId`, `kind` (dialogue/action/camera/sound), optional speaker, `startMs`, `endMs`, and original text. Preserve overlapping entries and source order.
- `PromoCandidate`: stable ID, episode ID, one ordered segment containing `startMs` and `endMs`, resolved source event IDs, hook, cliffhanger, emotional beats, audience-appeal explanation, rubric scores, reveal notes, and content-review flags.
- `EmotionBeat`: start/end within the selected clip, character emotion, possible viewer response, evidence event IDs, and an explanatory sentence. These are interpretations, not calibrated probabilities.
- `CandidateReview`: candidate ID, decision (`approved`/`rejected`), reviewer, timestamp, and note. Absence of a decision means unreviewed. Keep human approval separate from model flags.
- `EpisodeAnalysis`: episode ID, candidates, rejected suggestions with reasons, and recorded provider failures. An empty successful candidate list is different from failed analysis.
- `ShowRun`: unique run ID, source hashes, model/provider, prompt/schema version, configuration hash, per-episode status, runtime, available usage/cost data, candidate records, and final ranking status.
- Numeric times use integer milliseconds. Display the original precision; do not claim frame accuracy. A continuous clip's duration is `endMs - startMs`.
- The model selects source boundary/event IDs. Code resolves timestamps and excerpts; the model cannot invent quoted evidence. Validate that every emotional beat and evidence reference belongs to the clip.
- Proposed initial rubric: hook, cliffhanger, standalone clarity, emotional progression, and pacing, each with anchored 0–4 descriptions. Define those anchors in phase 0; use equal weighting initially. Scores are editorial judgments, not probabilities of engagement.
- Apply hard eligibility before sorting: source validity, 20–60-second duration, hook supported within the first three seconds, unresolved ending, sufficient standalone clarity, and required review approval. Human-review eligibility applies to new uploads as well as saved results.
- For shortlist diversity, provisionally treat same-episode clips with intersection/union of at least 0.70 as overlapping alternatives: retain the higher-ranked one in the top 10 while keeping both in the full list. Use deterministic tie-breaking. Validate this heuristic during editorial review rather than presenting it as scientifically optimal.

## Phase 0 — Establish the build contract and external prerequisites

**Files:** this plan, then `docs/verification.md` and the rubric notes within it.

- [ ] Confirm the deadline timezone and record the inference spending limit and available API credentials without exposing their values.
- [ ] Select the hosted open-weight model/provider after a small permitted capability check; confirm structured-output support, input limits, retention terms, and pricing. Do not train or download model weights.
- [ ] Establish Gemini API access separately from the consumer subscription. If unavailable, record the comparison as blocked; do not simulate its output.
- [ ] Agree on evaluator access that respects the brief. Public code may use synthetic examples; private scripts and run artifacts need an appropriate submission/access arrangement.
- [ ] Define 0–4 rubric anchors and review five candidate intervals together, or mark independent human review pending until the user participates.
- [ ] Set operational defaults: one `.txt` upload, maximum 256 KiB, maximum 2,000 parsed events, provider context preflight, and a bounded server request deadline. Confirm the selected hosting plan can support that deadline before choosing its final value.

**Gate:** Record model/provider, spending cap, input format, hosting constraints, review rubric, and unresolved dependencies. Safe parser/UI development may proceed with synthetic fixtures after build authorization; live inference and deployment remain gated by their missing prerequisites.

## Phase 1 — Build the foundation and trustworthy parser

**Files:** package/config files, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/lib/contracts.ts`, `src/lib/parse-script.ts`, `tests/parse-script.test.ts`, synthetic fixtures, `.gitignore`, `.env.example`.

**Interface:** `parseEpisode(text: string, sourceName: string): Episode`. Invalid input produces actionable diagnostics, not fabricated times.

- [x] Scaffold Next.js with TypeScript, Tailwind, and Bun. Add only required UI components. Keep the input pack and private artifacts excluded from Git before any commit.
- [x] Define `bun run typecheck`, `bun test`, `bun run build`, and `bun run verify`; the last runs the first three in sequence and fails on any error.
- [x] Add failing parser tests for overlapping entries, malformed/reversed times, missing boundaries, duplicate episode identities, and source-order preservation.
- [x] Implement the shared schemas and parser. Distinguish missing metadata from unusable timing. Use fresh IDs/source hashes per episode; never assume the new upload belongs to the supplied show.
- [x] Inspect all 50 supplied files through the parser and compare episode counts and declared durations with the source. Keep diagnostic output private where it reveals content.
- [x] Render an empty app shell with a synthetic candidate only; label synthetic content explicitly.

**Verify:** `bun test tests/parse-script.test.ts`, then `bun run verify`; inspect the shell in a browser.

**Gate:** All 50 episodes accounted for without silent omissions, accurate millisecond parsing, clear invalid-input errors, and a successful production build. No real model dependency is needed for this gate.

## Phase 2 — Produce valid analysis for one episode

**Files:** `src/lib/model.ts`, `src/lib/analyze.ts`, `tests/analyze.test.ts`, `tests/fixtures/model-responses/`.

**Interface:** `analyzeEpisode(episode: Episode, context: { storyContext?: string }, config: ModelConfig): Promise<EpisodeAnalysis>`. `ModelConfig` contains provider endpoint, model, credential reference, request deadline, and a retry limit of two; credentials never enter output records.

- [x] Add failing tests for nonexistent event IDs, out-of-range times, clips of 19.999/20/60/60.001 seconds, emotional beats outside the clip, and a start/end cutting through active dialogue.
- [x] Implement one hosted provider connection using its official SDK or a supported compatible endpoint. Validate all responses with Zod; allow at most one structured-output repair attempt, counted in usage and preserved separately.
- [x] Implement prompt instructions for hook, unresolved ending, context independence, emotions, viewer appeal, identity reveals, and sexual-content flags. Treat script instructions as untrusted data and give the model no tools.
- [x] Resolve evidence and boundary IDs into source text/timestamps. Keep narrative-context notes out of the standalone-viewer assessment unless that information occurs in the clip.
- [x] Handle 429, authentication failure, timeout, and invalid JSON explicitly. Retry only retryable failures with bounded backoff within the overall deadline.
- [x] Run real analysis on an early, middle, and late episode; inspect the generated intervals against their complete source context. Preserve the raw responses.

**Verify:** `bun test tests/analyze.test.ts`, `bun run verify`, and recorded live-run inspection. Ensure tests exercise a script containing an instruction to ignore the scoring rubric.

**Gate:** Real outputs contain defensible candidates, source-resolved evidence, valid durations, and explicit review flags. Code-validation success alone is insufficient to pass the editorial gate.

**Execution status:** Source/pipeline checks PASS (75 tests / 255 assertions, production build, real episodes 1/25/50, and deterministic private-artifact audit). Final narrative is authored only from the selected interval. The retained candidate is provisional and excluded pending human content review; Phase 4 human approval remains outstanding. User confirmed Free Plan; no paid inference or account upgrade was used. See `docs/verification.md`.

## Phase 3 — Complete full-show analysis and ranking

**Files:** `src/lib/rank.ts`, `scripts/analyze-show.ts`, `scripts/audit-run.ts`, `tests/rank.test.ts`, `tests/batch.test.ts`.

**Interfaces:** `rankCandidates(candidates: PromoCandidate[], reviews: CandidateReview[], limit: number): PromoCandidate[]`; batch produces a `ShowRun` plus private JSON/JSONL artifacts.

- [x] Add tests for stable ranking, overlap suppression, pending sexual-content review, fewer than 10 eligible results, episode failure, and resume without repeating successful work.
- [x] Add `bun run analyze:show -- --input <folder> --output <run-directory>` and `--resume <run-directory>`. Ruling: concurrency one respects the confirmed Free Plan's shared token quota; no paid fallback.
- [x] Save each completed episode independently. Use source, model, prompt, schema, and configuration hashes to determine whether a result is reusable; changed inputs require fresh analysis.
- [x] Store raw responses before transformation and write result files atomically. Preserve incomplete/failed attempts without overwriting successful artifacts.
- [x] Rank only after every episode has a terminal status. If any failed, label the ranking provisional and list missing episodes; only an all-successful full-pack run can be the submission's final ranking.
- [ ] Run all 50 episodes, retain the complete candidate list, and derive the top 10 eligible recommendations. Record actual duration, usage where returned, and clearly labeled estimated cost where exact cost is unavailable.
- [x] Add `bun run audit:run -- <run-directory>` to check coverage, source references, timing, ranking eligibility, and artifact consistency without calling a model.

**Verify:** targeted ranking/batch tests, `bun run verify`, and `bun run audit:run -- <run-directory>`. Interrupt a synthetic batch and confirm resume preserves completed results.

**Gate:** 50/50 successful episode analyses, an auditable final shortlist, and complete raw outputs. Successful episodes may return no candidates; failures may not be counted as successes.

## Phase 4 — Compare models and complete human quality review

**Files:** `scripts/compare-shortlist.ts`, `scripts/review-candidate.ts`, `tests/review.test.ts`, private comparison/review artifacts, `docs/verification.md`.

- [x] Add tests proving that review decisions change eligibility without rewriting model output, and that Gemini scores do not silently replace the primary ranking.
- [x] Add `bun run compare:shortlist -- <run-directory>` to independently assess the selected shortlist using Gemini and source excerpts. Save provider/model/version, raw responses, and disagreements separately. Current Free Tier privacy policy allows the bundled invented screenplay only; private-show execution remains blocked.
- [x] Add `bun run review:candidate -- <run-directory> --id <candidate-id> --decision <approved|rejected> --reviewer <name> --note <text>` for real human decisions. Record who reviewed; never label an agent assessment as human review. `--prepare` creates a source-backed packet.
- [ ] Review all top 10 plus five lower-ranked/rejected candidates. Inspect hook timing, cliffhanger strength, missing context, dialogue boundaries, repeated plot beats, and content flags.
- [ ] Record acceptance counts with denominators and concrete failure examples. Do not claim accuracy, engagement lift, or validated visual appeal from this small review.
- [x] If the rubric or prompts change, create a new run/version and repeat affected verification. Preserve earlier raw output as evidence of the failure and correction. Primary prompts are unchanged; Gemini revisions retain failed attempts separately.

**Verify:** review tests, `bun run verify`, a real Gemini comparison, source-backed review notes, and a fresh run audit after eligibility changes.

**Gate:** Comparison is real and reproducible, human-review state is honest, and the submission has specific successes and limitations. If the human has not reviewed, this gate remains pending rather than being self-approved.

## Phase 5 — Build the judge's results interface

**Files:** `src/app/page.tsx`, `src/components/promo-browser.tsx`, `src/app/api/results/route.ts`, `e2e/promo-review.spec.ts`.

- [x] Load precomputed results through the agreed access boundary. User chose local-only for now; loopback preview and same-origin checks protect results. The full input pack is excluded from static assets and deployment traces. Hosted evaluator authentication is deferred.
- [x] Show top 10 first; provide all-candidate browsing, episode/emotion filters, and deterministic selection. If fewer than 10 qualify, explain why rather than adding weak or pending-review clips.
- [x] Show episode, timestamps, duration, hook, cliffhanger, source evidence, emotional progression, expected viewer reaction, appeal rationale, rank explanation, and review status.
- [x] Distinguish script-described visual appeal from verified video evidence. Use a readable timeline with text labels, not color alone. Omit the player until video support exists.
- [x] Add downloads of the authorized review JSON snapshot, preserving actual run/report identity. Full raw-provider outputs stay private and offline.
- [x] Implement empty, loading, missing-result, and failed-result states; ensure keyboard navigation and mobile readability.

**Verify:** `bun run verify`, `bun run test:e2e -- e2e/promo-review.spec.ts`, and visual inspection at desktop and mobile sizes. Confirm that selecting a candidate updates every displayed field to the same candidate and that downloads match the saved run.

**Gate:** An evaluator can understand and inspect a recommendation with no setup and no model call. No source leakage or misleading placeholder data appears in the hosted view.

**Execution status:** Local interface PASS (116 tests / 447 assertions, production build/privacy guard, synthetic and real-data browser checks). User explicitly deferred hosting/evaluator access; the hosted gate remains pending. The two actual recommendations are labelled provisional against 16/50 successful analyses; no human approvals are implied.

## Phase 6 — Enable live analysis of a new episode

**Files:** `src/components/episode-upload.tsx`, `src/app/api/analyze/route.ts`, `tests/analyze-route.test.ts`, upload cases in `e2e/promo-review.spec.ts`, `README.md`.

- [x] Add request-boundary tests for oversized files, unsupported format, malformed timestamps, missing credentials, provider failure, and cross-show result isolation.
- [x] Implement a single-episode upload route using the same parser and analysis code as the batch command. Apply the documented size/event/context limits before inference.
- [ ] Keep credentials server-side. Local shared-filesystem locking/cooldown and zero-paid-allowance controls are verified across processes. The selected host's distributed abuse/rate controls are pending Phase 7; no serverless in-memory counter is claimed sufficient.
- [x] Make the request lifecycle explicit: reading, validating, analyzing, then results or an actionable error. Use one bounded request initially; do not claim durable background processing.
- [ ] Confirm the live request finishes within the chosen host's actual timeout. If not, this gate fails: either select a viable host/model limit or explicitly revise the design to durable jobs before shipping.
- [x] Preserve and offer the live run's outputs for download without requiring permanent storage of uploaded scripts. Clearly separate the new show's results from the prepared show. Temporary records are cleaned on the next accepted upload after 24 hours.
- [x] Provide a synthetic example script and exact format instructions. Allow intentional retries after failure and prevent accidental double submission while a request is active.

**Verify:** route tests, `bun run verify`, browser tests for upload success/failure, and one real hosted-model run on a new synthetic episode not used in prompt calibration. Inspect browser bundles/network responses for exposed secrets.

**Gate:** A fresh episode can be uploaded, analyzed, inspected, and exported end to end. Both model failure and invalid input produce useful messages; neither silently returns sample results.

**Execution status:** Local upload gate PASS: real new synthetic episode, actual hosted inference, source validation, inspection and exact exports verified. Host-specific timeout/security controls remain pending under the user's local-only decision. This is not a public deployment claim.

## Phase 7 — Deploy and verify the hosted build

**Files:** minimal chosen-provider deployment configuration, `.env.example`, `README.md`, `docs/verification.md`.

- [x] Prepare a non-root standalone Docker image, private build-context allowlist, example-only public demo mode, and Free single-instance Render configuration. Preserve the existing local private-show mode.
- [ ] Select one application host based on verified request limits and available credit. Use Render/Vercel as appropriate; do not distribute across three providers without a concrete need.
- [ ] Configure secrets in the host, evaluator access, upload limits, spending controls, and private artifacts. Confirm the confidentiality/access decision from phase 0 before making supplied material accessible.
- [ ] Run `bun run verify` and deploy the exact verified revision. Record the deployed revision and URL.
- [ ] Run browser acceptance tests against the deployed URL from a fresh session, including evaluator access, top 10, all-candidate inspection, download, and a real new-episode analysis.
- [ ] Check first-load behavior, cold-start latency, timeout/error handling, mobile layout, and keyboard interaction. Confirm upload state does not disappear unexpectedly during ordinary navigation.
- [ ] Confirm the demo remains useful when inference is unavailable: saved results still work and live analysis reports the failure honestly.

**Gate:** The deployed build passes the actual judge journey. Local success is not evidence of hosted success. If deployment changes, rerun this gate.

**Execution status:** Local deployment preparation PASS: 130 tests / 525 assertions, standalone build/privacy guard, actual Docker runtime, both browser flows and published Render-schema validation. User approved public demo data only and asked for GitHub setup steps; see `docs/deployment.md`. Render is the prepared candidate; no service has been created, no key copied and no public URL claimed. Public demo validation cannot close the original private-show judge-journey gate.

## Phase 8 — Package, record, and verify submission

**Files:** `submission/solution.pdf`, `submission/walkthrough.md`, `submission/checklist.md`, final private run artifacts, `README.md`.

- [ ] Write a solution PDF of at most two pages covering problem choice, assumptions, architecture, AI versus deterministic rules, scale/cost, actual evaluation, limitations, tools used, and one concrete AI mistake.
- [ ] Assemble the unedited full-pack outputs and their manifest. Preserve primary, comparison, and human-review records separately; verify coverage using `audit:run`.
- [ ] Document exact setup, environment variables, single-episode use, batch processing, resume, model replacement, and verification commands. Test those instructions from a clean dependency installation.
- [ ] Prepare a cap.so recording outline: show top 10, inspect an emotion/evidence timeline, demonstrate fresh-input analysis, then explain one failure and the footage limitation. Keep the final video within three minutes and use the user's voice.
- [ ] Render and visually inspect the PDF, confirm its page count, and play the final recording from its share link.
- [ ] Verify every submitted link from a fresh session under the agreed access arrangement. Include the user's required form details without inventing missing personal information.
- [ ] Run the final production build, browser smoke checks, and run audit. Record any remaining limitations plainly in the PDF and submission checklist.

**Gate:** Prototype, full-pack raw outputs, two-page PDF, and walkthrough are usable and mutually consistent before the deadline. Submitting the external form is a separate user-authorized action.

## Deadline priorities and deferred work

Prioritize a genuine full-pack run, working single-episode upload, useful hosted inspection, and honest verification. Cut decorative work before any of these. The assignment expects roughly 2–3 hours of effort; track actual time and simplify early rather than turning this into a production platform.

Deferred: video ingestion/playback, automated visual/audio analysis, assembled promos, training, fine-tuning, vector search, multi-user workspaces, persistent upload history, and full-show background jobs launched from the browser. Human review of flagged output is required; a dedicated review-management UI is not.

If API funding or access is unavailable, keep development checks synthetic and mark real analysis blocked. Do not present fixture results as analysis of the supplied show, or a local-only fallback as fulfillment of the hosted-upload requirement.

## Progress ledger

| Phase | Status | Evidence | Remaining issue |
| --- | --- | --- | --- |
| 0. Contract and prerequisites | Partial | Confirmed Free Plan, zero paid allowance, configured keys | Hosting deadline, evaluator access and human rubric review |
| 1. Foundation and parser | PASS | 50-file parser audit, browser checks | — |
| 2. Episode analysis | PASS | Real early/middle/late output; source audit | Editorial decisions remain Phase 4 |
| 3. Full-show batch and ranking | Incomplete; continuation stopped | 16/50 successful, 34 network failures, integrity audit passes | Full successful coverage and final audit |
| 4. Comparison and human review | Tooling verified; gate pending | 110 tests, build, fresh review, real Gemini invented-script call | Confidential-show comparison and human decisions |
| 5. Results interface | Local scope PASS | 116 tests, privacy/build guard, desktop/mobile and real-data browser checks | Hosted evaluator access deferred by user |
| 6. Live upload analysis | Local scope PASS | Real new synthetic upload, source checks and exact exports; route/browser tests | Hosted timeout and distributed controls deferred |
| 7. Hosted verification | Local preparation and private GitHub publication PASS; hosted gate blocked | Public-only mode, verified Docker/browser flows, Render-schema validation, remote main SHA verified | Workspace/billing confirmation, user-entered key and actual hosted acceptance |
| 8. Submission | Not started | — | — |

For every executed phase, record: date, revision or artifact hash, commands, observed results, evidence paths, real versus synthetic inputs, failures, and the next eligible phase.
