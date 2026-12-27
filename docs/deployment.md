# Public demo deployment

> This document records the original public-demo rollout. For the current password-protected Render deployment, see the [hosted studio setup](hosted-studio.md) and [CI guide](cicd.md). For a local preview with recorded data, use the [README setup](../README.md#installation).

The user selected **public demo data only** for Phase 7. The supplied show, private source folder and its run artifacts remain on this computer. This is a separate deployment scope from the eventual assignment evaluator journey.

## What is public

- The invented `public/examples/night-platform.txt` and its recorded real Groq run `88f34581-1e02-4ebb-b218-b5165515b402`.
- One source-validated 32-second candidate, its review JSON and sanitized original model-output archive under `public/demo/`.
- A new analysis can accept **only that exact unchanged public screenplay**. Other input is rejected before a provider call or run-directory write. A configured same-origin request, confirmed Groq Free Plan, zero paid allowance, valid key, one-at-a-time filesystem lock and 60-second start interval are required.

`PUBLIC_DEMO=true` ignores `RESULTS_RUN_DIRECTORY` completely. The local app keeps its existing behavior when that flag is false or absent. Do not mount private run/source folders into the public container.

## Send the source to GitHub

1. The user created the private repository [devyanshnandeshwar/promostudio](https://github.com/devyanshnandeshwar/promostudio) and explicitly selected `main` for its initial push.
2. Run the following from a terminal. The explicit file list includes the public invented data; `.env.local`, supplied scripts, `runs/` and `output/` are excluded. Never force-add ignored files.

```bash
git branch -M main
git add .dockerignore .env.example .gitignore Dockerfile render.yaml package.json bun.lock next-env.d.ts next.config.ts postcss.config.mjs tsconfig.json src public scripts tests e2e README.md PRODUCT.md DESIGN.md docs
git diff --cached --name-only
git commit -m "Build promo discovery app and public demo"
gh auth login
gh auth setup-git
git remote add origin https://github.com/devyanshnandeshwar/promostudio.git
git push -u origin main
```

Authenticate in your browser when `gh` asks if Git credentials are not already configured. Do not paste tokens or API keys into chat. If Git asks for a commit name/email, configure your own identity before retrying the commit. This initial push uses `main` as explicitly requested by the user; the previous suggested `codex/public-demo` branch is no longer the deployment target.

## Local container acceptance

The image builds with Bun 1.4.1 and runs Next's standalone server on Node 24 as the non-root `node` user. The runner includes Linux `flock` and certificate authorities. `.dockerignore` admits only build inputs; private files never enter the build context. Runtime secrets are not build arguments.

```bash
docker build -t kukuai:public-demo .
docker run --rm --name kukuai-demo -p 127.0.0.1:3107:3000 \
  -e PUBLIC_DEMO_ORIGIN=http://127.0.0.1:3107 \
  kukuai:public-demo
# In a second terminal:
bun run test:demo
```

This container intentionally has no inference key. Recorded results and downloads work; the approved-example submission reports a configuration error. The browser check submits only rejected input, so it cannot incur inference usage. It can also target a deployed demo with `PUBLIC_DEMO_TEST_URL=https://your-service.onrender.com bun run test:demo`.

## Render setup

`render.yaml` defines one **Free** Docker web service in Singapore, one instance, health check `/api/results`, and automatic deploys disabled. The user must confirm the intended workspace before creation. The source must exist in the remote repository first; local configuration cannot be read by Render.

Create a Blueprint from the private repository and its `main` branch, or create a Docker Web Service with the same settings. Let Render use the Dockerfile's start command. The container binds `0.0.0.0:$PORT`; Render provides `RENDER_EXTERNAL_URL` for the exact allowed origin. For a custom domain, set `PUBLIC_DEMO_ORIGIN` to its exact HTTPS origin without a trailing slash.

Enter `GROQ_API_KEY` **yourself** in Render's secret/environment prompt. Use the same confirmed Free Plan project. The Blueprint specifies `GROQ_FREE_PLAN_CONFIRMED=true` and `ANALYSIS_BUDGET_USD=0`; no paid provider fallback exists. No Gemini key is needed. Never upload `.env.local` or add a Next `NEXT_PUBLIC_` API key variable.

Before applying, verify the service compute plan is Free and the workspace's billing/usage limits. A Free service label alone does not guarantee zero account-wide charges: [Render's free-service documentation](https://render.com/docs/free) describes build/bandwidth overages, idle spin-down and loss of local files. The earlier project plan records Render credits; their current balance has not been verified and is not assumed.

Render [documents HTTP response durations up to 100 minutes](https://render.com/docs/render-vs-vercel-comparison). The application still stops body reads at 30 seconds and model work at nine minutes. Actual deployed streaming, cold-start behavior and the load-balancer origin headers must pass acceptance; published limits and local success are not proof of a hosted pass.

## Hosted acceptance still required

- Record the exact remote commit, deployed image/revision and URL.
- Open a fresh browser session; verify the public-demo banner, one recorded candidate, all-candidate view, evidence and exact JSON downloads.
- Run `test:demo` against the hosted URL. Check first load after idle, mobile/keyboard behavior, private-file 404s and rejected input without inference.
- After the user sets the confirmed free key, upload the unchanged public example once through the deployed form. Verify streamed progress, the new run ID, source validity, timing and raw export. Do not substitute the recorded result for this live check.
- Confirm saved results work when inference fails. Closing/reloading during a request does not provide durable job recovery.

The filesystem lock/cooldown is for one service instance only. It resets after Render discards its ephemeral filesystem; redeployments can overlap old/new instances briefly. Do not scale this public demo or enable overlapping deployments during analysis. Free-provider quotas remain the account backstop; there is no distributed request or account-wide bill limiter. Uploaded records must be downloaded before restart/idle spin-down. The recorded public data is baked into the image and remains available afterward.

No hosted acceptance result, public URL, full-show top ten, private evaluator access or completed Phase 7 is claimed until those checks actually run.
