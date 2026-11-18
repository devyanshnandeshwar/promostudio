"use client";

import {useRef,useState} from "react";
import {formatTimelineTime as time,type CandidateView} from "@/lib/results-contract";
import {reviewLabel,type ReviewAction} from "@/lib/review-results";
const seconds=(value:number)=>new Intl.NumberFormat("en",{maximumFractionDigits:3}).format(value/1000);
const scoreLabels:{key:keyof CandidateView["scores"];label:string}[]=[{key:"hook",label:"Hook"},{key:"cliffhanger",label:"Ending"},{key:"standaloneClarity",label:"Clarity"},{key:"emotionalProgression",label:"Emotion"},{key:"pacing",label:"Pacing"}];

const checkReasons:Record<string,string>={EVIDENCE_OUTSIDE_CLIP:"It cites script moments outside the clip.",BEAT_OUTSIDE_CLIP:"An emotional beat falls outside the clip.",CLIFFHANGER_NOT_AT_END:"Its cliffhanger is not in the last three seconds.",HOOK_NOT_IN_FIRST_THREE_SECONDS:"Its hook is not in the first three seconds.",PARTIAL_EVENT_AT_BOUNDARY:"A boundary splits an action, camera or sound entry.",DIALOGUE_CUT:"A boundary cuts through a line of dialogue.",DURATION_OUT_OF_RANGE:"It is outside the 20–60 second range.",INSUFFICIENT_STANDALONE_CLARITY:"It may not make sense without earlier episodes.",BLIND_STANDALONE_REVIEW_FAILED:"A second, blind review of the clip did not confirm it.",ENDING_RESOLVED:"Its ending answers the question instead of leaving it open."};

// The whole episode as a strip: the clip window is highlighted, and the shade deepens as its emotional beats build.
function EpisodeHeatmap({candidate}:{candidate:CandidateView}){
  const {startMs,endMs}=candidate.segment;const total=Math.max(candidate.episodeDurationMs??0,endMs);const at=(ms:number)=>`${ms/total*100}%`;
  return <figure className="heatmap">
    <div className="heatmap-track" role="img" aria-label={`Clip ${candidate.segment.startTimestamp} to ${candidate.segment.endTimestamp} within a ${time(total)} episode`}>
      <span className="heatmap-window" style={{left:at(startMs),width:at(endMs-startMs)}}/>
      {candidate.emotionalBeats.map((beat,index)=><span key={index} className="heatmap-heat" style={{left:at(beat.startMs),width:at(beat.endMs-beat.startMs),opacity:.3+.7*(index+1)/candidate.emotionalBeats.length}} title={`${beat.characterEmotion} · ${time(beat.startMs)}–${time(beat.endMs)}`}/>)}
    </div>
    <div className="heatmap-scale"><span>00:00.000</span><span>{time(total)}</span></div>
    <figcaption>Clip window {candidate.segment.startTimestamp}–{candidate.segment.endTimestamp} in the episode{candidate.episodeDurationMs?"":" (episode length unknown; scale ends at the clip)"}. Shade deepens as the emotional beats build: {candidate.emotionalBeats.map(beat=>beat.characterEmotion).join(" → ")}.</figcaption>
  </figure>;
}

