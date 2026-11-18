# Hosted full studio

The full workspace at https://promos.devyansh.tech/studio uses HTTPS Basic
authentication. Enter username `studio` and the shared password. Everyone with
that password has the same access; rotate STUDIO_PASSWORD to revoke it.

Upload a folder of episode scripts or one UTF-8 `.txt` screenplay in the example
format. File validation still applies: 256 KiB per script and 2,000 timed events.
Choose Gemini, Groq, or an available OpenRouter `:free` model. Analyse next batch
processes up to three episodes sequentially and waits for another click.

Server configuration:

- HOSTED_STUDIO=true, PUBLIC_DEMO=false
- STUDIO_ORIGIN=https://promos.devyansh.tech (exact origin, no trailing slash)
- STUDIO_PASSWORD: randomly generated, at least 24 printable ASCII characters
- ANALYSIS_BUDGET_USD=0
- GEMINI_API_KEY and GEMINI_FREE_PLAN_CONFIRMED=true for a confirmed free project
- GROQ_API_KEY and GROQ_FREE_PLAN_CONFIRMED=true for a confirmed free account
- OPENROUTER_API_KEY for explicitly free catalog models

Keys and passwords belong only in Render environment variables; never in Git or
NEXT_PUBLIC_ variables. Missing hosted credentials fail closed. The only public
API is `/api/health`, which exposes no scripts, models, results or secrets.

The landing page and invented example assets remain public. Local mode retains
its existing loopback-only API behavior when HOSTED_STUDIO is false or absent.

Scripts go to the model provider you select. Free-tier quotas can pause analysis;
there is no paid fallback. Download source/results and raw outputs before leaving
or deploying. Browser state is not permanent storage, and Render Free runtime
files are ephemeral. This change does not add account separation, durable jobs,
or resume after reload. Keep one service instance; the filesystem lock and
cooldown do not coordinate across multiple instances.

CI runs type checks, tests, build/privacy guard and Docker build before automatic
deployment from main. Render checks `/api/health` rather than protected results.
