# Generate and package a full-show analysis

**Use the CLI for a recoverable folder run.** This makes real provider calls. The browser's manual batches do not persist workspace state after reload.

## Prepare

- Install **Bun 1.4.1+**, **Node 20.9+**, and Linux **`flock`**.
- Put one show's UTF-8 `.txt` scripts directly inside one folder. Nested folders are not scanned.
- Use the supported screenplay format. Limits are **256 KiB and 2,000 events per episode**.
- Run commands from the repository root. Obtain repository access from the owner if needed.

```bash
bun install --frozen-lockfile
```

Edit the existing `.env.local`, or create it if it does not exist. Enter the actual key yourself. Confirm that its Gemini project is on Free Tier before setting the confirmation flag.

```dotenv
GEMINI_API_KEY=your_private_key
GEMINI_FREE_PLAN_CONFIRMED=true
ANALYSIS_BUDGET_USD=0
```

The folder CLI currently selects **`gemini-3.6-flash`**. It has no model or key-pool flag. The web model selector does not change the CLI's model. Bun loads `.env.local`; an already exported environment variable can take precedence, so keep the shell environment consistent.

## Validate without inference

```bash
bun run audit:scripts "I Married a Broken Soldier. He was a Duke"
```

**Expected:** 50 parsed files, no failures, 3,727 events. This writes `runs/parser-audit.json` and replaces any previous parser audit. It makes **zero model calls**.

For another show, replace the quoted folder path. Missing or malformed timestamps must be corrected in the input before analysis.

## Start one new run

```bash
bun run analyze:show -- \
  --input "I Married a Broken Soldier. He was a Duke" \
  --output runs/submission-show
```

- Pick an **unused output directory**. Keep that directory for every resume of this run.
- Episodes run **serially**, with progress and per-episode checkpoints.
- Keep the terminal and computer running. This is a foreground process.
- Each episode has a default **10-minute deadline** on confirmed Free Plan.
- Success with zero candidates is different from a failed episode.
- Quota exhaustion can stop the show with pending episodes. Other terminal failures can produce a provisional report.

## Resume after interruption or quota reset

```bash
bun run analyze:show -- --resume runs/submission-show
```

- Successful episodes are reused only if their source, model configuration, prompt/schema, and pipeline fingerprints still match.
- Failed or interrupted episodes start another attempt. **Their earlier completed windows are not reused.** Budget additional calls.
- Keep the input folder at its original path. Adding or removing filenames requires a new run.
- Avoid code, model, timeout, or other configuration changes during a run if you want completed episodes reused.
- A normal credential replacement can use the same `GEMINI_API_KEY` variable. The runner does **not** automatically rotate keys. More keys in the same project do **not** increase quota.

## Verify complete coverage

```bash
bun run audit:run -- runs/submission-show
```

**Submission-ready technical result:** `ok: true`, `final: true`, and all **50 episodes succeeded**. The audit exits nonzero for incomplete coverage or integrity errors. A `completed` process status alone does not establish successful full coverage. Human editorial quality still needs separate review.

To inspect the saved show in the local app, set `RESULTS_RUN_DIRECTORY=runs/submission-show` in `.env.local`, run `bun run dev`, and open `/studio?run=saved` on the local server. Reading saved results uses no inference calls.

## Package unedited records

```bash
mkdir -p output
tar -czf output/promo-raw-outputs.tar.gz -C runs submission-show
ls -lh output/promo-raw-outputs.tar.gz
```

- Keep the archive **under the form's 1 GB limit**.
- Include `run.json`, all episode attempts, original provider request/response artifacts, candidate and rejection records, usage, human-review records, and report snapshots.
- Keep failed attempts too. Do not rewrite responses to make them appear successful.
- Supply the archive through the assignment's evaluator upload. It contains confidential source text and must not be published publicly.
- Never add `.env.local`, API keys, passwords, or unrelated private files.
- **Review JSON is a result snapshot, not the full raw-output archive.**

## Budget the Gemini run

- The current pack has **104 generation windows**.
- Total calls are **104 + unique source-valid proposals assessed + hosted JSON repairs + transport retries**.
- **Examples:** 50 proposals means 154 calls; 100 means 204; 150 means 254, before repairs/retries. These are scenarios, not measured predictions.
- Minute limits and provider overload also matter. The app cannot promise a continuous complete run.
- Gemini limits apply **per project**, across its keys. Daily request quotas reset at **midnight Pacific time**. On 18 November, this corresponds to **1:30 pm IST**.
- Open [AI Studio's active rate limits](https://aistudio.google.com/rate-limit?timeRange=last-28-days) and select the exact project and model. Check requests per minute, input tokens per minute, daily requests, and today's usage.
- If today's remaining daily quota is less than **104**, it cannot cover a fresh complete run before reset even with no clip assessments. A larger allowance is necessary for useful proposals and retries.
- When the daily quota is reached, pause and resume after reset. New keys in the same project share the same exhausted quota. Key expiry or revocation is a separate credential issue.

Source: [Google's current Gemini rate-limit documentation](https://ai.google.dev/gemini-api/docs/rate-limits), checked 18 November 2026. The project-specific allowance has not been inspected in this chat.
