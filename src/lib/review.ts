import {randomUUID} from "node:crypto";
import {mkdir, readFile, realpath, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {CandidateReviewSchema, type CandidateReview, type PromoCandidate, type RejectedSuggestion, type Episode} from "./contracts";
import {auditRun, verifyCandidate} from "./audit-run";
import {atomicJson, buildReport, episodeStatus, lockRun, readAttemptResult, readShowRun, readSource, ShowReportSchema, ShowRunSchema, type ShowReport} from "./show-run";

export async function prepareReviewPacket(directory:string):Promise<{path:string;candidates:number;rejected:number}> {
  const root=await realpath(directory);const release=await lockRun(root);
  try {
    const run=await readShowRun(root);
    if(run.status==="running") throw new Error("Wait for the running batch to release its checkpoint before preparing review.");
    const sourceByEpisode=new Map<string,Episode>();const candidates:PromoCandidate[]=[];const rejected:{fileName:string;episode:Episode;proposal:RejectedSuggestion}[]=[];
    for(const [index,entry] of run.episodes.entries()) {
      const attempt=entry.attempts.at(-1);if(!attempt||!["succeeded","failed"].includes(episodeStatus(entry))||!attempt.analysisRunId) continue;
      const result=await readAttemptResult(root,index,attempt);const source=await readSource(join(run.inputDirectory,entry.fileName));
      if(source.kind!=="parsed"||source.sourceHash!==entry.sourceHash) throw new Error("Source changed; regenerate the review packet after a matching analysis.");
      sourceByEpisode.set(source.episode.id,source.episode);
      for(const candidate of result.candidates) {verifyCandidate(source.episode,candidate);candidates.push(candidate);}
      rejected.push(...result.rejectedSuggestions.map(proposal=>({fileName:entry.fileName,episode:source.episode,proposal})));
    }
    const report=run.reportPath?ShowReportSchema.parse(JSON.parse(await readFile(join(root,run.reportPath),"utf8"))):null;
    if(report&&!(await auditRun(root)).ok) throw new Error("Run integrity audit failed; review packet was not created.");
    const shortlist=report?.top10??[];const selectedIds=new Set(shortlist.map(candidate=>candidate.id));
    const alternatives=candidates.filter(candidate=>!selectedIds.has(candidate.id)).slice(0,report?5:15);
    const rejectedSelection=rejected.slice(0,Math.max(0,5-alternatives.length));
    const selected=[...shortlist,...alternatives];const code=(value:unknown)=>"```json\n"+JSON.stringify(value,null,2)+"\n```";
    const reviewed=new Set(report?.reviews.filter(review=>candidates.some(candidate=>candidate.id===review.candidateId)).map(review=>review.candidateId)??[]);
    const succeeded=run.episodes.filter(entry=>episodeStatus(entry)==="succeeded").length;
    const missing=run.episodes.filter(entry=>episodeStatus(entry)!=="succeeded").map(entry=>entry.fileName);
    const lines=["# Human review packet",`Created: ${new Date().toISOString()}`,`Run: ${run.id}`,`Report: ${run.reportPath??"None — incomplete coverage; candidates below are unranked"}`,`Ranking: ${report?.rankingStatus??"unranked — incomplete coverage"}`,`Coverage: ${succeeded}/${run.episodes.length} successful`,`Missing episodes: ${missing.join(", ")||"None"}`,`Human decisions: ${reviewed.size}`,`Available candidates: ${candidates.length}; selected: ${selected.length}; rejected proposals selected: ${rejectedSelection.length}.`,
      "Inspect the opening three seconds, unresolved ending, standalone clarity, complete dialogue boundaries, repeated plot beats, and content flags. Record your name and a source-based approval/rejection note with review:candidate. Rejected source-invalid proposals remain rejected; record observations about them separately.\n"];
    for(const candidate of selected) {
      const episode=sourceByEpisode.get(candidate.episodeId);if(!episode) throw new Error("Review source missing.");
      lines.push(`## ${selectedIds.has(candidate.id)?"Shortlist":"Alternative / unranked"}: ${candidate.id}`,`${episode.title} · ${candidate.segment.startTimestamp}–${candidate.segment.endTimestamp} · ${candidate.durationMs/1000} seconds`,"### Model interpretation",code(candidate),"### Clip source",code(episode.events.filter(event=>candidate.sourceEventIds.includes(event.id))),"### Surrounding source (outside the clip)",code(episode.events.filter(event=>(event.startMs<candidate.segment.startMs||event.endMs>candidate.segment.endMs)&&event.startMs<candidate.segment.endMs+10000&&event.endMs>candidate.segment.startMs-10000)));
    }
    for(const rejected of rejectedSelection) lines.push(`## Rejected proposal: ${rejected.fileName} / ${rejected.proposal.index}`,code(rejected.proposal),`Original source: ${join(run.inputDirectory,rejected.fileName)}`,"### Full source events", "Proposal boundaries remain unverified; inspect the original events rather than treating this rejected proposal as a valid cut.",code(rejected.episode.events));
    const packetDirectory=join(root,"review-packets");await mkdir(packetDirectory,{recursive:true,mode:0o700});const path=join(packetDirectory,`${randomUUID()}.md`);await writeFile(path,lines.join("\n\n")+"\n",{flag:"wx",mode:0o600});
    return {path,candidates:selected.length,rejected:rejectedSelection.length};
  } finally {await release();}
}

export async function recordReview(directory: string, reviewInput: CandidateReview): Promise<ShowReport> {
  const review = CandidateReviewSchema.parse(reviewInput); const root = await realpath(directory); const release = await lockRun(root);
  try {
    const run = await readShowRun(root);
    if (run.status !== "completed" || !run.reportPath) throw new Error("Wait for a terminal show report before recording human decisions.");
    const audit = await auditRun(root); if (!audit.ok) throw new Error("Source/artifact audit failed; repair the run before reviewing it.");
    const current = ShowReportSchema.parse(JSON.parse(await readFile(join(root, run.reportPath), "utf8")));
    if (!current.allCandidates.some(candidate => candidate.id === review.candidateId)) throw new Error("Unknown candidate; rejected source-invalid proposals cannot be approved.");
    const id = randomUUID(); const reviewsPath = `reviews/${id}.json`; const reportPath = `reports/${id}.json`;
    await atomicJson(join(root, reviewsPath), [...current.reviews, review]);
    const updated = ShowRunSchema.parse({...run, reviewsPath, reportPath, updatedAt: new Date().toISOString()});
    const report = await buildReport(root, updated); await atomicJson(join(root, reportPath), report);
    // Commit both immutable snapshots through one pointer update; a crash leaves the old report usable.
    await atomicJson(join(root, "run.json"), updated);
    return report;
  } finally { await release(); }
}
