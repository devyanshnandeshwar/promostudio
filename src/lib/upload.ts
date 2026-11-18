import {randomUUID} from "node:crypto";
import {mkdir,readFile,readdir,rm,stat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {z} from "zod";
import {analyzeEpisode,fallbackCandidate} from "./analyze";
import {MAX_SCRIPT_BYTES,type Episode,type EpisodeAnalysis} from "./contracts";
import {ModelConfigSchema,PROMPT_VERSION,providerFor,SCHEMA_VERSION,type ModelConfig} from "./model";
import {parseEpisode,ScriptParseError} from "./parse-script";
import {rankCandidates} from "./rank";
import {isStudioRequest} from "./studio-access";
import {isPublicDemoRequest} from "./public-demo";
import {ResultsSchema} from "./results-contract";
import {atomicJson,lockRun} from "./show-run";
import {UploadArchiveSchema,UploadEventSchema,UploadOutcomeSchema,type UploadOutcome} from "./upload-contract";

const headers={"Cache-Control":"private, no-store, max-age=0","Cross-Origin-Resource-Policy":"same-origin","X-Content-Type-Options":"nosniff"};
const MAX_BODY_BYTES=MAX_SCRIPT_BYTES+16_384;
const retentionMs=24*60*60*1000;
class InputError extends Error{constructor(readonly status:number,readonly code:string,message:string){super(message);}}
const failure=(status:number,code:string,message:string,extraHeaders:Record<string,string>={})=>Response.json({error:{code,message}},{status,headers:{...headers,...extraHeaders}});

export async function boundedForm(request:Request,bodyTimeoutMs:number){
  if(!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;"))throw new InputError(415,"UPLOAD_FORMAT","Choose one UTF-8 .txt screenplay using the upload form.");
  const length=request.headers.get("content-length");if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY_BYTES))throw new InputError(413,"UPLOAD_TOO_LARGE","The upload exceeds the 256 KiB file limit.");
  const reader=request.body?.getReader();if(!reader)throw new InputError(400,"MISSING_FILE","Choose one .txt screenplay.");
  const chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
  let expired=false;const timer=setTimeout(()=>{expired=true;void reader.cancel("Upload body timeout");},bodyTimeoutMs);let complete=false;
  try{while(true){const item=await reader.read();if(item.done){complete=true;break;}size+=item.value.byteLength;if(size>MAX_BODY_BYTES){await reader.cancel();throw new InputError(413,"UPLOAD_TOO_LARGE","The upload exceeds the 256 KiB file limit.");}chunks.push(new Uint8Array(item.value));}}finally{clearTimeout(timer);reader.releaseLock();}
  if(expired)throw new InputError(408,"UPLOAD_TIMEOUT","The file upload stalled. Check the connection and select it again.");
  if(!complete)throw new InputError(400,"UPLOAD_READ","Could not read the upload. Try selecting the file again.");
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let form:FormData;try{form=await new Response(bytes,{headers:{"content-type":request.headers.get("content-type")!}}).formData();}catch{throw new InputError(400,"UPLOAD_FORMAT","The upload form is malformed. Select the file again.");}
  const entries=[...form.entries()];const file=form.get("file");
  if(entries.length!==1||!(file instanceof File))throw new InputError(400,"MISSING_FILE","Upload exactly one .txt screenplay.");
  if(!/\.txt$/i.test(file.name))throw new InputError(415,"UNSUPPORTED_FILE","Only UTF-8 .txt screenplays are supported. PDF, DOCX and subtitles are not supported.");
  if(file.size>MAX_SCRIPT_BYTES)throw new InputError(413,"UPLOAD_TOO_LARGE","The screenplay exceeds the 256 KiB file limit.");
  let text:string;try{text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());}catch{throw new InputError(400,"INVALID_UTF8","Export the screenplay as UTF-8 plain text, then upload it again.");}
  const fileName=file.name.split(/[\\/]/).at(-1)?.slice(-180)??"episode.txt";
  return {text,fileName};
}

