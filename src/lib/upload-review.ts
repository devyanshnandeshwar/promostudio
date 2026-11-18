import {readFile,readdir,realpath} from "node:fs/promises";
import {join,resolve} from "node:path";
import {z} from "zod";
import {CandidateReviewSchema,EpisodeAnalysisSchema,EpisodeSchema,type CandidateReview} from "./contracts";
import {atomicJson,lockRun} from "./show-run";
import {verifyCandidate} from "./audit-run";

export async function recordUploadReview(root:string,runId:string,input:CandidateReview){
  z.uuid().parse(runId);const review=CandidateReviewSchema.parse(input);
  const directories=await readdir(root,{withFileTypes:true});
  for(const entry of directories){
    if(!entry.isDirectory()||!z.uuid().safeParse(entry.name).success)continue;
    const directory=resolve(root,entry.name,runId);
    const actual=await realpath(directory).catch(()=>null);if(actual!==directory)continue;
    const release=await lockRun(directory);
    try{
      const analysis=EpisodeAnalysisSchema.parse(JSON.parse(await readFile(join(directory,"result.json"),"utf8")));
      if(analysis.runId!==runId)throw new Error("Analysis identity mismatch");
      const candidate=analysis.candidates.find(candidate=>candidate.id===review.candidateId);
      if(!candidate)throw new Error("Only source-checked candidates can be reviewed");
      const episode=EpisodeSchema.parse(JSON.parse(await readFile(join(directory,"episode.json"),"utf8")));
      if(episode.id!==analysis.episodeId)throw new Error("Source identity mismatch");
      verifyCandidate(episode,candidate);
      const path=join(directory,"human-reviews.json");
      const previous=await readFile(path,"utf8").catch((error:unknown)=>{if(error instanceof Error&&"code" in error&&error.code==="ENOENT")return "[]";throw error;});
      const reviews=z.array(CandidateReviewSchema).parse(JSON.parse(previous));
      await atomicJson(path,[...reviews,review]);return review;
    }finally{await release();}
  }
  throw new Error("The uploaded analysis is no longer available");
}
