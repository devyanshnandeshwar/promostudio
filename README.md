# Promo Studio

Find source-backed **20–60-second continuous promo cuts** in timestamped screenplays. Upload an episode or show folder, compare ranked suggestions, inspect the original evidence, and record an editorial decision. Built with Next.js, TypeScript and Bun; development used Codex and analysis uses hosted free-tier APIs.

[Hosted app](https://promos.devyansh.tech) · [Run locally](#run-locally) · [Selection guidance](#how-cuts-are-selected) · [Future improvements](#future-improvements)

Full-pack inference and independent editorial validation remain outstanding. Saved results show their actual coverage and model provenance; recorded runs do not establish advertising performance.

## How cuts are selected

The current **promo-v10** prompts refine the existing workflow rather than add a new scoring system:

- **Emotional promise:** explain what kind of experience the opening offers and what outcome the viewer wants.
- **Specific cliffhanger:** identify the action, choice or reveal whose consequence remains pending. A generic “what happens next?”, unexplained name or confusing interruption alone should not earn a strong score.
- **Different reasons to watch:** prefer distinct source-supported emotional angles over repeated versions of one moment. This is prompt guidance, not guaranteed shortlist diversity.
- **Clip-only reassessment:** final explanations and scores use only the selected interval. Optional wider story context can guide proposal generation, but cannot supply evidence missing from the clip or prove that the show delivers its promise.

Code checks duration, whole-event boundaries and cited evidence. Hook evidence belongs in the first three seconds; ending evidence in the last three. Ranking still sums **five equally weighted 1–5 scores, totalling /25**: hook, cliffhanger, standalone clarity, emotional progression and pacing. The cliffhanger anchors now distinguish a vague question from a desired outcome with a clear pending consequence. Heavy same-episode overlaps are suppressed; semantic diversity across episodes is not enforced.

These are editorial judgments, not engagement forecasts. The refined prompts have not been benchmarked against editor labels or demonstrated better ad results. Earlier saved outputs retain their original prompt versions; changing the prompt does not regenerate them. The optional comparison uses the same rubric but keeps its scores separate from the main ranking.

The scoreboard compares cuts; the timeline locates emotional beats. **Timeline shading does not measure emotional intensity or determine ranking.** An editor should reject or adjust an interpretation that needs missing backstory, misrepresents the story or fails in actual footage. Human review stays separate from AI scores.

## Run locally

Requires Bun 1.4.1+ and Node.js 20.9+.

```bash
bun install --frozen-lockfile
bun run dev
```

Open http://127.0.0.1:3000 for the landing page, then choose **Open studio** (http://127.0.0.1:3000/studio). The studio opens blank: choose a show folder or one `.txt` episode, then check which scripts parsed. **Analyse next batch** runs up to three unstarted episodes, one at a time; **Analyse selected** also stops at three. Each batch waits for another click before continuing. Failed episodes require Retry or explicit selection. Provider or connection failures pause the batch and preserve earlier results and downloadable failure outputs.

The **Promo leaderboard** updates after every episode, ranking eligible cuts across all successful analyses with the existing hook, cliffhanger, clarity, emotion and pacing scores. Click an episode to inspect its status or cuts; **Show leaderboard** returns to the combined ranking. Job IDs are remembered in the browser so it can reconnect while server records exist. A provisional leaderboard is not a complete-show ranking.

The browser displays a validated final result as soon as it arrives, without waiting for the connection to close. If a later step fails, source-checked partial clips remain inspectable under that episode with an incomplete warning; they stay outside the leaderboard. Progress identifies the active script window or clip check. Refreshing can reconnect to remembered jobs while their server records exist; download important outputs before expiry or deployment.

To review a saved run, set `RESULTS_RUN_DIRECTORY` in `.env.local` and choose **Open saved show run** (http://127.0.0.1:3000/studio?run=saved). Viewing it needs no inference calls, and no result data is embedded in the page. An unset path shows an empty state.

```bash
bun run typecheck
bun test
bun run build
bun run verify
bun run start
```

`verify` runs type generation/typechecking, all tests, and a production build, stopping on failure. `start` serves the last production build.

Both preview commands bind loopback. In the default local mode, the results API rejects non-local/cross-origin access and disables caching. For website access, use the password-protected [hosted studio setup](docs/hosted-studio.md), which supports the same folder and script uploads. Do not tunnel the default local configuration. The optional public-demo mode serves only the invented example; see [demo deployment](docs/deployment.md). Private source and raw outputs are excluded from Next deployment traces; a post-build guard fails if they reappear in standalone output or if configured keys/private loglines appear in browser assets.

The workspace opens to a clip scoreboard with rank, total AI points /25, hook and ending points /5, model provenance and human-review status. All-candidate, episode and emotion filters remain available. Select a row for a compact score and hook/ending summary; expand **Full analysis** or **Inspect source evidence** for the complete reasoning and source events. On narrow screens, each scoreboard row becomes a labeled summary with all values visible. Descriptions use 16px text and display in full; extended analysis remains expandable. Review JSON downloads contain the displayed snapshot, source clip events and actual run/report identities; they are not the full provider raw-output archive. Provisional/failed coverage and human-review state remain visible.

```bash
bun run test:e2e
```

The browser check uses a temporary synthetic run and a production preview on port 3105. It uses Chrome and Playwright CLI through the installed skill wrapper, or `npx @playwright/cli` when no wrapper is installed. Build first. Its model protocol fixture is stopped before opening the browser, so viewing results makes no inference request. Desktop/mobile captures and the test download are saved under ignored `output/playwright/`.

## Upload an episode (Phase 6, local)

Open **Analyze a new episode**, choose one UTF-8 `.txt` screenplay, and select **Analyze episode**. Download the invented [Night Platform example](public/examples/night-platform.txt) to see the exact format. The same size, event and source-boundary rules apply: 256 KiB, 2,000 timed events, continuous 20–60-second cuts, no split dialogue and human review for flagged content. A valid script can yield zero candidates.

Choose **Analysis model** before starting an episode or batch. Gemini uses `GEMINI_API_KEY` and requires `GEMINI_FREE_PLAN_CONFIRMED=true`; keep its project on the free tier. OpenRouter uses `OPENROUTER_API_KEY` and offers only explicit `:free` text-chat models advertising structured outputs, at least 131,072 context tokens, adequate output capacity and zero catalog prices. Models requiring mandatory reasoning are excluded because their thinking can consume the bounded output allowance; optional reasoning is disabled when supported. **Refresh models** reloads the list. Missing server setup disables that provider's options. The server revalidates an OpenRouter selection before inference and requires zero prompt/completion routing prices with no provider fallback. Auto and manual selections can recover across configured free providers; a manual choice sets the preferred first model. Scripts can therefore reach another configured provider during recovery. Changing models between batches keeps earlier results and records each candidate's model. Selection is locked during a batch.

Create one key at [OpenRouter API keys](https://openrouter.ai/settings/keys), then enter `OPENROUTER_API_KEY=...` in `.env.local` yourself and restart the server. Keep `ANALYSIS_BUDGET_USD=0`. Extra keys/accounts do not increase OpenRouter capacity; free models share daily limits and may be overloaded. No key belongs in chat, client code or Git. No paid model or paid fallback is offered. The local selector does not change the public demo's fixed Gemini model. CLI commands still use Gemini; earlier Groq runs remain readable.

Model computation is hosted, not on your GPU: scripts go to the selected provider and its upstream inference service. Review the provider's data policies before sending confidential scripts. Gemini's account tier cannot be independently verified or capped by this app. Free catalog metadata describes compatibility, not guaranteed quota, output quality or immediate availability.

Reading, validation and analysis states are explicit. Submit is disabled while active. A shared kernel lock permits one upload analysis per local store, with a persisted 60-second interval between starts. This works across processes sharing that filesystem; it is **not** a distributed/serverless rate limit. Linux `flock` is required. The hosted studio uses shared-password authentication and exact-origin checks; keep one service instance.

The request body has a 30-second read limit and the model has a nine-minute deadline. `ANALYSIS_TIMEOUT_MS` is a CLI setting and does not extend this upload deadline. Completed steps are checkpointed and the browser remembers job IDs for reconnect/resume. Resume needs an open browser; this is not an independent background queue. Jobs expire after 24 hours, and ephemeral hosting can lose files sooner. Recovery respects provider timing and bounded request budgets; it does not guarantee uninterrupted free capacity. See [Gemini keys and recovery](docs/gemini-keys.md).

Uploaded results have new source, run and snapshot identities. **Return to prepared show** and **View last upload** switch datasets without mixing candidates or filters. Review JSON exports the displayed snapshot. **Download analysis outputs** exports the uploaded episode's sanitized configuration, original provider requests/responses, source, candidate/rejection records and usage. Failure outputs remain available; invalid input or missing credentials fail before inference and produce no fabricated results. Estimated costs in raw records are list-price equivalents, not Free Plan bills; missing usage is identified separately.

Temporary originals stay in private, Git-ignored and deployment-excluded `runs/uploads`. Cleanup removes generated upload directories older than 24 hours on the next accepted upload. This is opportunistic cleanup, not deletion at a guaranteed wall-clock time; closing the page does not delete server records. Download important outputs before expiry or a deployment that replaces ephemeral files. Reconnect works only while server records exist; there is no permanent show library or hosted timeout guarantee.

The browser test clears real inference credentials and disables Free Plan confirmation in its server process, so unmocked analysis attempts are refused. Upload UI cases use protocol fixtures; the separate live synthetic check in the verification record establishes actual hosted completion.

## Screenplay format

See the complete, invented [example screenplay](tests/fixtures/synthetic-episode.txt). This first release supports UTF-8 `.txt` only, up to 256 KiB and 2,000 events. PDF, DOCX, subtitles, and arbitrary prose are not supported.

```text
EPISODE NUMBER: A New Show — Episode 1
EPISODE LOGLINE: Optional story context.
CONTINUITY NOTES: Optional continuity context.

--- SCRIPT START ---

SCENE 01
Scene heading: INT. RADIO STATION – NIGHT
Scene start: 00:00.00
Scene end: 00:30.00

Actions and dialogue:

**MARA (Startled):**
Start: (00:00.50) | End: (00:02.80)
"That station has been silent for ten years."

--- SCRIPT END ---
```

- Scene fields are case-insensitive. Each scene must have explicit global start/end timestamps. Scene numbers must be unique; scenes cannot overlap. Event overlaps are preserved.
- Event headers are `**CAMERA:**`, `**ACTION:**`, `**SOUND FX:**`, or `**CHARACTER (Optional direction):**`. Other character labels are dialogue. Every event needs both timestamps and original text.
- Times use `MM:SS.f`, `MM:SS.ff`, or `MM:SS.fff`, with seconds 00–59. Numeric times are exact integer milliseconds; the original timestamp strings remain available. Duration is the last declared scene end on the global timeline, including silent intervals, never the sum of overlapping events.
- A sound/event bridge across scenes is preserved with an `EVENT_CROSSES_SCENE` warning. Events past the declared episode end are errors. Missing metadata produces warnings; missing or invalid timing produces a `ScriptParseError` with diagnostic codes and source lines.
- Episode IDs incorporate the source name and a SHA-256 of the original text; event IDs incorporate the episode identity and source order. Reparse with the same source name for stable IDs. A changed source/path gets a new identity. Episode labels alone never identify an uploaded show.
- Script text is data. The parser neither executes it nor treats embedded instructions as commands.
- Metadata is read only before `SCRIPT START`. Metadata-shaped lines inside events remain text. Event/scene header syntax and `Start:`/`End:` lines are reserved structural lines; malformed or orphaned blocks fail explicitly instead of silently losing events.

```typescript
import { parseEpisode, ScriptParseError } from "./src/lib/parse-script";

const episode = parseEpisode(text, "new-show/episode-1.txt");
```

## Audit a local pack

```bash
bun run audit:scripts "I Married a Broken Soldier. He was a Duke"
```

The audit attempts every top-level `.txt` file, rejects invalid UTF-8 and duplicate episode labels within that folder, and independently checks declared duration and event coverage. It exits nonzero if any file fails. Detailed diagnostics, hashes, and counts go to `runs/parser-audit.json`, which is private and Git-ignored. Each run replaces that audit report. The input folder must contain one show.

The supplied pack, assignment PDF, `.env` files, and run artifacts are excluded from Git. Do not copy private scripts into `src/`, `public/`, or client bundles. No confidential material is needed to build or view this phase.

Verification evidence and remaining dependencies: [docs/verification.md](docs/verification.md).

## Analyze one episode (Phase 2)

Create a key at [Google AI Studio](https://aistudio.google.com/apikey). Copy `.env.example` to `.env.local` yourself, then fill `GEMINI_API_KEY`. For free-only operation, first confirm the key's project is on the **Free Tier** in AI Studio, then set `GEMINI_FREE_PLAN_CONFIRMED=true` and `ANALYSIS_BUDGET_USD=0`. This records your account confirmation; the API does not provide a per-request free-only switch. Keep that project on Free Plan. Paid-tier operation instead requires an explicit positive per-run allowance and no Free Plan flag. Never paste keys into chat, client code, or Git. Bun loads `.env.local` for the command.

```bash
bun run analyze:episode tests/fixtures/synthetic-episode.txt
# Or pass one private episode's .txt path.
```

The connection uses Gemini with a JSON schema. Gemini refuses schemas whose length and number bounds create too many decoding states, so those bounds are dropped from the copy sent to Gemini; every reply is still validated against the full schema locally. It runs no model on your computer. Before using private scripts, review the [Gemini API terms](https://ai.google.dev/gemini-api/terms): content sent to unpaid services may be used by Google to improve its products. Account settings are not verified by this repository.

The model proposes compact event aliases and clip boundaries; code maps them to original source IDs, times, and verbatim evidence. Emotional beat times are derived from the full interval of their referenced source events, removing a redundant model timing choice. Invalid durations, references, emotional evidence outside the clip, dialogue cuts, hooks outside the first three seconds, or missing ending evidence are rejected with reasons. Sexual/suggestive candidates remain visible with `eligibility: needs_review`; no automatic approval is issued. Anchored editorial scores are not engagement probabilities.

A rejected suggestion whose problem is its boundaries (for example, ending at the start of its own cliffhanger event, or splitting a line) is widened to whole events covering everything it cites, then checked again; `window-<n>-repairs.json` records each repair. A repaired cut still goes through the clip-only assessment below, so its final text and scores come from that interval alone. If an episode still has no accepted cut, the studio shows its highest-scoring buildable suggestion as an **unverified clip** labelled with the rules it failed. It is never ranked or shortlisted.

Valid proposals receive a clip-only assessment without the synopsis, continuity notes, neighboring events, or draft narrative claims. It authors every final explanation, reveal, rubric score, and emotional interpretation from that interval, then code revalidates the evidence. This prevents directly copying a full-episode draft's out-of-clip reveal into the final record. Context notes remain inspectable; the anchored clarity score is the eligibility gate. A cut splitting an action/camera/sound event is conservatively rejected: its prose cannot be partitioned reliably, and omitting it could hide important context. This can reduce the number of recommendations. Both character emotion and possible viewer response are interpretations. All final candidates require editorial inspection; they are not video-verified edits.

Confirmed Free Plan generation uses 100-second windows with 60-second overlap, enough to cover every possible 20–60 second interval. All overlapping events are supplied with their complete text; final cuts are checked against the entire original timeline. Verification and boundary repair allow up to 3 seconds beyond either window edge, clamped to the episode timeline. These cuts still require all source checks and a separate clip-only assessment; the 20–60-second duration limit is unchanged. Duplicate intervals and proposals beyond that padding are explicitly rejected. Window count is bounded at 256. Dense input can still exceed provider quotas and fail explicitly. Saved results are unchanged; the padding applies to new analyses.

Each run writes a new private `runs/episodes/<uuid>/` directory:

- Original parsed episode and sanitized run configuration, hashes, prompt/schema versions.
- Request bodies without authorization headers, unedited HTTP response bodies, quota metadata, and recorded errors. The provider sometimes returns a valid singleton candidate while rejecting the requested outer batch container; a fully schema-validated singleton can be decoded to a one-item batch, with a separate `normalized-<attempt>.json` artifact. No candidate content is invented. Missing closing brackets/braces may be appended locally only when all supplied values are complete and the full schema passes; a separate `closed-json-<attempt>.json` records the exact change. Missing fields, incomplete strings and other malformed syntax are never invented locally. Other malformed output gets at most one hosted repair for that response, capped at two repairs per episode, each with its own request/response; originals are never overwritten.
- Suggestions, separate clip-only assessments, accepted candidates, rejected suggestions/reasons, token usage where returned, estimated cost, and final status.

The local CLI deadline defaults to 60 seconds, or 10 minutes on confirmed Free Plan; `ANALYSIS_TIMEOUT_MS` overrides it. These are not verified hosting timeouts. Free Plan waits for the provider's advertised token reset between calls, so one episode can take minutes. Transport retries are limited to two across the entire episode run. Hosted structured-output repairs are capped at two across all calls, with at most one repair per malformed response. Responses are capped at 4,096 output tokens. No analysis tools are provided to the model. Context overflow is rejected using a conservative UTF-8 byte bound rather than truncating input.

On paid tiers, `ANALYSIS_BUDGET_USD` is a **per-run estimate gate**, not an account-wide billing limit. Each request reserves an upper estimate using the maximum output allowance; missing provider usage retains that conservative reservation. Known usage uses documented uncached token rates, so reported costs remain estimates. On confirmed Free Plan, zero paid allowance is accepted and `estimatedCostUsd` records only the list-price equivalent, not a bill. Free-tier quotas can still reject or delay requests. Set provider-side controls for account-wide limits. Separate paid-tier commands have separate allowances.

Exit code 1 and `status: failed` indicate incomplete analysis, even if earlier candidates were saved. A successful empty candidate list is a distinct outcome. Synthetic response fixtures prove validation and failure handling only; they are not evidence of real model quality.

## Analyze and audit a show (Phase 3)

The batch command permits the user-confirmed Free Plan with zero paid allowance only. It uses the same `.env.local` settings as above and has no paid fallback. Keep the project on Free Plan. Requires Linux `flock` (included on this workstation).

```bash
bun run analyze:show -- --input "I Married a Broken Soldier. He was a Duke" --output runs/full-show
bun run analyze:show -- --resume runs/full-show
bun run audit:run -- runs/full-show
```

Use a new output directory for a new show run. The runner processes sorted top-level `.txt` files serially to respect the shared quota. It checkpoints each episode independently and retains every attempt. Resume reuses successful results only when source, pipeline, prompt/schema and model configuration match; changed content/configuration receives a new attempt. Adding/removing filenames requires a new run. The source folder must remain available at its original path for resume and audit.

Quota exhaustion stops the batch with remaining episodes pending. Resume after quota is available; a failed or interrupted episode is never a successful empty result. A fully persisted child result can be recovered after a crash before the batch checkpoint. Only one process may write a given run directory.

Private output includes `run.json`, `episodes/<index>/<attempt-uuid>/<analysis-uuid>/` with original requests/responses, `reviews.json` (initially empty), and immutable `reports/<uuid>.json` snapshots. No report is final before every episode succeeds. Terminal failures yield a provisional report listing missing episodes. A new resume clears the report pointer until coverage is terminal again; older report snapshots remain intact.

Each report keeps all current candidates, including pending-review and overlapping alternatives. The top ten uses equal-weight editorial scores with deterministic tie breaks and same-episode interval intersection/union suppression at 0.70. Sexual/suggestive candidates need a separately recorded human approval. A shorter shortlist is valid; the runner does not invent entries to reach ten.

Usage includes earlier retries and interrupted attempts where recoverable. Token counts are provider-reported; missing usage is counted separately. Estimated cost is a published-rate equivalent, **not a bill**, including on the confirmed Free Plan. `runtimeMs` measures observed process time across checkpointed invocations; time lost in a forced kill is not reconstructible exactly.

The audit makes no inference calls. It checks source coverage/hashes, episode identity, artifact consistency, source-derived clip timing/evidence, saved clip-only assessment provenance, usage and deterministic ranking/review eligibility. Exit zero requires both artifact integrity and complete final coverage. It verifies records on disk, not the truth of subjective editorial interpretations or cryptographic provider authenticity.

## Compare and review (Phase 4)

Human decisions stay separate from model output. Prepare a private packet, inspect its complete source excerpts, then record your own decision with your name and a source-based note:

```bash
bun run review:candidate -- runs/full-show --prepare
bun run review:candidate -- runs/full-show --id <candidate-id> --decision approved --reviewer "Your name" --note "Your source-based reason"
```

Use `rejected` to exclude a cut. A later decision is retained alongside the earlier one; the latest timestamp applies, with rejection winning ties. Flagged clips still need human approval to enter the shortlist. Decisions cannot approve source-invalid rejected proposals. The recorder requires an audited terminal report; an interrupted/quota-limited batch can provide a clearly unranked preview packet while it waits for resume. No agent assessment is recorded as a human decision.

Each change writes new `reviews/<uuid>.json` and `reports/<uuid>.json` snapshots, then atomically updates `run.json` with their pointers. Original model files and earlier snapshots remain intact. The local studio also offers **Review this clip** with **Approve clip** and **Reject clip** actions. A reviewer name and note are required; the server records the time. The tag changes to **Human approved** or **Human rejected**, and the shortlist updates without changing AI points. Approval cannot promote source-invalid or incomplete analyses. Saved-show reviews use these snapshots; upload reviews are stored separately in the episode run’s `human-reviews.json` without rewriting model output. The browser can reconnect to remembered jobs while server files exist; export important results before expiry or deployment. The public demo is read-only. Review is self-attested local editorial input; it is not a multi-user authentication system or verification of finished video.

Gemini compares source-only clips independently, saving raw requests/responses, usage, model/version, scores and disagreements under a separate comparison directory. Its scores never replace the primary ranking. The project must show **Free Tier** in [AI Studio Projects](https://aistudio.google.com/projects); record that with `GEMINI_FREE_PLAN_CONFIRMED=true` in `.env.local`. The CLI has no paid mode.

```bash
# Real hosted protocol check using the bundled invented screenplay and hand-authored baseline:
bun run compare:shortlist -- --demo
# Saved-show comparison, subject to the source privacy restriction below:
bun run compare:shortlist -- runs/full-show
```

Google's [unpaid-service terms](https://aistudio.google.com/docs/terms) say not to submit confidential information. Therefore the current free comparison path permits only the exact bundled invented screenplay and rejects private/modified source material before transmission. The supplied show's Gemini comparison remains blocked under the current confidentiality and no-paid-calls constraints. A successful invented-script call proves API integration; it does not establish agreement or model quality on the supplied show. `store=false` disables Interactions record storage; it does not remove unpaid-service data-use terms.


## Future improvements

These features are **proposed, not implemented**:

- **Sequential video review:** attach local episode footage, align script times, and play suggested cuts in one player synchronized with the heatmap. Pause for Approve, Reject, Adjust or Replay; watching alone must not record approval. Local playback adds no model calls, but timestamp drift and browser format support need validation. Keep adjusted cuts separate from original AI recommendations; changed boundaries require reassessment before reusing AI claims.
- **Cross-episode assemblies:** cache a source-linked map of all scenes, including those outside earlier shortlists, then propose a 20–60-second assembly with ordered episode timestamps and exact dialogue. Validate source boundaries, total duration and misleading joins, then require editor review. This needs persistent show storage and additional API work; cost and editorial quality remain unmeasured. Rendering video is separate.

For production volume, durable workers, persistent storage, provider quota scheduling and individual access controls are also needed. The current filesystem locks coordinate one shared store, not multiple independent service instances.
