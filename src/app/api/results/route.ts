import {loadResults} from "@/lib/results";
import {isStudioRequest} from "@/lib/studio-access";
import {publicDemoResults,savedShowDemoResults} from "@/lib/public-demo";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Cross-Origin-Resource-Policy":"same-origin","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
export async function GET(request:Request){
  if(process.env.PUBLIC_DEMO==="true")return Response.json(publicDemoResults(),{headers});
  if(!isStudioRequest(request))return Response.json({error:"local_only",message:"Open the studio from its configured address."},{status:403,headers});
  const directory=process.env.RESULTS_RUN_DIRECTORY;
  if(!directory&&process.env.HOSTED_STUDIO==="true")return Response.json(savedShowDemoResults(),{headers});
  if(!directory)return Response.json({error:"missing_results",message:"No saved run is configured."},{status:404,headers});
  try{return Response.json(await loadResults(directory),{headers});}
  catch{return Response.json({error:"invalid_results",message:"Saved results could not be verified. Audit the run, then try again."},{status:503,headers});}
}
