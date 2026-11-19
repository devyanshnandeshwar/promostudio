import {afterEach, expect, test} from "bun:test";
import {mkdtemp, readFile, readdir, rm, writeFile, unlink} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {parseEpisode} from "../src/lib/parse-script";
import {resolveSuggestions} from "../src/lib/analyze";
import {compareClips,compareShortlist} from "../src/lib/compare";
import {createShowFixture} from "./helpers/show-fixture";
import {runShow} from "../src/lib/show-run";

const roots: string[] = []; const servers: ReturnType<typeof Bun.serve>[] = [];
process.env.KUKU_GEMINI_TEST_KEY = "synthetic-gemini-secret";
afterEach(async () => {for (const server of servers.splice(0)) server.stop(true); for (const root of roots.splice(0)) await rm(root, {recursive:true,force:true});});
async function setup(mode: "success" | "unknown-evidence" | "rate-limit" | "incomplete" | "slow" | "stateless" = "success") {
  const root = await mkdtemp(join(tmpdir(), "kuku-compare-")); roots.push(root);
  const text = await readFile(new URL("./fixtures/synthetic-episode.txt", import.meta.url), "utf8"); const episode = parseEpisode(text, "synthetic-episode.txt");
  const raw = JSON.parse(await readFile(new URL("./fixtures/model-responses/valid.json",import.meta.url), "utf8")); raw.candidates[0].episodeId = episode.id;
  const batch = JSON.parse(JSON.stringify(raw).replaceAll('"open"',JSON.stringify(episode.events[0]!.id)).replaceAll('"close"',JSON.stringify(episode.events[6]!.id)));
  const proposal = resolveSuggestions(episode,batch).candidates[0]!;
  const candidate = {...proposal, standaloneReview: {standaloneClarity:proposal.scores.standaloneClarity, explanation:proposal.standaloneExplanation, unsupportedContext:[], unresolved:true, sexualOrSuggestive:false}};
  const alternateProposal = resolveSuggestions(episode,JSON.parse(JSON.stringify(batch).replaceAll(episode.events[6]!.id,episode.events[5]!.id))).candidates[0]!;
  const alternate = {...alternateProposal,standaloneReview:candidate.standaloneReview};
  const requests: unknown[] = [];
  const assessment = {scores:{hook:2,cliffhanger:2,standaloneClarity:3,emotionalProgression:2,pacing:2},hookSupported:true,unresolvedEnding:true,standaloneExplanation:"A mysterious signal arrives at the station.",evidenceEventIds:[mode === "unknown-evidence" ? "invented" : "event-1"],concerns:["The opening direction is broad."],sexualOrSuggestive:false,verdict:"recommend"};
  const server = Bun.serve({hostname:"127.0.0.1",port:0,async fetch(request) {
    requests.push(await request.json());
    if(mode === "rate-limit") return new Response("Synthetic quota exhausted",{status:429});
    if(mode === "slow") await new Promise(resolve=>setTimeout(resolve,100));
    return Response.json({id:mode==="stateless"?undefined:"synthetic-interaction",model:"gemini-3.6-flash",status:mode === "incomplete"?"incomplete":"completed",steps:[{type:"thought"},{type:"model_output",content:[{type:"text",text:JSON.stringify(assessment)}]}],usage:{total_input_tokens:100,total_output_tokens:50,total_thought_tokens:20,total_tokens:170}});
  }});servers.push(server);
  const config = {endpoint:server.url.href,model:"gemini-3.6-flash",apiKeyEnv:"KUKU_GEMINI_TEST_KEY",freePlanConfirmed:true,timeoutMs:2_000};
  return {root,text,episode,candidate,alternate,requests,assessment,config,outputDirectory:join(root,"comparison"),baseline:{kind:"synthetic-fixture"}};
}

