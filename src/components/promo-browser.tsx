"use client";

import {useCallback,useEffect,useState} from "react";
import {ResultsSchema,type Results} from "@/lib/results-contract";
import {EpisodeUpload} from "./episode-upload";
import {ScriptWorkbench} from "./script-workbench";
import {ScoreboardWorkspace} from "./scoreboard-workspace";

type LoadState={kind:"loading"}|{kind:"ready";data:Results}|{kind:"empty"}|{kind:"error";message:string};

export function PromoBrowser({publicDemo=false,savedRun=false,demoOnly=false}:{publicDemo?:boolean;savedRun?:boolean;demoOnly?:boolean}){
  const [state,setState]=useState<LoadState>({kind:"loading"});const [revision,setRevision]=useState(0);const [savedRequested,setSavedRequested]=useState(publicDemo||savedRun||demoOnly);
  const [view,setView]=useState(demoOnly?"all":"shortlist");const [episode,setEpisode]=useState("");const [emotion,setEmotion]=useState("");const [selectedId,setSelectedId]=useState<string|null>(null);const [highlightEpisode,setHighlightEpisode]=useState("");
  const [source,setSource]=useState<"prepared"|"upload">(publicDemo||savedRun||demoOnly?"prepared":"upload");const [uploaded,setUploaded]=useState<Results|null>(null);const [uploadBusy,setUploadBusy]=useState(false);
  const resetSelection=()=>{setView("shortlist");setEpisode("");setEmotion("");setSelectedId(null);};
  // The saved run loads only on request: the local studio starts from the user's own scripts.
  useEffect(()=>{if(!savedRequested)return;const controller=new AbortController();setState({kind:"loading"});
    void fetch(demoOnly?"/demo/broken-soldier-results.json":"/api/results",{cache:"no-store",signal:controller.signal}).then(async response=>{if(response.status===404){setState({kind:"empty"});return;}if(!response.ok)throw new Error(response.status===403?"Open the studio from its configured address.":"The saved results could not be loaded or verified. Try again after the run has been checked.");const data=ResultsSchema.parse(await response.json());setState({kind:"ready",data});}).catch(error=>{if(!controller.signal.aborted)setState({kind:"error",message:error instanceof Error?error.message:"Results could not be loaded."});});
    return()=>controller.abort();
  },[revision,savedRequested,demoOnly]);
  const focusEpisode=useCallback((id:string,mark=true)=>{setHighlightEpisode(mark?id:"");if(!id)return;setEpisode("");setEmotion("");setView("all");setSelectedId(null);},[]);
  const showSource=(next:"prepared"|"upload")=>{setSource(next);resetSelection();if(next==="prepared")setSavedRequested(true);if(!publicDemo)history.replaceState(null,"",next==="prepared"?"?run=saved":location.pathname);};
  const data=source==="upload"?uploaded:state.kind==="ready"?state.data:null;
  const workspace=data&&<ScoreboardWorkspace data={data} source={source==="prepared"?"saved":"upload"} publicDemo={publicDemo||demoOnly} view={view} episode={episode} emotion={emotion} selectedId={selectedId} highlightEpisode={source==="upload"?highlightEpisode:""} setHighlightEpisode={setHighlightEpisode} setView={setView} setEpisode={setEpisode} setEmotion={setEmotion} setSelectedId={setSelectedId} onRefresh={()=>setRevision(value=>value+1)} onSavedResults={results=>setState({kind:"ready",data:results})}/>;
  return <div className="studio-dashboard">
    <a className="skip-link" href="#main">Skip to results</a>
    <header className="topbar"><a href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></a><span className="dashboard-context">Script review workspace</span></header>
    <main id="main" className="studio" tabIndex={-1}>
      {demoOnly?<section className="run-notice" aria-label="Public demo notice"><div><strong>Ten episodes. Recorded model analysis.</strong><p>Explore source-backed promo suggestions across episodes 1–10 of I Married a Broken Soldier. He Was a Duke. Scores are model judgments; no human approval or video verification is implied.</p><a className="text-link" href="/demo/broken-soldier-episodes-1-10-outputs.json" download>Download recorded analysis outputs</a></div></section>:publicDemo&&<section className="run-notice" aria-label="Public demo notice"><div><strong>An invented story. A real model run.</strong><p>Night Platform is a public example with one recorded analysis. Confidential show data stays local. Scores are model judgments; no human approval or video verification is implied.</p><a className="text-link" href="/demo/analysis-outputs.json" download>Download recorded analysis outputs</a></div></section>}
      <section className="workspace-intro"><div><h1>Studio dashboard</h1><p>{data?.showTitle??(source==="upload"&&!publicDemo?"Upload a show folder or one episode to begin.":"Source-backed moments, ready for a closer look.")}</p></div>{data&&<div className="coverage"><strong>{data.coverage.succeeded}<span> / {data.coverage.total}</span></strong><span>episodes analyzed successfully</span></div>}</section>
      {demoOnly?<div className="dataset-switch"><span>Saved show run · Read-only demo</span></div>:publicDemo?<>
        <div className="dataset-switch"><span>{source==="prepared"?"Recorded demo":"Uploaded episode"}</span>{source==="upload"?<button className="quiet-button" disabled={uploadBusy} onClick={()=>showSource("prepared")}>Return to recorded demo</button>:uploaded&&<button className="quiet-button" disabled={uploadBusy} onClick={()=>showSource("upload")}>View last upload</button>}</div>
        <details className="upload-panel"><summary>Analyze a new episode <span>Public example only</span></summary><EpisodeUpload publicDemo onStart={()=>{setSource("upload");setUploaded(null);resetSelection();}} onBusyChange={setUploadBusy} onComplete={outcome=>{setUploaded(outcome.results);setSource("upload");resetSelection();}}/></details>
      </>:<>
        <div className="dataset-switch"><span>{source==="prepared"?"Saved show run":"Your scripts"}</span><button className="quiet-button" onClick={()=>showSource(source==="prepared"?"upload":"prepared")}>{source==="prepared"?"Back to your scripts":"Open saved show run"}</button></div>
        <div hidden={source!=="upload"}><ScriptWorkbench onResults={setUploaded} onFocusEpisode={focusEpisode}>{source==="upload"&&(workspace||<StudioSkeleton/>)}</ScriptWorkbench></div>
      </>}
      {source==="prepared"&&state.kind==="loading"&&<section className="state-panel" role="status" aria-live="polite"><h2>Loading saved results…</h2><p>Opening the precomputed review. No model call is needed.</p></section>}
      {source==="prepared"&&state.kind==="empty"&&<section className="state-panel"><h2>No saved results yet.</h2><p>Prepare a saved episode run or upload a new episode to start reviewing.</p><button onClick={()=>setRevision(value=>value+1)}>Check again</button></section>}
      {source==="prepared"&&state.kind==="error"&&<section className="state-panel" role="alert"><h2>Results are unavailable.</h2><p>{state.message}</p><button onClick={()=>setRevision(value=>value+1)}>Try again</button></section>}
      {(publicDemo||demoOnly||source==="prepared")&&workspace}
    </main><footer className="footer"><span>promo studio</span><span>Script-based editorial judgments. No video or measured ad performance.</span><span>{demoOnly?"Public demo · 10 recorded episodes":publicDemo?"Public demo · Invented screenplay":"Private studio · Download outputs before leaving"}</span></footer>
  </div>;
}

function StudioSkeleton(){
  return <section className="studio-skeleton review-workspace" aria-label="Workspace preview">
    <section className="scoreboard dashboard-empty"><h2>Clip scoreboard</h2><p>Compare the strongest moments across your episodes.</p><div className="empty-workspace-copy"><h3>Your shortlist starts here</h3><p>Load your scripts, choose a model, then analyse an episode or a batch. Source-checked cuts will appear here as each episode finishes.</p></div></section>
    <section className="clip-inspector dashboard-empty" aria-label="Clip inspector"><div className="inspector-heading"><h2>Clip inspector</h2><span>Source-backed review</span></div><div className="empty-workspace-copy"><h3>Keep the evidence in view</h3><p>Select a clip to inspect its opening hook, unresolved ending and emotional progression. Review its source before recording a decision.</p></div></section>
  </section>;
}
