import {z} from "zod";
import {CandidateReviewSchema} from "@/lib/contracts";
import {loadResults,recordBundleReview} from "@/lib/results";
import {isStudioRequest} from "@/lib/studio-access";
import {recordReview} from "@/lib/review";
import {readShowRun} from "@/lib/show-run";
import {recordUploadReview} from "@/lib/upload-review";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Cross-Origin-Resource-Policy":"same-origin"};
const requestSchema=CandidateReviewSchema.omit({timestamp:true}).extend({source:z.enum(["saved","upload"]),runId:z.uuid(),candidateId:z.string().min(1).max(256),reviewer:CandidateReviewSchema.shape.reviewer.max(120),note:CandidateReviewSchema.shape.note.max(2000)});
const failure=(status:number,message:string)=>Response.json({error:{message}},{status,headers});
export async function POST(request:Request){
  if(process.env.PUBLIC_DEMO==="true"||!isStudioRequest(request))return failure(403,"Sign in to the studio to save a review.");
  if(!request.headers.get("content-type")?.startsWith("application/json"))return failure(415,"Send a JSON review.");
  const reader=request.body?.getReader();if(!reader)return failure(400,"A review is required.");
  let text="";let bytes=0;const decoder=new TextDecoder();
  try{while(true){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.length;if(bytes>8192){await reader.cancel();return failure(413,"The review is too large.");}text+=decoder.decode(chunk.value,{stream:true});}text+=decoder.decode();}
  catch{return failure(400,"The review could not be read.");}finally{reader.releaseLock();}
  const parsed=requestSchema.safeParse((()=>{try{return JSON.parse(text);}catch{return null;}})());
  if(!parsed.success)return failure(400,"Choose a decision and enter a reviewer name and source-based note.");
  const {source,runId,...fields}=parsed.data;const review=CandidateReviewSchema.parse({...fields,timestamp:new Date().toISOString()});
  try{
    if(source==="upload"){await recordUploadReview("runs/uploads",runId,review);return Response.json({review},{headers});}
    const directory=process.env.RESULTS_RUN_DIRECTORY;if(!directory)return failure(404,"No saved show is configured.");
    if(await recordBundleReview(directory,runId,review))return Response.json({review,results:await loadResults(directory)},{headers});
    if((await readShowRun(directory)).id!==runId)return failure(409,"The saved show changed. Refresh before reviewing.");
    await recordReview(directory,review);return Response.json({review,results:await loadResults(directory)},{headers});
  }catch{return failure(409,"The review could not be saved. The analysis must still exist and its source checks must pass.");}
}
