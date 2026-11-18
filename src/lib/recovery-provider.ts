import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {z} from 'zod';
import {HostedModelRun,ModelConfigSchema,ModelError,GEMINI_CHAT_ENDPOINT,GROQ_ENDPOINT,PROMPT_VERSION,SCHEMA_VERSION,type ModelConfig,type Message} from './model';
import {GEMINI_MODEL,GROQ_MODEL} from './model-options';
import {readModelCatalog,resolveFreeModel,OPENROUTER_ENDPOINT} from './model-catalog';
import {atomicJson} from './show-run';

export type RecoveryRoute={id:string;projectId:string;provider:'google'|'groq'|'openrouter';config:ModelConfig};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const project=z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/);
function freeSetup(route:RecoveryRoute):boolean{
  const slot=route.config.apiKeyEnv;
  if(/^GEMINI_API_KEY(?:_[23])?$/.test(slot))return process.env[`GEMINI_FREE_PLAN_CONFIRMED${slot.slice('GEMINI_API_KEY'.length)}`]==='true'&&Number(process.env.ANALYSIS_BUDGET_USD)===0;
  if(slot==='GROQ_API_KEY')return process.env.GROQ_FREE_PLAN_CONFIRMED==='true'&&Number(process.env.ANALYSIS_BUDGET_USD)===0;
  return slot!=='OPENROUTER_API_KEY'||Number(process.env.ANALYSIS_BUDGET_USD)===0;
}
const credentialFor=(route:RecoveryRoute)=>hash(JSON.stringify({key:process.env[route.config.apiKeyEnv]??'',free:freeSetup(route)}));
export async function readRecoveryRoutes(preferred:string,env:Record<string,string|undefined>=process.env):Promise<RecoveryRoute[]>{
  const keySlots=['GEMINI_API_KEY','GEMINI_API_KEY_2','GEMINI_API_KEY_3','GROQ_API_KEY','OPENROUTER_API_KEY'];
  const keys=keySlots.map(slot=>env[slot]?.trim()).filter(key=>!!key);
  if(new Set(keys).size!==keys.length)throw new ModelError('RECOVERY_CONFIGURATION','Duplicate provider credentials are configured; use independent server credentials.');
  if(Number(env.ANALYSIS_BUDGET_USD)!==0)throw new ModelError('FREE_PLAN_REQUIRED','Recovery requires zero paid allowance.');
  const routes:RecoveryRoute[]=[];
  const config=(model:ModelConfig['model'],endpoint:string,apiKeyEnv:string,disableReasoning?:boolean):ModelConfig=>ModelConfigSchema.parse({model,endpoint,apiKeyEnv,timeoutMs:540000,retryLimit:0,outputDirectory:env.ANALYSIS_OUTPUT_DIR||'runs/uploads',freePlanConfirmed:true,spendingLimitUsd:0,...(disableReasoning===undefined?{}:{disableReasoning})});
  for(const suffix of ['','_2','_3']){
    const slot=`GEMINI_API_KEY${suffix}`;if(!env[slot]?.trim()||env[`GEMINI_FREE_PLAN_CONFIRMED${suffix}`]!=='true')continue;
    const parsed=project.safeParse(env[`GEMINI_PROJECT_ID${suffix}`]);
    if(!parsed.success&&(suffix||env.GEMINI_PROJECT_ID))continue;
    // Legacy keys without project metadata share one conservative quota group.
    routes.push({id:slot,projectId:parsed.success?parsed.data:'legacy-unknown',provider:'google',config:config(GEMINI_MODEL,GEMINI_CHAT_ENDPOINT,slot)});
  }
  if(env.GROQ_API_KEY?.trim()&&env.GROQ_FREE_PLAN_CONFIRMED==='true')routes.push({id:'GROQ_API_KEY',projectId:'groq',provider:'groq',config:config(GROQ_MODEL,GROQ_ENDPOINT,'GROQ_API_KEY')});
  if(env.OPENROUTER_API_KEY?.trim())for(const model of (await readModelCatalog(fetch,env)).models.filter(model=>model.provider==='openrouter'&&model.configured))routes.push({id:`OPENROUTER_API_KEY:${model.id}`,projectId:'openrouter',provider:'openrouter',config:config(model.id,OPENROUTER_ENDPOINT,'OPENROUTER_API_KEY',model.disableReasoning)});
  if(!routes.length)throw new ModelError('RECOVERY_CONFIGURATION','No approved free provider is configured. Ask the operator to configure a provider and confirm its free plan.');
  return [...routes.filter(route=>route.config.model===preferred),...routes.filter(route=>route.config.model!==preferred)];
}

