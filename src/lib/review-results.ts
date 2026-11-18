import {CandidateReviewSchema,type CandidateReview} from "./contracts";
import type {CandidateView,Results} from "./results-contract";
import {rankCandidates} from "./rank";

export type ReviewAction=Pick<CandidateReview,"decision"|"reviewer"|"note">;
export function reviewLabel(candidate:CandidateView){
  if(candidate.checkFailures)return "Did not pass checks";
  if(candidate.review)return candidate.review.decision==="approved"?"Human approved":"Human rejected";
  return candidate.contentFlags.sexualOrSuggestive?"Content review required":"Not human reviewed";
}
export function applyReviews(results:Results,reviews:CandidateReview[]):Results{
  const decisions=new Map<string,CandidateReview>();
  for(const input of [...results.candidates.flatMap(candidate=>candidate.review?[candidate.review]:[]),...reviews]){
    const review=CandidateReviewSchema.parse(input);const previous=decisions.get(review.candidateId);
    if(!previous||Date.parse(review.timestamp)>Date.parse(previous.timestamp)||(Date.parse(review.timestamp)===Date.parse(previous.timestamp)&&review.decision==="rejected"))decisions.set(review.candidateId,review);
  }
  const base=results.candidates.filter(candidate=>!candidate.checkFailures&&candidate.analysisComplete!==false).map(({episodeTitle:_title,clipEvents:_events,review:_review,shortlistRank:_rank,checkFailures:_checks,episodeDurationMs:_duration,analysisModel:_model,analysisRunId:_run,analysisComplete:_complete,...candidate})=>candidate);
  const ranks=new Map(rankCandidates(base,[...decisions.values()],10).map((candidate,index)=>[candidate.id,index+1]));
  return {...results,candidates:results.candidates.map(candidate=>({...candidate,review:decisions.get(candidate.id)??null,shortlistRank:ranks.get(candidate.id)??null}))};
}
export function bestClipFor(candidates:CandidateView[],episodeId:string):CandidateView|null{
  const own=candidates.filter(candidate=>candidate.episodeId===episodeId);
  return own.sort((a,b)=>(a.shortlistRank??Infinity)-(b.shortlistRank??Infinity)||b.scoreTotal-a.scoreTotal||a.segment.startMs-b.segment.startMs)[0]??null;
}
