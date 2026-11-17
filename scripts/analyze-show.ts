import {parseArgs} from "node:util";
import {resolve} from "node:path";
import {GEMINI_CHAT_ENDPOINT, GEMINI_MODEL, ModelConfigSchema} from "../src/lib/model";
import {episodeStatus, runShow} from "../src/lib/show-run";

async function main() {
  const args = process.argv.slice(2); if (args[0] === "--") args.shift();
  const {values} = parseArgs({args, options: {input: {type: "string"}, output: {type: "string"}, resume: {type: "string"}, help: {type: "boolean"}}, allowPositionals: false});
  const usage = "Usage: bun run analyze:show -- --input <folder> --output <new-run-directory>\n       bun run analyze:show -- --resume <run-directory>";
  if (values.help) { console.log(usage); return; }
  if (values.resume ? values.input || values.output : !values.input || !values.output) throw new Error(usage);
  if (process.env.GEMINI_FREE_PLAN_CONFIRMED !== "true" || process.env.ANALYSIS_BUDGET_USD?.trim() !== "0") throw new Error("This batch command permits confirmed Free Plan usage only. Set GEMINI_FREE_PLAN_CONFIRMED=true and ANALYSIS_BUDGET_USD=0. No paid fallback is configured.");
  if (!process.env.GEMINI_API_KEY?.trim()) throw new Error("Set GEMINI_API_KEY in the Git-ignored .env.local.");
  const outputDirectory = resolve(values.resume ?? values.output!);
  const config = ModelConfigSchema.parse({endpoint: GEMINI_CHAT_ENDPOINT, model: GEMINI_MODEL, apiKeyEnv: "GEMINI_API_KEY", timeoutMs: Number(process.env.ANALYSIS_TIMEOUT_MS ?? 600_000), retryLimit: 2, spendingLimitUsd: 0, freePlanConfirmed: true, outputDirectory});
  const run = await runShow({inputDirectory: values.input, outputDirectory, resume: !!values.resume, config, onProgress(event) { console.log(JSON.stringify({at: new Date().toISOString(), ...event})); }});
  const counts = Object.fromEntries(["succeeded", "failed", "pending", "running", "interrupted"].map(status => [status, run.episodes.filter(entry => episodeStatus(entry) === status).length]));
  console.log(JSON.stringify({status: run.status, counts, runtimeMs: run.runtimeMs, outputDirectory, reportPath: run.reportPath}));
  if (run.episodes.some(entry => episodeStatus(entry) !== "succeeded")) process.exitCode = 1;
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Show analysis failed."); process.exitCode = 1; });