export function CandidateDetail({candidate,model,reviewer,onReview}:{candidate:CandidateView;model:string;reviewer:string;onReview?: (action:ReviewAction)=>Promise<void>}){
  const {startMs,endMs}=candidate.segment;
  const reason=candidate.shortlistRank!==null?`Rank ${candidate.shortlistRank} by the saved run’s equal-weight editorial scores. Source eligibility and same-episode overlap checks apply before selection.`:candidate.review?.decision==="rejected"?"A human reviewer rejected this cut.":candidate.contentFlags.sexualOrSuggestive&&candidate.review?.decision!=="approved"?"Sexual or suggestive material requires human approval before shortlisting.":"Lower-ranked cuts and overlapping alternatives remain available for inspection.";
  return <article className="candidate" aria-labelledby="candidate-title" data-candidate-id={candidate.id}>
    <div className="candidate-header"><span>{candidate.checkFailures?"UNVERIFIED CLIP":candidate.shortlistRank!==null?`SHORTLIST · ${String(candidate.shortlistRank).padStart(2,"0")}`:"ALTERNATIVE CUT"}</span><span className="review-status">{reviewLabel(candidate)}</span></div>
    <div className="clip-decision-heading"><h2 id="candidate-title" tabIndex={-1}>{candidate.episodeTitle}</h2><div className="clip-total"><strong>{candidate.scoreTotal}</strong><span>/25 AI points</span></div></div>
    <p className="clip-model">AI assessed by {candidate.assessmentModel??model}{candidate.generationModel&&<> · Suggested by {candidate.generationModel}</>}</p>
    <div className="cut-range"><span>{candidate.segment.startTimestamp} <span className="range-dash">—</span> {candidate.segment.endTimestamp}</span><span className="duration">{seconds(candidate.durationMs)} seconds · continuous</span></div>
    {candidate.checkFailures&&<section className="unverified-note" aria-label="Why this clip is unverified"><strong>None of this episode’s suggested cuts passed the source checks.</strong><p>This is the highest-scoring suggestion, shown so every episode has a clip. Treat it as a starting point, not a recommendation.</p><ul>{candidate.checkFailures.map(code=><li key={code}>{checkReasons[code]??code}</li>)}</ul></section>}
    <dl className="rubric-points">{scoreLabels.map(({key,label})=><div key={key}><dt>{label}</dt><dd>{candidate.scores[key]}<span>/5</span></dd></div>)}</dl>
    {(candidate.contentFlags.sexualOrSuggestive||candidate.contentFlags.other.length>0)&&<section className="clip-warnings" aria-label="Content warnings">{candidate.contentFlags.sexualOrSuggestive&&<p>Content review required: sexual or suggestive material was flagged.</p>}{candidate.contentFlags.other.map(flag=><p key={flag}>{flag}</p>)}</section>}
    <div className="decision-brief"><section><h3>Opening hook</h3><p>{candidate.hook.explanation}</p></section><section><h3>Unresolved ending</h3><p>{candidate.cliffhanger.explanation}</p></section><section><h3>Emotional change</h3><p className="emotion-summary">{candidate.emotionalBeats.map(beat=>beat.characterEmotion).join(" → ")}</p></section></div>
    {candidate.review&&<p className="review-record">{reviewLabel(candidate)} · {candidate.review.reviewer} · {new Date(candidate.review.timestamp).toLocaleString()}<br/>{candidate.review.note}</p>}
    {onReview&&!candidate.checkFailures&&<HumanReview candidate={candidate} reviewer={reviewer} onReview={onReview}/>}
    <details className="full-analysis"><summary>Full analysis <span>Editorial reasoning, emotional beats and score details</span></summary>
    <EpisodeHeatmap candidate={candidate}/>
    <div className="story-beats"><section><h3>The opening hook</h3><p>{candidate.hook.explanation}</p></section><section><h3>The unresolved ending</h3><p>{candidate.cliffhanger.explanation}</p></section></div>
    <section className="emotional-arc" aria-labelledby="arc-title"><div className="section-title"><h3 id="arc-title">Emotional progression</h3><span>Character / possible viewer response</span></div><div className="arc-scale"><span>{candidate.segment.startTimestamp}</span><span>{candidate.segment.endTimestamp}</span></div><ol>{candidate.emotionalBeats.map((beat,index)=><li key={index}><div className="beat-range"><span style={{left:`${(beat.startMs-startMs)/(endMs-startMs)*100}%`,width:`${(beat.endMs-beat.startMs)/(endMs-startMs)*100}%`}}/></div><div className="beat-heading"><strong>{beat.characterEmotion}</strong><code>{time(beat.startMs)}–{time(beat.endMs)}</code></div><p className="viewer-response">Possible viewer response: {beat.viewerResponse}</p><p>{beat.explanation}</p></li>)}</ol></section>
    <section className="reading-section"><h3>Why this cut</h3><p>{candidate.rationale}</p><h3>Possible audience appeal</h3><p>{candidate.audienceAppeal}</p><h3>Standalone clarity</h3><p>{candidate.standaloneExplanation}</p>{candidate.unsupportedContext.length>0&&<><h4>Context the model questioned</h4><ul>{candidate.unsupportedContext.map(item=><li key={item}>{item}</li>)}</ul></>}<h3>What is revealed, what remains</h3><p>{candidate.reveal.revealed}</p><p>{candidate.reveal.remainingQuestion}</p></section>
    <section className="reading-section"><h3>Why it ranks here</h3><p>{reason}</p><p className="fine-print">Scores use the same 1–5 rubric across models. They are editorial judgments, not engagement probabilities.</p></section>
    {(candidate.contentFlags.sexualOrSuggestive||candidate.contentFlags.other.length>0||candidate.review)&&<section className="reading-section"><h3>Content and human review</h3>{candidate.contentFlags.sexualOrSuggestive&&<p>Sexual or suggestive content was flagged by the model. The original flag is retained.</p>}{candidate.contentFlags.other.map(flag=><p key={flag}>{flag}</p>)}{candidate.review&&<p>{candidate.review.reviewer}: {candidate.review.decision}. {candidate.review.note}</p>}</section>}
    </details>
    <details className="source-details"><summary>Inspect source evidence <span>{candidate.clipEvents.length} clip events</span></summary><ol>{candidate.clipEvents.map(event=><li key={event.id}><div><code>{event.startTimestamp}–{event.endTimestamp}</code><span>{event.kind} · {event.label} · line {event.sourceLine}</span></div><p>{event.text}</p></li>)}</ol></details>
    <p className="candidate-disclaimer">These are script-based interpretations. Camera directions describe intended visuals; no finished video has been verified.</p>
  </article>;
}

