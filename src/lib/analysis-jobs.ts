import {createHash,randomUUID} from "node:crypto";
import {mkdir,readFile,readdir,rm,stat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {z} from "zod";
import {analyzeEpisode,analysisWindows} from "./analyze";
import {EpisodeSchema,CandidateReviewSchema} from "./contracts";
import {applyReviews} from "./review-results";
import {AnalysisJobSchema,type AnalysisJob} from "./job-contract";
import {ModelConfigSchema,ModelError,PROMPT_VERSION,SCHEMA_VERSION} from "./model";
import {RecoveryRun,RecoveryWaitingError,readRecoveryRoutes,type RecoveryRoute} from "./recovery-provider";
import {atomicJson,lockRun} from "./show-run";
import {isStudioRequest} from "./studio-access";
import {boundedForm,exportOutcome,inputFailure} from "./upload";
import {parseEpisode} from "./parse-script";
import {UploadOutcomeSchema} from "./upload-contract";

const headers={"Cache-Control":"private, no-store","Cross-Origin-Resource-Policy":"same-origin","X-Content-Type-Options":"nosniff"};
const lifetime=24*60*60*1000;
const RouteSchema=z.object({id:z.string(),projectId:z.string(),provider:z.enum(["google","groq","openrouter"]),config:ModelConfigSchema});
const RecordSchema=z.object({job:AnalysisJobSchema,sourceHash:z.string(),requestHash:z.string(),preferred:z.string(),routes:z.array(RouteSchema).min(1),promptVersion:z.string(),schemaVersion:z.string()});
type JobRecord=z.infer<typeof RecordSchema>;
type Options={rootDirectory?:string;routes?:RecoveryRoute[];cooldownMs?:number;schedule?:(work:()=>Promise<void>)=>void};
const rootFor=(options:Options)=>resolve(/* turbopackIgnore: true */ options.rootDirectory??"runs/uploads");
const failure=(status:number,code:string,message:string)=>Response.json({error:{code,message}},{status,headers});
const hash=(text:string)=>createHash("sha256").update(text).digest("hex");
const result=(job:AnalysisJob,status=200)=>Response.json({job:AnalysisJobSchema.parse(job)},{status,headers});
function denied(request:Request){return process.env.PUBLIC_DEMO==="true"||!isStudioRequest(request)?failure(403,"ACCESS_DENIED","Open the studio from its configured address."):null;}
const exists=async(path:string)=>{try{await stat(path);return true;}catch(error){if(error&&typeof error==='object'&&'code' in error&&error.code==='ENOENT')return false;throw error;}};
const readRecord=async(directory:string)=>RecordSchema.parse(JSON.parse(await readFile(join(directory,"job.json"),"utf8")));
const writeRecord=(directory:string,record:JobRecord)=>atomicJson(join(directory,"job.json"),RecordSchema.parse(record));

async function cleanExpired(root:string){
  let unlock:()=>Promise<void>;try{unlock=await lockRun(root);}catch{return;}
  try{
  for(const entry of await readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||!z.uuid().safeParse(entry.name).success)continue;
    const directory=join(root,entry.name);const record=await readRecord(directory).catch(()=>null);
    if(record&&record.job.expiresAt<Date.now()){
      let release:()=>Promise<void>;try{release=await lockRun(directory);}catch{continue;}
      try{await rm(directory,{recursive:true,force:true});}finally{await release();}
    }
  }
  }finally{await unlock();}
}

