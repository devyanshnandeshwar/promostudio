import { afterEach, expect, test } from "bun:test";
import { readFile, readdir, rm, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import {mkdirSync, readFileSync} from "node:fs";
import { runShow, readShowRun, episodeStatus, attemptDirectory, sha256 } from "../src/lib/show-run";
import { auditRun } from "../src/lib/audit-run";
import {createShowFixture} from "./helpers/show-fixture";

const roots: string[] = [];
const servers: ReturnType<typeof Bun.serve>[] = [];
process.env.KUKU_BATCH_TEST_KEY = "synthetic-batch-key";
afterEach(async () => { for (const server of servers.splice(0)) server.stop(true); for (const root of roots.splice(0)) await rm(root, {recursive: true, force: true}); });

async function setup(withCandidate = false) {
  const fixture = await createShowFixture(withCandidate); roots.push(fixture.root); servers.push(fixture.server); return fixture;
}

test("audit derives closing-bracket normalization from raw responses and rejects a changed record",async()=>{
  const fixture=await setup(true);
  const proxy=Bun.serve({hostname:"127.0.0.1",port:0,async fetch(request){
    const response=await fetch(fixture.server.url,{method:"POST",headers:{"content-type":"application/json"},body:await request.text()});
    const value=await response.json();value.choices[0].message.content=value.choices[0].message.content.slice(0,-1)+"\n\t";return Response.json(value);
  }});servers.push(proxy);
  await runShow({...fixture,config:{...fixture.config,endpoint:proxy.url.href}});
  expect((await auditRun(fixture.outputDirectory)).ok).toBe(true);
  const matches=await Array.fromAsync(new Bun.Glob("**/closed-json-*.json").scan({cwd:fixture.outputDirectory,absolute:true}));
  expect(matches.length).toBeGreaterThan(0);const path=matches[0];if(!path)throw new Error("Missing closure record");
  await writeFile(path,JSON.stringify({text:'{"fabricated":true}',appended:"}"}));
  expect((await auditRun(fixture.outputDirectory)).ok).toBe(false);
});

test("accounts for every episode, preserves empty successes, and resumes without repeating successful work", async () => {
  const fixture = await setup();
  const first = await runShow(fixture);
  expect(first.episodes.map(episodeStatus)).toEqual(["succeeded", "succeeded"]);
  expect(fixture.calls).toHaveLength(2);
  const second = await runShow({...fixture, resume: true});
  expect(fixture.calls).toHaveLength(2);
  expect(second.episodes.every(item => item.attempts.length === 1)).toBe(true);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
});

test("failed episodes produce provisional ranking and only failures are retried on resume", async () => {
  const fixture = await setup(); const failedId = fixture.ids[1]; if (!failedId) throw new Error("Missing fixture ID"); fixture.failed.add(failedId);
  const first = await runShow(fixture);
  const report = JSON.parse(await readFile(join(fixture.outputDirectory, first.reportPath ?? "missing"), "utf8"));
  expect(report.rankingStatus).toBe("provisional"); expect(report.missingEpisodes).toEqual(["b.txt"]);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: false});
  fixture.failed.clear(); const resumed = await runShow({...fixture, resume: true});
  expect(fixture.calls.filter(id => id === fixture.ids[0])).toHaveLength(1);
  expect(fixture.calls.filter(id => id === failedId)).toHaveLength(2);
  expect((await readdir(join(fixture.outputDirectory, "reports"))).length).toBe(2);
  const resumedReport = JSON.parse(await readFile(join(fixture.outputDirectory, resumed.reportPath!), "utf8"));
  expect(resumedReport.usage.requestsWithoutUsage).toBe(1);
});

test("changed source or configuration gets new analysis without deleting successful attempts", async () => {
  const fixture = await setup(); await runShow(fixture);
  const path = join(fixture.inputDirectory, "a.txt"); await writeFile(path, (await readFile(path, "utf8")).replace("Three deliberate knocks", "Two deliberate knocks"));
  const second = await runShow({...fixture, resume: true});
  expect(fixture.calls).toHaveLength(3); expect(second.episodes[0]?.attempts).toHaveLength(2);
  const third = await runShow({...fixture, resume: true, config: {...fixture.config, retryLimit: 1}});
  expect(fixture.calls).toHaveLength(5); expect(third.episodes[0]?.attempts).toHaveLength(3);
});

