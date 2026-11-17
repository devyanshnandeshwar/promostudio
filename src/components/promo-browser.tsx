"use client";

import {useCallback,useEffect,useState} from "react";
import {ResultsSchema,formatTimelineTime as time,type Results,type CandidateView} from "@/lib/results-contract";
import {EpisodeUpload} from "./episode-upload";
import {ScriptWorkbench} from "./script-workbench";

type LoadState={kind:"loading"}|{kind:"ready";data:Results}|{kind:"empty"}|{kind:"error";message:string};
const scoreLabels={hook:"Opening hook",cliffhanger:"Cliffhanger",standaloneClarity:"Standalone clarity",emotionalProgression:"Emotional progression",pacing:"Pacing"};
const seconds=(value:number)=>new Intl.NumberFormat("en",{maximumFractionDigits:3}).format(value/1000);
function reviewLabel(candidate:CandidateView){if(candidate.checkFailures)return "Did not pass checks";if(candidate.review)return candidate.review.decision==="approved"?"Human approved":"Human rejected";return candidate.contentFlags.sexualOrSuggestive?"Content review required":"Not human reviewed";}
function download(data:Results){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`promo-studio-${data.runId}-${data.reportId??"incomplete"}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function PromoBrowser({publicDemo=false,savedRun=false}:{publicDemo?:boolean;savedRun?:boolean}){
  const [state,setState]=useState<LoadState>({kind:"loading"});const [revision,setRevision]=useState(0);const [savedRequested,setSavedRequested]=useState(publicDemo||savedRun);
  const [view,setView]=useState("shortlist");const [episode,setEpisode]=useState("");const [emotion,setEmotion]=useState("");const [selectedId,setSelectedId]=useState<string|null>(null);
  const [source,setSource]=useState<"prepared"|"upload">(publicDemo||savedRun?"prepared":"upload");const [uploaded,setUploaded]=useState<Results|null>(null);const [uploadBusy,setUploadBusy]=useState(false);
  const resetSelection=()=>{setView("shortlist");setEpisode("");setEmotion("");setSelectedId(null);};
  // The saved run loads only on request: the local studio starts from the user's own scripts.
  useEffect(()=>{if(!savedRequested)return;const controller=new AbortController();setState({kind:"loading"});
    void fetch("/api/results",{cache:"no-store",signal:controller.signal}).then(async response=>{if(response.status===404){setState({kind:"empty"});return;}if(!response.ok)throw new Error(response.status===403?"Results are available on this computer only.":"The saved results could not be loaded or verified. Try again after the run has been checked.");const data=ResultsSchema.parse(await response.json());setState({kind:"ready",data});}).catch(error=>{if(!controller.signal.aborted)setState({kind:"error",message:error instanceof Error?error.message:"Results could not be loaded."});});
    return()=>controller.abort();
  },[revision,savedRequested]);
  const focusEpisode=useCallback((id:string)=>{setEpisode(id);setSelectedId(null);if(id)setView("all");},[]);
  const showSource=(next:"prepared"|"upload")=>{setSource(next);resetSelection();if(next==="prepared")setSavedRequested(true);if(!publicDemo)history.replaceState(null,"",next==="prepared"?"?run=saved":location.pathname);};
  const data=source==="upload"?uploaded:state.kind==="ready"?state.data:null;
  const choices=data?.candidates??[];const episodes=[...new Map(choices.map(candidate=>[candidate.episodeId,candidate.episodeTitle])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  const emotions=[...new Set(choices.flatMap(candidate=>candidate.emotionalBeats.map(beat=>beat.characterEmotion)))].sort();
  const visible=choices.filter(candidate=>(view==="all"||candidate.shortlistRank!==null)&&(!episode||candidate.episodeId===episode)&&(!emotion||candidate.emotionalBeats.some(beat=>beat.characterEmotion===emotion))).sort((a,b)=>view==="shortlist"?(a.shortlistRank??99)-(b.shortlistRank??99):b.scoreTotal-a.scoreTotal||a.episodeTitle.localeCompare(b.episodeTitle)||a.segment.startMs-b.segment.startMs||a.id.localeCompare(b.id));
  const selected=visible.find(candidate=>candidate.id===selectedId)??visible[0]??null;
  const shortlistCount=choices.filter(candidate=>candidate.shortlistRank!==null).length;
  const workspace=data&&<>
        <section className="run-notice" aria-label="Run status"><div><strong>{data.rankingStatus==="final"?"Complete analysis":data.rankingStatus==="provisional"?"Provisional recommendations":"Analysis is incomplete"}</strong><p>{data.rankingStatus==="final"?`${shortlistCount} eligible ${shortlistCount===1?"cut":"cuts"} from the completed run.`:`${data.coverage.failed} failed and ${data.coverage.pending} pending episodes. This is not a complete-show ranking.`} {data.rankingStatus!=="incomplete"&&shortlistCount<10?`Only ${shortlistCount} cuts qualify; the shortlist is not padded to ten.`:""}</p></div>{source==="prepared"&&<button className="quiet-button" onClick={()=>setRevision(value=>value+1)}>Refresh results</button>}</section>
        <div className="workspace-grid">
          <aside className="library" aria-label="Candidate library">
            <div className="library-heading"><h2>Candidates</h2><span>{visible.length}</span></div>
            <label>View<select aria-label="View" value={view} onChange={event=>setView(event.target.value)}><option value="shortlist">Shortlist ({shortlistCount})</option><option value="all">All candidates ({choices.length})</option></select></label>
            <label>Episode<select aria-label="Episode" value={episode} onChange={event=>setEpisode(event.target.value)}><option value="">All episodes</option>{episodes.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
            <label>Character emotion<select aria-label="Character emotion" value={emotion} onChange={event=>setEmotion(event.target.value)}><option value="">All emotions</option>{emotions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
            <p className="library-description">Choose a cut to inspect its evidence and editorial scores.</p>
            <ol className="candidate-list">{visible.map(candidate=><li key={candidate.id}><button className="candidate-choice" aria-pressed={selected?.id===candidate.id} onClick={()=>{setSelectedId(candidate.id);if(window.matchMedia("(max-width:700px)").matches)requestAnimationFrame(()=>document.getElementById("candidate-title")?.focus());}}><span className="choice-heading"><span>{candidate.episodeTitle}</span><span>{candidate.scoreTotal}<small> /20</small></span></span><span className="choice-time">{candidate.segment.startTimestamp} — {candidate.segment.endTimestamp}</span><span className="choice-hook">{candidate.hook.explanation}</span><span className="choice-status">{candidate.checkFailures?"Unverified":candidate.shortlistRank===null?"Alternative":`Rank ${candidate.shortlistRank}`} · {reviewLabel(candidate)}</span></button></li>)}</ol>
            {!visible.length&&<div className="empty-list"><p>{choices.length?"No cuts match these filters.":data.rankingStatus==="incomplete"?"No terminal ranking is available yet.":"No candidates passed the source checks."}</p>{choices.length>0&&<button className="quiet-button" onClick={()=>{setEpisode("");setEmotion("");setView("all");}}>Show all candidates</button>}</div>}
          </aside>
          {selected?<CandidateDetail key={selected.id} candidate={selected}/>:<section className="candidate empty-detail"><h2>{choices.length?"Choose another view.":"The next good cut needs good evidence."}</h2><p>{choices.length?"Try another episode or emotion to find a candidate.":"Empty results remain empty. Failed analyses and unsupported proposals do not become recommendations."}</p></section>}
        </div>
        <details className="run-details"><summary>Run details and coverage</summary><dl><div><dt>Run identity</dt><dd><code>{data.runId}</code></dd></div><div><dt>Saved snapshot</dt><dd><code>{data.reportId??"No terminal report"}</code></dd></div><div><dt>Primary model</dt><dd>{data.model} · {data.promptVersion}</dd></div><div><dt>Human decisions</dt><dd>{choices.filter(candidate=>candidate.review!==null).length} of {choices.length} candidates reviewed</dd></div></dl>{data.failures.length>0&&<><h3>Failed episodes</h3><ul>{data.failures.map(failure=><li key={failure.episode}>{failure.episode} <code>{failure.code}</code></li>)}</ul></>}</details>
      </>;
  return <>
    <a className="skip-link" href="#main">Skip to results</a>
    <header className="topbar"><a href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></a><span className="local-label">{publicDemo?"Public demo":"Local review workspace"}</span><button className="quiet-button" disabled={!data} onClick={()=>data&&download(data)}>Download review JSON</button></header>
    <main id="main" className="studio" tabIndex={-1}>
      {publicDemo&&<section className="run-notice" aria-label="Public demo notice"><div><strong>An invented story. A real model run.</strong><p>Night Platform is a public example with one recorded analysis. Confidential show data stays local. Scores are model judgments; no human approval or video verification is implied.</p><a className="text-link" href="/demo/analysis-outputs.json" download>Download recorded analysis outputs</a></div></section>}
      <section className="workspace-intro"><div><h1>The promo <em>shortlist.</em></h1><p>{data?.showTitle??(source==="upload"&&!publicDemo?"Upload a show folder or one episode to begin.":"Source-backed moments, ready for a closer look.")}</p></div>{data&&<div className="coverage"><strong>{data.coverage.succeeded}<span> / {data.coverage.total}</span></strong><span>episodes analyzed successfully</span></div>}</section>
      {publicDemo?<>
        <div className="dataset-switch"><span>{source==="prepared"?"Recorded demo":"Uploaded episode"}</span>{source==="upload"?<button className="quiet-button" disabled={uploadBusy} onClick={()=>showSource("prepared")}>Return to recorded demo</button>:uploaded&&<button className="quiet-button" disabled={uploadBusy} onClick={()=>showSource("upload")}>View last upload</button>}</div>
        <details className="upload-panel"><summary>Analyze a new episode <span>Public example only</span></summary><EpisodeUpload publicDemo onStart={()=>{setSource("upload");setUploaded(null);resetSelection();}} onBusyChange={setUploadBusy} onComplete={outcome=>{setUploaded(outcome.results);setSource("upload");resetSelection();}}/></details>
      </>:<>
        <div className="dataset-switch"><span>{source==="prepared"?"Saved show run":"Your scripts"}</span><button className="quiet-button" onClick={()=>showSource(source==="prepared"?"upload":"prepared")}>{source==="prepared"?"Back to your scripts":"Open saved show run"}</button></div>
        <div hidden={source!=="upload"}><ScriptWorkbench onResults={setUploaded} onFocusEpisode={focusEpisode}>{source==="upload"&&(workspace||<StudioSkeleton/>)}</ScriptWorkbench></div>
      </>}
      {source==="prepared"&&state.kind==="loading"&&<section className="state-panel" role="status" aria-live="polite"><h2>Loading saved results…</h2><p>Opening the precomputed review. No model call is needed.</p></section>}
      {source==="prepared"&&state.kind==="empty"&&<section className="state-panel"><h2>No saved results yet.</h2><p>Prepare a saved episode run or upload a new episode to start reviewing.</p><button onClick={()=>setRevision(value=>value+1)}>Check again</button></section>}
      {source==="prepared"&&state.kind==="error"&&<section className="state-panel" role="alert"><h2>Results are unavailable.</h2><p>{state.message}</p><button onClick={()=>setRevision(value=>value+1)}>Try again</button></section>}
      {(publicDemo||source==="prepared")&&workspace}
    </main><footer className="footer"><span>promo studio</span><span>Script-based editorial judgments. No video or measured ad performance.</span><span>{publicDemo?"Public demo · Invented screenplay":"Private · This computer only"}</span></footer>
  </>;
}

function StudioSkeleton(){
  const lines=(widths:number[])=>widths.map((width,index)=><span key={index} className="skeleton-line" style={{width:`${width}%`}}/>);
  return <section className="studio-skeleton" aria-label="Workspace preview">
    <p>Promo cuts and their source evidence appear here as episodes finish analysing.</p>
    <div className="workspace-grid" aria-hidden="true">
      <div className="library"><span className="skeleton-heading"/>{lines([90,70,80])}<span className="skeleton-card"/><span className="skeleton-card"/></div>
      <div className="candidate"><span className="skeleton-heading is-wide"/>{lines([40])}<div className="skeleton-columns"><div>{lines([95,85,60])}</div><div>{lines([90,80,70])}</div></div><span className="skeleton-block"/>{lines([100,92,75])}</div>
    </div>
  </section>;
}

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

function CandidateDetail({candidate}:{candidate:CandidateView}){
  const {startMs,endMs}=candidate.segment;
  const reason=candidate.shortlistRank!==null?`Rank ${candidate.shortlistRank} by the saved run’s equal-weight editorial scores. Source eligibility and same-episode overlap checks apply before selection.`:candidate.review?.decision==="rejected"?"A human reviewer rejected this cut.":candidate.contentFlags.sexualOrSuggestive&&candidate.review?.decision!=="approved"?"Sexual or suggestive material requires human approval before shortlisting.":"Lower-ranked cuts and overlapping alternatives remain available for inspection.";
  return <article className="candidate" aria-labelledby="candidate-title" data-candidate-id={candidate.id}>
    <div className="candidate-header"><span>{candidate.checkFailures?"UNVERIFIED CLIP":candidate.shortlistRank!==null?`SHORTLIST · ${String(candidate.shortlistRank).padStart(2,"0")}`:"ALTERNATIVE CUT"}</span><span className="review-status">{reviewLabel(candidate)}</span></div>
    <h2 id="candidate-title" tabIndex={-1}>{candidate.episodeTitle}</h2>
    <div className="cut-range"><span>{candidate.segment.startTimestamp} <span className="range-dash">—</span> {candidate.segment.endTimestamp}</span><span className="duration">{seconds(candidate.durationMs)} seconds · continuous</span></div>
    {candidate.checkFailures&&<section className="unverified-note" aria-label="Why this clip is unverified"><strong>None of this episode’s suggested cuts passed the source checks.</strong><p>This is the highest-scoring suggestion, shown so every episode has a clip. Treat it as a starting point, not a recommendation.</p><ul>{candidate.checkFailures.map(code=><li key={code}>{checkReasons[code]??code}</li>)}</ul></section>}
    <EpisodeHeatmap candidate={candidate}/>
    <div className="story-beats"><section><h3>The opening hook</h3><p>{candidate.hook.explanation}</p></section><section><h3>The unresolved ending</h3><p>{candidate.cliffhanger.explanation}</p></section></div>
    <section className="emotional-arc" aria-labelledby="arc-title"><div className="section-title"><h3 id="arc-title">Emotional progression</h3><span>Character / possible viewer response</span></div><div className="arc-scale"><span>{candidate.segment.startTimestamp}</span><span>{candidate.segment.endTimestamp}</span></div><ol>{candidate.emotionalBeats.map((beat,index)=><li key={index}><div className="beat-range"><span style={{left:`${(beat.startMs-startMs)/(endMs-startMs)*100}%`,width:`${(beat.endMs-beat.startMs)/(endMs-startMs)*100}%`}}/></div><div className="beat-heading"><strong>{beat.characterEmotion}</strong><code>{time(beat.startMs)}–{time(beat.endMs)}</code></div><p className="viewer-response">Possible viewer response: {beat.viewerResponse}</p><p>{beat.explanation}</p></li>)}</ol></section>
    <section className="reading-section"><h3>Why this cut</h3><p>{candidate.rationale}</p><h3>Possible audience appeal</h3><p>{candidate.audienceAppeal}</p><h3>Standalone clarity</h3><p>{candidate.standaloneExplanation}</p>{candidate.unsupportedContext.length>0&&<><h4>Context the model questioned</h4><ul>{candidate.unsupportedContext.map(item=><li key={item}>{item}</li>)}</ul></>}<h3>What is revealed, what remains</h3><p>{candidate.reveal.revealed}</p><p>{candidate.reveal.remainingQuestion}</p></section>
    <section className="score-section"><div><h3>Why it ranks here</h3><p>{reason}</p><p className="fine-print">Editorial scores, 0–4 per criterion. Scores are not engagement probabilities.</p></div><table><caption className="sr-only">Editorial rubric scores</caption><tbody>{Object.entries(scoreLabels).map(([key,label])=><tr key={key}><th scope="row">{label}</th><td>{candidate.scores[key as keyof typeof candidate.scores]} / 4</td></tr>)}<tr className="score-total"><th scope="row">Total</th><td>{candidate.scoreTotal} / 20</td></tr></tbody></table></section>
    {(candidate.contentFlags.sexualOrSuggestive||candidate.contentFlags.other.length>0||candidate.review)&&<section className="reading-section"><h3>Content and human review</h3>{candidate.contentFlags.sexualOrSuggestive&&<p>Sexual or suggestive content was flagged by the model. The original flag is retained.</p>}{candidate.contentFlags.other.map(flag=><p key={flag}>{flag}</p>)}{candidate.review&&<p>{candidate.review.reviewer}: {candidate.review.decision}. {candidate.review.note}</p>}</section>}
    <details className="source-details"><summary>Inspect source evidence <span>{candidate.clipEvents.length} clip events</span></summary><ol>{candidate.clipEvents.map(event=><li key={event.id}><div><code>{event.startTimestamp}–{event.endTimestamp}</code><span>{event.kind} · {event.label} · line {event.sourceLine}</span></div><p>{event.text}</p></li>)}</ol></details>
    <p className="candidate-disclaimer">These are script-based interpretations. Camera directions describe intended visuals; no finished video has been verified.</p>
  </article>;
}
