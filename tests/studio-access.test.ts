import {expect,test} from "bun:test";
import {createStudioSession,hostedStudioConfigured,isLocalResultsRequest,isStudioRequest,STUDIO_SESSION_COOKIE,studioAccessResponse,verifyStudioCredentials} from "../src/lib/studio-access";
import {handleScriptParse} from "../src/lib/upload";
import {readFile} from "node:fs/promises";
import {NextRequest} from "next/server";
import {proxy} from "../src/proxy";
import {studioReturnPath} from "../src/lib/studio-access";
import {GET as health} from "../src/app/api/health/route";

const password="synthetic-studio-password-123456789";
const env={HOSTED_STUDIO:"true",STUDIO_ORIGIN:"https://promos.example",STUDIO_PASSWORD:password};
const session=`${STUDIO_SESSION_COOKIE}=${createStudioSession(env)}`;
function request(method="GET",headers:Record<string,string>={}){return new Request("https://promos.example/api/models",{method,headers:{host:"promos.example",cookie:session,...headers}});}

test("hosted studio requires strong server configuration and the shared credentials",()=>{
  expect(hostedStudioConfigured(env)).toBe(true);
  for(const settings of [{...env,STUDIO_PASSWORD:""},{...env,STUDIO_PASSWORD:"short"},{...env,STUDIO_PASSWORD:"has space"},{...env,STUDIO_ORIGIN:"http://promos.example"},{...env,STUDIO_ORIGIN:"https://promos.example/path"}]){
    expect(hostedStudioConfigured(settings)).toBe(false);
    expect(isStudioRequest(request(),settings)).toBe(false);
    expect(studioAccessResponse(request(),settings)?.status).toBe(503);
  }
  expect(isStudioRequest(request(),env)).toBe(true);
  const expired=createStudioSession(env,Date.now()-8*24*3600_000);
  const forged=createStudioSession({...env,STUDIO_PASSWORD:"another-password-123456789"});
  for(const value of ["",`${STUDIO_SESSION_COOKIE}=`,`${STUDIO_SESSION_COOKIE}=invalid`,`${STUDIO_SESSION_COOKIE}=${expired}`,`${STUDIO_SESSION_COOKIE}=${forged}`]){
    const response=studioAccessResponse(request("GET",{cookie:value}),env);
    expect(response?.status).toBe(401);expect(response?.headers.get("www-authenticate")).toBeNull();
    expect(isStudioRequest(request("GET",{cookie:value}),env)).toBe(false);
  }
  expect(createStudioSession(env)).not.toContain(password);
});

test("sign-in accepts only the configured username and password",()=>{
  expect(verifyStudioCredentials("studio",password,env)).toBe(true);
  for(const [user,pass] of [["studio","wrong"],["other",password],["",""],["studio",""]] as const)expect(verifyStudioCredentials(user,pass,env)).toBe(false);
  expect(verifyStudioCredentials("studio","",{...env,STUDIO_PASSWORD:""})).toBe(false);
  expect(hostedStudioConfigured({...env,STUDIO_PASSWORD:"promos.studio"})).toBe(true);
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

test("links from chat open the sign-in page without allowing cross-site APIs",()=>{
  const headers={host:"promos.example","sec-fetch-site":"cross-site","sec-fetch-mode":"navigate","sec-fetch-dest":"document"};
  const open=(path:string,extra:Record<string,string>={})=>new Request("https://promos.example"+path,{headers:{...headers,...extra}});
  const signIn=studioAccessResponse(open("/studio"),env);
  expect(signIn?.status).toBe(307);expect(signIn?.headers.get("location")).toBe("https://promos.example/login?next=%2Fstudio");
  expect(studioAccessResponse(open("/studio?run=saved"),env)?.headers.get("location")).toBe("https://promos.example/login?next=%2Fstudio%3Frun%3Dsaved");
  expect(studioAccessResponse(open("/studio",{cookie:session}),env)).toBeNull();
  expect(studioAccessResponse(open("/api/results",{cookie:session}),env)?.status).toBe(403);
  expect(studioAccessResponse(open("/studio",{cookie:session,"sec-fetch-dest":"iframe"}),env)?.status).toBe(403);
});

test("authenticated hosted parsing accepts a screenplay beyond the recorded public example",async()=>{
  const previous={HOSTED_STUDIO:process.env.HOSTED_STUDIO,STUDIO_ORIGIN:process.env.STUDIO_ORIGIN,STUDIO_PASSWORD:process.env.STUDIO_PASSWORD};
  Object.assign(process.env,env);
  try{
    const text=await readFile("tests/fixtures/synthetic-episode.txt","utf8");
    const make=(cookie:string)=>{const form=new FormData();form.append("file",new File([text],"my-episode.txt"));return new Request("https://promos.example/api/parse",{method:"POST",headers:{host:"promos.example",origin:env.STUDIO_ORIGIN,cookie},body:form});};
    expect((await handleScriptParse(make(""),30_000)).status).toBe(403);
    const response=await handleScriptParse(make(session),30_000);expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({title:"The Last Signal — Episode 1"});
    const prefetch=proxy(new NextRequest("https://promos.example/studio",{headers:{host:"promos.example",rsc:"1","next-router-prefetch":"1"}}));
    expect(prefetch.status).toBe(307);expect(prefetch.headers.get("location")).toBe("https://promos.example/login?next=%2Fstudio");expect(prefetch.headers.get("www-authenticate")).toBeNull();
    expect(proxy(new NextRequest("https://promos.example/studio",{headers:{host:"promos.example",cookie:session}})).status).toBe(200);
    for(const path of ["/api/parse","/api/analyze","/api/models","/api/results","/api/reviews"]){
      expect(proxy(new NextRequest("https://promos.example"+path,{headers:{host:"promos.example"}})).status).toBe(401);
      expect(proxy(new NextRequest("https://promos.example"+path,{headers:{host:"promos.example",cookie:session}})).status).toBe(200);
    }
    expect(proxy(new NextRequest("https://promos.example/api/health")).status).toBe(200);
    expect(health().status).toBe(200);
    delete process.env.STUDIO_PASSWORD;
    expect(health().status).toBe(503);
    expect(proxy(new NextRequest("https://promos.example/studio")).status).toBe(503);
  }finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test("sign-in returns only to studio pages",()=>{
  for(const path of ["/studio","/studio?run=saved","/studio/x"])expect(studioReturnPath(path)).toBe(path);
  for(const path of ["","https://evil.example","//evil.example","/studioevil","/login","/\\evil.example","/studio\\..\\x"])expect(studioReturnPath(path)).toBe("/studio");
});