export class RecoveryWaitingError extends Error{
  constructor(message:string,readonly retryAt:number|null,readonly requiresAction:boolean,readonly recheckAt:number|null=null){super(message);this.name='RecoveryWaitingError';}
}
const provenanceSchema=z.object({model:z.string(),provider:z.enum(['google','groq','openrouter']),routeId:z.string()});
const usageSchema=z.object({promptTokens:z.number(),completionTokens:z.number(),estimatedCostUsd:z.number(),requestsWithoutUsage:z.number()});
const failureSchema=z.object({code:z.string(),message:z.string(),attempt:z.number(),retryable:z.boolean(),status:z.number().optional()});
const stateSchema=z.object({id:z.uuid(),maxDispatches:z.number().int().positive(),dispatches:z.number().int().nonnegative(),retries:z.number().int().nonnegative(),repairs:z.number().int().nonnegative(),activeMs:z.number().nonnegative(),activeStartedAt:z.number().nullable(),usage:usageSchema,failures:z.array(failureSchema)});
const availabilitySchema=z.record(z.string(),z.object({until:z.number().nullable(),retryAt:z.number().nullable(),credential:z.string().nullable(),reason:z.enum(['authentication','quota_exhausted','rate_limited_unknown','rate_limited','unavailable'])}));
type Options={directory:string;routes:RecoveryRoute[];availabilityDirectory:string;maxDispatches:number;onProgress?:(message:string)=>void;beforeDispatch?:()=>Promise<void>};
async function readJson(path:string):Promise<unknown>{try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error instanceof Error&&'code' in error&&error.code==='ENOENT')return undefined;throw error;}}

