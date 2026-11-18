# Promo Studio

*Problem 1: Find the Promos | 18 November 2026*

**Prototype:** https://promos.devyansh.tech | Shared password supplied separately.

## Goal and scope

- **Find:** continuous **20-60-second** screenplay cuts with a hook, unresolved ending, emotional progression, and source timestamps.
- **Why:** give editors a ranked starting point instead of asking them to inspect every episode unaided.
- **Assume:** screenplay timing describes the intended timeline. **No footage was available**, so acting, visual impact, and audience response remain unverified.

## Workflow

[WORKFLOW_DIAGRAM]

- **AI proposes:** 100-second windows, 60-second overlap, up to eight suggestions per window. Current callers supply no synopsis or continuity context.
- **Code checks:** source boundaries, duration, unsplit events, contained evidence, hook in the first three seconds, and ending evidence in the last three seconds.
- **AI reassesses:** only the fixed clip's events. Rewrites explanations, emotions, reveals, and scores. *Same model; not an independent benchmark.*
- **Code ranks:** five equal **1-5** scores, totaling **/25** (pre-promo-v8 runs used 0-4 and convert by adding 1): hook, cliffhanger, clarity, emotion, pacing. Suppress heavily overlapping cuts from the same episode.
- **Human reviews:** sexual/suggestive flags require approval before shortlisting. Rejection excludes a cut without changing AI points. All alternatives remain inspectable.

## Decisions and tradeoffs

| Decision | Benefit | Tradeoff |
| --- | --- | --- |
| TypeScript, Next.js, Bun | Shared web and CLI validation | More setup than a notebook |
| Hosted, free-only models | No local GPU or training | Quotas, overload, provider data handling |
| Continuous cuts | Verifiable source intervals | Misses assembled promos |
| Clip-only second pass | Reduces outside-context claims | More calls; subjective errors remain |
| Conservative boundaries | Avoids partial-event guesses | Can miss usable editorial cuts |
| Equal rubric weights | Understandable ranking | Uncalibrated to editor labels or ad results |
| JSON checkpoints; one Render service | Inspectable records and CLI resume | Temporary hosting files; no browser resume |

## Where AI got it wrong

- **False reveal:** a draft imported a later reveal into its cut. **Correction:** clip-only reassessment authors all final claims afresh.
- **Window restriction:** Episode 3's 18/20 draft ended 0.5 seconds beyond an internal window. **Correction:** bounded three-second padding, retaining source and duration checks. The old score remains unverified.
- **Malformed output:** reasoning or truncation left unusable JSON. **Correction:** compatible-model filtering, conservative local closure, bounded hosted repair, unchanged raw responses.

<!-- page break -->

# Run, verify, and reproduce

## Run a folder through Gemini

**Requires:** Bun 1.4.1+, Node 20.9+, Linux `flock`. Use one folder of supported UTF-8 `.txt` episodes. Run from the repository root.

**1. Install and configure.** Keep the real key private in `.env.local`; confirm the project is on Free Tier.

```bash
bun install --frozen-lockfile
```

```dotenv
GEMINI_API_KEY=your_private_key
GEMINI_FREE_PLAN_CONFIRMED=true
ANALYSIS_BUDGET_USD=0
```

**2. Validate locally, then analyse.** Replace the input path. Choose a new output directory.

```bash
bun run audit:scripts "/path/to/show-folder"
bun run analyze:show -- --input "/path/to/show-folder" \
  --output runs/submission-show
```

**3. Resume if interrupted or quota-limited.** Keep source files, paths, model, configuration, and pipeline unchanged to reuse completed episodes. Failed episodes restart.

```bash
bun run analyze:show -- --resume runs/submission-show
```

**4. Audit and archive unedited outputs.** Final audit must report **ok: true**, **final: true**, and 50 successful episodes. Human editorial review is separate.

```bash
bun run audit:run -- runs/submission-show
mkdir -p output
tar -czf output/promo-raw-outputs.tar.gz -C runs submission-show
```

- **Archive:** original provider responses, sanitized requests/configuration, parsed source, candidates, rejections, usage, and report/checkpoint records. Keep failures too. **Review JSON alone is insufficient.**
- **Privacy:** upload confidential outputs to the evaluator only. Exclude keys and passwords. Check the archive is under **1 GB**.

## Calls, quota, and scaling

- **Measured input:** 50 scripts, **3,727 events**, **104 generation windows**.
- **Calls = 104 + valid unique proposals assessed + JSON repairs + transport retries.** Fifty proposals means **154 calls** before retries; 100 means **204**. Parsing, ranking, export, and offline audit use no model calls.
- **One-session completion depends on the project's remaining quota.** Extra keys in the same project share limits. Daily quotas reset at midnight Pacific time. No automatic key rotation is implemented. Check AI Studio's active limits and resume after reset. [Google quota rules: ai.google.dev/gemini-api/docs/rate-limits]
- **At scale:** add durable jobs, persistent storage, quota queues, and individual access controls. These are proposed changes. Today, web batches run three episodes serially and keep tab-only state; the CLI is preferable for the full pack.

## Evidence, AI assistance, and open work

- <u>Fresh full-pack outputs and final editorial review remain pending.</u>

- **Recorded hosted checks:** 190 tests, folder upload, live Groq analysis on invented input, export, and mobile checks passed. Health returned HTTP 200 during document preparation. The full suite was not rerun for this revision.
- **AI assistance:** Antigravity and Cursor supported development. User decisions set scope, budget, access, and batching. Analysis uses **Gemini 3.6 Flash**, **GPT-OSS-120B via Groq**, or compatible **OpenRouter free models**, including **Ling 3.2 Flash** in recorded development runs. Their interpretations are not human approval or measured ad performance.
- **Supporting docs:** SOLUTIONS.md contains the workflow and tradeoffs; docs/run-folder-analysis.md has full steps; docs/current-system-instructions.md preserves exact prompts. Seven project chats informed the decision record.
