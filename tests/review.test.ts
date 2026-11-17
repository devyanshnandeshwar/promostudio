import {afterEach, expect, test} from "bun:test";
import {readFile, readdir, rm, chmod} from "node:fs/promises";
import {join} from "node:path";
import {createShowFixture} from "./helpers/show-fixture";
import {prepareReviewPacket, recordReview} from "../src/lib/review";
import {readShowRun, runShow, ShowReportSchema} from "../src/lib/show-run";
import {auditRun} from "../src/lib/audit-run";

const fixtures: Awaited<ReturnType<typeof createShowFixture>>[] = [];
afterEach(async () => {for (const fixture of fixtures.splice(0)) {fixture.server.stop(true); await rm(fixture.root, {recursive: true, force: true});}});
async function setup(flagged=false) {const fixture = await createShowFixture(true,flagged); fixtures.push(fixture); const run = await runShow(fixture); const report = ShowReportSchema.parse(JSON.parse(await readFile(join(fixture.outputDirectory, run.reportPath!), "utf8"))); return {...fixture, run, report};}
const review = {reviewer: "Synthetic human fixture", decision: "rejected" as const, note: "Fixture decision only", timestamp: "2026-11-16T20:00:00Z"};

test("records a human decision in a new report without changing model output or earlier reports", async () => {
  const fixture = await setup(); const candidate = fixture.report.top10[0]!; const episode = fixture.run.episodes.find(entry => entry.episodeId === candidate.episodeId)!;
  const attempt = episode.attempts[0]!; const index = fixture.run.episodes.indexOf(episode);
  const originalPath = join(fixture.outputDirectory, "episodes", String(index).padStart(3,"0"), attempt.id, attempt.analysisRunId!, "result.json");
  const original = await readFile(originalPath, "utf8"); const reportBytes = await readFile(join(fixture.outputDirectory, fixture.run.reportPath!), "utf8");
  const next = await recordReview(fixture.outputDirectory, {...review, candidateId: candidate.id});
  expect(next.top10.some(item => item.id === candidate.id)).toBe(false); expect(next.allCandidates).toEqual(fixture.report.allCandidates);
  expect(next.reviews).toEqual([{...review, candidateId: candidate.id}]); expect(await readFile(originalPath, "utf8")).toBe(original);
  expect(await readFile(join(fixture.outputDirectory, fixture.run.reportPath!), "utf8")).toBe(reportBytes);
  expect((await readShowRun(fixture.outputDirectory)).reportPath).not.toBe(fixture.run.reportPath);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
});

test("latest human approval restores a rejected cut and persists across a no-inference resume", async () => {
  const fixture = await setup(); const candidate = fixture.report.top10[0]!;
  await recordReview(fixture.outputDirectory, {...review, candidateId: candidate.id});
  const next = await recordReview(fixture.outputDirectory, {...review, candidateId: candidate.id, decision: "approved", timestamp: "2026-11-16T20:01:00Z"});
  expect(next.reviews).toHaveLength(2); expect(next.top10.some(item => item.id === candidate.id)).toBe(true);
  const calls = fixture.calls.length; await runShow({...fixture, resume: true}); expect(fixture.calls).toHaveLength(calls);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
});

test("rejects unknown candidates and blank reviewer identities without changing the manifest", async () => {
  const fixture = await setup(); const original = await readFile(join(fixture.outputDirectory,"run.json"),"utf8");
  await expect(recordReview(fixture.outputDirectory, {...review, candidateId: "unknown"})).rejects.toThrow("Unknown candidate");
  await expect(recordReview(fixture.outputDirectory, {...review, candidateId: fixture.report.top10[0]!.id, reviewer: " "})).rejects.toThrow();
  expect(await readFile(join(fixture.outputDirectory,"run.json"),"utf8")).toBe(original);
});

test("a failed snapshot write leaves the previous review and report pointers usable", async () => {
  const fixture = await setup(); const original = await readFile(join(fixture.outputDirectory,"run.json"),"utf8");
  await chmod(join(fixture.outputDirectory, "reports"), 0o500);
  try {
    await expect(recordReview(fixture.outputDirectory, {...review, candidateId: fixture.report.top10[0]!.id})).rejects.toThrow();
    expect(await readFile(join(fixture.outputDirectory,"run.json"),"utf8")).toBe(original);
    expect(await readdir(join(fixture.outputDirectory, "reviews"))).toHaveLength(1);
    expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok: true, final: true});
  } finally { await chmod(join(fixture.outputDirectory,"reports"), 0o700); }
});

test("flagged clips remain excluded until a recorded human approval, with the original flag intact",async()=>{
  const fixture=await setup(true); expect(fixture.report.top10).toHaveLength(0); const candidate=fixture.report.allCandidates[0]!;
  const report=await recordReview(fixture.outputDirectory,{...review,candidateId:candidate.id,decision:"approved"});
  expect(report.top10).toHaveLength(1); expect(report.top10[0]?.eligibility).toBe("needs_review"); expect(report.allCandidates).toEqual(fixture.report.allCandidates);
  expect(await auditRun(fixture.outputDirectory)).toMatchObject({ok:true,final:true});
});

test("prepares a private source-backed human review packet without issuing any decisions",async()=>{
  const fixture=await setup();const before=await readFile(join(fixture.outputDirectory,"run.json"),"utf8");
  const packet=await prepareReviewPacket(fixture.outputDirectory);const text=await readFile(packet.path,"utf8");
  expect(text).toContain(fixture.report.top10[0]!.id);expect(text).toContain("Clip source");expect(text).toContain("Human decisions: 0");
  expect(packet.candidates).toBe(2);expect(await readFile(join(fixture.outputDirectory,"run.json"),"utf8")).toBe(before);
});

test("standalone review packets disclose provisional coverage and missing episodes",async()=>{
  const fixture=await createShowFixture(true);fixtures.push(fixture);fixture.failed.add(fixture.ids[1]!);await runShow(fixture);
  const packet=await prepareReviewPacket(fixture.outputDirectory);const text=await readFile(packet.path,"utf8");
  expect(text).toContain("Ranking: provisional");expect(text).toContain("Coverage: 1/2 successful");expect(text).toContain("Missing episodes: b.txt");
});

test("rejected review examples include original source and do not invent a valid cut",async()=>{
  const fixture=await createShowFixture(true);fixtures.push(fixture);fixture.template.candidates[0].start.eventId="unknown";await runShow(fixture);
  const packet=await prepareReviewPacket(fixture.outputDirectory);const text=await readFile(packet.path,"utf8");
  expect(packet.rejected).toBe(2);expect(text).toContain(join(fixture.inputDirectory,"a.txt"));expect(text).toContain("Full source events");expect(text).toContain("console lights up");expect(text).toContain("boundaries remain unverified");
});
