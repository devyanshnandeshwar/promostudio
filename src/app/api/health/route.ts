import {hostedStudioConfigured} from "@/lib/studio-access";

export const dynamic="force-dynamic";
export function GET(){
  const ready=process.env.HOSTED_STUDIO!=="true"||hostedStudioConfigured();
  return Response.json({status:ready?"ok":"unavailable"},{status:ready?200:503,headers:{"Cache-Control":"no-store"}});
}
