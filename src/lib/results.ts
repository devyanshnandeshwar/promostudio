import {readFile,realpath} from "node:fs/promises";
import {basename,join} from "node:path";
import {auditRun} from "./audit-run";
import {EpisodeSchema} from "./contracts";
import {ResultsSchema,type Results,type CandidateView} from "./results-contract";
import {episodeStatus,readAttemptResult,ShowReportSchema,ShowRunSchema} from "./show-run";

function localHost(value:string):boolean{
  if(["::1","::ffff:127.0.0.1"].includes(value))return true;
  try{const url=new URL(`http://${value}`);return ["localhost","127.0.0.1","[::1]"].includes(url.hostname)&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash;}catch{return false;}
}

export function isLocalResultsRequest(request:Request):boolean{
  const url=new URL(request.url);const host=request.headers.get("host")??url.host;
  if(!localHost(url.host)||!localHost(host)||request.headers.get("sec-fetch-site")==="cross-site")return false;
  for(const header of ["x-forwarded-for","x-forwarded-host"]){const value=request.headers.get(header);if(value&&!value.split(",").every(part=>localHost(part.trim())))return false;}
  if(request.headers.has("forwarded"))return false;
  const origin=request.headers.get("origin");
  if(origin){try{const parsed=new URL(origin);if(parsed.host!==host||!["http:","https:"].includes(parsed.protocol))return false;}catch{return false;}}
  return true;
}

export async function loadResults(directory:string):Promise<Results>{
  const root=await realpath(directory);const manifest=await readFile(join(root,"run.json"),"utf8");const run=ShowRunSchema.parse(JSON.parse(manifest));
  const statuses=run.episodes.map(episodeStatus);
  const coverage={total:statuses.length,succeeded:statuses.filter(status=>status==="succeeded").length,failed:statuses.filter(status=>status==="failed").length,pending:statuses.filter(status=>!["succeeded","failed"].includes(status)).length};
  const failures=run.episodes.flatMap(entry=>{const attempt=entry.attempts.at(-1);return episodeStatus(entry)==="failed"&&attempt?.error?[{episode:entry.fileName.replace(/\.txt$/i,""),code:attempt.error.code}]:[];});
  const common={version:"results-v1",runId:run.id,generatedAt:run.updatedAt,showTitle:basename(run.inputDirectory),coverage,model:run.configuration.model,promptVersion:run.promptVersion,failures};
  if(!run.reportPath)return ResultsSchema.parse({...common,reportId:null,rankingStatus:"incomplete",candidates:[]});
  if(!(await auditRun(root)).ok)throw new Error("Saved result audit failed.");
  const report=ShowReportSchema.parse(JSON.parse(await readFile(join(root,run.reportPath),"utf8")));
  const reviews=new Map<string,typeof report.reviews[number]>();
  for(const review of report.reviews){const previous=reviews.get(review.candidateId);if(!previous||Date.parse(review.timestamp)>Date.parse(previous.timestamp)||(Date.parse(review.timestamp)===Date.parse(previous.timestamp)&&review.decision==="rejected"))reviews.set(review.candidateId,review);}
  const candidates:CandidateView[]=[];
  for(const [index,entry] of run.episodes.entries()){
    const relevant=report.allCandidates.filter(candidate=>candidate.episodeId===entry.episodeId);if(!relevant.length)continue;
    const attempt=entry.attempts.at(-1);if(!attempt)throw new Error("Saved candidate source missing.");
    const analysis=await readAttemptResult(root,index,attempt);const episode=EpisodeSchema.parse(JSON.parse(await readFile(join(analysis.artifactDirectory,"episode.json"),"utf8")));
    for(const candidate of relevant){const rank=report.top10.findIndex(item=>item.id===candidate.id);candidates.push({...candidate,analysisComplete:analysis.status==="succeeded",episodeTitle:episode.title,episodeDurationMs:episode.durationMs,clipEvents:episode.events.filter(event=>candidate.sourceEventIds.includes(event.id)),review:reviews.get(candidate.id)??null,shortlistRank:rank<0?null:rank+1});}
  }
  if(await readFile(join(root,"run.json"),"utf8")!==manifest)throw new Error("Saved run changed during audit; refresh the results.");
  return ResultsSchema.parse({...common,reportId:basename(run.reportPath,".json"),generatedAt:report.createdAt,rankingStatus:report.rankingStatus,candidates});
}
