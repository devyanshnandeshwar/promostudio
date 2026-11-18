"use client";

import {useCallback,useEffect,useState} from "react";
import {ResultsSchema,type Results} from "@/lib/results-contract";
import {EpisodeUpload} from "./episode-upload";
import {ScriptWorkbench} from "./script-workbench";
import {ScoreboardWorkspace} from "./scoreboard-workspace";

type LoadState={kind:"loading"}|{kind:"ready";data:Results}|{kind:"empty"}|{kind:"error";message:string};

export function PromoBrowser({publicDemo=false,savedRun=false}:{publicDemo?:boolean;savedRun?:boolean}){
  const [state,setState]=useState<LoadState>({kind:"loading"});const [revision,setRevision]=useState(0);const [savedRequested,setSavedRequested]=useState(publicDemo||savedRun);
  const [view,setView]=useState("shortlist");const [episode,setEpisode]=useState("");const [emotion,setEmotion]=useState("");const [selectedId,setSelectedId]=useState<string|null>(null);
  const [source,setSource]=useState<"prepared"|"upload">(publicDemo||savedRun?"prepared":"upload");const [uploaded,setUploaded]=useState<Results|null>(null);const [uploadBusy,setUploadBusy]=useState(false);
  const resetSelection=()=>{setView("shortlist");setEpisode("");setEmotion("");setSelectedId(null);};
  // The saved run loads only on request: the local studio starts from the user's own scripts.
  useEffect(()=>{if(!savedRequested)return;const controller=new AbortController();setState({kind:"loading"});
    void fetch("/api/results",{cache:"no-store",signal:controller.signal}).then(async response=>{if(response.status===404){setState({kind:"empty"});return;}if(!response.ok)throw new Error(response.status===403?"Open the studio from its configured address.":"The saved results could not be loaded or verified. Try again after the run has been checked.");const data=ResultsSchema.parse(await response.json());setState({kind:"ready",data});}).catch(error=>{if(!controller.signal.aborted)setState({kind:"error",message:error instanceof Error?error.message:"Results could not be loaded."});});
    return()=>controller.abort();
  },[revision,savedRequested]);
  const focusEpisode=useCallback((id:string)=>{setEpisode(id);setSelectedId(null);setEmotion("");setView(id?"all":"shortlist");},[]);
  const showSource=(next:"prepared"|"upload")=>{setSource(next);resetSelection();if(next==="prepared")setSavedRequested(true);if(!publicDemo)history.replaceState(null,"",next==="prepared"?"?run=saved":location.pathname);};
  const data=source==="upload"?uploaded:state.kind==="ready"?state.data:null;
  const workspace=data&&<ScoreboardWorkspace data={data} source={source==="prepared"?"saved":"upload"} publicDemo={publicDemo} view={view} episode={episode} emotion={emotion} selectedId={selectedId} setView={setView} setEpisode={setEpisode} setEmotion={setEmotion} setSelectedId={setSelectedId} onRefresh={()=>setRevision(value=>value+1)} onSavedResults={results=>setState({kind:"ready",data:results})}/>;
  return <>
    <a className="skip-link" href="#main">Skip to results</a>
    <header className="topbar"><a href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></a></header>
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
    </main><footer className="footer"><span>promo studio</span><span>Script-based editorial judgments. No video or measured ad performance.</span><span>{publicDemo?"Public demo · Invented screenplay":"Private studio · Download outputs before leaving"}</span></footer>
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
