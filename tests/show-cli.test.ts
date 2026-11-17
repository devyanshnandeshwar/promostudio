import {expect, test} from "bun:test";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

const command = new URL("../scripts/analyze-show.ts", import.meta.url).pathname;
test("show CLI refuses every paid configuration without exposing the API key", async () => {
  const root = await mkdtemp(join(tmpdir(), "kuku-show-cli-"));
  try {
    for (const [free, budget] of [["false", "1"], ["true", "1"], ["false", "0"], ["true", ""]]) {
      const result = Bun.spawnSync([process.execPath, command, "--", "--input", root, "--output", join(root, "output")], {cwd: root, env: {...process.env, GEMINI_FREE_PLAN_CONFIRMED: free, ANALYSIS_BUDGET_USD: budget, GEMINI_API_KEY: "synthetic-do-not-emit"}});
      expect(result.exitCode).toBe(1); expect(result.stderr.toString()).toContain("Free Plan");
      expect(result.stderr.toString() + result.stdout.toString()).not.toContain("synthetic-do-not-emit");
    }
    const help = Bun.spawnSync([process.execPath, command, "--help"], {cwd: root});
    expect(help.exitCode).toBe(0); expect(help.stdout.toString()).toContain("--resume");
  } finally { await rm(root, {recursive: true, force: true}); }
});
