import {z} from "zod";
import {rankCandidates} from "./rank";
import type {Results} from "./results-contract";
import {readUploadResponse,UploadErrorSchema,type UploadOutcome} from "./upload-contract";

// Errors that would hit every remaining episode, so the queue pauses instead of failing each row.
export const QUEUE_STOP_CODES=new Set(["ACCESS_DENIED","MISSING_CREDENTIAL","FREE_PLAN_REQUIRED","UPLOAD_STORAGE","RATE_LIMITED","AUTHENTICATION"]);
export type AnalysisStep={kind:"wait";seconds:number}|{kind:"stop";message:string}|{kind:"failed";message:string;outcome:UploadOutcome|null}|{kind:"done";outcome:UploadOutcome};
const connectionMessage="The analysis connection stopped or timed out. Check the connection and local run before retrying; an earlier attempt may still be finishing.";

export async function analyzeOnce(file:File,fetcher:typeof fetch=fetch):Promise<AnalysisStep>{
  try{
    const body=new FormData();body.append("file",new File([await file.arrayBuffer()],file.name,{type:"text/plain"}));
    const response=await fetcher("/api/analyze",{method:"POST",body,signal:AbortSignal.timeout(660_000)});
    if(response.status===429)return {kind:"wait",seconds:Number(response.headers.get("Retry-After"))||60};
    if(response.status===409)return {kind:"wait",seconds:10};
    if(!response.ok){
      const parsed=z.object({error:UploadErrorSchema}).safeParse(await response.json().catch(()=>null));
      const message=parsed.success?parsed.data.error.message:"The analysis could not start. Check the local server, then retry.";
      return parsed.success&&QUEUE_STOP_CODES.has(parsed.data.error.code)?{kind:"stop",message}:{kind:"failed",message,outcome:null};
    }
    const outcome=await readUploadResponse(response,()=>{});
    if(outcome.status==="succeeded")return {kind:"done",outcome};
    return QUEUE_STOP_CODES.has(outcome.error.code)?{kind:"stop",message:outcome.error.message}:{kind:"failed",message:outcome.error.message,outcome};
  }catch(cause){return {kind:"failed",message:cause instanceof Error&&!["TimeoutError","AbortError","TypeError"].includes(cause.name)?cause.message:connectionMessage,outcome:null};}
}

export function combineResults({showTitle,runId,total,results,failures}:{showTitle:string;runId:string;total:number;results:Results[];failures:{episode:string;code:string}[]}):Results{
  const candidates=results.flatMap(result=>result.candidates);
  // rankCandidates validates the strict base schema, so drop the view-only fields first.
  const base=candidates.filter(candidate=>!candidate.checkFailures).map(({episodeTitle:_title,clipEvents:_events,review:_review,shortlistRank:_rank,checkFailures:_failures,episodeDurationMs:_duration,...candidate})=>candidate);
  const ranks=new Map(rankCandidates(base,[],10).map((candidate,index)=>[candidate.id,index+1]));
  const succeeded=results.filter(result=>result.coverage.succeeded>0).length;
  return {version:"results-v1",runId,reportId:null,generatedAt:new Date().toISOString(),showTitle,
    rankingStatus:succeeded===total?"final":succeeded===0?"incomplete":"provisional",
    coverage:{total,succeeded,failed:failures.length,pending:Math.max(0,total-succeeded-failures.length)},
    model:results[0]?.model??"",promptVersion:results[0]?.promptVersion??"",
    candidates:candidates.map(candidate=>({...candidate,shortlistRank:ranks.get(candidate.id)??null})),failures};
}

export const compareNames=new Intl.Collator(undefined,{numeric:true,sensitivity:"base"}).compare;
