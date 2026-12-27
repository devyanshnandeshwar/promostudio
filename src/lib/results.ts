import {readFile,realpath} from "node:fs/promises";
import {basename,join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {z} from "zod";
import {auditRun,verifyCandidate} from "./audit-run";
import {combineResults} from "./batch-upload";
import {CandidateReviewSchema,EpisodeSchema,PromoCandidateSchema,type CandidateReview} from "./contracts";
import {applyReviews} from "./review-results";
import {ResultsSchema,type Results,type CandidateView} from "./results-contract";
import {atomicJson,episodeStatus,lockRun,readAttemptResult,ShowReportSchema,ShowRunSchema} from "./show-run";
import {UploadOutcomeSchema} from "./upload-contract";

const BundleSchema=z.object({
  version:z.literal("saved-uploads-v1"),
  runId:z.uuid(),
  showTitle:z.string().min(1),
  createdAt:z.iso.datetime(),
  episodes:z.array(z.object({
    jobId:z.uuid(),
    episodeId:z.string(),
    sourceHash:z.string().regex(/^[a-f0-9]{64}$/),
  })).min(1),
});
const BundleJobSchema=z.object({job:z.object({id:z.uuid(),state:z.literal("succeeded")})});
const BundleReviewsSchema=z.array(CandidateReviewSchema);

async function readJson(path:string):Promise<unknown>{
  return JSON.parse(await readFile(path,"utf8"));
}

async function bundleManifest(root:string){
  try{
    return BundleSchema.parse(await readJson(join(root,"bundle.json")));
  }catch(error){
    if(error instanceof Error&&"code" in error&&error.code==="ENOENT")return null;
    throw error;
  }
}

async function loadBundle(root:string,manifest:z.infer<typeof BundleSchema>):Promise<Results>{
  const results:Results[]=[];
  for(const [index,entry] of manifest.episodes.entries()){
    const directory=join(root,"episodes",String(index+1).padStart(3,"0"));
    const {job}=BundleJobSchema.parse(await readJson(join(directory,"job.json")));
    const episode=EpisodeSchema.parse(await readJson(join(directory,"episode.json")));
    const outcome=UploadOutcomeSchema.parse(await readJson(join(directory,"outcome.json")));
    if(job.id!==entry.jobId||episode.id!==entry.episodeId||episode.sourceHash!==entry.sourceHash||
      outcome.status!=="succeeded"||outcome.results.coverage.succeeded!==1||outcome.archive.episodeId!==episode.id||
      outcome.archive.sourceHash!==episode.sourceHash||outcome.archive.runId!==outcome.results.runId){
      throw new Error("Saved episode identity or status mismatch.");
    }

    for(const candidate of outcome.results.candidates){
      const events=episode.events.filter(event=>candidate.sourceEventIds.includes(event.id));
      if(candidate.episodeId!==episode.id||candidate.episodeTitle!==episode.title||
        !isDeepStrictEqual(candidate.clipEvents,events)){
        throw new Error("Saved clip source mismatch.");
      }
      if(!candidate.checkFailures){
        const {
          episodeTitle:_title,clipEvents:_events,review:_review,shortlistRank:_rank,
          episodeDurationMs:_duration,analysisModel:_model,analysisRunId:_run,analysisComplete:_complete,
          ...promo
        }=candidate;
        verifyCandidate(episode,PromoCandidateSchema.parse(promo));
      }
    }
    results.push(outcome.results);
  }

  const reviews=BundleReviewsSchema.parse(await readJson(join(root,"reviews.json")));
  const combined=combineResults({
    showTitle:manifest.showTitle,runId:manifest.runId,total:manifest.episodes.length,results,failures:[],
  });
  return ResultsSchema.parse({...applyReviews(combined,reviews),generatedAt:manifest.createdAt});
}

export async function recordBundleReview(directory:string,runId:string,review:CandidateReview):Promise<boolean>{
  const root=await realpath(directory);
  if(!await bundleManifest(root))return false;

  const release=await lockRun(root);
  try{
    const manifest=await bundleManifest(root);
    if(manifest?.runId!==runId)throw new Error("Saved show identity mismatch.");
    const results=await loadBundle(root,manifest);
    if(!results.candidates.some(candidate=>candidate.id===review.candidateId&&!candidate.checkFailures)){
      throw new Error("Unknown or unverified candidate.");
    }
    const path=join(root,"reviews.json");
    const reviews=BundleReviewsSchema.parse(await readJson(path));
    await atomicJson(path,[...reviews,CandidateReviewSchema.parse(review)]);
    return true;
  }finally{
    await release();
  }
}

export async function loadResults(directory:string):Promise<Results>{
  const root=await realpath(directory);
  const bundle=await bundleManifest(root);
  if(bundle)return loadBundle(root,bundle);

  const manifest=await readFile(join(root,"run.json"),"utf8");
  const run=ShowRunSchema.parse(JSON.parse(manifest));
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
