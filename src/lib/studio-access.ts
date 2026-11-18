import {createHash,timingSafeEqual} from "node:crypto";

type Environment=Record<string,string|undefined>;
function localHost(value:string):boolean{
  if(["::1","::ffff:127.0.0.1"].includes(value))return true;
  try{const url=new URL(`http://${value}`);return ["localhost","127.0.0.1","[::1]"].includes(url.hostname)&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash;}catch{return false;}
}
export function isLocalResultsRequest(request:Request):boolean{
  const url=new URL(request.url);const host=request.headers.get("host")??url.host;
  if(!localHost(url.host)||!localHost(host)||request.headers.get("sec-fetch-site")==="cross-site")return false;
  for(const header of ["x-forwarded-for","x-forwarded-host"]){const value=request.headers.get(header);if(value&&!value.split(",").every(part=>localHost(part.trim())))return false;}
  if(request.headers.has("forwarded"))return false;
  const origin=request.headers.get("origin");
  if(origin){try{const parsed=new URL(origin);if(parsed.host!==host||!["http:","https:"].includes(parsed.protocol))return false;}catch{return false;}}
  return true;
}
export function hostedStudioConfigured(env:Environment=process.env):boolean{
  try{const origin=new URL(env.STUDIO_ORIGIN??"");return origin.protocol==="https:"&&origin.origin===env.STUDIO_ORIGIN&&!origin.username&&!origin.password&&/^[\x21-\x7e]{24,256}$/.test(env.STUDIO_PASSWORD??"");}catch{return false;}
}
export function studioAccessResponse(request:Request,env:Environment=process.env):Response|null{
  if(env.HOSTED_STUDIO!=="true")return null;
  const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"};
  if(!hostedStudioConfigured(env))return new Response("The hosted studio is not configured.",{status:503,headers});
  const origin=new URL(env.STUDIO_ORIGIN??"");const requestOrigin=request.headers.get("origin");
  const safe=["GET","HEAD"].includes(request.method);const path=new URL(request.url).pathname;
  const navigation=safe&&(path==="/studio"||path.startsWith("/studio/"))&&request.headers.get("sec-fetch-mode")==="navigate"&&request.headers.get("sec-fetch-dest")==="document";
  if((request.headers.get("host")??new URL(request.url).host)!==origin.host||request.headers.get("sec-fetch-site")==="cross-site"&&!navigation||requestOrigin!==null&&requestOrigin!==origin.origin||!safe&&requestOrigin!==origin.origin)return new Response("Open the studio from its configured address.",{status:403,headers});
  const expected=`Basic ${Buffer.from(`studio:${env.STUDIO_PASSWORD}`).toString("base64")}`;
  const actual=request.headers.get("authorization")??"";
  const digest=(value:string)=>createHash("sha256").update(value).digest();
  if(actual.length>1024||!timingSafeEqual(digest(actual),digest(expected)))return new Response("Sign in to the studio.",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="Promo Studio", charset="UTF-8"'}});
  return null;
}
export function isStudioRequest(request:Request,env:Environment=process.env):boolean{
  return env.HOSTED_STUDIO==="true"?studioAccessResponse(request,env)===null:isLocalResultsRequest(request);
}
