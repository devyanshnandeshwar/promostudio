import {expect,test} from "bun:test";
import {readFile} from "node:fs/promises";
import {z} from "zod";
import {ResultsSchema} from "../src/lib/results-contract";
import {UploadArchiveSchema} from "../src/lib/upload-contract";

test("public saved-show demo covers the ten published episode outputs",async()=>{
  const results=ResultsSchema.parse(JSON.parse(await readFile("public/demo/broken-soldier-results.json","utf8")));
  const bundle=z.object({runId:z.uuid(),episodes:z.array(UploadArchiveSchema)}).parse(JSON.parse(await readFile("public/demo/broken-soldier-episodes-1-10-outputs.json","utf8")));
  const archives=bundle.episodes;
  expect(results.runId).toBe(bundle.runId);
  expect(results.coverage).toEqual({total:10,succeeded:10,failed:0,pending:0});
  expect(results.rankingStatus).toBe("final");
  expect(archives).toHaveLength(10);
  expect(new Set(archives.map(archive=>archive.episodeId)).size).toBe(10);
  // Every clip comes from a published episode; an episode whose suggestions all failed checks may have none.
  const published=new Set(archives.map(archive=>archive.episodeId));
  expect(results.candidates.every(candidate=>published.has(candidate.episodeId))).toBe(true);
  expect(results.candidates.every(candidate=>candidate.review===null)).toBe(true);
});

test("hosted studio without a private run serves the public ten-episode saved run",async()=>{
  const {GET}=await import("../src/app/api/results/route");
  const {createStudioSession,STUDIO_SESSION_COOKIE}=await import("../src/lib/studio-access");
  const env={HOSTED_STUDIO:"true",STUDIO_ORIGIN:"https://promos.example",STUDIO_PASSWORD:"promos.studio"};
  const keys=["HOSTED_STUDIO","STUDIO_ORIGIN","STUDIO_PASSWORD","RESULTS_RUN_DIRECTORY","PUBLIC_DEMO"] as const;
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);delete process.env.RESULTS_RUN_DIRECTORY;delete process.env.PUBLIC_DEMO;
  try{
    const request=(cookie:string)=>new Request("https://promos.example/api/results",{headers:{host:"promos.example",cookie}});
    expect((await GET(request(""))).status).toBe(403);
    const response=await GET(request(`${STUDIO_SESSION_COOKIE}=${createStudioSession(env)}`));
    expect(response.status).toBe(200);
    const results=ResultsSchema.parse(await response.json());
    expect(results.coverage).toEqual({total:10,succeeded:10,failed:0,pending:0});
  }finally{for(const key of keys){const value=previous[key];if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
