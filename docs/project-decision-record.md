# Promo Studio: finding source-supported promo cuts

Prepared on 18 November 2026 for Problem 1, "Find the Promos".

Prototype: https://promos.devyansh.tech

This is the detailed decision record. The submission PDF is the two-page version in `output/pdf/promo-studio-solution.pdf`. Fresh full-pack outputs are still pending. This document does not claim a completed 50-episode evaluation.

## Why this problem and this scope

An editor has to inspect many episodes to find a short moment that attracts a new viewer. Promo Studio narrows that search to timestamped, explainable candidates. It ranks continuous 20-60-second cuts, shows the opening hook and unresolved ending, and connects emotional interpretations to source events.

The available inputs are timestamped screenplays, including dialogue, actions, camera directions, and sound. They are richer than subtitles, but they cannot establish acting quality, visual impact, actual edit timing, or audience response. Video playback and video analysis were deferred because footage was unavailable. The first version also omits assembled, multi-segment promos, although the assignment permits them.

## How a screenplay becomes a ranked cut

1. The parser validates UTF-8 text, scene and event timing, and source structure. It keeps overlapping events and uses the global timeline rather than adding their durations. Source hashes and event IDs preserve traceability. Parsing uses no model calls.
2. The model sees complete event text in compact rows with episode-local aliases. On the confirmed free-plan path, each request covers a 100-second window, advancing 40 seconds at a time. The 60-second overlap covers every possible 20-60-second interval. Current callers pass no story context, so `storyContext` is `null`.
3. Each window can return zero to eight proposals. Code resolves their boundaries to actual event edges and rejects invalid duration, split dialogue, partially included directions, absent or out-of-clip evidence, weak clarity, and resolved endings. Hook evidence must start within the first three seconds. Ending evidence must finish within the final three seconds.
4. Boundary repair can widen a suggestion to whole source events. Verification permits a three-second overrun beyond either window edge, bounded by the episode. The resulting cut must still satisfy every source and duration check. Exact duplicate intervals are removed before assessment.
5. A separate model request receives only one fixed clip's events. It rewrites all final explanations, emotional beats, reveal notes, and scores without the original proposal's narrative or outside events. Code checks that output again. This uses the same selected model, so it is an isolation check rather than independent-model validation.
6. Eligible cuts are sorted by five equally weighted integer scores, each from one to five (zero to four before prompt promo-v8; older runs convert by adding one): hook, cliffhanger, standalone clarity, emotional progression, and pacing. The total is out of 20. Deterministic tie breaks and a 0.70 same-episode interval intersection-over-union threshold reduce overlapping alternatives in the top ten. This does not detect repeated story beats across different episodes.

Sexual or suggestive content flags require a separately recorded human approval before shortlisting. Rejection removes a cut from the shortlist without changing its AI points. Other eligible cuts may rank before human review; no AI result is described as a human decision. A high-scoring rejected draft can remain visible as an unverified clip, but it cannot enter the leaderboard. Fewer than ten recommendations is a valid result.

## Decisions, ownership, and tradeoffs

These decisions came from the seven discoverable project chats, then were checked against the current code. User choices and AI recommendations are distinguished below.