export async function createAnalysisJob(request:Request,options:Options={}):Promise<Response>{
  const denial=denied(request);if(denial)return denial;
  const id=request.headers.get("Idempotency-Key");if(!id||!z.uuid().safeParse(id).success)return failure(400,"IDEMPOTENCY_KEY","Supply a UUID Idempotency-Key for this upload.");
  const preferred=new URL(request.url).searchParams.get("model")||"auto";
  let file:Awaited<ReturnType<typeof boundedForm>>;
  try{file=await boundedForm(request,30_000);}catch(error){return inputFailure(error);}
  const root=rootFor(options);const directory=join(/* turbopackIgnore: true */ root,id);const requestHash=hash(JSON.stringify({text:file.text,preferred,prompt:PROMPT_VERSION,schema:SCHEMA_VERSION}));
  let release:undefined|(()=>Promise<void>);
  try{
    await mkdir(root,{recursive:true,mode:0o700});
    // Creation locks are separate from execution so duplicate uploads cannot overwrite a running job.
    const creation=join(root,"job-creation");await mkdir(creation,{recursive:true,mode:0o700});release=await lockRun(creation);
    if(await exists(join(directory,"job.json"))){const previous=await readRecord(directory);if(previous.requestHash!==requestHash)return failure(409,"IDEMPOTENCY_CONFLICT","This upload identifier belongs to a different script or model selection.");if(previous.job.expiresAt<=Date.now())return failure(410,"JOB_EXPIRED","The analysis has expired. Upload the script again.");return result(previous.job,202);}
    const episode=parseEpisode(file.text,`upload/${id}/${file.fileName}`);
    analysisWindows(episode.durationMs);
    const routes=(options.routes??await readRecoveryRoutes(preferred)).map(route=>RouteSchema.parse(route));
    if(!routes.length||routes.some(route=>!route.config.freePlanConfirmed||route.config.spendingLimitUsd!==0||!process.env[route.config.apiKeyEnv]?.trim()))return failure(503,"MISSING_CREDENTIAL","Configure at least one confirmed free provider before starting analysis.");
    await cleanExpired(root);await mkdir(directory,{recursive:true,mode:0o700});
    const record:JobRecord={job:{version:"analysis-job-v1",id,title:episode.title,state:"queued",message:"Ready to analyse.",percent:0,retryAt:null,requiresAction:false,expiresAt:Date.now()+lifetime,error:null},sourceHash:episode.sourceHash,requestHash,preferred,routes,promptVersion:PROMPT_VERSION,schemaVersion:SCHEMA_VERSION};
    await atomicJson(join(directory,"episode.json"),episode);await writeRecord(directory,record);return result(record.job,202);
  }catch(error){if(error instanceof ModelError)return failure(503,error.code,"The free provider configuration or script limits could not be verified. Check server settings and retry.");return inputFailure(error);}
  finally{await release?.();}
}

async function lookup(request:Request,id:string,options:Options):Promise<{directory:string;record:JobRecord}|Response>{
  const denial=denied(request);if(denial)return denial;
  if(!z.uuid().safeParse(id).success)return failure(400,"INVALID_JOB_ID","The analysis identifier is invalid.");
  const directory=join(/* turbopackIgnore: true */ rootFor(options),id);
  try{const record=await readRecord(directory);if(record.job.id!==id)throw new Error("Job identity mismatch");
    if(record.job.expiresAt<=Date.now())return failure(410,"JOB_EXPIRED","This analysis has expired. Upload the script again.");
    return {directory,record};
  }catch{return failure(410,"JOB_UNAVAILABLE","The saved analysis is no longer available on this server. Upload the script again.");}
}

export async function readAnalysisJob(request:Request,id:string,options:Options={}):Promise<Response>{
  const value=await lookup(request,id,options);if(value instanceof Response)return value;
  if(value.record.job.state==="running"){
    // A released kernel lock proves that a previously recorded worker is no longer executing.
    let release:(()=>Promise<void>)|undefined;try{release=await lockRun(rootFor(options));}catch{return result(value.record.job);}
    try{const current=await readRecord(value.directory);if(current.job.state==="running"){
      current.job={...current.job,state:"queued",message:"The worker stopped. Reconnecting will restore completed steps."};
      await writeRecord(value.directory,current);return result(current.job);
    }return result(current.job);}finally{await release();}
  }
  return result(value.record.job);
}

export async function analysisJobResult(request:Request,id:string,options:Options={}):Promise<Response>{
  const value=await lookup(request,id,options);if(value instanceof Response)return value;
  if(!["succeeded","failed"].includes(value.record.job.state))return failure(409,"JOB_NOT_FINISHED","Analysis is still in progress.");
  try{
    const outcome=UploadOutcomeSchema.parse(JSON.parse(await readFile(join(value.directory,"outcome.json"),"utf8")));
    const reviewsPath=join(value.directory,outcome.results.runId,"human-reviews.json");
    if(await exists(reviewsPath)){
      const reviews=z.array(CandidateReviewSchema).parse(JSON.parse(await readFile(reviewsPath,"utf8")));
      outcome.results=applyReviews(outcome.results,reviews);
      outcome.archive.files.push({name:"human-reviews.json",content:JSON.stringify(reviews,null,2)});
    }
    return Response.json(outcome,{headers});
  }
  catch{return failure(409,"NO_OUTCOME",value.record.job.error?.message??"There is no completed output for this analysis yet.");}
}

export async function stopAnalysisJob(request:Request,id:string,options:Options={}):Promise<Response>{
  const value=await lookup(request,id,options);if(value instanceof Response)return value;
  if(["succeeded","failed"].includes(value.record.job.state))return result(value.record.job,202);
  await atomicJson(join(value.directory,"stop.json"),{stopped:true});
  // The worker owns final state while running; the sentinel prevents its next provider dispatch.
  if(value.record.job.state!=="running"){
    value.record.job={...value.record.job,state:"failed",message:"Analysis stopped. Completed steps are saved.",error:{code:"STOPPED",message:"Analysis stopped. Resume it to continue saved work."},retryAt:null,requiresAction:true};
    await writeRecord(value.directory,value.record);
  }
  return result(value.record.job,202);
}

