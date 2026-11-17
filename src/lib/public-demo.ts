import recorded from "../../public/demo/results.json";
import {ResultsSchema} from "./results-contract";

export const publicDemoResults=()=>ResultsSchema.parse(recorded);

export function isPublicDemoRequest(request:Request,origin:string):boolean{
  try{
    const url=new URL(origin);
    const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    return url.origin===origin&&!url.username&&!url.password&&(url.protocol==="https:"||url.protocol==="http:"&&local)&&
      request.headers.get("origin")===origin&&(request.headers.get("host")??new URL(request.url).host)===url.host&&request.headers.get("sec-fetch-site")!=="cross-site";
  }catch{return false;}
}
