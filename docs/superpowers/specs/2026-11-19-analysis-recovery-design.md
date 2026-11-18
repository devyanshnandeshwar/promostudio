# Analysis recovery across configured providers

Status: approved by the user in chat; implemented in the current workspace. Deployment and live key configuration remain separate.

## Intent and agreed direction

Users should start an episode once and receive understandable progress while the server handles provider availability. The user chose Gemini plus other providers, and intends to configure three Gemini keys from different Google accounts. Separate Google Cloud project IDs, rather than account names or key labels, identify quota groups. Actual capacity has not been checked.

## Current behavior

The browser sends one multipart upload to `/api/analyze` and holds an NDJSON response open. `handleEpisodeUpload` validates the script, acquires the upload lock and calls `analyzeEpisode`. `HostedModelRun` handles provider requests and bounded retries. Generation runs per overlapping timeline window; each unique source-valid proposal gets a separate clip assessment. A persistent 429 pauses the browser batch; there is no automatic provider fallback or reconnectable job API.

The existing model catalog offers Gemini, Groq and compatible OpenRouter free variants. Web uploads require a confirmed free configuration and zero paid allowance. Hosted studio access uses shared Basic Auth. Private artifacts and upload locks use local files. The current Render configuration uses one free instance; its files are ephemeral.

## Goals

- Keep secrets and fallback decisions on the server.
- Recover from temporary throttling, configuration failures and unavailable providers without repeated user clicks.
- Preserve validated completed analysis steps across fallback and browser refresh while server records exist.
- Report the actual provider/model for every generated and assessed candidate.
- Bound attempts, elapsed time and retention; wait clearly when every approved route is unavailable.
- Preserve free-only routing, source checks, human review and existing saved-result reading.

## Non-goals and unacceptable outcomes

No paid inference, new user-account system, multi-instance coordination, guaranteed free capacity, or blind round-robin rotation on every 429. No claims that key presence proves quota availability. No loss of earlier successful episode results. No silent attribution of mixed-model work to one model. No promise of recovery after ephemeral storage is lost. No hosting purchase or deployment as part of this design.

## Approaches

1. Gemini only: multiple configured Gemini projects, bounded waits and saved progress. Keeps model identity stable but has fewer fallback options. Not selected.
2. Gemini plus existing providers: Gemini projects followed by configured Groq and compatible OpenRouter free models. Offers more available routes, with differing model behavior and explicit provenance. Selected by the user.
3. Paid capacity: would change the project's zero-paid-call constraint. Excluded.

## Proposed implementation decisions

These are builder proposals, not additional user commitments.

### Server configuration and routing

Keep `GEMINI_API_KEY` backward compatible. Add two optional server secret slots and a project ID associated with each configured Gemini slot. Use fixed environment-variable names rather than placing keys inside JSON config. Validate project metadata, reject duplicate secret values and group routes sharing a project ID; labels are never quota identifiers. Free-tier confirmation must cover each Gemini project separately.

Use an explicit ordered set of approved routes: configured Gemini projects, configured Groq, then compatible OpenRouter free models. Retain manual model selection; it selects the preferred first route. An Auto choice is the proposed default for new uploads. Capture the approved fallback chain at job creation; server-side price/compatibility checks still run before an OpenRouter dispatch. Missing or ineligible providers are skipped. Never allow paid fallback. Public-demo restrictions remain fixed to the bundled example and existing model until separately requested.

### Error classification and route availability

Separate authentication/configuration errors, rate limits, unavailable models, transient transport/5xx failures, invalid output and invalid input. Use supported provider error details and retry metadata when available. A 429 without sufficient details is `rate_limited_unknown`, not proven daily quota exhaustion. Respect retry timing and mark that quota group unavailable until its permitted retry time; another independently available approved route can be selected. A provider instruction to stop or a policy denial is terminal, not a reason to cycle accounts. Invalid scripts and local storage failures do not trigger provider fallback.

Authentication failures disable that credential until the configured secret changes or an administrator explicitly rechecks it. Known quota exhaustion marks the relevant quota group unavailable until the reported reset. When no reset is known, use bounded retries and an availability recheck rather than inventing a reset time. Retain a sanitized operator diagnostic; expose no keys or raw provider payloads in status responses.

Maintain provider/group availability in server records across jobs so each episode does not rediscover the same unavailable routes. Distinguish retrying a route from trying a different route: the existing two transport retries and two structured-output repairs remain global per episode; a first attempt on another approved route does not consume a transport retry. For each unfinished step, try each approved route at most once before entering waiting. A due availability recheck can retry that unfinished step only while its remaining lifetime dispatch budget allows it. Changing routes or resuming does not replenish budgets. With W scheduled windows and R approved routes, cap total dispatches at `(9 * W + 2) * R + 2`: at most eight proposals per window, two repair steps, and two transport retries. Persist the counters, and apply the existing nine-minute overall active-work allowance across routes and resumes, excluding explicit waiting between executions. If the active-work or dispatch budget is exhausted, fail clearly with preserved partial results. Bounded routing must not make a slow provider loop indefinitely.

