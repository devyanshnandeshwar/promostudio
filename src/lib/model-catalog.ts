import {z} from "zod";
import {GEMINI_MODEL,GROQ_MODEL,ModelCatalogSchema,OpenRouterFreeIdSchema,type ModelOption} from "./model-options";

export const OPENROUTER_ENDPOINT="https://openrouter.ai/api/v1/chat/completions";
type CatalogFetch=(url:string,init:RequestInit)=>Promise<Response>;
const entrySchema=z.object({id:z.string(),name:z.string(),context_length:z.number(),pricing:z.record(z.string(),z.string()),supported_parameters:z.array(z.string()),architecture:z.object({input_modalities:z.array(z.string()),output_modalities:z.array(z.string())}),top_provider:z.object({max_completion_tokens:z.number().nullable().optional()}).optional(),reasoning:z.object({mandatory:z.boolean().optional()}).optional()});
export class ModelSelectionError extends Error{
  constructor(readonly code:string,message:string){super(message);}
}

export async function readModelCatalog(fetcher:CatalogFetch=fetch,env:Record<string,string|undefined>=process.env){
  const freeBudget=Number(env.ANALYSIS_BUDGET_USD)===0;
  const models:ModelOption[]=[
    {id:GEMINI_MODEL,name:"Google · Gemini 3.6 Flash (free tier)",provider:"google",configured:freeBudget&&["","_2","_3"].some(suffix=>!!env[`GEMINI_API_KEY${suffix}`]?.trim()&&env[`GEMINI_FREE_PLAN_CONFIRMED${suffix}`]==="true"&&(!suffix&&!env.GEMINI_PROJECT_ID||/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(env[`GEMINI_PROJECT_ID${suffix}`]??"")))},
    {id:GROQ_MODEL,name:"Groq · GPT OSS 120B (free tier)",provider:"groq",configured:!!env.GROQ_API_KEY?.trim()&&env.GROQ_FREE_PLAN_CONFIRMED==="true"&&freeBudget},
  ];
  let warning:string|null=null;
  try{
    const key=env.OPENROUTER_API_KEY?.trim();
    const response=await fetcher(`https://openrouter.ai/api/v1/models${key?"/user":""}`,{headers:key?{authorization:`Bearer ${key}`}:{},signal:AbortSignal.timeout(10_000),redirect:"error",cache:"no-store"});
    if(!response.ok)throw new Error("Catalog request failed");
    const body=z.object({data:z.array(z.unknown())}).parse(await response.json());
    for(const item of body.data){
      const parsed=entrySchema.safeParse(item);if(!parsed.success)continue;const model=parsed.data;
      if(!OpenRouterFreeIdSchema.safeParse(model.id).success||model.context_length<131072||!model.supported_parameters.includes("structured_outputs")||!model.supported_parameters.includes("response_format"))continue;
      if(!model.architecture.input_modalities.includes("text")||!model.architecture.output_modalities.includes("text"))continue;
      if(model.pricing.prompt===undefined||model.pricing.completion===undefined||!Object.values(model.pricing).every(price=>price.trim()!==""&&Number(price)===0))continue;
      if(model.top_provider?.max_completion_tokens!=null&&model.top_provider.max_completion_tokens<4096)continue;
      if(model.reasoning?.mandatory)continue;
      models.push({id:model.id,name:`OpenRouter · ${model.name}`,provider:"openrouter",configured:!!key&&freeBudget,disableReasoning:model.supported_parameters.includes("reasoning")});
    }
    models.splice(2,models.length-2,...models.slice(2).sort((a,b)=>a.name.localeCompare(b.name)));
  }catch{warning="OpenRouter's free-model catalog could not be loaded. Gemini and Groq are still listed; refresh to try again.";}
  return ModelCatalogSchema.parse({models,warning});
}

export async function resolveFreeModel(id:string,fetcher:CatalogFetch=fetch,env:Record<string,string|undefined>=process.env){
  if(!OpenRouterFreeIdSchema.safeParse(id).success)throw new ModelSelectionError("MODEL_UNAVAILABLE","Choose an explicit OpenRouter free model; paid models are disabled.");
  if(!env.OPENROUTER_API_KEY?.trim())throw new ModelSelectionError("MISSING_CREDENTIAL","Set OPENROUTER_API_KEY in the server environment before using OpenRouter.");
  if(Number(env.ANALYSIS_BUDGET_USD)!==0)throw new ModelSelectionError("FREE_PLAN_REQUIRED","OpenRouter analysis requires zero paid allowance.");
  const selected=(await readModelCatalog(fetcher,env)).models.find(model=>model.id===id&&model.provider==="openrouter"&&model.configured);
  if(!selected)throw new ModelSelectionError("MODEL_UNAVAILABLE","This model is no longer available as a compatible free model. Refresh models and choose another.");
  return selected;
}