function HumanReview({candidate,reviewer,onReview}:{candidate:CandidateView;reviewer:string;onReview:(action:ReviewAction)=>Promise<void>}){
  const [name,setName]=useState(candidate.review?.reviewer??reviewer);const [note,setNote]=useState(candidate.review?.note??"");const [saving,setSaving]=useState(false);const [message,setMessage]=useState<string|null>(null);const form=useRef<HTMLFormElement>(null);
  async function save(decision:ReviewAction["decision"]){
    if(saving||!form.current?.reportValidity())return;
    setSaving(true);setMessage(null);
    try{await onReview({decision,reviewer:name.trim(),note:note.trim()});setMessage("Human decision saved locally.");}
    catch(error){setMessage(error instanceof Error?error.message:"The review could not be saved.");}
    finally{setSaving(false);}
  }
  return <details className="human-review"><summary>{candidate.review?"Update human review":"Review this clip"}</summary><p>Record your editorial decision after inspecting the source. This does not verify finished video or change AI points.</p>
    <form ref={form} onSubmit={event=>{event.preventDefault();void save("approved");}}>
      <label>Reviewer name<input aria-label="Reviewer name" required maxLength={120} value={name} onChange={event=>setName(event.target.value)}/></label>
      <label>Source-based review note<textarea aria-label="Review note" required maxLength={2000} rows={2} value={note} onChange={event=>setNote(event.target.value)}/></label>
      <div className="panel-actions"><button type="submit" disabled={saving}>{saving?"Saving…":"Approve clip"}</button><button type="button" className="quiet-button" disabled={saving} onClick={()=>void save("rejected")}>Reject clip</button></div>
      {message&&<p role="status">{message}</p>}
    </form>
  </details>;
}
