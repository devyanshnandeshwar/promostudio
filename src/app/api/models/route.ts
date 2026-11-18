import {isStudioRequest} from "@/lib/studio-access";
import {readModelCatalog} from "@/lib/model-catalog";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","Cross-Origin-Resource-Policy":"same-origin"};
export async function GET(request:Request){
  if(process.env.PUBLIC_DEMO==="true"||!isStudioRequest(request))return Response.json({error:"local_only"},{status:403,headers});
  return Response.json(await readModelCatalog(),{headers});
}
