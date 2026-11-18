import {afterEach,expect,test} from "bun:test";
import {readFile,readdir,rm,mkdir,writeFile,utimes} from "node:fs/promises";
import {join} from "node:path";
import {createShowFixture} from "./helpers/show-fixture";
import {handleEpisodeUpload,handleScriptParse} from "../src/lib/upload";
import {readUploadResponse,UploadEventSchema} from "../src/lib/upload-contract";
import {MAX_SCRIPT_BYTES} from "../src/lib/contracts";
const fixtures:Awaited<ReturnType<typeof createShowFixture>>[]=[];
afterEach(async()=>{for(const fixture of fixtures.splice(0)){fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}});
async function setup(){const fixture=await createShowFixture(true);fixtures.push(fixture);const text=await readFile(new URL("./fixtures/synthetic-episode.txt",import.meta.url),"utf8");return {...fixture,text,settings:{rootDirectory:join(fixture.root,"uploads"),config:{...fixture.config,spendingLimitUsd:0,freePlanConfirmed:true},cooldownMs:60_000,bodyTimeoutMs:30_000}};}
function request(text:string,name="episode.txt",origin="http://localhost:3000"){const body=new FormData();body.append("file",new File([text],name,{type:"text/plain"}));return new Request("http://localhost:3000/api/analyze",{method:"POST",headers:{origin},body});}
async function events(response:Response){return (await response.text()).trim().split("\n").filter(Boolean).map(line=>UploadEventSchema.parse(JSON.parse(line)));}

test("rejects remote access, unsupported/oversized files and malformed timestamps before inference",async()=>{
  const fixture=await setup();
  for(const [req,status] of [[request(fixture.text,"a.txt","https://evil.example"),403],[request(fixture.text,"a.pdf"),415],[request("x".repeat(MAX_SCRIPT_BYTES+1)),413],[request(fixture.text.replace("00:08.00","00:99.00")),400]] as const){expect((await handleEpisodeUpload(req,fixture.settings)).status).toBe(status);}
  expect(fixture.calls).toHaveLength(0);
});

test("requires credentials and confirmed free-only configuration without emitting a key",async()=>{
  const fixture=await setup();const missing=await handleEpisodeUpload(request(fixture.text),{...fixture.settings,config:{...fixture.settings.config,apiKeyEnv:"KUKU_MISSING_UPLOAD_KEY"}});expect(missing.status).toBe(503);
  const paid=await handleEpisodeUpload(request(fixture.text),{...fixture.settings,config:{...fixture.settings.config,spendingLimitUsd:1,freePlanConfirmed:false}});expect(paid.status).toBe(503);expect(await paid.text()).not.toContain("synthetic-batch-key");expect(fixture.calls).toHaveLength(0);
});

test("streams a source-backed upload result and export without touching the prepared show",async()=>{
  const fixture=await setup();const response=await handleEpisodeUpload(request(fixture.text),fixture.settings);expect(response.status).toBe(200);expect(response.headers.get("content-type")).toContain("ndjson");
  const emitted=await events(response);expect(emitted[0]).toMatchObject({event:"progress",stage:"analyzing"});const result=emitted.at(-1);if(result?.event!=="result")throw new Error("Missing upload result");
  expect(result.outcome.status).toBe("succeeded");expect(result.outcome.results.coverage.total).toBe(1);expect(result.outcome.results.candidates).toHaveLength(1);expect(result.outcome.results.candidates[0]?.review).toBeNull();expect(result.outcome.archive.files.some(file=>file.name.startsWith("response-"))).toBe(true);
  const serialized=JSON.stringify(result);expect(serialized).not.toContain(fixture.root);expect(serialized).not.toContain("synthetic-batch-key");expect(serialized).not.toContain('"artifactDirectory"');expect(await readdir(fixture.outputDirectory).catch(()=>[])).toEqual([]);
});

test("upload progress names the active script window and clip check",async()=>{
  const fixture=await setup();const response=await handleEpisodeUpload(request(fixture.text),fixture.settings);
  const messages:string[]=[];const percents:number[]=[];await readUploadResponse(response,(message,percent)=>{if(message)messages.push(message);if(percent!==undefined)percents.push(percent);});
  expect(messages.some(message=>message.startsWith("Analysing script window 1 of "))).toBe(true);
  expect(messages.some(message=>message.startsWith("Checking promo clip 1 of "))).toBe(true);
  expect(percents[0]).toBe(0);expect(percents.every((value,index)=>Number.isInteger(value)&&value>=0&&value<=100&&(index===0||value>=percents[index-1]!))).toBe(true);
});

