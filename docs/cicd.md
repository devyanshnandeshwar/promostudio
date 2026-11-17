# Public demo CI/CD

The Next.js frontend and API routes deploy together as one Docker web service.
The private studio remains local; production uses `PUBLIC_DEMO=true`.

## Pipeline

1. Open a pull request. GitHub Actions installs the locked Bun dependencies,
   runs `bun run verify` (type checks, tests, production build and privacy guard),
   and builds the deployment Docker image.
2. Merge into `main`. The same checks run on that commit.
3. Render's `autoDeployTrigger: checksPass` rebuilds and deploys `main` only
   after its checks pass. Failed checks prevent an automatic deployment.
4. Render checks `/api/results` before routing traffic to the new version.

Saving files locally does not deploy them. Changes must be committed, pushed,
and merged; builds and deployment take time. An open browser may need a refresh.
No GitHub deployment token or secret deploy hook is needed: Render watches checks
through its connected GitHub integration.

## First-time activation

- Merge `.github/workflows/ci.yml` and `render.yaml` through a pull request.
- Connect the private `devyanshnandeshwar/promostudio` repository to Render.
- In the confirmed workspace, use the Blueprint's Free Docker web service in
  Singapore, linked to `main`. If the service already exists, update that service
  instead of creating a duplicate. Verify Auto-Deploy is **After CI Checks Pass**.
- Keep `PUBLIC_DEMO=true`, `ANALYSIS_BUDGET_USD=0`, and
  `RESULTS_RUN_DIRECTORY` empty. The current source uses Gemini;
  set `GEMINI_API_KEY` privately in Render and confirm that project's free tier
  before setting `GEMINI_FREE_PLAN_CONFIRMED=true`. Never copy `.env.local`.
- For an initial preview without inference, leave the key unset and its free-tier
  confirmation false. Recorded demo results work without a provider key.
- Optionally protect `main` with pull requests and the **Verify** required check.
- After the deploy becomes live, record its URL and commit, then run
  `PUBLIC_DEMO_TEST_URL=https://YOUR-SERVICE.onrender.com bun run test:demo`.

The remote repository may lag the local application. Publish the intended
application changes through their own reviewed commit/PR before expecting new
features in production. Match provider environment variables to the deployed
revision; older revisions used Groq.

## Limits

The public demo accepts only the exact invented example screenplay. Free service
idle spin-down can delay the first request. Runtime files are ephemeral, and
deployments can interrupt an active analysis. Download results before a deploy;
this pipeline does not add persistent storage or background job recovery.

For rollback, select a prior successful deployment in Render, verify the result,
and check whether automatic deploys need re-enabling afterward.

References: [Render deploys](https://render.com/docs/deploys),
[Blueprint auto-deploy setting](https://render.com/docs/blueprint-spec#autodeploytrigger).
