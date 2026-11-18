import {afterEach,expect,test} from "bun:test";
import {readFile,readdir,rm} from "node:fs/promises";
import {join} from "node:path";
import {createShowFixture} from "./helpers/show-fixture";
import {analyzeEpisode} from "../src/lib/analyze";
import {parseEpisode} from "../src/lib/parse-script";
import {recordUploadReview} from "../src/lib/upload-review";
import {POST} from "../src/app/api/reviews/route";

const cleanups:(()=>Promise<void>)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0))await cleanup();});
test("upload reviews persist separately and cannot edit AI output or approve unknown candidates",async()=>{
  const fixture=await createShowFixture(true);cleanups.push(async()=>{fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});});
  const root=join(fixture.root,"uploads");const parent=join(root,crypto.randomUUID());
  const episode=parseEpisode(await readFile(join(fixture.inputDirectory,"a.txt"),"utf8"),"upload/review.txt");
  const analysis=await analyzeEpisode(episode,{}, {...fixture.config,outputDirectory:parent});const candidate=analysis.candidates[0];if(!candidate)throw new Error("Missing synthetic candidate");
  const path=join(analysis.artifactDirectory,"result.json");const before=await readFile(path,"utf8");
  const review={candidateId:candidate.id,decision:"approved" as const,reviewer:"Synthetic editor",note:"The source supports the opening warning.",timestamp:"2026-11-18T12:00:00.000Z"};
  await recordUploadReview(root,analysis.runId,review);await recordUploadReview(root,analysis.runId,{...review,decision:"rejected",timestamp:"2026-11-18T12:01:00.000Z"});
  expect(JSON.parse(await readFile(join(analysis.artifactDirectory,"human-reviews.json"),"utf8"))).toHaveLength(2);
  expect(await readFile(path,"utf8")).toBe(before);
  await expect(recordUploadReview(root,analysis.runId,{...review,candidateId:"unknown"})).rejects.toThrow("source-checked");
  expect((await readdir(root)).length).toBe(1);
});
test("review route rejects cross-origin, invalid and oversized requests",async()=>{
  const request=(text:string,origin?:string)=>new Request("http://127.0.0.1:3000/api/reviews",{method:"POST",headers:{"content-type":"application/json",...(origin?{origin}:{})},body:text});
  expect((await POST(request("{}","https://evil.example"))).status).toBe(403);
  expect((await POST(request("{}"))).status).toBe(400);
  expect((await POST(request("x".repeat(9000)))).status).toBe(413);
});
