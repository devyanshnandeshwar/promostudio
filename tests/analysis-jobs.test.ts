import {afterEach,expect,test} from "bun:test";
import {readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {createShowFixture} from "./helpers/show-fixture";
import {createAnalysisJob,readAnalysisJob,resumeAnalysisJob,analysisJobResult,stopAnalysisJob} from "../src/lib/analysis-jobs";
const fixtures:Awaited<ReturnType<typeof createShowFixture>>[]=[];
afterEach(async()=>{for(const fixture of fixtures.splice(0)){fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}});
async function setup(){const f=await createShowFixture(true);fixtures.push(f);const text=await readFile(new URL('./fixtures/synthetic-episode.txt',import.meta.url),'utf8');return {...f,text,options:{rootDirectory:join(f.root,'uploads'),cooldownMs:0,routes:[{id:'fixture',projectId:'fixture-project',provider:'groq' as const,config:{...f.config,freePlanConfirmed:true,spendingLimitUsd:0}}]}};}
function req(text:string,key=crypto.randomUUID(),origin='http://localhost:3000'){const body=new FormData();body.append('file',new File([text],'episode.txt'));return new Request('http://localhost:3000/api/jobs?model=auto',{method:'POST',headers:{origin,'Idempotency-Key':key},body});}
const access=(method='GET')=>new Request('http://localhost:3000/api/jobs',{method,headers:{origin:'http://localhost:3000'}});
async function finish(id:string,options:Awaited<ReturnType<typeof setup>>['options']){for(let i=0;i<100;i++){const response=await readAnalysisJob(access(),id,options);const {job}=await response.json();if(job.state==='succeeded'||job.state==='failed'||job.state==='waiting')return job;await Bun.sleep(20);}throw new Error('Job did not finish');}

test('job creation is idempotent, rejects mismatched content and does not dispatch until resumed',async()=>{
 const f=await setup();const key=crypto.randomUUID();const first=await createAnalysisJob(req(f.text,key),f.options);expect(first.status).toBe(202);const {job}=await first.json();
 const again=await createAnalysisJob(req(f.text,key),f.options);expect((await again.json()).job.id).toBe(job.id);expect(f.calls).toHaveLength(0);
 expect((await createAnalysisJob(req(f.text.replace('The Last Signal','Another story'),key),f.options)).status).toBe(409);
 expect((await resumeAnalysisJob(access('POST'),job.id,f.options)).status).toBe(202);expect((await finish(job.id,f.options)).state).toBe('succeeded');
 const result=await analysisJobResult(access(),job.id,f.options);expect(result.status).toBe(200);const outcome=await result.json();expect(outcome.results.candidates).toHaveLength(1);expect(outcome.results.candidates[0].generationModel).toBe('openai/gpt-oss-120b');expect(outcome.results.candidates[0].assessmentModel).toBe('openai/gpt-oss-120b');
 const serialized=JSON.stringify(outcome);expect(serialized).not.toContain(f.root);expect(serialized).not.toContain('synthetic-batch-key');
 const count=f.calls.length;await resumeAnalysisJob(access('POST'),job.id,f.options);expect(f.calls.length).toBe(count);
});

test('job endpoints reject remote access, invalid ids, missing keys, unsupported files and paid routes',async()=>{
 const f=await setup();expect((await createAnalysisJob(req(f.text,crypto.randomUUID(),'https://evil.example'),f.options)).status).toBe(403);
 const noKey=req(f.text);noKey.headers.delete('Idempotency-Key');expect((await createAnalysisJob(noKey,f.options)).status).toBe(400);
 expect((await readAnalysisJob(access(),'../secret',f.options)).status).toBe(400);
 expect((await readAnalysisJob(access(),crypto.randomUUID(),f.options)).status).toBe(410);
 expect((await createAnalysisJob(req('not a screenplay'),f.options)).status).toBe(400);
 expect((await createAnalysisJob(req(f.text),{...f.options,routes:[{...f.options.routes[0]!,config:f.config}]})).status).toBe(503);
 expect(f.calls).toHaveLength(0);
});

test('quota waiting is honest, survives reads, and duplicate resumes do not dispatch again',async()=>{
 const f=await setup();f.server.stop(true);let calls=0;const limited=Bun.serve({hostname:'127.0.0.1',port:0,fetch(){calls++;return new Response('slow down',{status:429,headers:{'Retry-After':'3600'}});}});
 try{const options={...f.options,routes:[{...f.options.routes[0]!,config:{...f.options.routes[0]!.config,endpoint:limited.url.href}}]};const {job}=await(await createAnalysisJob(req(f.text),options)).json();
 await resumeAnalysisJob(access('POST'),job.id,options);const waiting=await finish(job.id,options);expect(waiting.state).toBe('waiting');expect(waiting.message.toLowerCase()).not.toContain('quota is used up');expect(waiting.retryAt).toBeGreaterThan(Date.now());
 const count=calls;await Promise.all([resumeAnalysisJob(access('POST'),job.id,options),resumeAnalysisJob(access('POST'),job.id,options)]);expect(calls).toBe(count);expect((await analysisJobResult(access(),job.id,options)).status).toBe(409);
 expect((await stopAnalysisJob(access('DELETE'),job.id,options)).status).toBe(202);expect((await readAnalysisJob(access(),job.id,options)).status).toBe(200);
 }finally{limited.stop(true);}
});

test('reload recovers an interrupted worker and expiry removes access without exposing source',async()=>{
 const f=await setup();const {job}=await(await createAnalysisJob(req(f.text),f.options)).json();
 const path=join(f.options.rootDirectory,job.id,'job.json');const record=JSON.parse(await readFile(path,'utf8'));record.job.state='running';await Bun.write(path,JSON.stringify(record));
 const status=await readAnalysisJob(access(),job.id,f.options);const restored=await status.json();expect(restored.job.state).toBe('queued');expect(JSON.stringify(restored)).not.toContain(f.text);expect(JSON.stringify(restored)).not.toContain('routes');
 record.job.expiresAt=Date.now()-1;await Bun.write(path,JSON.stringify(record));expect((await readAnalysisJob(access(),job.id,f.options)).status).toBe(410);expect((await resumeAnalysisJob(access('POST'),job.id,f.options)).status).toBe(410);
});

test('simultaneous starts share one worker and reviews accept recovered provenance',async()=>{
 const f=await setup();const {job}=await(await createAnalysisJob(req(f.text),f.options)).json();
 await Promise.all([resumeAnalysisJob(access('POST'),job.id,f.options),resumeAnalysisJob(access('POST'),job.id,f.options)]);
 expect((await finish(job.id,f.options)).state).toBe('succeeded');expect(f.calls).toHaveLength(1);
 const outcome=await(await analysisJobResult(access(),job.id,f.options)).json();
 const {recordUploadReview}=await import('../src/lib/upload-review');
 await recordUploadReview(f.options.rootDirectory,outcome.results.runId,{candidateId:outcome.results.candidates[0].id,decision:'approved',reviewer:'Synthetic reviewer',timestamp:new Date().toISOString(),note:'Supported by the source.'});
 const reviewed=await(await analysisJobResult(access(),job.id,f.options)).json();expect(reviewed.results.candidates[0].review?.decision).toBe("approved");
 expect(outcome.archive.files.some((file:{name:string})=>file.name.includes('request-'))).toBe(true);
});
