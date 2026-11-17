"use client";

import {useRef,useState} from "react";
import {MAX_SCRIPT_BYTES} from "@/lib/contracts";
import {readUploadResponse,type UploadOutcome} from "@/lib/upload-contract";

type Stage="idle"|"reading"|"validating"|"analyzing";
export function EpisodeUpload({onStart,onComplete,onBusyChange,publicDemo=false}:{onStart:()=>void;onComplete:(outcome:UploadOutcome)=>void;onBusyChange:(busy:boolean)=>void;publicDemo?:boolean}){
  const [file,setFile]=useState<File|null>(null);const [stage,setStage]=useState<Stage>("idle");const [error,setError]=useState<string|null>(null);const [outcome,setOutcome]=useState<UploadOutcome|null>(null);const active=useRef(false);
  const busy=stage!=="idle";
  async function submit(event:React.SubmitEvent<HTMLFormElement>){
    event.preventDefault();if(active.current)return;
    if(!file){setError("Choose one .txt screenplay first.");return;}
    if(!/\.txt$/i.test(file.name)||file.size>MAX_SCRIPT_BYTES){setError("Choose a UTF-8 .txt file no larger than 256 KiB.");return;}
    active.current=true;setError(null);setOutcome(null);setStage("reading");onBusyChange(true);onStart();
    try{
      const bytes=await file.arrayBuffer();try{new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{throw new Error("Export this file as UTF-8 plain text and try again.");}
      setStage("validating");const body=new FormData();body.append("file",new File([bytes],file.name,{type:"text/plain"}));
      const response=await fetch("/api/analyze",{method:"POST",body,signal:AbortSignal.timeout(660_000)});
      const result=await readUploadResponse(response,()=>setStage("analyzing"));setOutcome(result);onComplete(result);if(result.status==="failed")setError(result.error.message);
    }catch(cause){setError(cause instanceof Error&&!['TimeoutError','AbortError','TypeError'].includes(cause.name)?cause.message:"The analysis connection stopped or timed out. Check the connection and local run before retrying; an earlier attempt may still be finishing.");}
    finally{active.current=false;setStage("idle");onBusyChange(false);}
  }
  function downloadArchive(){if(!outcome)return;const url=URL.createObjectURL(new Blob([JSON.stringify(outcome.archive,null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`kuku-upload-${outcome.archive.runId}-outputs.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <section className="episode-upload" aria-label="Analyze a new episode">
    <form onSubmit={submit}>
      <div className="upload-copy"><h2>{publicDemo?"Reanalyze the public example.":"Bring another story."}</h2><p>{publicDemo?"Download Night Platform below, then upload that unchanged file. Other scripts are rejected before analysis; use the local app for your own episodes.":"Upload one timestamped episode. Its results stay separate from the prepared show."}</p><p className="fine-print">Live analysis requires Groq’s hosted open-weight model on a confirmed Free Plan. Paid inference is disabled. Keep this page open; analysis may take several minutes.</p></div>
      <div className="upload-controls"><label htmlFor="episode-file">Episode screenplay</label><input id="episode-file" type="file" accept=".txt,text/plain" disabled={busy} onChange={event=>{setFile(event.target.files?.[0]??null);setError(null);}}/><p className="fine-print">UTF-8 .txt · up to 256 KiB · 2,000 timed events</p><button type="submit" disabled={busy||!file}>{busy?"Analysis in progress…":"Analyze episode"}</button><a className="text-link" href="/examples/night-platform.txt" download>Download an invented example</a></div>
    </form>
    {busy&&<p className="upload-progress" role="status" aria-live="polite">{stage==="reading"?"Reading the selected file…":stage==="validating"?"Validating screenplay format and limits…":"Analyzing the uploaded episode and checking source evidence…"}</p>}
    {error&&<div className="upload-error" role="alert"><strong>Analysis could not complete.</strong><p>{error}</p><p>Choose the file again or retry when the issue is resolved. {publicDemo?"The recorded demo remains available.":"The prepared show has not been replaced."}</p></div>}
    {outcome&&<div className="upload-export"><p><strong>Last upload: {outcome.results.showTitle}</strong><br/>{outcome.status==="succeeded"?`${outcome.results.candidates.length} source-checked candidates retained. No human approval is implied.`:"This is a failed, incomplete analysis. Available outputs remain inspectable."}</p><button className="quiet-button" onClick={downloadArchive}>Download analysis outputs</button><p className="fine-print">{publicDemo?"Download before leaving. Temporary server records can disappear when the demo restarts.":"Download before leaving. Temporary records stay private on this computer and are removed after 24 hours during the next upload."}</p></div>}
    <details className="format-help"><summary>Required screenplay format</summary><p>Use global episode timestamps in MM:SS.mmm. Every scene and event needs explicit start/end times. Dialogue, ACTION, CAMERA and SOUND FX entries are supported. PDF, DOCX, subtitles and prose without timestamps are not supported.</p><pre>{`EPISODE NUMBER: Your Show — Episode 1
--- SCRIPT START ---
SCENE 01
Scene start: 00:00.000
Scene end: 00:30.000
**ACTION:**
Start: (00:00.000) | End: (00:30.000)
Describe what happens during this interval.
--- SCRIPT END ---`}</pre></details>
  </section>;
}
