import {handleEpisodeUpload} from "@/lib/upload";
import {GEMINI_CHAT_ENDPOINT,GEMINI_MODEL,GROQ_ENDPOINT} from "@/lib/model";
import {GROQ_MODEL} from "@/lib/model-options";
import {UPLOAD_TIMEOUT_MS} from "@/lib/upload-contract";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {isStudioRequest} from "@/lib/studio-access";
import {ModelSelectionError,OPENROUTER_ENDPOINT,resolveFreeModel} from "@/lib/model-catalog";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=600;
export async function POST(request:Request){
  const publicDemo=process.env.PUBLIC_DEMO==="true"?{origin:process.env.PUBLIC_DEMO_ORIGIN||process.env.RENDER_EXTERNAL_URL||"",script:await readFile(join(process.cwd(),"public/examples/night-platform.txt"),"utf8")}:undefined;
  const selected=new URL(request.url).searchParams.get("model")||GEMINI_MODEL;
  const config={endpoint:GEMINI_CHAT_ENDPOINT,model:GEMINI_MODEL,apiKeyEnv:"GEMINI_API_KEY",freePlanConfirmed:process.env.GEMINI_FREE_PLAN_CONFIRMED==="true",spendingLimitUsd:Number(process.env.ANALYSIS_BUDGET_USD),timeoutMs:UPLOAD_TIMEOUT_MS,retryLimit:2,outputDirectory:"runs/uploads"};
  if(selected!==GEMINI_MODEL){
    if(publicDemo||!isStudioRequest(request))return Response.json({error:{code:"ACCESS_DENIED",message:"Sign in to the studio to select a model."}},{status:403,headers:{"Cache-Control":"no-store"}});
    try{
      if(selected===GROQ_MODEL)Object.assign(config,{endpoint:GROQ_ENDPOINT,model:GROQ_MODEL,apiKeyEnv:"GROQ_API_KEY",freePlanConfirmed:process.env.GROQ_FREE_PLAN_CONFIRMED==="true"});
      else{const option=await resolveFreeModel(selected);Object.assign(config,{endpoint:OPENROUTER_ENDPOINT,model:selected,apiKeyEnv:"OPENROUTER_API_KEY",freePlanConfirmed:true,disableReasoning:option.disableReasoning});}
    }
    catch(error){return Response.json({error:{code:error instanceof ModelSelectionError?error.code:"MODEL_UNAVAILABLE",message:error instanceof ModelSelectionError?error.message:"The free model catalog could not be verified. Refresh models and retry."}},{status:503,headers:{"Cache-Control":"no-store"}});}
  }
  return handleEpisodeUpload(request,{publicDemo,rootDirectory:"runs/uploads",cooldownMs:60_000,bodyTimeoutMs:30_000,config});
}
