# Hosted full studio

The full workspace at https://promos.devyansh.tech/studio redirects to a sign-in
page at /login. Enter username `studio` and the shared password. Sign-in sets a
7-day HttpOnly session cookie holding only an expiry and its HMAC, never the
password. Everyone with that password has the same access; rotate
STUDIO_PASSWORD to revoke it and every existing session.

Upload a folder of episode scripts or one UTF-8 `.txt` screenplay in the example
format. File validation still applies: 256 KiB per script and 2,000 timed events.
Choose Auto (recommended), Gemini, Groq, or an available OpenRouter `:free` model. Auto and manual selections can recover across configured free providers; a manual choice sets the preferred first model. Analyse next batch
processes up to three episodes sequentially and waits for another click.

Server configuration:

- HOSTED_STUDIO=true, PUBLIC_DEMO=false
- STUDIO_ORIGIN=https://promos.devyansh.tech (exact origin, no trailing slash)
- STUDIO_PASSWORD: at least 8 printable ASCII characters, no spaces
- ANALYSIS_BUDGET_USD=0
- GEMINI_API_KEY and GEMINI_FREE_PLAN_CONFIRMED=true for a confirmed free project
- GROQ_API_KEY and GROQ_FREE_PLAN_CONFIRMED=true for a confirmed free account
- OPENROUTER_API_KEY for explicitly free catalog models

Keys and passwords belong only in Render environment variables; never in Git or
NEXT_PUBLIC_ variables. Missing hosted credentials fail closed. The only public
API is `/api/health`, which exposes no scripts, models, results or secrets.

The landing page and invented example assets remain public. Local mode retains
its existing loopback-only API behavior when HOSTED_STUDIO is false or absent.

Scripts can go to configured Gemini projects, Groq and compatible free OpenRouter models during recovery; there is no paid fallback. Completed provider calls are checkpointed, and the browser stores job IDs so refreshing can reconnect while server files exist. Unknown reset times are shown honestly with a reconnect/resume control. Jobs expire after 24 hours. Resume requires an open browser; it is not an independent background queue. Download source/results and outputs before deploying: Render Free runtime files remain ephemeral, so a restart/deployment can remove jobs and require re-upload. Keep one service instance; filesystem locks do not coordinate across instances.

For the three-Gemini-key setup and optional fallback providers, see [Gemini keys and recovery](gemini-keys.md).

CI runs type checks, tests, build/privacy guard and Docker build before automatic
deployment from main. Render checks `/api/health` rather than protected results.
