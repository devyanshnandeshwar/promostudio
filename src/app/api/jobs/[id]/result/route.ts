import {analysisJobResult} from "@/lib/analysis-jobs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return analysisJobResult(request,(await params).id);}