test("a progress line without percent still parses",async()=>{
  const fixture=await setup();const raw=await(await handleEpisodeUpload(request(fixture.text),fixture.settings)).text();
  const stripped=raw.trim().split("\n").map(line=>{const event=JSON.parse(line);delete event.percent;return JSON.stringify(event);}).join("\n")+"\n";
  expect((await readUploadResponse(new Response(stripped),()=>{})).status).toBe("succeeded");
});

test("the browser receives a final result without waiting for the stream to close",async()=>{
  const fixture=await setup();const raw=await(await handleEpisodeUpload(request(fixture.text),fixture.settings)).text();
  let close=()=>{};let cancelled=false;
  const response=new Response(new ReadableStream<Uint8Array>({start(controller){close=()=>controller.close();controller.enqueue(new TextEncoder().encode(raw));},cancel(){cancelled=true;}}));
  const pending=readUploadResponse(response,()=>{});
  try{const outcome=await Promise.race([pending,Bun.sleep(100).then(()=>null)]);expect(outcome?.status).toBe("succeeded");expect(cancelled).toBe(true);}
  finally{try{close();}catch{}await pending.catch(()=>null);}
});

test("different uploaded shows keep separate source/run identities even with the same filename",async()=>{
  const fixture=await setup();const first=(await events(await handleEpisodeUpload(request(fixture.text),{...fixture.settings,cooldownMs:0}))).at(-1);
  const second=(await events(await handleEpisodeUpload(request(fixture.text.replace("The Last Signal","Another Story")),{...fixture.settings,cooldownMs:0}))).at(-1);
  if(first?.event!=="result"||second?.event!=="result")throw new Error("Missing results");expect(first.outcome.results.runId).not.toBe(second.outcome.results.runId);expect(first.outcome.archive.episodeId).not.toBe(second.outcome.archive.episodeId);expect(second.outcome.results.showTitle).toContain("Another Story");
});

test("a provider failure stays failed with its raw response and no replacement candidates",async()=>{
  const fixture=await setup();fixture.server.stop(true);const failure=Bun.serve({hostname:"127.0.0.1",port:0,fetch(){return new Response("Synthetic provider failure",{status:503});}});
  try{const response=await handleEpisodeUpload(request(fixture.text),{...fixture.settings,config:{...fixture.settings.config,endpoint:failure.url.href}});const last=(await events(response)).at(-1);if(last?.event!=="result")throw new Error("Missing failed result");expect(last.outcome.status).toBe("failed");expect(last.outcome.results.rankingStatus).toBe("incomplete");expect(last.outcome.results.candidates).toEqual([]);expect(last.outcome.archive.files.some(file=>file.content.includes("Synthetic provider failure"))).toBe(true);}finally{failure.stop(true);}
});

test("the shared filesystem gate rejects concurrent requests and survives a new handler invocation",async()=>{
  const fixture=await setup();const slow=Bun.serve({hostname:"127.0.0.1",port:0,async fetch(){await Bun.sleep(700);return Response.json({model:"openai/gpt-oss-120b",choices:[{message:{content:'{"candidates":[]}'},finish_reason:"stop"}]});}});
  try{const settings={...fixture.settings,config:{...fixture.settings.config,endpoint:slow.url.href}};const first=await handleEpisodeUpload(request(fixture.text),settings);const concurrent=await handleEpisodeUpload(request(fixture.text),settings);expect(concurrent.status).toBe(409);await events(first);
    const later=await handleEpisodeUpload(request(fixture.text),settings);expect(later.status).toBe(429);expect(later.headers.get("retry-after")).not.toBeNull();}finally{slow.stop(true);}
});

test("invalid UTF-8, extra files and event/context limits fail before a provider call",async()=>{
  const fixture=await setup();const invalid=new FormData();invalid.append("file",new File([new Uint8Array([255])],"bad.txt"));expect((await handleEpisodeUpload(new Request("http://localhost:3000/api/analyze",{method:"POST",body:invalid}),fixture.settings)).status).toBe(400);
  const multiple=new FormData();multiple.append("file",new File([fixture.text],"a.txt"));multiple.append("file",new File([fixture.text],"b.txt"));expect((await handleEpisodeUpload(new Request("http://localhost:3000/api/analyze",{method:"POST",body:multiple}),fixture.settings)).status).toBe(400);
  const many=`EPISODE NUMBER: Too many\n--- SCRIPT START ---\nSCENE 01\nScene start: 00:00.000\nScene end: 00:30.000\n${'**VOICE:**\nStart: (00:00.000) | End: (00:01.000)\nA word.\n'.repeat(2001)}--- SCRIPT END ---`;
  expect((await handleEpisodeUpload(request(many),fixture.settings)).status).toBe(400);
  const dense=`EPISODE NUMBER: Dense\n--- SCRIPT START ---\nSCENE 01\nScene start: 00:00.000\nScene end: 00:30.000\n**ACTION:**\nStart: (00:00.000) | End: (00:30.000)\n${"signal ".repeat(20000)}\n--- SCRIPT END ---`;
  const last=(await events(await handleEpisodeUpload(request(dense),fixture.settings))).at(-1);if(last?.event!=="result")throw new Error("Missing preflight failure");expect(last.outcome.status).toBe("failed");expect(last.outcome.error?.code).toBe("CONTEXT_LIMIT");expect(fixture.calls).toHaveLength(0);
});

