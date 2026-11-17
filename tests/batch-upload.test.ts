import {expect,test} from "bun:test";
import {readFile} from "node:fs/promises";
import {analyzeOnce,combineResults,compareNames} from "../src/lib/batch-upload";
import {ResultsSchema,type Results} from "../src/lib/results-contract";

const demo=async()=>ResultsSchema.parse(JSON.parse(await readFile("public/demo/results.json","utf8")));
const file=new File(["EPISODE NUMBER: x"],"a.txt",{type:"text/plain"});
const reply=(response:Response)=>(async()=>response) as unknown as typeof fetch;
const error=(status:number,code:string,headers:Record<string,string>={})=>new Response(JSON.stringify({error:{code,message:`${code} message`}}),{status,headers});

test("analyzeOnce turns cooldown, busy, account and script errors into queue steps",async()=>{
  expect(await analyzeOnce(file,reply(error(429,"UPLOAD_COOLDOWN",{"Retry-After":"42"})))).toEqual({kind:"wait",seconds:42});
  expect(await analyzeOnce(file,reply(error(409,"UPLOAD_BUSY")))).toEqual({kind:"wait",seconds:10});
  expect(await analyzeOnce(file,reply(error(503,"MISSING_CREDENTIAL")))).toEqual({kind:"stop",message:"MISSING_CREDENTIAL message"});
  expect(await analyzeOnce(file,reply(error(400,"INVALID_SCRIPT")))).toEqual({kind:"failed",message:"INVALID_SCRIPT message",outcome:null});
  const thrown=(async()=>{throw new TypeError("offline");}) as unknown as typeof fetch;expect((await analyzeOnce(file,thrown)).kind).toBe("failed");
});

test("analyzeOnce stops the queue when a streamed outcome reports a used-up quota",async()=>{
  const results={...await demo(),candidates:[],rankingStatus:"incomplete" as const};
  const archive={version:"upload-export-v1",provider:"groq",runId:results.runId,episodeId:"e",model:results.model,promptVersion:results.promptVersion,schemaVersion:"s",sourceHash:"h",files:[]};
  const body=[{event:"progress",stage:"analyzing"},{event:"result",outcome:{status:"failed",results,archive,error:{code:"RATE_LIMITED",message:"Quota used up."}}}].map(item=>JSON.stringify(item)).join("\n")+"\n";
  expect(await analyzeOnce(file,reply(new Response(body,{status:200})))).toEqual({kind:"stop",message:"Quota used up."});
});

test("combineResults re-ranks across episodes and reports partial coverage",async()=>{
  const first=await demo();const second:Results=structuredClone(first);
  for(const candidate of second.candidates){candidate.id+="-b";candidate.episodeId+="-b";candidate.scores.hook=4;candidate.scoreTotal+=1;}
  const combined=combineResults({showTitle:"Synthetic Show",runId:"run",total:3,results:[first,second],failures:[{episode:"Episode 3",code:"INVALID_SCRIPT"}]});
  expect(combined.showTitle).toBe("Synthetic Show");expect(combined.reportId).toBeNull();
  expect(combined.coverage).toEqual({total:3,succeeded:2,failed:1,pending:0});expect(combined.rankingStatus).toBe("provisional");
  expect(combined.candidates.find(candidate=>candidate.shortlistRank===1)?.id).toBe(second.candidates[0]?.id);
  expect(combineResults({showTitle:"s",runId:"r",total:1,results:[first],failures:[]}).rankingStatus).toBe("final");
});

test("compareNames orders episode files naturally",()=>{expect(["episode-10.txt","episode-2.txt"].sort(compareNames)).toEqual(["episode-2.txt","episode-10.txt"]);});