export class RecoveryRun{
  readonly artifactDirectory:string;
  readonly modelNames:string[]=[];
  lastRoute?:z.infer<typeof provenanceSchema>;
  private constructor(private readonly options:Options,private readonly state:z.infer<typeof stateSchema>){this.artifactDirectory=join(resolve(options.directory),state.id);}
  get id(){return this.state.id;}
  get failures(){return this.state.failures;}
  get usage(){return this.state.usage;}
  static async create(options:Options):Promise<RecoveryRun>{
    if(!options.routes.length||!Number.isInteger(options.maxDispatches)||options.maxDispatches<1)throw new ModelError('RECOVERY_CONFIGURATION','Recovery requires approved routes and a positive dispatch limit.');
    for(const route of options.routes){ModelConfigSchema.parse(route.config);if(!route.config.freePlanConfirmed||route.config.spendingLimitUsd!==0)throw new ModelError('FREE_PLAN_REQUIRED','Recovery only uses approved free routes.');}
    await mkdir(options.directory,{recursive:true,mode:0o700});await mkdir(options.availabilityDirectory,{recursive:true,mode:0o700});
    const saved=await readJson(join(options.directory,'recovery.json'));
    const state=saved===undefined?{id:randomUUID(),maxDispatches:options.maxDispatches,dispatches:0,retries:0,repairs:0,activeMs:0,activeStartedAt:null,usage:{promptTokens:0,completionTokens:0,estimatedCostUsd:0,requestsWithoutUsage:0},failures:[]}:stateSchema.parse(saved);
    if(state.activeStartedAt!==null){state.activeMs+=Math.max(0,Date.now()-state.activeStartedAt);state.activeStartedAt=null;}
    const run=new RecoveryRun(options,state);await mkdir(run.artifactDirectory,{recursive:true,mode:0o700});await run.persist();return run;
  }
  private persist(){return atomicJson(join(this.options.directory,'recovery.json'),this.state);}
  async save(filename:string,value:unknown):Promise<void>{if(!/^[a-zA-Z0-9_.-]+$/.test(filename))throw new Error('Invalid artifact filename');await atomicJson(join(this.artifactDirectory,filename),value);}
  private checkBudget(){if(this.state.activeMs+(this.state.activeStartedAt===null?0:Date.now()-this.state.activeStartedAt)>=540000)throw new ModelError('TIMEOUT','The nine-minute active analysis allowance was exhausted.');if(this.state.dispatches>=Math.min(this.state.maxDispatches,this.options.maxDispatches))throw new ModelError('DISPATCH_LIMIT','The episode provider-dispatch allowance was exhausted.');}
  async request<T extends z.ZodType>(messages:Message[],schema:T,normalize?:(value:unknown)=>unknown):Promise<z.infer<T>>{
    const fingerprint=hash(JSON.stringify({messages,schema:z.toJSONSchema(schema),prompt:PROMPT_VERSION,version:SCHEMA_VERSION}));
    const cache=await readJson(join(this.artifactDirectory,`checkpoint-${fingerprint}.json`));
    if(cache!==undefined){const checkpoint=z.object({value:z.unknown(),route:provenanceSchema}).parse(cache);const result=schema.parse(checkpoint.value);this.lastRoute=checkpoint.route;if(!this.modelNames.includes(checkpoint.route.model))this.modelNames.push(checkpoint.route.model);return result;}
    this.checkBudget();this.state.activeStartedAt=Date.now();await this.persist();
    try{return await this.execute(messages,schema,normalize,fingerprint);}finally{this.state.activeMs+=Math.max(0,Date.now()-(this.state.activeStartedAt??Date.now()));this.state.activeStartedAt=null;await this.persist();}
  }
  private async execute<T extends z.ZodType>(messages:Message[],schema:T,normalize:((value:unknown)=>unknown)|undefined,fingerprint:string):Promise<z.infer<T>>{
    const availabilityPath=join(this.options.availabilityDirectory,'availability.json');
    const stored=await readJson(availabilityPath);const availability=stored===undefined?{}:availabilitySchema.parse(stored);
    const queue=[...this.options.routes];let attempted=0;
    while(queue.length){
      const route=queue.shift();if(!route)break;
      const credential=credentialFor(route);const group=hash(`${route.provider}:${route.projectId}`);const authKey=hash(`credential:${route.config.apiKeyEnv}`);
      const auth=availability[authKey];if(auth?.credential===credential)continue;
      const groupState=availability[group];if(groupState?.until!==null&&groupState?.until!==undefined&&groupState.until>Date.now())continue;
      const routeKey=hash(`route:${route.id}`);const routeState=availability[routeKey];if(routeState?.until&&routeState.until>Date.now())continue;
      if(!process.env[route.config.apiKeyEnv]?.trim()||!freeSetup(route)){availability[authKey]={until:null,retryAt:null,credential,reason:'authentication'};await atomicJson(availabilityPath,availability);continue;}
      this.checkBudget();attempted++;this.options.onProgress?.(attempted===1?'Analysing with an available provider.':'Trying another available provider.');
      if(route.provider==='openrouter'){
        try{await resolveFreeModel(route.config.model);}catch{availability[routeKey]={until:Date.now()+30000,retryAt:null,credential:null,reason:'unavailable'};await atomicJson(availabilityPath,availability);continue;}
      }
      const remaining=540000-this.state.activeMs-(Date.now()-(this.state.activeStartedAt??Date.now()));
      const child=await HostedModelRun.create({...route.config,timeoutMs:Math.max(50,Math.min(route.config.timeoutMs,remaining)),outputDirectory:join(this.artifactDirectory,'attempts'),retryLimit:0},{beforeDispatch:async()=>{await this.options.beforeDispatch?.();this.checkBudget();this.state.dispatches++;await this.persist();},beforeRepair:async()=>{if(this.state.repairs>=2)throw new ModelError('REPAIR_LIMIT','The episode structured-output repair allowance was exhausted.');this.state.repairs++;await this.persist();}});
      try{
        const value=await child.request(messages,schema,normalize);
        const provenance={model:route.config.model,provider:route.provider,routeId:route.id};await this.save(`checkpoint-${fingerprint}.json`,{value,route:provenance});this.lastRoute=provenance;if(!this.modelNames.includes(route.config.model))this.modelNames.push(route.config.model);return value;
      }catch(error){
        if(!(error instanceof ModelError))throw error;
        if(error.code==='AUTHENTICATION'||error.code==='MISSING_CREDENTIAL')availability[authKey]={until:null,retryAt:null,credential,reason:'authentication'};
        else if(error.code==='RATE_LIMITED'||error.code==='QUOTA_EXHAUSTED'){if(error.retryAt===null&&error.code==='RATE_LIMITED'){const failure=child.failures.at(-1);if(failure){failure.code='RATE_LIMITED_UNKNOWN';failure.message='Provider rate limited this request; quota scope and reset time are unknown.';}}availability[group]={until:error.retryAt??Date.now()+30000,retryAt:error.retryAt,credential:null,reason:error.code==='QUOTA_EXHAUSTED'?'quota_exhausted':error.retryAt===null?'rate_limited_unknown':'rate_limited'};}
        else if(['NETWORK_ERROR','PROVIDER_HTTP_ERROR','INVALID_PROVIDER_RESPONSE','MODEL_MISMATCH','INCOMPLETE_OUTPUT'].includes(error.code)){
          const status=child.failures.at(-1)?.status;
          if(status!==undefined&&status<500&&status!==404&&status!==408)throw error;
          if(this.state.retries<2){this.state.retries++;queue.push(route);}else {
            const modelSpecific=status===404||['INVALID_PROVIDER_RESPONSE','MODEL_MISMATCH','INCOMPLETE_OUTPUT'].includes(error.code);
            availability[modelSpecific?routeKey:group]={until:Date.now()+30000,retryAt:null,credential:null,reason:'unavailable'};
          }
        }else throw error;
        await atomicJson(availabilityPath,availability);
      }finally{
        for(const key of ['promptTokens','completionTokens','estimatedCostUsd','requestsWithoutUsage'] as const)this.state.usage[key]+=child.usage[key];
        this.state.failures.push(...child.failures);await this.persist();
      }
    }
    const current=this.options.routes.map(route=>{
      const quota=availability[hash(`${route.provider}:${route.projectId}`)];const model=availability[hash(`route:${route.id}`)];
      return {group:quota?.until&&quota.until>Date.now()?quota:model??quota,auth:availability[hash(`credential:${route.config.apiKeyEnv}`)],credential:credentialFor(route)};
    });
    const requiresAction=current.every(item=>item.auth?.credential===item.credential);
    const eligible=current.filter(item=>item.auth?.credential!==item.credential);
    const known=eligible.map(item=>item.group?.retryAt).filter((value):value is number=>typeof value==='number'&&value>Date.now());
    const retryAt=known.length===eligible.length&&known.length?Math.min(...known):null;
    const recheckAt=requiresAction?null:Math.min(...eligible.map(item=>Math.max(Date.now(),item.group?.until??Date.now()+30000)));
    throw new RecoveryWaitingError(requiresAction?'Configured provider credentials need operator attention.':retryAt===null?'Waiting for provider capacity. The reset time is unknown; availability will be checked again.':'Waiting for the provider retry time before checking capacity again.',retryAt,requiresAction,recheckAt);
  }
}
