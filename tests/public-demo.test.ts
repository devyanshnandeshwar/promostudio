import {expect,test} from "bun:test";
import {readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {GET} from "../src/app/api/results/route";
import {handleEpisodeUpload} from "../src/lib/upload";
import {readUploadResponse,UploadArchiveSchema} from "../src/lib/upload-contract";
import {ResultsSchema} from "../src/lib/results-contract";
import {EpisodeSchema,PromoCandidateSchema} from "../src/lib/contracts";
import {parseEpisode} from "../src/lib/parse-script";
import {verifyCandidate} from "../src/lib/audit-run";
import {createShowFixture} from "./helpers/show-fixture";

test("public demo serves only its recorded invented episode despite a private run setting",async()=>{
  const previous={mode:process.env.PUBLIC_DEMO,run:process.env.RESULTS_RUN_DIRECTORY};
  process.env.PUBLIC_DEMO="true";process.env.RESULTS_RUN_DIRECTORY="/private/never-open-this-run";
  try{
    const response=await GET(new Request("https://demo.example/api/results",{headers:{"x-forwarded-for":"203.0.113.5"}}));
    expect(response.status).toBe(200);
    const data=ResultsSchema.parse(await response.json());
    expect(data.showTitle).toBe("Night Platform — Episode 1");
    expect(data.runId).toBe("88f34581-1e02-4ebb-b218-b5165515b402");
    expect(data.coverage).toEqual({total:1,succeeded:1,failed:0,pending:0});
    expect(data.candidates).toHaveLength(1);expect(data.candidates[0]?.review).toBeNull();
    const archive=UploadArchiveSchema.parse(JSON.parse(await readFile("public/demo/analysis-outputs.json","utf8")));
    const source=archive.files.find(file=>file.name==="episode.json");if(!source)throw new Error("Recorded source missing");
    const episode=EpisodeSchema.parse(JSON.parse(source.content));
    expect(episode).toEqual(parseEpisode(await readFile("public/examples/night-platform.txt","utf8"),episode.sourceName));
    expect(archive.runId).toBe(data.runId);expect(archive.episodeId).toBe(episode.id);
    for(const candidate of data.candidates){
      const {episodeTitle:_title,clipEvents:_events,review:_review,shortlistRank:_rank,...proposal}=candidate;
      verifyCandidate(episode,PromoCandidateSchema.parse(proposal));
    }
    expect(response.headers.get("cache-control")).toContain("no-store");
  }finally{
    if(previous.mode===undefined)delete process.env.PUBLIC_DEMO;else process.env.PUBLIC_DEMO=previous.mode;
    if(previous.run===undefined)delete process.env.RESULTS_RUN_DIRECTORY;else process.env.RESULTS_RUN_DIRECTORY=previous.run;
  }
});

test("public analysis accepts only the exact approved script from its configured origin",async()=>{
  const fixture=await createShowFixture(true);
  const script=await readFile(new URL("./fixtures/synthetic-episode.txt",import.meta.url),"utf8");
  const settings={rootDirectory:join(fixture.root,"uploads"),config:{...fixture.config,spendingLimitUsd:0,freePlanConfirmed:true},cooldownMs:60_000,bodyTimeoutMs:30_000,publicDemo:{origin:"https://demo.example",script}};
  const request=(text:string,origin:string|null="https://demo.example",host="demo.example",site="same-origin")=>{
    const body=new FormData();body.append("file",new File([text],"user-provided-name.txt"));
    const headers=new Headers({host,"sec-fetch-site":site,"x-forwarded-for":"203.0.113.5"});if(origin)headers.set("origin",origin);
    return new Request("http://localhost:3000/api/analyze",{method:"POST",headers,body});
  };
  try{
    for(const req of [request(script,null),request(script,"https://evil.example"),request(script,"https://demo.example","evil.example"),request(script,"https://demo.example","demo.example","cross-site")])expect((await handleEpisodeUpload(req,settings)).status).toBe(403);
    const rejected=await handleEpisodeUpload(request(script+"\nPrivate addition"),settings);
    expect(rejected.status).toBe(400);expect(await rejected.text()).toContain("PUBLIC_EXAMPLE_ONLY");
    expect(fixture.calls).toHaveLength(0);
    const misconfigured=await handleEpisodeUpload(request(script),{...settings,publicDemo:{...settings.publicDemo,origin:""}});
    expect(misconfigured.status).toBe(403);expect(fixture.calls).toHaveLength(0);
    const response=await handleEpisodeUpload(request(script),settings);expect(response.status).toBe(200);
    const outcome=await readUploadResponse(response,()=>{});expect(outcome.status).toBe("succeeded");
    expect(JSON.stringify(outcome.archive)).not.toContain("user-provided-name");
    expect((await handleEpisodeUpload(request(script),settings)).status).toBe(429);
  }finally{fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}
});
