# Three Gemini keys and automatic recovery

This feature is implemented in the source checkout. Deploy the updated build before configuring the hosted studio to use it. Do not paste keys into chat or commit them.

## 1. Create the keys

For each of your three Google accounts:

1. Open [Google AI Studio API Keys](https://aistudio.google.com/apikey) in that account's browser profile.
2. Choose its intended Google Cloud project, or create/import a project through AI Studio's Projects dashboard. Create a Gemini API key for that project.
3. Record the **project ID**, not its display name. All three IDs must identify independent projects to provide independent quota groups. Display names and key labels can repeat; using Primary / Backup 1 / Backup 2 makes administration easier.
4. Check the project's free-tier eligibility and [active model limits](https://aistudio.google.com/rate-limit). Complete any verification Google requests. Set the confirmation below to `true` only after confirming the free configuration.

Google's [key setup documentation](https://aistudio.google.com/docs/api-key) explains project import and key creation. Keys in one project share [project rate limits](https://aistudio.google.com/docs/rate-limits); account names are not quota identifiers. The app groups routes by the project IDs you supply; it cannot independently prove which project owns a key.

## 2. Configure the server

For local development, add these values to your existing `.env.local` and restart `bun run dev`. Replace the placeholder values yourself:

```dotenv
ANALYSIS_BUDGET_USD=0

GEMINI_API_KEY=your_first_secret_key
GEMINI_PROJECT_ID=your-first-project-id
GEMINI_FREE_PLAN_CONFIRMED=true

GEMINI_API_KEY_2=your_second_secret_key
GEMINI_PROJECT_ID_2=your-second-project-id
GEMINI_FREE_PLAN_CONFIRMED_2=true

GEMINI_API_KEY_3=your_third_secret_key
GEMINI_PROJECT_ID_3=your-third-project-id
GEMINI_FREE_PLAN_CONFIRMED_3=true
```

Keep the original first-slot names exactly as shown: there is no `_1` suffix. Additional slots require their own valid project ID and free-plan confirmation. Duplicate secret values are rejected. Existing single-key setups without first-slot project metadata remain compatible, but supply the project ID when using all three slots.

For the deployed studio, open the Render service → **Environment**, add the same names and values, then choose **Save, rebuild, and deploy** for new code, or **Save and deploy** if the updated build is already deployed. **Save only** does not activate changes until a deploy. See [Render's instructions](https://render.com/docs/configure-environment-variables). Never use `NEXT_PUBLIC_` for these secrets. Download existing outputs before a deployment because the current host's files are ephemeral.

## 3. Enable other providers if available

These optional server variables enable the existing fallback integrations:

```dotenv
GROQ_API_KEY=your_groq_secret_key
GROQ_FREE_PLAN_CONFIRMED=true
OPENROUTER_API_KEY=your_openrouter_secret_key
```

Only configure Groq's confirmation after verifying the account's free setup. OpenRouter routes are restricted to explicit compatible `:free` models and revalidated before use; paid model/provider fallbacks are disabled.

## 4. Use recovery

Open `/studio`, leave **Analysis model** on **Auto**, load your `.txt` script and start analysis. The server tries configured Gemini projects in order, then Groq, then catalog-compatible free OpenRouter models. A manual model choice sets its preferred routes first; recovery can still use another configured provider. Actual generation and assessment models appear on clips and in exports.

A temporary limit with a known retry time is respected; an independent available route can continue work. Explicit daily-quota metadata is distinguished from unknown throttling. Rejected credentials are disabled until changed. No account capacity is inferred from key presence, and the app does not silently upgrade to paid inference.

If all routes are unavailable, the job retains completed steps. The app respects supplied retry times. If the reset is unknown, it schedules an availability recheck without presenting that check as a quota reset; operator-action cases show **Reconnect / resume analysis**. Refreshing restores up to 50 remembered jobs, with only job IDs saved in browser storage. Jobs expire after 24 hours; analysis cannot be recovered if ephemeral server files are removed. Stop prevents future dispatches but cannot undo a request already sent.

## Verification limits

Automated recovery tests use synthetic providers rather than consuming your live account quotas. Adding keys is not proof that Google grants three equal or unlimited quotas. Check each project's active limits yourself; uninterrupted free capacity is not guaranteed.