export async function exportOutcome(episode:Episode,analysis:EpisodeAnalysis,config:ModelConfig,directory:string,modelNames?:string[]):Promise<UploadOutcome>{
  const shortlist=analysis.status==="succeeded"?rankCandidates(analysis.candidates,[],10):[];const reportId=randomUUID();
  // Every analysed episode shows a clip: when none passed, the best rejected one, labelled with why it failed.
  const fallback=analysis.candidates.length?null:fallbackCandidate(episode,analysis.rejectedSuggestions);
  const results=ResultsSchema.parse({version:"results-v1",runId:analysis.runId,reportId,generatedAt:new Date().toISOString(),showTitle:episode.title,rankingStatus:analysis.status==="succeeded"?"final":"incomplete",coverage:{total:1,succeeded:analysis.status==="succeeded"?1:0,failed:analysis.status==="failed"?1:0,pending:0},model:config.model,promptVersion:PROMPT_VERSION,
    candidates:[...analysis.candidates.map(candidate=>({candidate,checkFailures:undefined as string[]|undefined})),...(fallback?[{candidate:fallback.candidate,checkFailures:fallback.reasons}]:[])].map(({candidate,checkFailures})=>{const rank=shortlist.findIndex(item=>item.id===candidate.id);return {...candidate,episodeTitle:episode.title,episodeDurationMs:episode.durationMs,clipEvents:episode.events.filter(event=>candidate.sourceEventIds.includes(event.id)),review:null,shortlistRank:rank<0?null:rank+1,...(checkFailures?{checkFailures}:{})};}),failures:analysis.status==="failed"?[{episode:episode.title,code:analysis.error.code}]:[]});
  if(modelNames?.length)results.model=[...new Set(modelNames)].join(", ");
  await atomicJson(join(directory,`review-${reportId}.json`),results);
  const files:{name:string;content:string}[]=[];
  for(const name of (await readdir(analysis.artifactDirectory)).sort()){
    if(!/^[a-z0-9-]+\.(json|txt)$/.test(name)||["manifest.json","result.json"].includes(name))continue;
    files.push({name,content:await readFile(join(analysis.artifactDirectory,name),"utf8")});
  }
  const attempts=join(analysis.artifactDirectory,"attempts");
  for(const entry of await readdir(attempts,{withFileTypes:true}).catch(()=>[])){
    if(!entry.isDirectory()||!z.uuid().safeParse(entry.name).success)continue;
    for(const name of await readdir(join(attempts,entry.name))){
      if(!/^(request-\d+\.json|response-\d+(?:-metadata)?\.(?:json|txt)|error-\d+\.json)$/.test(name))continue;
      files.push({name:`${entry.name}-${name}`,content:await readFile(join(attempts,entry.name,name),"utf8")});
    }
  }
  const {artifactDirectory:_privatePath,...safeAnalysis}=analysis;files.push({name:"result.json",content:JSON.stringify(safeAnalysis,null,2)});
  const {outputDirectory:_privateDirectory,apiKeyEnv:_keyReference,...safeConfig}=config;
  const models=modelNames?.length?[...new Set(modelNames)]:[config.model];
  const providers=[...new Set(models.map(providerFor))];const archiveProvider=providers.length===1?providers[0]:"mixed";
  files.unshift({name:"manifest.json",content:JSON.stringify({runId:analysis.runId,provider:archiveProvider,models,promptVersion:PROMPT_VERSION,schemaVersion:SCHEMA_VERSION,sourceHash:episode.sourceHash,configuration:{...safeConfig,model:models.join(", ")}},null,2)});
  const archive=UploadArchiveSchema.parse({version:"upload-export-v1",provider:archiveProvider,models,runId:analysis.runId,episodeId:episode.id,model:models.join(", "),promptVersion:PROMPT_VERSION,schemaVersion:SCHEMA_VERSION,sourceHash:episode.sourceHash,files});
  const provider=providerFor(config.model)==="openrouter"?"OpenRouter":providerFor(config.model)==="google"?"Gemini":"Groq";
  const messages:Record<string,string>={INCOMPLETE_OUTPUT:"The model ran out of response tokens before completing the analysis. Refresh models, choose another free model and retry this episode.",RATE_LIMITED:`${provider} rate limited this request. Wait before retrying; the quota scope and reset time may be unknown.`,QUOTA_EXHAUSTED:`${provider} reported that the daily quota was exhausted. Wait for its reset or use another configured provider.`,STOPPED:"Analysis stopped. Completed steps are saved; resume to continue.",AUTHENTICATION:`${provider} rejected the configured API key. Check the server key before retrying.`,NETWORK_ERROR:"The inference provider could not be reached. Check the connection and try again.",TIMEOUT:"The analysis exceeded its time limit. Try a shorter episode after checking provider availability.",CONTEXT_LIMIT:"This script is too dense for the model context limit. Try a shorter episode.",WINDOW_LIMIT:"The timeline is too long for one bounded analysis. Upload a shorter single episode.",INVALID_STRUCTURED_OUTPUT:"The model did not return a valid assessment. Its original output is available for download; you can retry."};
  return UploadOutcomeSchema.parse({status:analysis.status,results,archive,error:analysis.status==="failed"?{code:analysis.error.code,message:messages[analysis.error.code]??"The provider could not complete this analysis. Download its output for inspection, then retry."}:null});
}

export function inputFailure(error:unknown):Response{
  if(error instanceof InputError)return failure(error.status,error.code,error.message);
  if(error instanceof ScriptParseError)return failure(400,"INVALID_SCRIPT",error.diagnostics.slice(0,3).map(item=>`Line ${item.line}: ${item.message}`).join(" "));
  return failure(400,"UPLOAD_READ","The upload could not be read or validated. Check the example format and try again.");
}

