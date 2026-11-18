import {after} from "next/server";
import {readAnalysisJob,resumeAnalysisJob,stopAnalysisJob} from "@/lib/analysis-jobs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=600;
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return readAnalysisJob(request,(await params).id);}
export async function POST(request:Request,{params}:Context){return resumeAnalysisJob(request,(await params).id,{schedule:work=>after(work)});}
export async function DELETE(request:Request,{params}:Context){return stopAnalysisJob(request,(await params).id);}
