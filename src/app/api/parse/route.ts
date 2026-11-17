import {handleScriptParse} from "@/lib/upload";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export function POST(request:Request){return handleScriptParse(request,30_000);}
