import {createHash,createHmac,timingSafeEqual} from "node:crypto";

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
export const STUDIO_SESSION_COOKIE="studio_session";
export const STUDIO_SESSION_SECONDS=7*24*3600;
const digest=(value:string)=>createHash("sha256").update(value).digest();
const sameText=(a:string,b:string)=>timingSafeEqual(digest(a),digest(b));
// The cookie holds an expiry and its HMAC, never the password; rotating STUDIO_PASSWORD revokes every session.
const sign=(expires:string,env:Environment)=>createHmac("sha256",env.STUDIO_PASSWORD??"").update(`promo-studio-session:${expires}`).digest("base64url");
export function createStudioSession(env:Environment=process.env,now=Date.now()):string{
  const expires=String(Math.floor(now/1000)+STUDIO_SESSION_SECONDS);return `${expires}.${sign(expires,env)}`;
}
export function validStudioSession(value:string,env:Environment=process.env):boolean{
  const [expires="",signature="",extra]=value.split(".");
  return extra===undefined&&/^\d{1,12}$/.test(expires)&&Number(expires)>Date.now()/1000&&sameText(signature,sign(expires,env));
}
function cookieValue(request:Request,name:string):string{
  for(const part of (request.headers.get("cookie")??"").slice(0,4096).split(";")){const [key,...value]=part.trim().split("=");if(key===name)return value.join("=");}
  return "";
}
export function verifyStudioCredentials(username:string,password:string,env:Environment=process.env):boolean{
  if(!hostedStudioConfigured(env))return false;
  return sameText(username,"studio")&&sameText(password,env.STUDIO_PASSWORD??"");
}
// Only same-site studio paths, so the sign-in form can't be used as an open redirect.
export function studioReturnPath(value:string):string{
  return /^\/studio(?:[/?][^\\]*)?$/.test(value)&&!value.startsWith("/studio//")?value:"/studio";
}
export function hostedStudioConfigured(env:Environment=process.env):boolean{
  try{const origin=new URL(env.STUDIO_ORIGIN??"");return origin.protocol==="https:"&&origin.origin===env.STUDIO_ORIGIN&&!origin.username&&!origin.password&&/^[\x21-\x7e]{8,256}$/.test(env.STUDIO_PASSWORD??"");}catch{return false;}
}
export function studioAccessResponse(request:Request,env:Environment=process.env):Response|null{
  if(env.HOSTED_STUDIO!=="true")return null;
  const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"};
  if(!hostedStudioConfigured(env))return new Response("The hosted studio is not configured.",{status:503,headers});
  const origin=new URL(env.STUDIO_ORIGIN??"");const requestOrigin=request.headers.get("origin");
  const safe=["GET","HEAD"].includes(request.method);const path=new URL(request.url).pathname;
  const studioPage=safe&&(path==="/studio"||path.startsWith("/studio/"));
  const navigation=studioPage&&request.headers.get("sec-fetch-mode")==="navigate"&&request.headers.get("sec-fetch-dest")==="document";
  if((request.headers.get("host")??new URL(request.url).host)!==origin.host||request.headers.get("sec-fetch-site")==="cross-site"&&!navigation||requestOrigin!==null&&requestOrigin!==origin.origin||!safe&&requestOrigin!==origin.origin)return new Response("Open the studio from its configured address.",{status:403,headers});
  if(!validStudioSession(cookieValue(request,STUDIO_SESSION_COOKIE),env)){
    // Includes Link prefetches and client navigations, so they land on /login instead of a bare 401.
    if(studioPage){const login=new URL("/login",origin);login.searchParams.set("next",path+new URL(request.url).search);return Response.redirect(login,307);}
    return new Response("Sign in to the studio.",{status:401,headers});
  }
  return null;
}
export function isStudioRequest(request:Request,env:Environment=process.env):boolean{
  return env.HOSTED_STUDIO==="true"?studioAccessResponse(request,env)===null:isLocalResultsRequest(request);
}
