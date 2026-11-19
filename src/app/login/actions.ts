"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {createStudioSession,studioReturnPath,STUDIO_SESSION_COOKIE,STUDIO_SESSION_SECONDS,verifyStudioCredentials} from "@/lib/studio-access";

export type SignInState={error:string;username:string};
export async function signIn(_previous:SignInState,form:FormData):Promise<SignInState>{
  if(process.env.HOSTED_STUDIO!=="true")redirect("/studio");
  const field=(name:string)=>{const value=form.get(name);return typeof value==="string"?value.slice(0,256):"";};
  const username=field("username");
  if(!verifyStudioCredentials(username,field("password"))){
    await new Promise(resolve=>setTimeout(resolve,600)); // slows password guessing
    return {error:"That username and password don't match. Check both and try again.",username};
  }
  (await cookies()).set(STUDIO_SESSION_COOKIE,createStudioSession(),{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:STUDIO_SESSION_SECONDS});
  redirect(studioReturnPath(field("next")));
}
