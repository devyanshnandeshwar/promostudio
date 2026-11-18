import {z} from "zod";
import {AnalysisJobSchema,type AnalysisJob} from "./job-contract";
import {UploadErrorSchema,UploadOutcomeSchema,type UploadOutcome} from "./upload-contract";

const STORAGE_KEY="promo-studio-job-ids-v1";
const JobIdsSchema=z.array(z.string().uuid()).max(50);
type JobStorage=Pick<Storage,"getItem"|"setItem">;
export function readJobIds(storage:JobStorage):string[]{
  try{const value=JobIdsSchema.safeParse(JSON.parse(storage.getItem(STORAGE_KEY)??"[]"));return value.success?value.data:[];}catch{return [];}
}
export function saveJobIds(storage:JobStorage,ids:string[]):void{
  const valid=[...new Set(ids.filter(id=>z.string().uuid().safeParse(id).success))].slice(-50);
  try{storage.setItem(STORAGE_KEY,JSON.stringify(valid));}catch{/* Browser storage may be disabled; the current page can still reconnect. */}
}
export class JobClientError extends Error{
  constructor(readonly code:string,message:string){super(message);this.name="JobClientError";}
}
type WatchResult={kind:"waiting";job:AnalysisJob}|{kind:"complete";job:AnalysisJob;outcome:UploadOutcome|null};
function delay(ms:number,signal:AbortSignal):Promise<void>{
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve();},ms);
    signal.addEventListener("abort",abort,{once:true});
  });
}
export function createJobClient({fetcher=fetch,pollMs=1500,timeoutMs=20000}:{fetcher?:typeof fetch;pollMs?:number;timeoutMs?:number}={}){
  async function request(path:string,init:RequestInit={},signal?:AbortSignal):Promise<unknown>{
    const timeout=AbortSignal.timeout(timeoutMs);
    const response=await fetcher(path,{...init,cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});
    const value:unknown=await response.json().catch(()=>null);
    if(response.status===401||response.status===403)throw new JobClientError("ACCESS_DENIED","Sign in to the studio from its configured address, then reconnect to analysis.");
    if(!response.ok){const parsed=z.object({error:UploadErrorSchema}).safeParse(value);throw new JobClientError(parsed.success?parsed.data.error.code:"JOB_REQUEST_FAILED",parsed.success?parsed.data.error.message:"The job server could not be reached. Reconnect to check progress.");}
    return value;
  }
  const status=async(path:string,init:RequestInit={},signal?:AbortSignal)=>z.object({job:AnalysisJobSchema}).parse(await request(path,init,signal)).job;
  const get=(id:string,signal?:AbortSignal)=>status(`/api/jobs/${encodeURIComponent(id)}`,{},signal);
  const resume=(id:string,signal?:AbortSignal)=>status(`/api/jobs/${encodeURIComponent(id)}`,{method:"POST"},signal);
  const result=async(id:string,signal?:AbortSignal)=>UploadOutcomeSchema.parse(await request(`/api/jobs/${encodeURIComponent(id)}/result`,{},signal));
  return {
    async create(file:File,model:string,idempotencyKey:string,signal?:AbortSignal){
      const body=new FormData();body.append("file",new File([await file.arrayBuffer()],file.name,{type:"text/plain"}));
      return status(`/api/jobs?model=${encodeURIComponent(model)}`,{method:"POST",headers:{"Idempotency-Key":idempotencyKey},body},signal);
    },get,resume,result,
    cancel:(id:string,signal?:AbortSignal)=>status(`/api/jobs/${encodeURIComponent(id)}`,{method:"DELETE"},signal),
    async watch(id:string,signal:AbortSignal,onStatus:(job:AnalysisJob)=>void):Promise<WatchResult>{
      while(true){
        signal.throwIfAborted();const job=await get(id,signal);signal.throwIfAborted();onStatus(job);
        if(job.state==="succeeded")return {kind:"complete",job,outcome:await result(id,signal)};
        if(job.state==="failed"){
          let outcome:UploadOutcome|null=null;
          try{outcome=await result(id,signal);}catch(error){if(!(error instanceof JobClientError&&["JOB_NOT_READY","NO_OUTCOME"].includes(error.code)))throw error;}
          return {kind:"complete",job,outcome};
        }
        if(job.state==="expired")return {kind:"complete",job,outcome:null};
        if(job.state==="waiting"){
          const nextCheck=job.recheckAt??job.retryAt;
          if(job.requiresAction||nextCheck===null)return {kind:"waiting",job};
          if(nextCheck>Date.now()){await delay(Math.min(pollMs,nextCheck-Date.now()),signal);continue;}
          await resume(id,signal);
        }else if(job.state==="queued")await resume(id,signal);
        await delay(pollMs,signal);
      }
    },
  };
}
