import {expect,test} from "bun:test";
import {hostedStudioConfigured,isLocalResultsRequest,isStudioRequest,studioAccessResponse} from "../src/lib/studio-access";
import {handleScriptParse} from "../src/lib/upload";
import {readFile} from "node:fs/promises";
import {NextRequest} from "next/server";
import {proxy} from "../src/proxy";
import {GET as health} from "../src/app/api/health/route";

const password="synthetic-studio-password-123456789";
const env={HOSTED_STUDIO:"true",STUDIO_ORIGIN:"https://promos.example",STUDIO_PASSWORD:password};
const authorization=`Basic ${Buffer.from(`studio:${password}`).toString("base64")}`;
function request(method="GET",headers:Record<string,string>={}){return new Request("https://promos.example/api/models",{method,headers:{host:"promos.example",authorization,...headers}});}

test("hosted studio requires strong server configuration and the shared credentials",()=>{
  expect(hostedStudioConfigured(env)).toBe(true);
  for(const settings of [{...env,STUDIO_PASSWORD:""},{...env,STUDIO_PASSWORD:"short"},{...env,STUDIO_ORIGIN:"http://promos.example"},{...env,STUDIO_ORIGIN:"https://promos.example/path"}]){
    expect(hostedStudioConfigured(settings)).toBe(false);
    expect(isStudioRequest(request(),settings)).toBe(false);
    expect(studioAccessResponse(request(),settings)?.status).toBe(503);
  }
  expect(isStudioRequest(request(),env)).toBe(true);
  for(const value of ["","Basic invalid",`Basic ${Buffer.from(`other:${password}`).toString("base64")}`,`Basic ${Buffer.from("studio:wrong").toString("base64")}`]){
    const response=studioAccessResponse(request("GET",{authorization:value}),env);
    expect(response?.status).toBe(401);expect(response?.headers.get("www-authenticate")).toContain("Basic");
    expect(isStudioRequest(request("GET",{authorization:value}),env)).toBe(false);
  }
});

test("hosted requests require the configured host and same-origin mutations",()=>{
  expect(isStudioRequest(request("POST",{origin:env.STUDIO_ORIGIN,"x-forwarded-for":"203.0.113.8"}),env)).toBe(true);
  const cases:Record<string,string>[]=[{host:"evil.example"},{origin:"https://evil.example"},{"sec-fetch-site":"cross-site"}];
  for(const headers of cases)expect(isStudioRequest(request("GET",headers),env)).toBe(false);
  for(const method of ["POST","PUT","DELETE"]){
    expect(isStudioRequest(request(method),env)).toBe(false);
    expect(isStudioRequest(request(method,{origin:"https://evil.example"}),env)).toBe(false);
    expect(studioAccessResponse(request(method,{origin:"https://evil.example"}),env)?.status).toBe(403);
  }
  expect(studioAccessResponse(request(),env)).toBeNull();
});

test("local access stays local and hosted mode cannot fall back to localhost",()=>{
  const local=new Request("http://localhost:3000/api/parse");
  expect(isLocalResultsRequest(local)).toBe(true);expect(isStudioRequest(local,{})).toBe(true);
  expect(isStudioRequest(request(),{})).toBe(false);expect(isStudioRequest(local,env)).toBe(false);
  expect(studioAccessResponse(local,{})).toBeNull();
});

test("links from chat can open the password-protected studio without allowing cross-site APIs",()=>{
  const headers={host:"promos.example","sec-fetch-site":"cross-site","sec-fetch-mode":"navigate","sec-fetch-dest":"document"};
  const open=(path:string,extra:Record<string,string>={})=>new Request("https://promos.example"+path,{headers:{...headers,...extra}});
  expect(studioAccessResponse(open("/studio"),env)?.status).toBe(401);
  expect(studioAccessResponse(open("/studio",{authorization}),env)).toBeNull();
  expect(studioAccessResponse(open("/api/results",{authorization}),env)?.status).toBe(403);
  expect(studioAccessResponse(open("/studio",{authorization,"sec-fetch-dest":"iframe"}),env)?.status).toBe(403);
});

test("authenticated hosted parsing accepts a screenplay beyond the recorded public example",async()=>{
  const previous={HOSTED_STUDIO:process.env.HOSTED_STUDIO,STUDIO_ORIGIN:process.env.STUDIO_ORIGIN,STUDIO_PASSWORD:process.env.STUDIO_PASSWORD};
  Object.assign(process.env,env);
  try{
    const text=await readFile("tests/fixtures/synthetic-episode.txt","utf8");
    const make=(auth:string)=>{const form=new FormData();form.append("file",new File([text],"my-episode.txt"));return new Request("https://promos.example/api/parse",{method:"POST",headers:{host:"promos.example",origin:env.STUDIO_ORIGIN,authorization:auth},body:form});};
    expect((await handleScriptParse(make(""),30_000)).status).toBe(403);
    const response=await handleScriptParse(make(authorization),30_000);expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({title:"The Last Signal — Episode 1"});
    for(const path of ["/studio","/api/parse","/api/analyze","/api/models","/api/results","/api/reviews"]){
      expect(proxy(new NextRequest("https://promos.example"+path,{headers:{host:"promos.example"}})).status).toBe(401);
      expect(proxy(new NextRequest("https://promos.example"+path,{headers:{host:"promos.example",authorization}})).status).toBe(200);
    }
    expect(proxy(new NextRequest("https://promos.example/api/health")).status).toBe(200);
    expect(health().status).toBe(200);
    delete process.env.STUDIO_PASSWORD;
    expect(health().status).toBe(503);
    expect(proxy(new NextRequest("https://promos.example/studio")).status).toBe(503);
  }finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
