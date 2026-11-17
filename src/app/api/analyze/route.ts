import {handleEpisodeUpload} from "@/lib/upload";
import {GEMINI_CHAT_ENDPOINT,GEMINI_MODEL} from "@/lib/model";
import {UPLOAD_TIMEOUT_MS} from "@/lib/upload-contract";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=600;
export async function POST(request:Request){
  const publicDemo=process.env.PUBLIC_DEMO==="true"?{origin:process.env.PUBLIC_DEMO_ORIGIN||process.env.RENDER_EXTERNAL_URL||"",script:await readFile(join(process.cwd(),"public/examples/night-platform.txt"),"utf8")}:undefined;
  return handleEpisodeUpload(request,{publicDemo,rootDirectory:"runs/uploads",cooldownMs:60_000,bodyTimeoutMs:30_000,config:{endpoint: GEMINI_CHAT_ENDPOINT,model: GEMINI_MODEL,apiKeyEnv:"GEMINI_API_KEY",freePlanConfirmed:process.env.GEMINI_FREE_PLAN_CONFIRMED==="true",spendingLimitUsd:Number(process.env.ANALYSIS_BUDGET_USD),timeoutMs:UPLOAD_TIMEOUT_MS,retryLimit:2,outputDirectory:"runs/uploads"}});
}