test("Gemini sees only source clips, records separate disagreements and preserves primary scores",async()=>{
  const fixture=await setup();const before=JSON.stringify(fixture.candidate);
  const result=await compareClips({...fixture,clips:[{episode:fixture.episode,candidate:fixture.candidate}]});
  expect(result.status).toBe("succeeded");const compared=result.results[0];if(compared?.status!=="succeeded") throw new Error("Missing comparison");expect(compared.assessment.scores.hook).toBe(2);expect(compared.scoreDelta).toBe(-3);
  expect(JSON.stringify(fixture.candidate)).toBe(before);const body=JSON.stringify(fixture.requests[0]);expect(body).not.toContain(fixture.candidate.rationale);expect(body).not.toContain("CONTINUITY");
  expect(body).toContain("desired outcome");expect(body).toContain("pending consequence");expect(body).toContain("unexplained name");
  expect(fixture.requests[0]).toMatchObject({store:false,model:"gemini-3.6-flash"});expect(body).not.toContain("synthetic-gemini-secret");
  const files=await readdir(fixture.outputDirectory);expect(files).toContain("response-0.txt");expect(files).toContain("summary.json");
  expect(compared.assessment.evidenceEventIds).toEqual([fixture.episode.events[0]!.id]);expect(result.usage.totalTokens).toBe(170);
});

test("free comparison refuses private or modified source data before sending anything",async()=>{
  const fixture=await setup();const episode=parseEpisode(fixture.text.replace("The console lights up","Confidential console lights up"),"private.txt");
  await expect(compareClips({...fixture,clips:[{episode,candidate:{...fixture.candidate,episodeId:episode.id}}]})).rejects.toThrow("bundled synthetic");expect(fixture.requests).toHaveLength(0);
});

test.each(["unknown-evidence","incomplete"] as const)("rejects %s provider output while retaining its raw body",async(mode)=>{
  const fixture=await setup(mode);const result=await compareClips({...fixture,clips:[{episode:fixture.episode,candidate:fixture.candidate}]});expect(result.status).toBe("failed");expect(result.results[0]?.status).toBe("failed");expect(await readFile(join(fixture.outputDirectory,"response-0.txt"),"utf8")).toContain("synthetic-interaction");
});

test("quota failure stops without retrying or pretending remaining clips were assessed",async()=>{
  const fixture=await setup("rate-limit");const clip={episode:fixture.episode,candidate:fixture.candidate};
  const result=await compareClips({...fixture,clips:[clip,{...clip,candidate:fixture.alternate}]});
  expect(result.status).toBe("failed");expect(fixture.requests).toHaveLength(1);expect(result.results.map((item:{status:string})=>item.status)).toEqual(["failed","pending"]);
});

test("requires Free Tier confirmation and enforces a bounded request deadline",async()=>{
  const fixture=await setup("slow");const clips=[{episode:fixture.episode,candidate:fixture.candidate}];
  await expect(compareClips({...fixture,clips,config:{...fixture.config,freePlanConfirmed:false}})).rejects.toThrow();expect(fixture.requests).toHaveLength(0);
  const result=await compareClips({...fixture,clips,config:{...fixture.config,timeoutMs:50}});expect(result.status).toBe("failed");const failed=result.results[0];if(failed?.status!=="failed") throw new Error("Missing failure");expect(failed.error.code).toBe("TIMEOUT");
});

test("compares a saved shortlist snapshot without changing its report, rank or source artifacts",async()=>{
  const fixture=await setup();const show=await createShowFixture(true);roots.push(show.root);servers.push(show.server);
  await writeFile(join(show.inputDirectory,"a.txt"),fixture.text);await unlink(join(show.inputDirectory,"b.txt"));
  const run=await runShow(show);const manifest=await readFile(join(show.outputDirectory,"run.json"),"utf8");const report=await readFile(join(show.outputDirectory,run.reportPath!),"utf8");
  const result=await compareShortlist({runDirectory:show.outputDirectory,outputDirectory:fixture.outputDirectory,config:fixture.config});
  expect(result.status).toBe("succeeded");expect(result.baseline).toMatchObject({kind:"show-run",runId:run.id,reportPath:run.reportPath});
  expect(await readFile(join(show.outputDirectory,"run.json"),"utf8")).toBe(manifest);expect(await readFile(join(show.outputDirectory,run.reportPath!),"utf8")).toBe(report);
});

test("accepts a stateless Gemini response with no stored interaction ID",async()=>{
  const fixture=await setup("stateless");const result=await compareClips({...fixture,clips:[{episode:fixture.episode,candidate:fixture.candidate}]});
  expect(result.status).toBe("succeeded");const compared=result.results[0];if(compared?.status!=="succeeded")throw new Error("Missing assessment");expect(compared.interactionId).toBeNull();expect(result.usage.requestsWithoutUsage).toBe(0);
});
