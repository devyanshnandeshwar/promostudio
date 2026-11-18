import {expect,test} from "bun:test";
import {readModelCatalog,resolveFreeModel} from "../src/lib/model-catalog";
import {GET as getModels} from "../src/app/api/models/route";
import {POST as analyze} from "../src/app/api/analyze/route";

const entry=(id:string,extra:Record<string,unknown>={})=>({id,name:id,context_length:131072,architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0"},supported_parameters:["structured_outputs","response_format"],top_provider:{max_completion_tokens:8192},...extra});
const credentials={OPENROUTER_API_KEY:"synthetic-catalog-key",ANALYSIS_BUDGET_USD:"0"};
const fetcher=(data:unknown)=>async()=>Response.json({data});

test("catalog offers only free structured text models with adequate context and output",async()=>{
  const catalog=await readModelCatalog(fetcher([
    entry("test/good:free"),entry("test/paid",{pricing:{prompt:"0.1",completion:"0.2"}}),
    entry("test/changed:free",{pricing:{prompt:"0",completion:"0.1"}}),entry("test/fee:free",{pricing:{prompt:"0",completion:"0",request:"0.01"}}),
    entry("test/json:free",{supported_parameters:["response_format"]}),entry("test/tiny:free",{context_length:4096}),
    entry("test/short:free",{top_provider:{max_completion_tokens:1000}}),entry("test/image:free",{architecture:{input_modalities:["text"],output_modalities:["image"]}}),
    entry("test/mandatory:free",{reasoning:{mandatory:true}}),
  ]),credentials);
  expect(catalog.models.map(model=>model.id)).toEqual(["gemini-3.6-flash","openai/gpt-oss-120b","test/good:free"]);
  expect(catalog.models[2]?.configured).toBe(true);
  expect(JSON.stringify(catalog)).not.toContain(credentials.OPENROUTER_API_KEY);
});

test("optional reasoning models request reasoning disabled without requiring that parameter from non-reasoning models",async()=>{
  const catalog=await readModelCatalog(fetcher([entry("test/thinking:free",{reasoning:{mandatory:false},supported_parameters:["structured_outputs","response_format","reasoning"]}),entry("test/plain:free")]),credentials);
  expect(catalog.models.find(model=>model.id==="test/thinking:free")).toMatchObject({disableReasoning:true});
  expect(catalog.models.find(model=>model.id==="test/plain:free")).toMatchObject({disableReasoning:false});
});

test("selection rejects forged, paid and missing-key models before any inference",async()=>{
  await expect(resolveFreeModel("test/paid",fetcher([entry("test/good:free")]),credentials)).rejects.toThrow("free model");
  await expect(resolveFreeModel("test/removed:free",fetcher([]),credentials)).rejects.toThrow("available");
  await expect(resolveFreeModel("test/good:free",fetcher([entry("test/good:free")]),{})).rejects.toThrow("OPENROUTER_API_KEY");
  await expect(resolveFreeModel("test/good:free",fetcher([entry("test/good:free")]),{...credentials,ANALYSIS_BUDGET_USD:"1"})).rejects.toThrow("zero");
});

test("catalog failures keep Gemini available and cannot authorize an OpenRouter model",async()=>{
  const failing=async()=>new Response("offline",{status:503});
  const catalog=await readModelCatalog(failing,credentials);
  expect(catalog.models.map(model=>model.id)).toEqual(["gemini-3.6-flash","openai/gpt-oss-120b"]);
  expect(catalog.warning).toContain("OpenRouter");
  await expect(resolveFreeModel("test/good:free",failing,credentials)).rejects.toThrow("available");
});

test("Groq is enabled only with its key, confirmed free plan and zero paid allowance",async()=>{
  const env={GROQ_API_KEY:"synthetic-groq-key",GROQ_FREE_PLAN_CONFIRMED:"true",ANALYSIS_BUDGET_USD:"0"};
  expect((await readModelCatalog(fetcher([]),env)).models.find(model=>model.provider==="groq")?.configured).toBe(true);
  for(const setting of [{...env,GROQ_API_KEY:""},{...env,GROQ_FREE_PLAN_CONFIRMED:"false"},{...env,ANALYSIS_BUDGET_USD:"1"}])expect((await readModelCatalog(fetcher([]),setting)).models.find(model=>model.provider==="groq")?.configured).toBe(false);
});

test("HTTP routes deny remote model access and forged paid IDs",async()=>{
  expect((await getModels(new Request("https://evil.example/api/models"))).status).toBe(403);
  expect((await analyze(new Request("https://evil.example/api/analyze?model=test%2Ffree%3Afree",{method:"POST"}))).status).toBe(403);
  const response=await analyze(new Request("http://127.0.0.1:3000/api/analyze?model=test%2Fpaid",{method:"POST"}));
  expect(response.status).toBe(503);expect(await response.json()).toMatchObject({error:{code:"MODEL_UNAVAILABLE"}});
});

test('a complete secondary Gemini project is available without the primary slot',async()=>{
 const catalog=await readModelCatalog(fetcher([]),{ANALYSIS_BUDGET_USD:'0',GEMINI_API_KEY_2:'synthetic-secondary',GEMINI_PROJECT_ID_2:'secondary-project',GEMINI_FREE_PLAN_CONFIRMED_2:'true'});
 expect(catalog.models.find(model=>model.provider==='google')?.configured).toBe(true);
});
