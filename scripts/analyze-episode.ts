import { readFile, stat } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { analyzeEpisode } from "../src/lib/analyze";
import { MAX_SCRIPT_BYTES } from "../src/lib/contracts";
import { GEMINI_CHAT_ENDPOINT, GEMINI_MODEL } from "../src/lib/model";
import { parseEpisode } from "../src/lib/parse-script";

async function main() {
  const filename = process.argv[2];
  if (!filename || process.argv.length !== 3 || extname(filename).toLowerCase() !== ".txt") throw new Error("Usage: bun run analyze:episode <single-episode.txt>");
  const spendingLimitUsd = Number(process.env.ANALYSIS_BUDGET_USD);
  const freePlanConfirmed = process.env.GEMINI_FREE_PLAN_CONFIRMED === "true";
  if (!Number.isFinite(spendingLimitUsd) || (freePlanConfirmed ? spendingLimitUsd !== 0 : spendingLimitUsd <= 0)) throw new Error("Set ANALYSIS_BUDGET_USD to a positive allowance, or zero with GEMINI_FREE_PLAN_CONFIRMED=true after checking the account is on Free Plan.");
  const sourceName = resolve(filename);
  const info = await stat(sourceName);
  if (!info.isFile() || info.size > MAX_SCRIPT_BYTES) throw new Error("Supply one UTF-8 .txt file no larger than 256 KiB.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(sourceName)); }
  catch { throw new Error("Could not decode the screenplay as UTF-8. Export it as UTF-8 plain text."); }
  const episode = parseEpisode(text, sourceName);
  const result = await analyzeEpisode(episode, {}, {
    endpoint: GEMINI_CHAT_ENDPOINT, model: GEMINI_MODEL, apiKeyEnv: "GEMINI_API_KEY",
    timeoutMs: Number(process.env.ANALYSIS_TIMEOUT_MS ?? (freePlanConfirmed ? 600_000 : 60_000)), retryLimit: 2,
    spendingLimitUsd, freePlanConfirmed, outputDirectory: "runs/episodes",
  });
  process.stdout.write(JSON.stringify({status: result.status, runId: result.runId, candidates: result.candidates.length, pendingReview: result.candidates.filter((candidate) => candidate.eligibility === "needs_review").length, rejectedSuggestions: result.rejectedSuggestions.length, artifactDirectory: result.artifactDirectory}) + "\n");
  if (result.status === "failed") { process.stderr.write(`${result.error.code}: ${result.error.message}\n`); process.exitCode = 1; }
}

main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : "Single-episode analysis failed.") + "\n");
  process.exitCode = 1;
});