test("the response reader handles fragmented streams and rejects incomplete outcomes",async()=>{
  const fixture=await setup();const raw=await(await handleEpisodeUpload(request(fixture.text),fixture.settings)).text();const bytes=new TextEncoder().encode(raw);let analyzing=false;
  const response=new Response(new ReadableStream({start(controller){for(let offset=0;offset<bytes.length;offset+=17)controller.enqueue(bytes.slice(offset,offset+17));controller.close();}}));
  expect((await readUploadResponse(response,()=>{analyzing=true;})).status).toBe("succeeded");expect(analyzing).toBe(true);
  await expect(readUploadResponse(new Response('{"event":"progress","stage":"analyzing"}\n'),()=>{})).rejects.toThrow("connection ended");
  await expect(readUploadResponse(new Response('not-json\n'),()=>{})).rejects.toThrow("interrupted or invalid");
});

test("expired temporary uploads are removed without changing the prepared source folder",async()=>{
  const fixture=await setup();await mkdir(fixture.settings.rootDirectory,{recursive:true});const expired=join(fixture.settings.rootDirectory,crypto.randomUUID());await mkdir(expired);await writeFile(join(expired,"private.txt"),"old generated upload");const date=new Date(Date.now()-25*60*60*1000);await utimes(expired,date,date);
  await events(await handleEpisodeUpload(request(fixture.text),fixture.settings));expect(await readdir(expired).catch(()=>null)).toBeNull();expect(await readFile(join(fixture.inputDirectory,"a.txt"),"utf8")).toContain("Synthetic Episode 1");
});

test("a stalled request body times out without starting inference",async()=>{
  const fixture=await setup();const original=request(fixture.text);const bytes=new Uint8Array(await original.arrayBuffer());const options={method:"POST",headers:original.headers,body:new ReadableStream({start(controller){controller.enqueue(bytes);}}),duplex:"half"};
  const response=await handleEpisodeUpload(new Request(original.url,options),{...fixture.settings,bodyTimeoutMs:1});expect(response.status).toBe(408);expect(fixture.calls).toHaveLength(0);
});

test("a different process observes the persisted upload cooldown",async()=>{
  const fixture=await setup();await events(await handleEpisodeUpload(request(fixture.text),fixture.settings));const path=join(fixture.root,"upload-settings.json");await writeFile(path,JSON.stringify(fixture.settings));
  const worker=Bun.spawn([process.execPath,"tests/fixtures/upload-worker.ts",path,join(fixture.inputDirectory,"a.txt")],{stdout:"pipe",stderr:"pipe",env:{...process.env,KUKU_BATCH_TEST_KEY:"synthetic-batch-key"}});
  const [output,code]=await Promise.all([new Response(worker.stdout).text(),worker.exited]);expect(code).toBe(0);expect(output.trim()).toBe("429");expect(fixture.calls).toHaveLength(1);
});

test("parse checks a script without inference",async()=>{
  const fixture=await setup();const parsed=await handleScriptParse(request(fixture.text),30_000);expect(parsed.status).toBe(200);expect(await parsed.json()).toMatchObject({title:"The Last Signal — Episode 1"});
  const broken=await handleScriptParse(request(fixture.text.replace("00:08.00","00:99.00")),30_000);expect(broken.status).toBe(400);const body=await broken.json();expect(body.error.code).toBe("INVALID_SCRIPT");expect(body.error.message).toStartWith("Line ");
  expect((await handleScriptParse(request(fixture.text,"a.txt","https://evil.example"),30_000)).status).toBe(403);expect((await handleScriptParse(request(fixture.text,"a.pdf"),30_000)).status).toBe(415);
  expect(fixture.calls).toHaveLength(0);
});

test("an episode whose only suggestion fails a source rule still returns one clip, labelled and unranked",async()=>{
  const fixture=await setup();fixture.template.candidates[0].cliffhanger.unresolved=false;
  const last=(await events(await handleEpisodeUpload(request(fixture.text),fixture.settings))).at(-1);if(last?.event!=="result")throw new Error("Missing upload result");
  const [clip,...rest]=last.outcome.results.candidates;
  expect(rest).toHaveLength(0);expect(clip?.checkFailures).toEqual(["ENDING_RESOLVED"]);expect(clip?.shortlistRank).toBeNull();expect(clip?.episodeDurationMs).toBeGreaterThan(0);
});
