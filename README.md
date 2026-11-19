# Promo Studio

Find source-backed, continuous **20–60-second promo cuts** in timestamped microdrama screenplays. Editors compare the hook, cliffhanger, scores and original script evidence, then record a decision and export the cut details.

Built for Kuku’s **Problem 1: Find the Promos** with Next.js, React, TypeScript, Bun and Zod. Inference runs through hosted providers; no local GPU or model training is required.

[Hosted app](https://promos.devyansh.tech) · [Quick start](#quick-start) · [Configuration](#configuration) · [Developer docs](#developer-docs)

## What it does

- Upload one episode or a folder of timestamped `.txt` scripts.
- Analyse individual episodes or manual batches of up to three; compare eligible cuts across completed episodes in the leaderboard.
- Inspect exact timestamps, source evidence and five editorial scores, each /5, totalling /25.
- Approve or reject a candidate with a reviewer name and note. Sexual or suggestive content requires approval before shortlisting.
- Export review JSON or the complete analysis outputs, including original provider responses and rejected proposals.

**Limits:** these are screenplay suggestions, not finished video edits or predictions of ad performance. Full 50-episode inference coverage and independent editorial validation remain outstanding. Saved-run coverage is shown in the app; see the [verification record](docs/verification.md) for dated evidence.

## Quick start

Requires **Bun 1.4.1+**, **Node.js 20.9+** and Linux **`flock`** for analysis locks. Run commands from the repository root.

```bash
bun install --frozen-lockfile
bun run dev
```

Open [the local app](http://127.0.0.1:3000). The landing page has a recorded example; **Open studio** opens the upload workspace. Starting the app and viewing recorded results need no inference key. New analysis requires a configured provider.

### Enable live analysis

If `.env.local` does not exist, copy `.env.example` to it. If it already exists, edit it without overwriting your configuration. For a minimal Gemini setup:

```dotenv
GEMINI_API_KEY=your_private_key
GEMINI_FREE_PLAN_CONFIRMED=true
ANALYSIS_BUDGET_USD=0
```

Set the confirmation flag only after checking that the key’s project is on the free tier. Restart the dev server after changing environment variables. Keep keys server-side; never commit them or use `NEXT_PUBLIC_` variables for secrets.

1. Upload the invented [Night Platform example](public/examples/night-platform.txt), or a folder of supported scripts.
2. Choose **Auto** or a configured model and start an episode or batch.
3. Open a candidate to inspect its source evidence, scores and review controls.
4. Download outputs you need to retain.

Auto and manual model selections can recover across configured free providers; a manual selection sets the preferred first model. Scripts may therefore reach more than one configured provider. Review the providers’ data policies before uploading confidential work.

## Configuration

Use [.env.example](.env.example) for the full template. Configure only the providers and modes you need.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` + `GEMINI_FREE_PLAN_CONFIRMED=true` | Gemini web analysis and the folder CLI. Confirm the project’s free tier first. |
| `GROQ_API_KEY` + `GROQ_FREE_PLAN_CONFIRMED=true` | Optional Groq web analysis and recovery. |
| `OPENROUTER_API_KEY` | Optional compatible, explicitly free OpenRouter models. |
| `ANALYSIS_BUDGET_USD=0` | Required for free-only web and folder analysis; not an account-wide billing cap. |
| `RESULTS_RUN_DIRECTORY` | Optional path to a CLI show run or `saved-uploads-v1` bundle. Open `/studio?run=saved` to inspect it without inference. |

The browser reconnects using saved job IDs while server records remain available. Jobs expire after 24 hours; a restart or deployment on ephemeral hosting can remove them sooner. Resume needs an open browser and is not an independent background queue. Export important outputs. For additional Gemini projects and recovery behaviour, see [Gemini keys and recovery](docs/gemini-keys.md).

## Analyse a folder from the CLI

Use the CLI for a checkpointed show run. It currently uses Gemini, independently of the web model selection. Input must be one show’s top-level UTF-8 `.txt` files, each at most **256 KiB and 2,000 timed events**. PDF, DOCX, subtitles and arbitrary prose are unsupported.

```bash
# Validate input without calling a model.
bun run audit:scripts "/path/to/show"

# Make real provider calls; choose a new output directory.
bun run analyze:show -- --input "/path/to/show" --output runs/my-show

# Resume the same run after interruption or quota recovery.
bun run analyze:show -- --resume runs/my-show

# Check saved artifacts and complete episode coverage without inference.
bun run audit:run -- runs/my-show
```

A successful episode can return zero candidates. A failed episode is incomplete, and its prior attempts remain recorded. Keep the source path, file inventory and configuration stable when resuming. See the [folder-run guide](docs/run-folder-analysis.md) for resume rules and raw-output packaging. **Review JSON is a snapshot, not the complete raw-output archive.**

## How it works

```text
Timestamped script → parse → AI proposals → source checks
                  → clip-only AI assessment → rank → human review
```

Code preserves source timing and identities, checks duration and whole-event boundaries, and verifies cited evidence lies inside the cut. The final AI assessment sees only the fixed clip’s events to reduce claims based on later scenes. Code ranks the five rubric scores and suppresses heavily overlapping cuts. The second pass uses the selected model; it is not independent editorial validation.

## Development checks

| Command | Check |
| --- | --- |
| `bun run typecheck` | Generate Next.js types and check TypeScript. |
| `bun run test` | Run deterministic tests with provider fixtures. |
| `bun run build` | Build production assets and run the privacy guard. |
| `bun run verify` | Run all three checks above, stopping on failure. |
| `bun run test:e2e` | Exercise the local browser workflow; build first. Requires Chrome and Playwright CLI. |
| `bun run start` | Serve the most recent production build on loopback. |

Deterministic tests and browser fixtures check behaviour, not live model quality. Browser captures and downloads are written under ignored `output/playwright/`.

## Project map

```text
src/app/         Pages, login and API routes
src/components/  Upload, progress, leaderboard and candidate review UI
src/lib/         Parser, providers, jobs, validation, ranking and storage
scripts/         CLI analysis, audits, comparisons and review tools
tests/           Deterministic tests and synthetic fixtures
e2e/             Browser workflow checks
public/          Static assets and recorded examples
docs/            Setup guides and implementation records
runs/            Private runtime artifacts; Git-ignored
```

## Hosting and data

Local development and production preview bind to loopback. Keep one service instance: filesystem locks do not coordinate across instances. For remote access, configure the [password-protected hosted studio](docs/hosted-studio.md); do not tunnel the default local mode. [Public demo deployment](docs/deployment.md) is a separate, restricted mode.

Scripts are sent to configured inference providers. Raw outputs can contain original source text. Keep confidential inputs, keys and private runs out of public assets and Git, and share evaluator outputs only through the intended channel. The build privacy guard checks configured secrets and private data boundaries; it does not replace reviewing what you publish.

## Developer docs

- [Parser and analysis reference](docs/developer-reference.md): screenplay grammar, validation, artifacts, ranking and human review.
- [Folder-run guide](docs/run-folder-analysis.md): full-show runs, resume, audit and packaging.
- [Hosted studio](docs/hosted-studio.md): authentication, environment variables and hosting limits.
- [Gemini keys and recovery](docs/gemini-keys.md): provider routing and recovery configuration.
- [CI and deployment](docs/cicd.md): automated checks and deployment flow.
- [Verification record](docs/verification.md): recorded checks, failures and remaining work.