| Decision | Origin and reason | Tradeoff or limit |
| --- | --- | --- |
| Next.js, React, TypeScript, Tailwind, and Bun | The user rejected Streamlit and chose a hosted frontend. AI implemented one application with server routes and shared Zod contracts. | More build and deployment work than a notebook. No separate backend service or database is needed for this prototype. |
| Hosted inference without training | The user prohibited local GPU computation and training. | Small local hardware is sufficient, but provider availability and data handling become dependencies. |
| Open-weight primary model, optional Gemini comparison | The original user preference led to Groq-hosted GPT-OSS-120B. Later, the user requested Gemini and OpenRouter free-model choices after quota failures. | Current model selection is broader than the original open-weight plan. Mixed-model scores share a rubric but are not proven equally calibrated. |
| Continuous cuts and top ten | AI proposed the smaller verifiable scope and the user accepted it. All valid alternatives remain inspectable. | Can miss stronger assembled promos. The shortlist is not forced to contain ten clips. |
| Five editorial dimensions instead of sentiment alone | AI pointed out that intense emotion can coexist with weak setup or a resolved ending. | Equal weights are understandable but have not been tuned against editor labels or ad results. |
| Clip-only reassessment | A real output imported a later reveal into its cut. AI changed the information given to the final pass. | Adds one call per valid unique proposal and can still produce subjective mistakes. |
| Derive emotional timestamps in code | AI removed redundant model-selected beat boundaries after evidence mismatches. | Beat times cover entire cited events, not the exact instant an actor's emotion changes. |
| Conservative source boundaries | AI rejected partial dialogue, action, camera, and sound entries instead of guessing which prose remains visible. | Valid editorial cuts may be missed. Better footage or manual inspection could justify finer boundaries. |
| Overlapping windows and bounded edge padding | Windows addressed observed free-tier request limits. The user requested a few seconds of padding after Episode 3 lost a cut over a half-second boundary mismatch. | Extra requests and repeated context. The prompt still asks for in-window cuts, while validation tolerates small overruns. |
| Manual batches of three, serial execution | The user requested click-controlled batches and a leaderboard that updates after each success. | More clicks and lower throughput, but provider failures stop the queue before consuming every remaining episode. |
| Free-only selection and explicit provider choice | The user prohibited paid inference. OpenRouter selections require explicit free IDs and zero-price routing without fallback. | Free availability is unreliable. Gemini and Groq account tiers rely on user confirmation rather than an app-enforced provider billing cap. |
| Immutable JSON artifacts and CLI resume | AI kept original requests, raw responses, revisions, errors, hashes, and report snapshots separate. | More files and storage. CLI resume exists, but uploaded browser sessions cannot resume after reload. |
| Local access, then public example, then protected full studio | The user approved these stages separately, finally choosing a shared password for arbitrary supported uploads. | Shared authentication has no individual account isolation. Review identity is self-attested. Evaluators need the password separately. |
| One Render Docker service with CI checks | The user chose Render and supplied the domain. Frontend and API deploy together after checks. | Free-service files are ephemeral. Filesystem locks work on one instance, not across distributed workers. |
| Scoreboard and expandable detail | The user found long descriptions and small text hard to compare. AI implemented score summaries, larger text, full hook and ending descriptions, and source disclosure. | A compact score can still encourage over-trust. Model identity, eligibility, and review status must stay visible. |

## Where AI got it wrong

The most important observed error was a full-episode draft that described a later identity reveal as if it occurred inside the selected clip. Valid timestamps alone did not catch the narrative error. The final pass now receives only the cut's events and authors every final claim afresh. The historical verification record reports the correction on early, middle, and late episode checks. That reduces context leakage but does not prove that every interpretation is correct.

Another failure was procedural. Episode 3 produced a draft scoring 18/20, ending half a second beyond its originating analysis window. It was unranked because the implementation rejected it before clip-only assessment, even though it lay inside the episode. The assignment does not impose analysis windows. The user requested padding, and the code now tolerates three seconds on either side while preserving all real clip constraints. That historical 18/20 remains a draft score, not a verified recommendation or a promise about a rerun.

Provider failures also exposed limits in AI-generated output. Mandatory reasoning could consume the entire 4,096-token response allowance without returning JSON. Compatible-model filtering now excludes mandatory-reasoning models and disables optional reasoning when supported. Missing closing brackets are repaired locally only when all values are complete and the full schema validates. Missing content is not invented. Hosted repair remains bounded, with originals saved separately.

## Evidence and remaining quality work

The fresh local count parses all 50 supplied scripts, totaling 3,727 events, and produces 104 generation windows. Fresh full-pack inference and final editorial review remain pending.

The latest deployment chat records 190 passing tests, CI completion, protected API checks, folder upload, a real hosted Groq analysis on an invented episode, output download, and mobile checks. This preparation checked the live health endpoint again and received HTTP 200 with `status: ok`. It did not rerun the entire test suite or perform live inference. Local inspection found nine episode result artifacts, eight successful and one failed. These are not evidence of full-pack coverage, and a successful run may legitimately contain no cuts.

Automated checks cover parser behavior, source containment, repair bounds, provider errors, ranking, reviews, export integrity, privacy exclusions, and browser workflows. They establish engineering behavior. They do not establish promo appeal, semantic correctness, or advertising effectiveness. Fresh outputs must be reviewed by an editor, with unsupported explanations and poor cuts recorded rather than hidden.

## Calls needed to regenerate the raw outputs

The current free-plan configuration requires exactly 104 generation requests to visit all windows once, provided the run reaches every window. Fourteen episodes have one window, 21 have two, 12 have three, and three have four.

The full count is **104 + P + J + R**, where `P` is the number of unique source-valid proposals sent to clip-only assessment, `J` is hosted JSON-repair requests, and `R` is transport retries. Rejected clip-only assessments still consume calls. `P` is not just the final shortlist size.

| Planning scenario | Calls before retries or repairs |
| --- | ---: |
| No proposals survive source checks | 104 |
| 50 proposals require assessment | 154 |
| 100 proposals require assessment | 204 |
| 150 proposals require assessment | 254 |

