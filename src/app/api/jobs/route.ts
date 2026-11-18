import {createAnalysisJob} from "@/lib/analysis-jobs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(request:Request){return createAnalysisJob(request);}