test("interrupted batch resumes completed results and never labels partial coverage final", async () => {
  const fixture = await setup();
  await expect(runShow({...fixture, onProgress: event => { if (event.event === "finished") throw new Error("Synthetic interruption"); }})).rejects.toThrow("Synthetic interruption");
  const interrupted = await readShowRun(fixture.outputDirectory);
  expect(interrupted.status).toBe("interrupted"); expect(interrupted.reportPath).toBeNull(); expect(fixture.calls).toHaveLength(1);
  const resumed = await runShow({...fixture, resume: true});
  expect(fixture.calls).toHaveLength(2); expect(resumed.episodes.every(item => episodeStatus(item) === "succeeded")).toBe(true);
});

test("audit detects forged rankings and evidence; zero eligible candidates is not fabricated into ten", async () => {
  const fixture = await setup(true); const run = await runShow(fixture);
  const result = await auditRun(fixture.outputDirectory); expect(result).toMatchObject({ok: true, final: true});
  const reportPath = join(fixture.outputDirectory, run.reportPath ?? "missing"); const report = JSON.parse(await readFile(reportPath, "utf8"));
  expect(report.top10).toHaveLength(2);
  report.top10[0].scoreTotal = 20; await writeFile(reportPath, JSON.stringify(report));
  expect((await auditRun(fixture.outputDirectory)).ok).toBe(false);
});

test("inventory changes require a new run and invalid sources are recorded as failures", async () => {
  const fixture = await setup(); await writeFile(join(fixture.inputDirectory, "b.txt"), "No usable timing.");
  const run = await runShow(fixture); expect(run.episodes.map(episodeStatus)).toEqual(["succeeded", "failed"]);
  await writeFile(join(fixture.inputDirectory, "c.txt"), "New episode.");
  await expect(runShow({...fixture, resume: true})).rejects.toThrow("inventory");
});

test("duplicate episode labels are recorded as honest input failures in the audit", async () => {
  const fixture = await setup(); await writeFile(join(fixture.inputDirectory, "b.txt"), await readFile(join(fixture.inputDirectory, "a.txt"), "utf8"));
  const run = await runShow(fixture); expect(run.episodes.map(episodeStatus)).toEqual(["succeeded", "failed"]);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: false});
});

test("quota exhaustion leaves later episodes pending and can resume without a paid fallback", async () => {
  const fixture = await setup(); fixture.limited.add(fixture.ids[0]!);
  const first = await runShow({...fixture, config: {...fixture.config, freePlanConfirmed: true, spendingLimitUsd: 0}});
  expect(first.status).toBe("quota_limited"); expect(first.reportPath).toBeNull();
  expect(first.episodes.map(episodeStatus)).toEqual(["failed", "pending"]); expect(fixture.calls).toHaveLength(1);
  fixture.limited.clear();
  const resumed = await runShow({...fixture, resume: true, config: {...fixture.config, freePlanConfirmed: true, spendingLimitUsd: 0}});
  expect(resumed.episodes.map(episodeStatus)).toEqual(["succeeded", "succeeded"]);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
});

test("recovers a fully saved child result after a crash before the batch checkpoint", async () => {
  const fixture = await setup(); const first = await runShow(fixture); const attempt = first.episodes[0]!.attempts[0]!;
  first.episodes[0]!.attempts[0] = {...attempt, status: "running", finishedAt: null, analysisRunId: null, resultHash: null, error: null};
  first.reportPath = null; first.status = "running";
  await unlink(join(attemptDirectory(fixture.outputDirectory, 0, attempt), "analysis.json"));
  await writeFile(join(fixture.outputDirectory, "run.json"), JSON.stringify(first));
  const resumed = await runShow({...fixture, resume: true});
  expect(fixture.calls).toHaveLength(2); expect(resumed.episodes[0]?.attempts).toHaveLength(1);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
});

