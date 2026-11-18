# Promo Studio

**Problem 1: Find the Promos** · *18 November 2026*

**Prototype:** [Open the studio](https://promos.devyansh.tech) · **Access:** shared password supplied separately.

> <u>Submission status</u>: prototype deployed; **fresh full-pack outputs and final editorial review are pending**.

## Why this problem

- **Goal:** reduce the time editors spend searching episodes for a usable promo.
- **Output:** ranked **20-60-second continuous cuts**, timestamps, hook, cliffhanger, emotional beats, and source evidence.
- **Assumption:** screenplay timestamps describe the intended timeline. *Without footage, visual execution and audience appeal remain unverified.*
- **Scope:** timestamped UTF-8 `.txt` screenplays. No video editing, training, or local GPU inference.

## Workflow

![Screenplays pass through local parsing, AI proposals, source validation, clip-only reassessment, ranking, and human review.](docs/promo-workflow.svg)

<details>
<summary>Workflow diagram source</summary>

```mermaid
flowchart LR
    A[Folder of episode scripts] --> B[Parse locally]
    B --> C[AI proposes cuts per window]
    C --> D[Code checks source and timing]
    D --> E[AI reassesses only the clip]
    E --> F[Revalidate and rank]
    F --> G[Editor reviews and exports]
    D --> H[Keep rejected proposals and reasons]
    E --> H
```

</details>

| Stage | What it guarantees or checks |
| --- | --- |
| **Parse** | Source hashes, event IDs, original timing, overlapping events. **Zero model calls.** |
| **Propose** | 100-second windows, 60-second overlap; zero to eight proposals per window. Current callers supply **no synopsis or continuity context**. |
| **Validate** | Actual source edges, 20-60 seconds, no split dialogue or partial directions, contained evidence, opening and ending evidence within three seconds. |
| **Reassess** | Same selected model sees **only the fixed clip** and rewrites every explanation and score. *An isolation check, not an independent-model benchmark.* |
| **Rank** | Five equal scores of **1-5**, totaling **/25** (runs before prompt promo-v8 used 0-4 and are converted by adding 1): hook, cliffhanger, clarity, emotion, pacing. Suppress heavily overlapping same-episode cuts. |
| **Review** | Sexual/suggestive flags need human approval before shortlisting. Human rejection excludes a cut without changing its AI points. |

## Decisions and tradeoffs

| Choice | Benefit | Tradeoff |
| --- | --- | --- |
| **Next.js + TypeScript + Bun** | Shared web/CLI validation; one deployed app. | More setup than a notebook. |
| **Hosted, free-only inference** | No local GPU or training; selectable providers. | Quotas, overload, and provider data handling. Account free-tier status needs user confirmation. |
| **Continuous cuts** | Clear source traceability. | Misses assembled, multi-segment promos. |
| **Overlapping windows** | Covers every possible 20-60-second interval. | Repeated context and more calls. |
| **Clip-only second pass** | Reduces explanations based on outside events. | One extra call per valid unique proposal; subjective mistakes remain possible. |
| **Conservative source boundaries** | Avoids guessing which dialogue or direction is retained. | Can reject usable editorial cuts. |
| **Equal rubric weights** | Explainable ranking. | Not calibrated to editor labels or ad performance; mixed-model scores may differ. |
| **Manual web batches of three** | Earlier results survive queue failures. | More clicks; browser state cannot resume after reload. |
| **JSON artifacts + CLI checkpoints** | Preserves raw responses and completed episodes. | Failed episodes restart their analysis on resume. |
| **One protected Render service** | Frontend and API deploy together after CI. | Shared password, temporary files, no distributed locking. |

## Where AI got it wrong

- **Outside-context reveal:** a draft described a later reveal as part of its cut. **Fix:** final assessment receives only clip events and rewrites all claims.
- **Episode 3 boundary:** an **18/20 draft** was rejected for ending **0.5 seconds outside an internal window**. **Fix:** bounded three-second window padding. The old draft score remains unverified.
- **Malformed or empty JSON:** reasoning consumed a response allowance, and other responses were truncated. **Fix:** filter mandatory-reasoning models; repair closing brackets only if the complete schema validates; cap hosted repairs and preserve originals.

## Evidence and limits

- **Fresh local count:** **50 scripts · 3,727 events · 104 generation windows**.
- **Recorded hosted checks:** 190 tests passed; folder upload, real Groq analysis on an invented episode, output export, and mobile checks passed. Health endpoint returned **HTTP 200** during document preparation.
- <u>Source validity does not establish editorial quality.</u> No verified video alignment, audience benchmark, calibrated mixed-model ranking, or cross-episode semantic deduplication.
- **At scale:** add durable jobs, persistent storage, provider quota queues, and individual access. Validate against editor-selected cuts and track acceptance, unsupported claims, calls per accepted cut, and runtime. *These are proposed improvements.*

<!-- page break -->

## Run the analysis on a folder

**Requires:** Bun 1.4.1+, Node 20.9+, Linux `flock`, and one folder of supported `.txt` episodes.

1. **Install** from the repository root.

```bash
bun install --frozen-lockfile
```

2. **Set server-side configuration** in the existing `.env.local`, or create it if absent. Keep the actual key private. Confirm the project is on Free Tier first.

```dotenv
GEMINI_API_KEY=your_private_key
GEMINI_FREE_PLAN_CONFIRMED=true
ANALYSIS_BUDGET_USD=0
```

3. **Check the folder locally**, then start a fresh run in a new output directory.

```bash
bun run audit:scripts "/path/to/show-folder"
bun run analyze:show -- --input "/path/to/show-folder" \
  --output runs/submission-show
```

4. **If quota stops the run**, wait for capacity and resume the same directory.

```bash
bun run analyze:show -- --resume runs/submission-show
```

5. **Audit**, then package the unchanged output folder.

```bash
bun run audit:run -- runs/submission-show
mkdir -p output
tar -czf output/promo-raw-outputs.tar.gz -C runs submission-show
```

- **Success:** final audit reports `ok: true`, `final: true`, and all 50 episodes succeeded. An episode may legitimately return zero cuts.
- **Resume:** keep the source path, file inventory, source content, model, configuration, and pipeline unchanged to reuse successful episodes. Failed episodes restart, adding calls. No window-level resume.
- **Archive:** includes raw provider responses, sanitized requests/configuration, parsed source, candidate/rejection records, usage, checkpoints, and report snapshots. **Review JSON alone is insufficient.**
- **Web alternative:** sign in, upload the folder, select a model, and click **Analyse next batch (3)**. Download outputs before reload. For submission reproducibility, prefer the checkpointed CLI.
- This is **real hosted analysis**, not a simulated run. The CLI currently uses **Gemini 3.6 Flash**; the web selector also offers Groq and eligible OpenRouter free models.

## Can one free Gemini project finish?

**Calls = 104 generation + P clip assessments + J JSON repairs + R transport retries.**

| Proposals assessed | Calls before repairs/retries |
| --- | ---: |
| 50 | **154** |
| 100 | **204** |
| 150 | **254** |

- **One-session completion is conditional:** remaining daily requests must cover the actual calls, and requests/tokens per minute must also fit. Provider failures can still interrupt the run.
- **Extra keys in the same project share quota.** Daily quotas reset at midnight Pacific time. Check the exact model's limits in [AI Studio](https://aistudio.google.com/rate-limit?timeRange=last-28-days). [Google quota documentation](https://ai.google.dev/gemini-api/docs/rate-limits).
- **Quota exhaustion is not key expiry.** The runner has no automatic key rotation. Replacing a revoked credential in `GEMINI_API_KEY` is separate from quota handling.
- **Recommended free workflow:** one project, checkpointed run, resume after reset. Do not rely on new projects or accounts to bypass limits.
- **No model calls:** parsing, deterministic validation, local boundary repair, ranking, human review, export, and offline audit.

## AI assistance and supporting records

- **Development tools:** Antigravity and Cursor. User choices set scope, budget, batching, access, and hosting.
- **Analysis models:** **Gemini 3.6 Flash**, **GPT-OSS-120B via Groq**, and compatible **OpenRouter free models**, including **Ling 3.2 Flash** in recorded development runs. These produce editorial interpretations, not human approval or measured advertising outcomes.
- **Writing:** technical-writing, unslop, and PDF skills. This revision uses seven discoverable project chats and current code.
- **References:** [exact system prompts](docs/current-system-instructions.md), [per-episode call budget](docs/evaluation-call-budget.json), [folder-run guide](docs/run-folder-analysis.md), and [full decision record and chat sources](docs/project-decision-record.md).
- **Outstanding:** fresh full-pack inference, editor review, raw-output archive, optional walkthrough. No inference was started for this document revision.