async function work(directory:string,record:JobRecord,root:string,release:()=>Promise<void>){
  let progressWrites=Promise.resolve();
  const progress=(message:string,percent=record.job.percent)=>{
    record.job={...record.job,state:"running",message,percent:Math.max(record.job.percent,percent),retryAt:null,requiresAction:false,error:null};
    const snapshot=structuredClone(record);progressWrites=progressWrites.then(async()=>{await writeRecord(directory,snapshot);});
  };
  try{
    const beforeDispatch=async()=>{if(await exists(join(directory,"stop.json")))throw new ModelError("STOPPED","Analysis stopped. Completed steps are saved.");};
    const episode=EpisodeSchema.parse(JSON.parse(await readFile(join(directory,"episode.json"),"utf8")));
    if(episode.sourceHash!==record.sourceHash||record.promptVersion!==PROMPT_VERSION||record.schemaVersion!==SCHEMA_VERSION)throw new ModelError("JOB_VERSION_CHANGED","This job uses a different analysis version. Upload the script again.");
    const run=await RecoveryRun.create({directory,routes:record.routes,availabilityDirectory:join(root,"provider-availability"),maxDispatches:(9*analysisWindows(episode.durationMs).length+2)*record.routes.length+2,onProgress:message=>progress(message),beforeDispatch});
    const config=record.routes[0]!.config;
    const analysis=await analyzeEpisode(episode,{run,beforeRequest:beforeDispatch,onProgress:progress},config);
    const outcome=await exportOutcome(episode,analysis,config,directory,run.modelNames);
    await atomicJson(join(directory,"outcome.json"),outcome);
    await progressWrites;
    record.job={...record.job,state:outcome.status,message:outcome.status==="succeeded"?"Analysis complete.":outcome.error.message,percent:100,error:outcome.error,retryAt:null,requiresAction:outcome.status==="failed"};
    await writeRecord(directory,record);
  }catch(error){
    await progressWrites.catch(()=>{});
    record.job=error instanceof RecoveryWaitingError?{...record.job,state:"waiting",message:error.message,retryAt:error.retryAt,recheckAt:error.recheckAt,requiresAction:error.requiresAction,error:null}
      :{...record.job,state:"failed",message:error instanceof ModelError?error.message:"Analysis could not finish. Saved steps remain available; check server storage and provider settings.",error:{code:error instanceof ModelError?error.code:"JOB_FAILED",message:error instanceof ModelError?error.message:"Analysis could not finish. Check server storage and provider settings."},retryAt:null,requiresAction:true};
    await writeRecord(directory,record).catch(()=>{});
  }finally{await rm(join(directory,".active"),{force:true}).catch(()=>{});await release();}
}

export async function resumeAnalysisJob(request:Request,id:string,options:Options={}):Promise<Response>{
  const found=await lookup(request,id,options);if(found instanceof Response)return found;
  const {directory}=found;const root=rootFor(options);
  let release:()=>Promise<void>;
  try{release=await lockRun(root);}catch{return result({...found.record.job,state:found.record.job.state==="running"?"running":"queued",message:"Another episode is being analysed. Your saved job will wait."},202);}
  try{
    const record=await readRecord(directory);
    if(record.job.state==="succeeded"||record.job.state==="failed"&&record.job.error?.code!=="STOPPED"){await release();return result(record.job,202);}
    const nextCheck=record.job.recheckAt??record.job.retryAt;
    if(record.job.state==="waiting"&&nextCheck!==null&&nextCheck>Date.now()){await release();return result(record.job,202);}
    const gate=join(root,"upload-gate.json");let lastStarted=0;
    try{lastStarted=z.object({lastStartedAt:z.number().finite()}).parse(JSON.parse(await readFile(gate,"utf8"))).lastStartedAt;}catch(error){if(!(error&&typeof error==='object'&&'code' in error&&error.code==='ENOENT'))throw error;}
    const retryAt=lastStarted+(options.cooldownMs??60_000);
    if(record.job.state==="queued"&&retryAt>Date.now()){
      record.job={...record.job,state:"waiting",message:"Waiting briefly before another episode starts.",retryAt,requiresAction:false};await writeRecord(directory,record);await release();return result(record.job,202);
    }
    await rm(join(directory,"stop.json"),{force:true});
    await atomicJson(gate,{lastStartedAt:Date.now()});await atomicJson(join(directory,".active"),{pid:process.pid});
    record.job={...record.job,state:"running",message:"Starting or restoring saved analysis steps…",retryAt:null,recheckAt:null,requiresAction:false,error:null};
    await writeRecord(directory,record);
    const task=()=>work(directory,record,root,release);
    if(options.schedule)options.schedule(task);else void task();
    return result(record.job,202);
  }catch{await release();return failure(503,"UPLOAD_STORAGE","The analysis store could not be prepared. Try again after checking server storage.");}
}
