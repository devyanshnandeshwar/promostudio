# Promo Studio workflows

[Project overview](../README.md) · [Local setup](../README.md#setup)

## Use the studio

1. Open [the local studio](http://127.0.0.1:3000/studio). Choose one screenplay or a folder of episode scripts, then check the parse results.
2. Select **Analysis model**. Auto and manual selections can recover across configured free providers. A manual selection sets the first model to try, so a recovery attempt may send the script to a different configured provider. The scoreboard records which model assessed each cut.
3. Select **Analyse next batch** or **Analyse selected** to process up to three episodes in order. Start another batch when it finishes. Failed episodes require **Retry** or explicit selection.
4. Open a clip from the leaderboard or episode view. Use **Full analysis** and **Inspect source evidence** to check the reasoning and original events. Use **Review this clip** to record an approval or rejection with your name and a source-based note.
5. Export **Review JSON** for the displayed snapshot and source events. Use **Download analysis outputs** for the analyzed episode's source, sanitized configuration, original provider responses, candidate and rejection records, and usage.

The leaderboard updates after each successful episode and reports actual coverage. If a later step fails, source-checked partial clips remain inspectable under that episode and stay outside the leaderboard. A valid analysis can return zero candidates.

Set `RESULTS_RUN_DIRECTORY` to an audited local run and open [the saved-run view](http://127.0.0.1:3000/studio?run=saved) to review without an inference call. An unset path shows an empty state in local mode. The hosted studio uses the bundled ten-episode run when its saved-run path is unset. See the [hosted studio setup](hosted-studio.md).

## Reopen a saved upload bundle

Set `RESULTS_RUN_DIRECTORY` to the bundle directory and open [the saved-run view](http://127.0.0.1:3000/studio?run=saved). The studio reads the original saved results and rebuilds the shortlist without an inference call.

A `saved-uploads-v1` bundle contains a `bundle.json` manifest and a `reviews.json` array at its root. The manifest lists completed uploads in order using their job IDs, episode IDs, and source hashes. Each entry has a numbered directory such as `episodes/001/` containing the saved `job.json`, `episode.json`, and `outcome.json`. Initialize `reviews.json` to `[]` for a bundle without existing editorial decisions.

The server checks the saved episode identities and clip evidence before showing results. New decisions are appended to the bundle's review file. Keep the bundle in a private, writable directory outside deployed assets.

## Configure browser analysis

Set `ANALYSIS_BUDGET_USD=0` and configure at least one free provider in `.env.local`. For Gemini or Groq, confirm the relevant project or account is on the free tier before setting its confirmation flag. The web selector also offers compatible OpenRouter `:free` text models. It checks structured output support, context and output capacity, pricing, and reasoning requirements. The server rechecks pricing before sending the script and disables OpenRouter's automatic provider fallback. See the [environment variables](../README.md#environment-variables) and [Gemini keys and recovery](gemini-keys.md).

Inference runs on the selected provider's servers. Review data-use terms for each configured provider before sending confidential scripts. The web path uses free configurations. Provider limits and availability vary.

Browser analysis requires Linux `flock`. A filesystem lock allows one analysis at a time per shared store, with a 60-second interval between starts. The request body has a 30-second limit. The model deadline is nine minutes. `ANALYSIS_TIMEOUT_MS` controls the CLI deadline.

Jobs save completed steps and the browser remembers job IDs so it can reconnect while the files exist. The browser must be open to resume. Uploads go under Git-ignored `runs/uploads`. The next accepted upload removes generated upload directories older than 24 hours. Export important records before expiry or an ephemeral host restarts.

## How cuts are selected

The `promo-v10` prompts ask what experience the opening promises and what outcome the viewer wants. The cliffhanger should point to a specific pending action, choice, or consequence. The proposal prompt also asks for distinct reasons to watch. Ranking suppresses heavy same-episode overlaps but can still return clips with similar emotional angles.

The server checks whole-event boundaries, the 20–60-second duration, and cited evidence. Hook evidence belongs in the first three seconds and ending evidence in the last three. The reassessment gets only the fixed clip. It rewrites all explanations and scores from the events inside that interval.

The total score sums five equally weighted criteria, each scored 1–5. The criteria are hook, cliffhanger, standalone clarity, emotional progression, and pacing. The timeline marks the location of cited emotional beats. Editor labels, video alignment, and audience response require separate validation. Saved runs record the prompt and model that produced them.

## Screenplay format

See the complete, invented [example screenplay](../tests/fixtures/synthetic-episode.txt). Use a UTF-8 `.txt` screenplay with at most 256 KiB and 2,000 timed events.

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
bun run audit:scripts "/path/to/show-folder"
```

The audit attempts every top-level `.txt` file, rejects invalid UTF-8 and duplicate episode labels within that folder, and independently checks declared duration and event coverage. It exits nonzero if any file fails. Detailed diagnostics, hashes, and counts go to `runs/parser-audit.json`, which is private and Git-ignored. Each run replaces that audit report. The input folder must contain one show.

The supplied pack, assignment PDF, `.env` files, and run artifacts are excluded from Git. Do not copy private scripts into `src/`, `public/`, or client bundles. No confidential material is needed to build or view this phase.

See the [verification record](verification.md).

## Analyze one episode with the CLI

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

## Analyze and audit a show with the CLI

The batch command permits the user-confirmed Free Plan with zero paid allowance only. It uses the same `.env.local` settings as above and has no paid fallback. Keep the project on Free Plan. The batch command requires Linux `flock`. For packaging instructions, see the [full-show guide](run-folder-analysis.md).

```bash
bun run analyze:show -- --input "/path/to/show-folder" --output runs/full-show
bun run analyze:show -- --resume runs/full-show
bun run audit:run -- runs/full-show
```

Use a new output directory for a new show run. The runner processes sorted top-level `.txt` files serially to respect the shared quota. It checkpoints each episode independently and retains every attempt. Resume reuses successful results only when source, pipeline, prompt/schema and model configuration match; changed content/configuration receives a new attempt. Adding/removing filenames requires a new run. The source folder must remain available at its original path for resume and audit.

Quota exhaustion stops the batch with remaining episodes pending. Resume after quota is available; a failed or interrupted episode is never a successful empty result. A fully persisted child result can be recovered after a crash before the batch checkpoint. Only one process may write a given run directory.

Private output includes `run.json`, `episodes/<index>/<attempt-uuid>/<analysis-uuid>/` with original requests/responses, `reviews.json` (initially empty), and immutable `reports/<uuid>.json` snapshots. No report is final before every episode succeeds. Terminal failures yield a provisional report listing missing episodes. A new resume clears the report pointer until coverage is terminal again; older report snapshots remain intact.

Each report keeps all current candidates, including pending-review and overlapping alternatives. The top ten uses equal-weight editorial scores with deterministic tie breaks and same-episode interval intersection/union suppression at 0.70. Sexual/suggestive candidates need a separately recorded human approval. A shorter shortlist is valid; the runner does not invent entries to reach ten.

Usage includes earlier retries and interrupted attempts where recoverable. Token counts are provider-reported; missing usage is counted separately. Estimated cost is a published-rate equivalent, **not a bill**, including on the confirmed Free Plan. `runtimeMs` measures observed process time across checkpointed invocations; time lost in a forced kill is not reconstructible exactly.

The audit makes no inference calls. It checks source coverage/hashes, episode identity, artifact consistency, source-derived clip timing/evidence, saved clip-only assessment provenance, usage and deterministic ranking/review eligibility. Exit zero requires both artifact integrity and complete final coverage. It verifies records on disk, not the truth of subjective editorial interpretations or cryptographic provider authenticity.

## Compare and review saved cuts

Prepare a private packet and inspect its complete source excerpts. Replace the example ID with the candidate ID from that packet, then record your decision with your name and a source-based note.

```bash
bun run review:candidate -- runs/full-show --prepare
bun run review:candidate -- runs/full-show --id "candidate-id-from-packet" --decision approved --reviewer "Your name" --note "Your source-based reason"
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

The free comparison path accepts only the exact bundled invented screenplay and rejects private or modified source material before transmission. Review [Google's unpaid-service terms](https://aistudio.google.com/docs/terms) before sending scripts to Gemini. The supplied show's Gemini comparison remains blocked under the current confidentiality and no-paid-calls constraints. A successful invented-script call proves API integration; it does not establish agreement or model quality on the supplied show. `store=false` disables Interactions record storage; it does not remove unpaid-service data-use terms.
