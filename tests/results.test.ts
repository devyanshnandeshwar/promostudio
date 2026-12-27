import {afterEach,expect,test} from "bun:test";
import {mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {createShowFixture} from "./helpers/show-fixture";
import {readAttemptResult,runShow} from "../src/lib/show-run";
import {loadResults} from "../src/lib/results";
import {isLocalResultsRequest} from "../src/lib/studio-access";
import {GET} from "../src/app/api/results/route";
import {POST} from "../src/app/api/reviews/route";
import {applyReviews} from "../src/lib/review-results";
import {formatTimelineTime,ResultsSchema} from "../src/lib/results-contract";

const fixtures:Awaited<ReturnType<typeof createShowFixture>>[]=[];
afterEach(async()=>{for(const fixture of fixtures.splice(0)){fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}});
async function setup(){const fixture=await createShowFixture(true);fixtures.push(fixture);return fixture;}

test("emotional timeline preserves milliseconds through minute boundaries",()=>{
  expect(formatTimelineTime(59_999)).toBe("00:59.999");expect(formatTimelineTime(60_000)).toBe("01:00.000");expect(formatTimelineTime(15_125)).toBe("00:15.125");
});

test("allows same-origin loopback requests and rejects remote, forwarded or cross-origin access",()=>{
  expect(isLocalResultsRequest(new Request("http://127.0.0.1:3000/api/results"))).toBe(true);
  expect(isLocalResultsRequest(new Request("http://localhost:3000/api/results",{headers:{host:"localhost:3000",origin:"http://localhost:3000","x-forwarded-for":"::1"}}))).toBe(true);
  for(const request of [new Request("https://example.com/api/results"),new Request("http://localhost:3000/api/results",{headers:{host:"evil.example"}}),new Request("http://localhost:3000/api/results",{headers:{origin:"https://evil.example"}}),new Request("http://localhost:3000/api/results",{headers:{"x-forwarded-for":"203.0.113.5"}}),new Request("http://localhost:3000/api/results",{headers:{"sec-fetch-site":"cross-site"}})])expect(isLocalResultsRequest(request)).toBe(false);
});

test("projects audited saved results with clip-only source, matching selection IDs and no private paths",async()=>{
  const fixture=await setup();const run=await runShow(fixture);const result=await loadResults(fixture.outputDirectory);
  expect(result.runId).toBe(run.id);expect(result.rankingStatus).toBe("final");expect(result.coverage).toEqual({total:2,succeeded:2,failed:0,pending:0});expect(result.candidates).toHaveLength(2);
  for(const candidate of result.candidates){expect(candidate.shortlistRank).toBeGreaterThan(0);expect(candidate.review).toBeNull();expect(candidate.episodeTitle).toContain("Synthetic Episode");expect(candidate.clipEvents.map((event:{id:string})=>event.id)).toEqual(candidate.sourceEventIds);}
  const json=JSON.stringify(result);expect(json).not.toContain(fixture.root);expect(json).not.toContain("artifactDirectory");expect(json).not.toContain("synthetic-batch-key");expect(json).not.toContain("EPISODE LOGLINE");
});

test("opens a bundled upload show, preserves source checks and records reviews",async()=>{
  const fixture=await setup();const run=await runShow(fixture);const original=await loadResults(fixture.outputDirectory);
  const directory=join(fixture.root,"bundle");await mkdir(join(directory,"episodes"),{recursive:true});
  const bundle={version:"saved-uploads-v1",runId:randomUUID(),showTitle:"Synthetic Show",createdAt:new Date().toISOString(),episodes:[] as {jobId:string;episodeId:string;sourceHash:string}[]};
  for(const [index,entry] of run.episodes.entries()){
    const folder=join(directory,"episodes",String(index+1).padStart(3,"0"));await mkdir(folder);
    const attempt=entry.attempts[0]!;const analysis=await readAttemptResult(fixture.outputDirectory,index,attempt);
    const episode=JSON.parse(await readFile(join(analysis.artifactDirectory,"episode.json"),"utf8"));
    const jobId=randomUUID();bundle.episodes.push({jobId,episodeId:episode.id,sourceHash:episode.sourceHash});
    await writeFile(join(folder,"job.json"),JSON.stringify({job:{id:jobId,state:"succeeded"}}));
    await writeFile(join(folder,"episode.json"),JSON.stringify(episode));
    const results={...original,runId:analysis.runId,showTitle:episode.title,coverage:{total:1,succeeded:1,failed:0,pending:0},candidates:original.candidates.filter(candidate=>candidate.episodeId===episode.id)};
    await writeFile(join(folder,"outcome.json"),JSON.stringify({status:"succeeded",results,archive:{version:"upload-export-v1",provider:"google",runId:analysis.runId,episodeId:episode.id,model:results.model,promptVersion:results.promptVersion,schemaVersion:"promo-v4",sourceHash:episode.sourceHash,files:[]},error:null}));
  }
  await writeFile(join(directory,"bundle.json"),JSON.stringify(bundle));await writeFile(join(directory,"reviews.json"),"[]");
  const previous=process.env.RESULTS_RUN_DIRECTORY;
  process.env.RESULTS_RUN_DIRECTORY=directory;
  try{
    const resultsRequest=new Request("http://localhost:3000/api/results");
    const response=await GET(resultsRequest);
    expect(response.status).toBe(200);
    const loaded=ResultsSchema.parse(await response.json());
    expect(loaded.runId).toBe(bundle.runId);
    expect(loaded.coverage).toEqual({total:2,succeeded:2,failed:0,pending:0});
    expect(loaded.candidates).toHaveLength(2);

    const id=loaded.candidates[0]!.id;
    const reviewRequest=(runId:string)=>new Request("http://localhost:3000/api/reviews",{
      method:"POST",
      headers:{"content-type":"application/json","origin":"http://localhost:3000"},
      body:JSON.stringify({source:"saved",runId,candidateId:id,decision:"rejected",reviewer:"Synthetic editor",note:"Source checked."}),
    });
    expect((await POST(reviewRequest(randomUUID()))).status).toBe(409);
    expect((await POST(reviewRequest(bundle.runId))).status).toBe(200);

    const reviewed=ResultsSchema.parse(await (await GET(resultsRequest)).json());
    expect(reviewed.candidates.find(candidate=>candidate.id===id)).toMatchObject({
      shortlistRank:null,review:{decision:"rejected"},
    });

    const path=join(directory,"episodes","001","episode.json");
    const source=JSON.parse(await readFile(path,"utf8"));
    source.events[0].text="Tampered";
    await writeFile(path,JSON.stringify(source));
    await expect(loadResults(directory)).rejects.toThrow("Saved clip source mismatch");
    expect((await GET(resultsRequest)).status).toBe(503);
  }finally{
    if(previous===undefined)delete process.env.RESULTS_RUN_DIRECTORY;
    else process.env.RESULTS_RUN_DIRECTORY=previous;
  }
});

test("failed coverage stays provisional; pending work never acquires a final ranking",async()=>{
  const fixture=await setup();fixture.failed.add(fixture.ids[1]!);await runShow(fixture);const result=await loadResults(fixture.outputDirectory);
  expect(result.rankingStatus).toBe("provisional");expect(result.coverage).toEqual({total:2,succeeded:1,failed:1,pending:0});expect(result.failures[0]?.code).toBe("AUTHENTICATION");
  const interrupted=await setup();await expect(runShow({...interrupted,onProgress(event){if(event.event==="finished")throw new Error("Fixture interruption");}})).rejects.toThrow();
  const partial=await loadResults(interrupted.outputDirectory);expect(partial.rankingStatus).toBe("incomplete");expect(partial.candidates).toEqual([]);expect(partial.coverage.pending).toBe(1);
});

test("corrupted artifacts fail closed rather than becoming browser data",async()=>{
  const fixture=await setup();const run=await runShow(fixture);const path=join(fixture.outputDirectory,run.reportPath!);const report=JSON.parse(await readFile(path,"utf8"));report.top10[0].scoreTotal=20;await writeFile(path,JSON.stringify(report));
  await expect(loadResults(fixture.outputDirectory)).rejects.toThrow("audit");
});

test("results route denies non-local reads before touching data and disables response caching",async()=>{
  const fixture=await setup();await runShow(fixture);const previous=process.env.RESULTS_RUN_DIRECTORY;process.env.RESULTS_RUN_DIRECTORY=fixture.outputDirectory;
  try{
    const denied=await GET(new Request("https://public.example/api/results"));expect(denied.status).toBe(403);expect(await denied.text()).not.toContain("Synthetic");
    const response=await GET(new Request("http://localhost:3000/api/results"));expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toContain("no-store");expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    delete process.env.RESULTS_RUN_DIRECTORY;expect((await GET(new Request("http://localhost:3000/api/results"))).status).toBe(404);
  }finally{if(previous===undefined)delete process.env.RESULTS_RUN_DIRECTORY;else process.env.RESULTS_RUN_DIRECTORY=previous;}
});

test("saved partial clips stay unranked when human reviews rebuild the shortlist",async()=>{
  const fixture=await setup();fixture.partial.add(fixture.ids[1]!);await runShow(fixture);
  const result=await loadResults(fixture.outputDirectory);
  const partial=result.candidates.find(candidate=>candidate.episodeId===fixture.ids[1]);
  expect(partial).toBeDefined();expect(partial?.shortlistRank).toBeNull();
  expect(partial?.analysisComplete).toBe(false);
  const reviewed=applyReviews(result,[{candidateId:partial!.id,decision:"approved",reviewer:"Synthetic editor",note:"Checked synthetic evidence.",timestamp:"2026-11-18T12:00:00Z"}]);
  expect(reviewed.candidates.find(candidate=>candidate.id===partial!.id)?.shortlistRank).toBeNull();
  expect(reviewed.candidates.filter(candidate=>candidate.shortlistRank!==null)).toHaveLength(1);
});