export async function handleScriptParse(request:Request,bodyTimeoutMs:number):Promise<Response>{
  if(!isStudioRequest(request))return failure(403,"ACCESS_DENIED","Open the studio from the configured app address.");
  try{const file=await boundedForm(request,bodyTimeoutMs);const episode=parseEpisode(file.text,file.fileName);return Response.json({title:episode.title,events:episode.events.length},{headers});}
  catch(error){return inputFailure(error);}
}

export async function handleEpisodeUpload(request:Request,settings:{rootDirectory:string;config:ModelConfig;cooldownMs:number;bodyTimeoutMs:number;publicDemo?:{origin:string;script:string}}):Promise<Response>{
  if(settings.publicDemo?!isPublicDemoRequest(request,settings.publicDemo.origin):!isStudioRequest(request))return failure(403,"ACCESS_DENIED","Open the analysis form from the configured app address.");
  let episode:Episode;let config:ModelConfig;
  try{
    const file=await boundedForm(request,settings.bodyTimeoutMs);
    if(settings.publicDemo&&file.text!==settings.publicDemo.script)return failure(400,"PUBLIC_EXAMPLE_ONLY","This public demo accepts only the unchanged Night Platform example. Download it from the form; use the local app for other scripts.");
    episode=parseEpisode(file.text,`upload/${randomUUID()}/${settings.publicDemo?"night-platform.txt":file.fileName}`);
    const parsed=ModelConfigSchema.safeParse(settings.config);
    if(!parsed.success||!parsed.data.freePlanConfirmed||parsed.data.spendingLimitUsd!==0)return failure(503,"FREE_PLAN_REQUIRED","Live uploads require a verified free model and zero paid allowance. Paid inference is disabled.");
    config=parsed.data;if(!process.env[config.apiKeyEnv]?.trim())return failure(503,"MISSING_CREDENTIAL",`The server's ${config.apiKeyEnv} is missing. Configure it before starting an analysis.`);
  }catch(error){return inputFailure(error);}
  const root=resolve(settings.rootDirectory);try{await mkdir(root,{recursive:true,mode:0o700});}catch{return failure(503,"UPLOAD_STORAGE","The private upload store is unavailable. Check local disk access before retrying.");}
  let release:()=>Promise<void>;try{release=await lockRun(root);}catch{return failure(409,"UPLOAD_BUSY","Another episode is being analyzed. Wait for it to finish before starting another.");}
  const directory=join(root,randomUUID());
  try{
    const gatePath=join(root,"upload-gate.json");let gate:{lastStartedAt:number}|null=null;
    try{gate=z.object({lastStartedAt:z.number().finite().nonnegative()}).parse(JSON.parse(await readFile(gatePath,"utf8")));}catch(error){if(!(error&&typeof error==="object"&&"code" in error&&error.code==="ENOENT"))throw error;}
    const waitMs=gate?gate.lastStartedAt+settings.cooldownMs-Date.now():0;
    if(waitMs>0){await release();return failure(429,"UPLOAD_COOLDOWN",`Wait ${Math.ceil(waitMs/1000)} seconds before another upload.`,{"Retry-After":String(Math.ceil(waitMs/1000))});}
    for(const entry of await readdir(root,{withFileTypes:true})){if(!entry.isDirectory()||!z.uuid().safeParse(entry.name).success)continue;const path=join(/* turbopackIgnore: true */ root,entry.name);if(Date.now()-(await stat(path)).mtimeMs>retentionMs)await rm(path,{recursive:true,force:true});}
    await atomicJson(gatePath,{lastStartedAt:Date.now()});
    await mkdir(directory,{mode:0o700});
  }catch{await release();return failure(503,"UPLOAD_STORAGE","The private upload store could not be prepared. Check local disk access before retrying.");}
  const encoder=new TextEncoder();
  const stream=new ReadableStream<Uint8Array>({start(controller){
    const send=(event:unknown)=>{try{controller.enqueue(encoder.encode(JSON.stringify(UploadEventSchema.parse(event))+"\n"));}catch{/* A closed browser cannot receive further request-scoped progress. */}};
    send({event:"progress",stage:"analyzing"});
    void (async()=>{try{const analysis=await analyzeEpisode(episode,{onProgress:(message,percent)=>send({event:"progress",stage:"analyzing",message,percent})}, {...config,outputDirectory:directory});const outcome=await exportOutcome(episode,analysis,config,directory);send({event:"result",outcome});}catch{send({event:"error",error:{code:"UPLOAD_FAILED",message:"Analysis or export could not finish. Temporary records remain in the private server store; check disk/provider availability before retrying."}});}finally{await release();try{controller.close();}catch{}}})();
  }});
  return new Response(stream,{headers:{...headers,"Content-Type":"application/x-ndjson; charset=utf-8","X-Accel-Buffering":"no"}});
}
