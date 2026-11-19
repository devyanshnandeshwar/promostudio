import recorded from "../../public/demo/results.json";
import landing from "../../public/demo/landing-results.json";
import tenEpisodes from "../../public/demo/broken-soldier-results.json";
import {ResultsSchema} from "./results-contract";

export const publicDemoResults=()=>ResultsSchema.parse(recorded);
// The landing editor shows one recorded run of the public Soldier example (episode 1).
export const landingDemoResults=()=>ResultsSchema.parse(landing);
// The published ten-episode Soldier run; the hosted studio shows it when no private run is deployed.
export const savedShowDemoResults=()=>ResultsSchema.parse(tenEpisodes);
export const LANDING_SHOW_TITLE="I Married a Broken Soldier. He Was a Duke";

export function isPublicDemoRequest(request:Request,origin:string):boolean{
  try{
    const url=new URL(origin);
    const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    return url.origin===origin&&!url.username&&!url.password&&(url.protocol==="https:"||url.protocol==="http:"&&local)&&
      request.headers.get("origin")===origin&&(request.headers.get("host")??new URL(request.url).host)===url.host&&request.headers.get("sec-fetch-site")!=="cross-site";
  }catch{return false;}
}