There are at most eight proposals per window, so a single attempt per episode has a loose structural ceiling of **1,136 calls**: 104 generation calls, up to 832 clip assessments, 100 hosted JSON repairs, and 100 transport retries. Deadlines, deduplication, validation failures, or quotas normally stop work earlier. Manual reruns start new budgets, so this is not a global spending or quota cap. Optional comparison calls are extra and are not part of the main pipeline. The separate comparison command currently permits only the bundled synthetic script, not the private show.

Parsing, deterministic source checks, boundary repair, local JSON closure, ranking, human review, exports, and offline audits use zero model calls. Model-catalog refreshes make separate HTTP requests but are not episode inference. Actual dispatched-request evidence must come from the fresh run artifacts; a saved request file can exist even when a deadline prevents dispatch.

The per-episode budget is saved in `docs/evaluation-call-budget.json`. The exact current system messages, with expanded rubric anchors, are in `docs/current-system-instructions.md`. Versions are `promo-v7` and `promo-v3`.

## Scaling to more shows

Work grows with script windows and valid proposals, not just episode count. A new show can use the same parser, pipeline, and ranking policy when it follows the supported timestamp grammar. One instance processes episodes serially today. For production volume, durable job records, persistent object storage, per-provider quota queues, and authenticated per-user access would replace temporary browser state and local locks. These are proposed changes, not implemented capabilities.

A stronger editorial evaluation would use a held-out set of editor-selected cuts and rejected examples. Measure source validity, unsupported claims, editor acceptance, duplicate story beats, runtime, and calls per accepted cut. Compare models on the same clips without replacing human judgment. Actual ad performance requires downstream experiments with real videos and audiences.

## AI assistance and submission status

Antigravity and Cursor were used as development tools. Gemini 3.6 Flash, GPT-OSS-120B via Groq, and selected OpenRouter free models, including Ling 3.2 Flash in recorded development runs, produce script judgments. Only models recorded in actual run artifacts count as evaluated; proposed Qwen models and a suggested component library were not adopted merely because an early chat mentioned them. Technical-writing, unslop, and PDF skills guided this document's wording and layout. User choices set scope, budget, batching, access, and deployment. AI recommendations and implementation mistakes are recorded above rather than presented as independent human editorial decisions.

The prototype link is ready, but the full studio requires credentials supplied privately. The final raw-output upload must be a fresh archive of the complete input pack, including failures, original provider responses, sanitized requests/configuration, source identities, candidates, rejections, and final coverage. Review JSON alone is not that archive. Keep confidential source and provider credentials out of public links. Download hosted outputs before navigating away or redeploying.

The two-page PDF is ready as a candid submission draft. Fresh full-pack inference, final editorial review, the raw-output archive, and the optional walkthrough remain outstanding. No walkthrough was recorded or submission form uploaded in this preparation.

## Chat sources reviewed

All available pages were read for each of the seven project chats returned by the app's chat list. This covers discoverable chats, not inaccessible or unlisted conversations.

- "Initial setup of the App" (`01a1e43c-e1b8-7e00-9579-6d5ef6849b88`): initial requirements, user constraints, model policy, and phase plan.
- "Start app build phase 1" (`01a1e4f9-71bf-7cf2-a0ee-b8c1c97c5a01`): parser, inference, full-show attempts, review tools, upload, and deployment preparation.
- "Run locally and check errors" (`01a1ea74-25b5-7b11-aea9-131fe92c9843`): local checks, editorial landing page, and naming preference.
- "Check project status" (`01a1eb42-c1c4-7a00-8a7c-d4040f74026c`): folder uploads, model changes, quota failures, raw-output deletion, repairs, batching, and readability.
- "Explain review workspace and JSON" (`01a1ed48-fd5c-7092-85e5-e082d673304c`): review export placement and reduced interface clutter.
- "Explain episode 3 analysis ranking" (`01a1ede5-5e2d-7e20-8c60-b83b39b3122a`): score versus eligibility, model variation, and window padding.
- "Set up real-time CI/CD deployment" (`01a1eb96-86bd-71c1-a143-0ad35abf1cc7`): Render, DNS, CI, shared-password full studio, and live hosted acceptance.

Repository checks used `src/lib/analyze.ts`, `model.ts`, `contracts.ts`, `rank.ts`, `show-run.ts`, `upload.ts`, `compare.ts`, `batch-upload.ts`, the CLI entry points, `docs/verification.md`, `docs/hosted-studio.md`, and the original assignment PDF. Older plans and verification sections are historical when later code or chat evidence supersedes them.
