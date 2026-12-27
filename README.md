<div align="center">

# Promo Studio

Find and review continuous, source-backed 20–60-second promo cuts from timestamped screenplays.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Bun](https://img.shields.io/badge/Bun-1.4-F9F1E1?logo=bun&logoColor=000000)](https://bun.sh/)

[Live demo](#live-demo) · [GitHub repository](https://github.com/devyanshnandeshwar/promostudio) · [Local setup](#setup) · [Workflow guide](docs/workflows.md)

</div>

## Problem

Promo editors search across episodes for a cut that opens with a hook, makes sense on its own, and ends with a specific unresolved consequence. Even after finding a promising scene, they still need to check its exact timing and the original dialogue or action before taking it into the edit.

## Solution

Promo Studio turns a timestamped screenplay into a shortlist. Every cut includes start and end times, an editorial score, and the source events behind its hook, emotional beats, and cliffhanger. Editors can compare cuts and record a decision with a note.

### How it works

1. Upload one timestamped UTF-8 `.txt` screenplay or a folder of episodes. The parser checks timestamps and locates the original events.
2. Run analysis for up to three episodes per batch. A hosted model proposes cuts, and the server checks their duration, boundaries, and evidence against the script.
3. Open a ranked cut to see the clip-only reassessment and inspect its source. The rubric gives 1–5 points each for hook, cliffhanger, standalone clarity, emotional progression, and pacing, for a total out of 25.
4. Approve or reject the cut with a source-based note. Export review JSON for the edit or download the full analysis outputs for a record of the run.

## Live demo

[Open Promo Studio](https://promos.devyansh.tech)

Try the recorded clip on the public landing page. Use the **Judge access** instructions there to open the full studio and inspect the saved ten-episode run. The run covers 10 of 10 bundled episodes and contains 18 candidates. It represents part of the assignment's 50-episode pack.

[Download the ten example scripts](public/examples/broken-soldier-episodes-1-10.zip) · [Recorded outputs](public/demo/broken-soldier-episodes-1-10-outputs.json)

## Screenshots

The local preview below uses the invented Night Platform screenplay bundled with the repo.

| Studio leaderboard and clip inspector | Mobile clip inspector |
| --- | --- |
| ![Desktop leaderboard, clip score, and source evidence controls](docs/screenshots/studio-desktop.png) | ![Mobile view of the selected clip and its scores](docs/screenshots/studio-mobile.png) |

## Features

- Episode and folder intake with per-file parse diagnostics.
- Incremental leaderboard with filters for episode, emotion, and shortlist status.
- Clip inspector with original screenplay events, timestamps, and model provenance.
- Human approvals and rejections recorded independently of AI points. Sexual or suggestive cuts require approval to enter the shortlist.
- Separate review and analysis exports, with a checkpointed CLI for full-show runs.

## Tech stack

| Layer | Technology | Why |
| --- | --- | --- |
| Interface | Next.js App Router, React, TypeScript | The dashboard and server routes share data types in one app. |
| Validation | TypeScript, Zod | The server checks parsed scripts and model responses before ranking. |
| Inference | Gemini, Groq, eligible OpenRouter free models | Hosted models propose and reassess cuts without a local GPU. |
| Storage | JSON files and filesystem locks | Raw responses, checkpoints, and review records remain inspectable on disk. |
| Tooling and hosting | Bun, GitHub Actions, Docker, Render | Bun runs the CLI and checks. CI verifies the build that Render deploys. |

## Architecture

```mermaid
flowchart LR
    A["Screenplay upload or CLI input"] --> B["Parse source events"]
    B --> C["Propose cuts within overlapping windows"]
    C --> D["Check cut boundaries and cited evidence"]
    D --> E["Reassess the fixed clip with the model"]
    E --> F["Revalidate and rank"]
    F --> G["Review and export"]
    C --> H["Save original model responses"]
    E --> H
    D --> I["Record rejection reasons"]
    F --> I
```

See the [selection rules](docs/workflows.md#how-cuts-are-selected), [folder-run guide](docs/run-folder-analysis.md), and [submission notes](SOLUTIONS.md) for the tradeoffs and evidence.

## Setup

### Prerequisites

- Node.js 20.9 or later and Bun 1.4.1 or later.
- Linux `flock` for browser analysis and CLI folder runs.
- Repository access to clone from GitHub. Parsing and the recorded example need no provider key.

### Installation

```bash
git clone https://github.com/devyanshnandeshwar/promostudio.git
cd promostudio
bun install --frozen-lockfile
bun run dev
```

Open [the local studio](http://127.0.0.1:3000/studio) and load the [invented example screenplay](public/examples/night-platform.txt) to check parsing. To see a recorded result locally, stop the dev server, run `PUBLIC_DEMO=true bun run dev`, then open the same studio URL. This mode uses the bundled Night Platform result. Return to `bun run dev` for the regular workspace.

### Environment variables

For live analysis, copy [`.env.example`](.env.example) to `.env.local` if you do not already have one, then configure a provider. Keep keys in server environment variables.

| Variable | When to set it |
| --- | --- |
| `ANALYSIS_BUDGET_USD=0` | For free analysis in the studio and the CLI folder workflow. |
| `GEMINI_API_KEY`, `GEMINI_FREE_PLAN_CONFIRMED=true` | For Gemini in the studio or the free CLI workflow. Confirm the project is on Free Tier before setting the flag. |
| `GROQ_API_KEY`, `GROQ_FREE_PLAN_CONFIRMED=true` | For Groq in the studio. Confirm the account is on the Free Plan first. |
| `OPENROUTER_API_KEY` | For eligible OpenRouter free models in the studio. |
| `RESULTS_RUN_DIRECTORY` | To open an existing local run at `/studio?run=saved`. |

For provider recovery or HTTPS hosting, see [Gemini keys and recovery](docs/gemini-keys.md) and the [hosted studio setup](docs/hosted-studio.md).

### Verification

Run `bun run verify` for type checks, tests, and a production build with privacy checks. After the build, run `bun run test:e2e` for the Playwright browser flow. The browser flow uses a synthetic run and Chrome. It saves screenshots and downloads under `output/playwright/`. See the [verification record](docs/verification.md) and [CI workflow guide](docs/cicd.md).

## Project structure

```text
promostudio/
├── src/
│   ├── app/          # Pages and API routes
│   ├── components/   # Editor, leaderboard, and clip inspector
│   └── lib/          # Parsing, inference, validation, ranking, and persistence
├── scripts/          # CLI analysis, audit, comparison, and review
├── tests/            # Test cases and synthetic fixtures
├── e2e/              # Browser checks
├── public/           # Bundled examples and recorded demo data
└── docs/             # Workflows, deployment, and verification
```

## What we built

| Phase | Deliverable |
| --- | --- |
| Source parsing | Timestamp checks, event IDs, and diagnostics for malformed scripts. |
| Analysis | Windowed proposals, clip-only reassessment, source validation, and ranking. |
| Studio and exports | Episode and folder uploads, leaderboard, clip review, and downloadable records. |
| Hosted demo | Password-protected studio and a recorded run for the bundled ten-episode example. |

## Challenges and learnings

- Drafts sometimes cited a reveal that happened after the cut. The second model pass now sees only the fixed clip and rewrites the final explanation.
- A usable candidate fell half a second outside its generation window. Bounded window padding allows that cut when it still passes the full source checks.
- Free providers can stop mid-run. The CLI checkpoints each episode and the studio keeps completed work and failure records available for inspection.

## What's next

1. Analyze the full 50-episode pack and compare the shortlist with editor-selected cuts.
2. Align script events to footage so editors can review and adjust boundaries in context.
3. Add durable job storage, then test source-checked assemblies across episodes.

The current scores describe editorial judgments about the script. Finished footage, editor agreement, and advertising performance require separate validation.

## Team

| Name | Role | GitHub |
| --- | --- | --- |
| Devyansh Nandeshwar | Product and development | [devyanshnandeshwar](https://github.com/devyanshnandeshwar) |

## Contributing

If you have repository access, make changes on a branch, run `bun run verify`, and open a pull request with the behavior you checked. Use synthetic screenplays in tests and keep private scripts, provider keys, and run artifacts out of commits.
