import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = readFileSync(new URL("./fixtures/synthetic-episode.txt", import.meta.url), "utf8");
const auditCommand = new URL("../scripts/audit-scripts.ts", import.meta.url).pathname;
const directories: string[] = [];
afterEach(() => { for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true }); });

function directory() {
  const root = mkdtempSync(join(tmpdir(), "kuku-parser-audit-"));
  directories.push(root);
  mkdirSync(join(root, "inputs"));
  return root;
}

function runAudit(root: string) {
  return Bun.spawnSync([process.execPath, "run", auditCommand, join(root, "inputs")], { cwd: root });
}

test("audits every source file and fails visibly on invalid input or duplicate episode identity", () => {
  const root = directory();
  writeFileSync(join(root, "inputs", "a.txt"), script);
  writeFileSync(join(root, "inputs", "b.txt"), script.replace("Three deliberate knocks", "Two deliberate knocks"));
  writeFileSync(join(root, "inputs", "c.txt"), "An untimed screenplay.");
  const result = runAudit(root);
  expect(result.exitCode).toBe(1);
  const report = JSON.parse(readFileSync(join(root, "runs", "parser-audit.json"), "utf8"));
  expect(report.summary).toEqual({ files: 3, parsed: 1, failed: 2, events: 7, durationMismatches: 0 });
  expect(report.episodes[1].diagnostics[0].code).toBe("DUPLICATE_EPISODE_IDENTITY");
  expect(report.episodes[2].status).toBe("failed");
});

test("checks declared duration and event coverage without saving screenplay text", () => {
  const root = directory();
  writeFileSync(join(root, "inputs", "example.txt"), script);
  const result = runAudit(root);
  expect(result.exitCode).toBe(0);
  const rawReport = readFileSync(join(root, "runs", "parser-audit.json"), "utf8");
  const report = JSON.parse(rawReport);
  expect(report.summary).toEqual({ files: 1, parsed: 1, failed: 0, events: 7, durationMismatches: 0 });
  expect(report.episodes[0].durationMs).toBe(30_000);
  expect(report.episodes[0].declaredDurationMs).toBe(30_000);
  expect(report.episodes[0].sourceEventCount).toBe(7);
  expect(rawReport).not.toContain("Three deliberate knocks");
});

test("rejects invalid UTF-8 rather than decoding replacement characters", () => {
  const root = directory();
  writeFileSync(join(root, "inputs", "invalid.txt"), Buffer.from([0xff, 0xfe, 0x00]));
  expect(runAudit(root).exitCode).toBe(1);
  const report = JSON.parse(readFileSync(join(root, "runs", "parser-audit.json"), "utf8"));
  expect(report.episodes[0].diagnostics[0].code).toBe("INVALID_UTF8");
});

test("fails the pack audit when a missing event header would silently lose a timed event", () => {
  const root = directory();
  writeFileSync(join(root, "inputs", "missing-header.txt"), script.replace("**SOUND FX:**\n", ""));
  expect(runAudit(root).exitCode).toBe(1);
  const report = JSON.parse(readFileSync(join(root, "runs", "parser-audit.json"), "utf8"));
  expect(report.summary.failed).toBe(1);
  expect(report.episodes[0].diagnostics[0].code).toBe("INVALID_EVENT_STRUCTURE");
});

test("refuses an empty input directory", () => {
  const root = directory();
  expect(runAudit(root).exitCode).toBe(1);
});