### Job lifecycle and completed steps

Introduce authenticated create/status/resume endpoints. Creation accepts the existing bounded multipart input and returns a job ID. Use an idempotency key scoped to the shared studio plus a validated source/config hash; a repeated create returns its existing job and cannot launch duplicate workers. Retrying with different content under the same key is rejected.

Persist source, prompt/schema versions, window schedule, completed generations, resolved/deduplicated proposals, assessments, provenance, attempts and final outcome with existing atomic file helpers. Checkpoint a validated step before advancing. A step identity includes source hash, prompt/schema version, step kind and window/clip identity. Reuse completed validated steps; do not dispatch them again just because a route changed. Save artifacts under unique attempt directories. An uncertain in-flight request after a process crash can be repeated; exactly-once remote inference is not promised.

The browser polls a small status payload and retrieves the final result/archive separately. It retains job IDs so a refresh can reconnect. States are queued, running, waiting, succeeded, failed and expired; waiting includes a reason, next attempt time when known, and whether user/admin action is required. Preserve the old streaming endpoint for the demo/legacy caller initially, delegating analysis work to shared internals rather than duplicating recovery logic.

Keep one active episode worker for this deployment using the existing lock pattern. Resume is idempotent and never creates a second worker. Waiting jobs yield the execution slot. A due waiting job is resumed by an authenticated client request; this initial version does not promise automatic execution while all browsers are closed. Browser queueing remains sequential and preserves earlier episode results. Stop prevents further dispatch and does not claim to undo a request already sent.

### Model provenance and result integrity

Generation and assessment can use different models after fallback. Preserve their route/model identities per step and expose both on candidates and exports. Reuse the same schema and source verification on every provider. Version new persisted job contracts and extend existing result contracts compatibly, preserving old artifacts. Never silently label a mixed-model episode with only its originally selected model.

### User experience

Show progress by completed windows/clip checks with a short state message: analysing, waiting for capacity, trying another provider, complete or needs attention. Do not invent a completion estimate. Explain automatic provider routing near Auto selection before analysis begins. Display provider changes as status text, not interrupting dialogs. If every route is unavailable, retain progress and show a retry time when known, or a retry control and honest explanation when unknown. Key errors get an operator-facing setup instruction; end users are not asked to paste keys. Keep accessible status announcements and existing downloads/reviews.

### Storage and privacy limits

Reuse private local files and shared-studio authorization. Possession of a job ID never bypasses authorization. Keep secrets out of artifacts, browser storage and responses. Persist only IDs in browser storage, never keys or source scripts. Retention applies to source, results and checkpoints together, with visible expiration and cleanup that never deletes an active job. Preserve the current 24-hour upload retention as the default.

On the current ephemeral host, refresh recovery works while job records remain. A lost record returns an explicit expired/unavailable state and requires re-upload; do not claim durable deployment recovery. A persistent disk or database and an independent worker would be a separate infrastructure decision if that stronger guarantee is needed.

## Scope and compatibility

Expected changes: model configuration/catalog and provider client; analysis step orchestration/checkpoints; upload job routes and contracts; workbench batch handling and model picker; candidate/result provenance and readers; exports/reviews where they consume changed contracts; environment examples, hosted setup and build privacy checks. CLI commands retain their current default model and payment policy. Existing public demo, saved runs and source verification must remain readable and protected.

No framework code should be written before reading the installed Next.js guides required by AGENTS.md.

## Verification for implementation

Use deterministic fake provider endpoints, not live quota consumption, to verify temporary 429 recovery, unknown 429 wording, exhaustion/reset metadata, rejected keys, fallback to each provider, skipped missing setup, free-only routing, and all-routes-unavailable waiting. Verify shared project grouping, retry/repair/dispatch budgets across routes and no fallback on script/storage/policy errors.

Verify completed steps are not repeated during fallback, duplicate create/resume cannot start concurrent work, reload reconnects to the same job, stale workers can be recovered safely while records remain, and missing/expired records are reported honestly. Validate mixed-model provenance, legacy results, review/export integrity, auth boundaries and secret exclusion. Exercise one browser analysis flow through a provider failure and automatic recovery, then run the project's relevant tests/typecheck/build privacy guard.

## Sources for naming and quota assumptions

- https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects — project display names need not be unique; project IDs are globally unique.
- https://docs.cloud.google.com/api-keys/docs/reference/rest/v2/projects.locations.keys — mutable key display names are separate from unique key resource identities.
- https://aistudio.google.com/docs/rate-limits — Gemini rate limits apply per project and actual capacity is not guaranteed.
