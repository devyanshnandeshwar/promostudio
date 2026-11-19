"use client";

import {useEffect,useMemo,useRef,useState} from "react";
import {z} from "zod";
import {CandidateReviewSchema,type CandidateReview} from "@/lib/contracts";
import {ResultsSchema,type Results,type CandidateView} from "@/lib/results-contract";
import {applyReviews,bestClipFor,reviewLabel,type ReviewAction} from "@/lib/review-results";
import {CandidateDetail} from "./clip-detail";

type Props={data:Results;source:"saved"|"upload";publicDemo:boolean;view:string;episode:string;emotion:string;selectedId:string|null;highlightEpisode:string;setHighlightEpisode:(id:string)=>void;setView:(value:string)=>void;setEpisode:(value:string)=>void;setEmotion:(value:string)=>void;setSelectedId:(value:string|null)=>void;onRefresh:()=>void;onSavedResults:(results:Results)=>void};
const responseSchema=z.object({review:CandidateReviewSchema,results:ResultsSchema.optional()});
function download(data:Results){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`promo-studio-${data.runId}-${data.reportId??"incomplete"}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function ScoreboardWorkspace({data:input,source,publicDemo,view,episode,emotion,selectedId,highlightEpisode,setHighlightEpisode,setView,setEpisode,setEmotion,setSelectedId,onRefresh,onSavedResults}:Props){
  const inspector=useRef<HTMLElement>(null);const scroller=useRef<HTMLDivElement>(null);
  const [reviews,setReviews]=useState<CandidateReview[]>([]);const [reviewer,setReviewer]=useState("");
  const data=useMemo(()=>{const relevant=reviews.filter(review=>input.candidates.some(candidate=>candidate.id===review.candidateId));return relevant.length?applyReviews(input,relevant):input;},[input,reviews]);
  const choices=data.candidates;const episodes=[...new Map(choices.map(candidate=>[candidate.episodeId,candidate.episodeTitle])).entries()].sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true}));
  const emotions=[...new Set(choices.flatMap(candidate=>candidate.emotionalBeats.map(beat=>beat.characterEmotion)))].sort();
  const visible=choices.filter(candidate=>(view==="all"||candidate.shortlistRank!==null)&&(!episode||candidate.episodeId===episode)&&(!emotion||candidate.emotionalBeats.some(beat=>beat.characterEmotion===emotion))).sort((a,b)=>view==="shortlist"?(a.shortlistRank??99)-(b.shortlistRank??99):b.scoreTotal-a.scoreTotal||a.episodeTitle.localeCompare(b.episodeTitle)||a.segment.startMs-b.segment.startMs||a.id.localeCompare(b.id));
  const selected=visible.find(candidate=>candidate.id===selectedId)??(highlightEpisode?bestClipFor(visible,highlightEpisode):null)??visible[0]??null;const shortlistCount=choices.filter(candidate=>candidate.shortlistRank!==null).length;
  useEffect(()=>{inspector.current?.scrollTo({top:0});},[selected?.id]);
  // Pin the focused episode's best clip so clearing the highlight later does not move the inspector.
  useEffect(()=>{if(!highlightEpisode||selectedId!==null)return;const best=bestClipFor(visible,highlightEpisode);if(best)setSelectedId(best.id);});
  useEffect(()=>{if(!highlightEpisode)return;const row=scroller.current?.querySelector("tr[data-highlight]");row?.scrollIntoView({block:"nearest",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});},[highlightEpisode]);
  const select=(candidate:CandidateView)=>{if(candidate.episodeId!==highlightEpisode)setHighlightEpisode("");setSelectedId(candidate.id);if(window.matchMedia("(max-width:700px)").matches)requestAnimationFrame(()=>document.getElementById("candidate-title")?.focus());};
  async function reviewClip(candidate:CandidateView,action:ReviewAction){
    const runId=source==="saved"?input.runId:candidate.analysisRunId;
    if(!runId)throw new Error("This snapshot does not support saving a review.");
    const response=await fetch("/api/reviews",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...action,source,runId,candidateId:candidate.id})});
    const body:unknown=await response.json();
    if(!response.ok){const error=z.object({error:z.object({message:z.string()})}).safeParse(body);throw new Error(error.success?error.data.error.message:"The review could not be saved. Try again.");}
    const saved=responseSchema.parse(body);setReviews(current=>[...current,saved.review]);setReviewer(saved.review.reviewer);
    if(saved.results)onSavedResults(saved.results);
    setView("all");setSelectedId(candidate.id);
  }
  return <div className="results-dashboard">
    <section className="run-notice" aria-label="Run status"><div><strong>{data.rankingStatus==="final"?"Complete analysis":data.rankingStatus==="provisional"?"Provisional recommendations":"Analysis is incomplete"}</strong><p>{data.coverage.succeeded}/{data.coverage.total} episodes analysed · {shortlistCount} eligible cuts · {data.coverage.failed} failed · {data.coverage.pending} pending.</p></div>{source==="saved"&&<button className="quiet-button" onClick={onRefresh}>Refresh results</button>}</section>
    <div className="review-workspace">
    <section id="clip-library" tabIndex={-1} className="scoreboard" aria-label="Candidate library">
      <div className="scoreboard-heading"><h2>Clip scoreboard</h2><span>{visible.length} {visible.length===1?"clip":"clips"} · AI points /25</span></div>
      {selected&&<a className="mobile-inspector-link" href="#candidate-title">View selected clip</a>}
      <div className="scoreboard-controls">
        <label>View<select aria-label="View" value={view} onChange={event=>setView(event.target.value)}><option value="shortlist">Shortlist ({shortlistCount})</option><option value="all">All candidates ({choices.length})</option></select></label>
        <label>Episode<select aria-label="Episode" value={episode} onChange={event=>{setHighlightEpisode("");setEpisode(event.target.value);}}><option value="">All episodes</option>{episodes.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
        <label>Character emotion<select aria-label="Character emotion" value={emotion} onChange={event=>setEmotion(event.target.value)}><option value="">All emotions</option>{emotions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
      </div>
      <div ref={scroller} className="scoreboard-scroll" tabIndex={0} role="region" aria-label="Scrollable clip scoreboard">
        <table className="scoreboard-table"><caption className="sr-only">Clip scoreboard</caption><thead><tr><th scope="col">Rank</th><th scope="col">Clip</th><th scope="col">Score</th><th scope="col">Human review</th></tr></thead>
          <tbody>{visible.map(candidate=><tr key={candidate.id} data-selected={selected?.id===candidate.id} data-highlight={candidate.episodeId===highlightEpisode||undefined}>
            <td className="scoreboard-rank" data-label="Rank">{candidate.shortlistRank??"—"}</td>
            <th scope="row"><button className="candidate-choice" aria-pressed={selected?.id===candidate.id} onClick={()=>select(candidate)}>{candidate.episodeTitle}{candidate.episodeId===highlightEpisode&&<span className="sr-only"> (focused episode)</span>}</button><span className="scoreboard-time">{candidate.segment.startTimestamp}–{candidate.segment.endTimestamp} · {Number((candidate.durationMs/1000).toFixed(1))}s</span>{candidate.checkFailures&&<span className="scoreboard-warning">Unverified suggestion</span>}{candidate.analysisComplete===false&&<span className="scoreboard-warning">Incomplete analysis</span>}</th>
            <td className="scoreboard-total" data-label="Score"><strong>{candidate.scoreTotal}</strong><small>/25</small></td>
            <td data-label="Human review" data-review={candidate.review?.decision}><span className="choice-status" title={reviewLabel(candidate)}>{candidate.checkFailures?"Ineligible":candidate.review?.decision==="approved"?"Approved":candidate.review?.decision==="rejected"?"Rejected":candidate.contentFlags.sexualOrSuggestive?"Needs review":"Pending"}</span></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!visible.length&&<div className="empty-list"><p>{choices.length?"No cuts match these filters.":data.rankingStatus==="incomplete"?"No terminal ranking is available yet.":"No candidates passed the source checks."}</p>{choices.length>0&&<button className="quiet-button" onClick={()=>{setEpisode("");setEmotion("");setView("all");}}>Show all candidates</button>}</div>}
    </section>
    <aside ref={inspector} className="clip-inspector" aria-label="Clip inspector"><div className="inspector-heading"><h2>Clip inspector</h2><a className="mobile-inspector-link" href="#clip-library">Back to clips</a><span>Source-backed review</span></div>
    {selected?<CandidateDetail key={selected.id} candidate={selected} model={selected.analysisModel??data.model} reviewer={reviewer} onReview={publicDemo?undefined:action=>reviewClip(selected,action)}/>:<section className="candidate empty-detail"><h2>{choices.length?"Choose another view.":"The next good cut needs good evidence."}</h2><p>{choices.length?"Try another episode or emotion to find a candidate.":"Failed analyses and unsupported proposals do not become recommendations."}</p></section>}
    </aside>
    </div>
    <details className="run-details"><summary>Run details and coverage</summary><p><button className="quiet-button" onClick={()=>download(data)}>Download review JSON</button></p><dl><div><dt>Run identity</dt><dd><code>{data.runId}</code></dd></div><div><dt>Saved snapshot</dt><dd><code>{data.reportId??"No terminal report"}</code></dd></div><div><dt>AI models</dt><dd>{data.model} · {data.promptVersion}</dd></div><div><dt>Human decisions</dt><dd>{choices.filter(candidate=>candidate.review!==null).length} of {choices.length} candidates reviewed</dd></div></dl>{data.failures.length>0&&<><h3>Failed episodes</h3><ul>{data.failures.map(failure=><li key={failure.episode}>{failure.episode} <code>{failure.code}</code></li>)}</ul></>}</details>
  </div>;
}
