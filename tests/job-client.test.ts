import {expect,test} from "bun:test";
import {createJobClient,readJobIds,saveJobIds} from "../src/lib/job-client";
import {readFile} from "node:fs/promises";
const id="11111111-1111-4111-8111-111111111111";
const job=(state="queued",extra={})=>({version:"analysis-job-v1",id,title:"Episode",state,message:state,percent:20,retryAt:null,requiresAction:false,expiresAt:Date.now()+86400000,error:null,...extra});
const json=(value:unknown,status=200)=>Response.json(value,{status});
const fake=(fn:(url:string,init?:RequestInit)=>Promise<Response>|Response)=>Object.assign(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>fn(String(input),init),{preconnect:fetch.preconnect});

test("job creation sends one file with a stable idempotency key and manual preference",async()=>{
  const client=createJobClient({fetcher:fake((url,init)=>{expect(url).toBe("/api/jobs?model=test%2Ffree");expect(new Headers(init?.headers).get("Idempotency-Key")).toBe(id);expect(init?.body instanceof FormData).toBe(true);if(init?.body instanceof FormData)expect([...init.body.keys()]).toEqual(["file"]);return json({job:job()},202);})});
  expect((await client.create(new File(["source"],"a.txt"),"test/free",id)).id).toBe(id);
});

test("unknown waiting retains progress without inventing a retry time or dispatching",async()=>{
  let starts=0;const client=createJobClient({fetcher:fake((_url,init)=>{if(init?.method==="POST")starts++;return json({job:job("waiting")});}),pollMs:1});
  const observed:string[]=[];const result=await client.watch(id,new AbortController().signal,value=>observed.push(value.state));
  expect(result).toMatchObject({kind:"waiting",job:{retryAt:null}});expect(starts).toBe(0);expect(observed).toEqual(["waiting"]);
});

test("due waits resume and completed jobs fetch the validated outcome",async()=>{
  const results=JSON.parse(await readFile("public/demo/results.json","utf8"));
  const outcome={status:"succeeded",error:null,results,archive:{version:"upload-export-v1",provider:"google",runId:results.runId,episodeId:"e",model:results.model,promptVersion:results.promptVersion,schemaVersion:"s",sourceHash:"h",files:[]}};
  let resumed=false;const client=createJobClient({fetcher:fake((url,init)=>{if(url.endsWith("/result"))return json(outcome);if(init?.method==="POST"){resumed=true;return json({job:job("running")},202);}return json({job:resumed?job("succeeded"):job("waiting",{retryAt:Date.now()-1})});}),pollMs:1});
  expect(await client.watch(id,new AbortController().signal,()=>{})).toMatchObject({kind:"complete",outcome:{status:"succeeded"}});expect(resumed).toBe(true);
});

test("network interruption can reconnect to the same job without creating another",async()=>{
  let offline=true;const client=createJobClient({fetcher:fake((_url,init)=>{expect(init?.method).not.toBe("POST");if(offline)throw new TypeError("offline");return json({job:job("waiting")});})});
  await expect(client.watch(id,new AbortController().signal,()=>{})).rejects.toThrow();offline=false;
  expect(await client.watch(id,new AbortController().signal,()=>{})).toMatchObject({kind:"waiting",job:{id}});
});

test("missing records are explicitly expired and malformed status is rejected",async()=>{
  const missing=createJobClient({fetcher:fake(()=>json({error:{code:"JOB_EXPIRED",message:"Upload again."}},410))});
  await expect(missing.get(id)).rejects.toMatchObject({code:"JOB_EXPIRED"});
  const invalid=createJobClient({fetcher:fake(()=>json({job:{...job(),percent:101}}))});await expect(invalid.get(id)).rejects.toThrow();
});

test("each fetch has a bounded timeout even if the network does not settle",async()=>{
  const client=createJobClient({fetcher:fake((_url,init)=>new Promise((_resolve,reject)=>{init?.signal?.addEventListener("abort",()=>reject(init.signal?.reason),{once:true});})),timeoutMs:5});
  await expect(client.get(id)).rejects.toThrow();
});

test("storage retains only a bounded validated list of IDs",()=>{
  let stored="";const storage={getItem:()=>stored,setItem:(_key:string,value:string)=>{stored=value;}};
  saveJobIds(storage,[id,"source and secrets",...Array.from({length:60},()=>crypto.randomUUID())]);
  const ids=readJobIds(storage);expect(ids.length).toBe(50);expect(ids).not.toContain("source and secrets");expect(JSON.parse(stored)).toEqual(ids);
  stored='{"source":"private"}';expect(readJobIds(storage)).toEqual([]);
});

test('plain-text authentication failures request sign-in and retain the job',async()=>{
 const client=createJobClient({fetcher:fake(()=>new Response('Sign in to the studio.',{status:401}))});
 await expect(client.get(id)).rejects.toMatchObject({code:'ACCESS_DENIED',message:'Sign in to the studio from its configured address, then reconnect to analysis.'});
});
