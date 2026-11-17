import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root,{recursive:true,force:true}); });
const command = new URL("../scripts/analyze-episode.ts",import.meta.url).pathname;

test("single-episode command requires explicit spending allowance and emits no credential value", () => {
  const root=mkdtempSync(join(tmpdir(),"kuku-analysis-cli-")); roots.push(root);
  writeFileSync(join(root,"script.txt"),"--- SCRIPT START ---\nSCENE 01\nScene start: 00:00.00\nScene end: 00:30.00\n**ACTION:**\nStart: (00:00.00) | End: (00:30.00)\nA door opens.\n--- SCRIPT END ---");
  const result=Bun.spawnSync([process.execPath,"run",command,join(root,"script.txt")],{cwd:root,env:{...process.env,ANALYSIS_BUDGET_USD:"",GEMINI_FREE_PLAN_CONFIRMED:"false",GEMINI_API_KEY:"do-not-emit-this-test-key"}});
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("ANALYSIS_BUDGET_USD");
  expect(result.stderr.toString()+result.stdout.toString()).not.toContain("do-not-emit-this-test-key");
});

test("single-episode command refuses unsupported file formats before contacting a provider", () => {
  const root=mkdtempSync(join(tmpdir(),"kuku-analysis-cli-")); roots.push(root);
  const result=Bun.spawnSync([process.execPath,"run",command,"screenplay.pdf"],{cwd:root});
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain(".txt");
});
