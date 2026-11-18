import {expect,test} from "bun:test";
import {readFile} from "node:fs/promises";
import {analyzeOnce,batchPercent,combineResults,compareNames} from "../src/lib/batch-upload";
import {ResultsSchema,type Results} from "../src/lib/results-contract";
import type {UploadOutcome} from "../src/lib/upload-contract";

const demo=async()=>ResultsSchema.parse(JSON.parse(await readFile("public/demo/results.json","utf8")));
const file=new File(["EPISODE NUMBER: x"],"a.txt",{type:"text/plain"});
const reply=(response:Response)=>(async()=>response) as unknown as typeof fetch;
const error=(status:number,code:string,headers:Record<string,string>={})=>new Response(JSON.stringify({error:{code,message:`${code} message`}}),{status,headers});

test("analyzeOnce turns cooldown, busy, account and script errors into queue steps",async()=>{
  expect(await analyzeOnce(file,reply(error(429,"UPLOAD_COOLDOWN",{"Retry-After":"42"})))).toEqual({kind:"wait",seconds:42});
  expect(await analyzeOnce(file,reply(error(409,"UPLOAD_BUSY")))).toEqual({kind:"wait",seconds:10});
  expect(await analyzeOnce(file,reply(error(503,"MISSING_CREDENTIAL")))).toEqual({kind:"stop",message:"MISSING_CREDENTIAL message",outcome:null});
  expect(await analyzeOnce(file,reply(error(400,"INVALID_SCRIPT")))).toEqual({kind:"failed",message:"INVALID_SCRIPT message",outcome:null});
  const thrown=(async()=>{throw new TypeError("offline");}) as unknown as typeof fetch;expect(await analyzeOnce(file,thrown)).toMatchObject({kind:"stop",outcome:null});
});

test("analyzeOnce stops the queue when a streamed outcome reports a used-up quota",async()=>{
  const results={...await demo(),candidates:[],rankingStatus:"incomplete" as const};
  const archive={version:"upload-export-v1",provider:"groq",runId:results.runId,episodeId:"e",model:results.model,promptVersion:results.promptVersion,schemaVersion:"s",sourceHash:"h",files:[]};
  const body=[{event:"progress",stage:"analyzing",message:"Analysing script window 1 of 2.",percent:40},{event:"result",outcome:{status:"failed",results,archive,error:{code:"RATE_LIMITED",message:"Quota used up."}}}].map(item=>JSON.stringify(item)).join("\n")+"\n";
  const progress:[string,number|undefined][]=[];
  expect(await analyzeOnce(file,reply(new Response(body,{status:200})),undefined,(message,percent)=>progress.push([message,percent]))).toMatchObject({kind:"stop",message:"Quota used up.",outcome:{status:"failed",archive}});
  expect(progress).toEqual([["Analysing script window 1 of 2.",40]]);
});

test("provider overload pauses a batch and retains the downloadable failed output",async()=>{
  const results={...await demo(),candidates:[],rankingStatus:"incomplete" as const,coverage:{total:1,succeeded:0,failed:1,pending:0}};
  const outcome:UploadOutcome={status:"failed",results,archive:{version:"upload-export-v1",provider:"google",runId:results.runId,episodeId:"e",model:results.model,promptVersion:results.promptVersion,schemaVersion:"s",sourceHash:"h",files:[]},error:{code:"PROVIDER_HTTP_ERROR",message:"Provider returned HTTP 503."}};
  const body=JSON.stringify({event:"result",outcome})+"\n";
  expect(await analyzeOnce(file,reply(new Response(body)))).toEqual({kind:"stop",message:outcome.error.message,outcome});
});

