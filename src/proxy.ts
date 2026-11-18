import {NextResponse,type NextRequest} from "next/server";
import {studioAccessResponse} from "@/lib/studio-access";

export function proxy(request:NextRequest){
  if(request.nextUrl.pathname==="/api/health")return NextResponse.next();
  const denied=studioAccessResponse(request);if(denied)return denied;
  const response=NextResponse.next();response.headers.set("Cache-Control","private, no-store");return response;
}
export const config={matcher:["/studio/:path*","/api/:path*"]};
