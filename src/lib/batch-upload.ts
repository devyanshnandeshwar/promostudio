import {z} from "zod";
import {applyReviews} from "./review-results";
import type {Results} from "./results-contract";
import {readUploadResponse,UploadErrorSchema,type UploadOutcome} from "./upload-contract";

// Errors that would hit every remaining episode, so the queue pauses instead of failing each row.
export const QUEUE_STOP_CODES=new Set(["ACCESS_DENIED","MISSING_CREDENTIAL","FREE_PLAN_REQUIRED","MODEL_UNAVAILABLE","INCOMPLETE_OUTPUT","UPLOAD_STORAGE","RATE_LIMITED","AUTHENTICATION","PROVIDER_HTTP_ERROR","NETWORK_ERROR","TIMEOUT"]);
export const MANUAL_BATCH_SIZE=3;
export const batchPercent=(finished:number,size:number,currentPercent:number)=>size>0?Math.min(100,Math.max(0,Math.round((finished+currentPercent/100)/size*100))):0;
export type AnalysisStep={kind:"wait";seconds:number}|{kind:"stop";message:string;outcome:UploadOutcome|null}|{kind:"failed";message:string;outcome:UploadOutcome|null}|{kind:"done";outcome:UploadOutcome};
const connectionMessage="The analysis connection stopped or timed out. Check the connection and local run before retrying; an earlier attempt may still be finishing.";

export async function analyzeOnce(file:File,fetcher:typeof fetch=fetch,model?:string,onProgress?:(message:string,percent?:number)=>void):Promise<AnalysisStep>{
  try{
    const body=new FormData();body.append("file",new File([await file.arrayBuffer()],file.name,{type:"text/plain"}));
    const response=await fetcher(model?`/api/analyze?model=${encodeURIComponent(model)}`:"/api/analyze",{method:"POST",body,signal:AbortSignal.timeout(660_000)});
    if(response.status===429)return {kind:"wait",seconds:Number(response.headers.get("Retry-After"))||60};
    if(response.status===409)return {kind:"wait",seconds:10};
    if(!response.ok){
      const parsed=z.object({error:UploadErrorSchema}).safeParse(await response.json().catch(()=>null));
      const message=parsed.success?parsed.data.error.message:"The analysis could not start. Check the local server, then retry.";
      return {kind:parsed.success&&QUEUE_STOP_CODES.has(parsed.data.error.code)?"stop":"failed",message,outcome:null};
    }
    const outcome=await readUploadResponse(response,(message,percent)=>{if(message)onProgress?.(message,percent);});
    if(outcome.status==="succeeded")return {kind:"done",outcome};
    return {kind:QUEUE_STOP_CODES.has(outcome.error.code)?"stop":"failed",message:outcome.error.message,outcome};
  }catch(cause){return {kind:"stop",message:cause instanceof Error&&!["TimeoutError","AbortError","TypeError"].includes(cause.name)?cause.message:connectionMessage,outcome:null};}
}

export function combineResults({showTitle,runId,total,results,failures}:{showTitle:string;runId:string;total:number;results:Results[];failures:{episode:string;code:string}[]}):Results{
  const candidates=results.flatMap(result=>result.candidates.map(candidate=>({...candidate,analysisModel:candidate.analysisModel??result.model,analysisRunId:candidate.analysisRunId??result.runId,analysisComplete:result.coverage.succeeded>0})));
  const succeeded=results.filter(result=>result.coverage.succeeded>0).length;
  return applyReviews({version:"results-v1",runId,reportId:null,generatedAt:new Date().toISOString(),showTitle,
    rankingStatus:succeeded===total?"final":succeeded===0?"incomplete":"provisional",
    coverage:{total,succeeded,failed:failures.length,pending:Math.max(0,total-succeeded-failures.length)},
    model:[...new Set(results.flatMap(result=>result.model.split(", ")))].join(", "),promptVersion:results[0]?.promptVersion??"",scoreScale:"1-5",
    candidates,failures},[]);
}

export const compareNames=new Intl.Collator(undefined,{numeric:true,sensitivity:"base"}).compare;