test("forced process termination releases the lock and preserves the completed episode", async () => {
  const fixture = await setup(); const configPath = join(fixture.root, "config.json"); await writeFile(configPath, JSON.stringify(fixture.config));
  const worker = Bun.spawn([process.execPath, "tests/fixtures/batch-worker.ts", fixture.inputDirectory, fixture.outputDirectory, configPath], {stdout: "pipe", stderr: "pipe", env: {...process.env, KUKU_BATCH_TEST_KEY: "synthetic-batch-key"}});
  try {
    const reader = worker.stdout.getReader(); const first = await reader.read(); reader.releaseLock();
    expect(new TextDecoder().decode(first.value)).toContain("checkpoint");
    await expect(runShow({...fixture, resume: true})).rejects.toThrow("locked");
    worker.kill("SIGKILL"); await worker.exited;
    const saved = await readShowRun(fixture.outputDirectory); expect(saved.episodes[0]?.attempts[0]?.error).toBeNull(); expect(saved.episodes.map(episodeStatus)).toEqual(["succeeded", "pending"]);
    await runShow({...fixture, resume: true});
    expect(fixture.calls).toHaveLength(2);
    expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
  } finally { worker.kill("SIGKILL"); await worker.exited; }
}, 10_000);

test("audit rejects forged evidence even when a cache checksum and report are updated", async () => {
  const fixture = await setup(true); const run = await runShow(fixture);
  const attempt = run.episodes[0]!.attempts[0]!; const directory = attemptDirectory(fixture.outputDirectory, 0, attempt);
  const analysisPath = join(directory, "analysis.json"); const analysis = JSON.parse(await readFile(analysisPath, "utf8"));
  analysis.candidates[0].evidence[0].text = "Invented evidence";
  const raw = JSON.stringify(analysis); await writeFile(analysisPath, raw); attempt.resultHash = sha256(raw);
  await writeFile(join(analysis.artifactDirectory, "result.json"), raw);
  await writeFile(join(fixture.outputDirectory, "run.json"), JSON.stringify(run));
  const audited = await auditRun(fixture.outputDirectory); expect(audited.ok).toBe(false); expect(audited.findings.join(" ")).toContain("source-derived");
});

test("a checkpoint write failure preserves the running attempt for child-result recovery", async () => {
  const fixture = await setup(); let blocked = "";
  await expect(runShow({...fixture, onProgress(event) {
    if (event.event !== "started" || blocked) return;
    const run = JSON.parse(readFileSync(join(fixture.outputDirectory, "run.json"), "utf8"));
    blocked = join(attemptDirectory(fixture.outputDirectory, 0, run.episodes[0].attempts[0]), "analysis.json"); mkdirSync(blocked);
  }})).rejects.toThrow();
  const interrupted = await readShowRun(fixture.outputDirectory);
  expect(interrupted.episodes.map(episodeStatus)).toEqual(["running", "pending"]);
  await rm(blocked, {recursive: true});
  const resumed = await runShow({...fixture, resume: true}); expect(fixture.calls).toHaveLength(2); expect(resumed.episodes[0]?.attempts).toHaveLength(1);
});

test("a quota retry beyond the episode deadline stops the batch with unattempted episodes pending", async () => {
  const fixture = await setup(); fixture.limited.add(fixture.ids[0]!);
  const run = await runShow({...fixture, config: {...fixture.config, retryLimit: 2, freePlanConfirmed: true, spendingLimitUsd: 0}});
  expect(run.status).toBe("quota_limited"); expect(run.episodes.map(episodeStatus)).toEqual(["failed", "pending"]); expect(fixture.calls).toHaveLength(1);
});

test("audit rejects missing analysis-window artifacts, including successful empty results", async () => {
  const fixture = await setup(); const run = await runShow(fixture); const attempt = run.episodes[0]!.attempts[0]!;
  const result = JSON.parse(await readFile(join(attemptDirectory(fixture.outputDirectory, 0, attempt), "analysis.json"), "utf8"));
  await unlink(join(result.artifactDirectory, "window-0-suggestions.json"));
  const audit = await auditRun(fixture.outputDirectory); expect(audit.ok).toBe(false); expect(audit.final).toBe(false);
});