test.each(["NETWORK_ERROR","TIMEOUT"])("streamed provider %s pauses the batch with its archive",async code=>{
  const results={...await demo(),candidates:[],rankingStatus:"incomplete" as const,coverage:{total:1,succeeded:0,failed:1,pending:0}};
  const outcome:UploadOutcome={status:"failed",results,archive:{version:"upload-export-v1",provider:"google",runId:results.runId,episodeId:"e",model:results.model,promptVersion:results.promptVersion,schemaVersion:"s",sourceHash:"h",files:[]},error:{code,message:"Provider connection failed."}};
  expect(await analyzeOnce(file,reply(new Response(JSON.stringify({event:"result",outcome})+"\n")))).toEqual({kind:"stop",message:outcome.error.message,outcome});
});

test("a partial failed analysis cannot enter the leaderboard or displace successful cuts",async()=>{
  const first=await demo();const failed=structuredClone(first);
  failed.coverage={total:1,succeeded:0,failed:1,pending:0};failed.rankingStatus="incomplete";
  for(const candidate of failed.candidates){candidate.id+="-failed";candidate.episodeId+="-failed";candidate.scores.hook=5;candidate.scoreTotal+=1;}
  const combined=combineResults({showTitle:"s",runId:"r",total:2,results:[first,failed],failures:[{episode:"failed",code:"PROVIDER_HTTP_ERROR"}]});
  expect(combined.candidates.find(candidate=>candidate.shortlistRank===1)?.id).toBe(first.candidates[0]?.id);
  expect(combined.candidates.filter(candidate=>candidate.episodeId.endsWith("-failed")).every(candidate=>candidate.shortlistRank===null)).toBe(true);
});

test("combineResults re-ranks across episodes and reports partial coverage",async()=>{
  const first=await demo();const second:Results=structuredClone(first);
  for(const candidate of second.candidates){candidate.id+="-b";candidate.episodeId+="-b";candidate.scores.hook=5;candidate.scoreTotal+=1;}
  const combined=combineResults({showTitle:"Synthetic Show",runId:"run",total:3,results:[first,second],failures:[{episode:"Episode 3",code:"INVALID_SCRIPT"}]});
  expect(combined.showTitle).toBe("Synthetic Show");expect(combined.reportId).toBeNull();
  expect(combined.coverage).toEqual({total:3,succeeded:2,failed:1,pending:0});expect(combined.rankingStatus).toBe("provisional");
  expect(combined.candidates.find(candidate=>candidate.shortlistRank===1)?.id).toBe(second.candidates[0]?.id);
  expect(combineResults({showTitle:"s",runId:"r",total:1,results:[first],failures:[]}).rankingStatus).toBe("final");
});

test("compareNames orders episode files naturally",()=>{expect(["episode-10.txt","episode-2.txt"].sort(compareNames)).toEqual(["episode-2.txt","episode-10.txt"]);});

test("model selection is sent with a request and mixed results preserve each cut's model",async()=>{
  let requested="";await analyzeOnce(file,Object.assign(async(input:Parameters<typeof fetch>[0])=>{requested=String(input);return error(503,"MODEL_UNAVAILABLE");},{preconnect:fetch.preconnect}),"test/free:free");
  expect(requested).toBe("/api/analyze?model=test%2Ffree%3Afree");
  const first=await demo();const second=structuredClone(first);second.model="test/free:free";
  for(const candidate of second.candidates){candidate.id+="-router";candidate.episodeId+="-router";}
  const combined=combineResults({showTitle:"s",runId:"r",total:2,results:[first,second],failures:[]});
  expect(combined.model).toContain(first.model);expect(combined.model).toContain(second.model);
  expect(combined.candidates.map(candidate=>candidate.analysisModel)).toEqual([first.model,second.model]);
});

test("batchPercent maps finished episodes plus the current one onto 0-100",()=>{
  expect(batchPercent(0,3,0)).toBe(0);expect(batchPercent(1,3,50)).toBe(50);expect(batchPercent(3,3,0)).toBe(100);expect(batchPercent(0,0,0)).toBe(0);expect(batchPercent(3,3,50)).toBe(100);
});
