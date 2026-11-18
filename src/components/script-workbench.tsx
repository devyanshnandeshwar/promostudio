"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {MAX_SCRIPT_BYTES} from "@/lib/contracts";
import {batchPercent,combineResults,compareNames,MANUAL_BATCH_SIZE} from "@/lib/batch-upload";
import type {Results} from "@/lib/results-contract";
import type {UploadOutcome} from "@/lib/upload-contract";
import {AUTO_MODEL} from "@/lib/model-options";
import {createJobClient,JobClientError,readJobIds,saveJobIds} from "@/lib/job-client";
import type {AnalysisJob} from "@/lib/job-contract";
import {ModelPicker} from "./model-picker";
import {isVisible,matchesFilter,revertedAnalysis,settleFailedRun,type RailFilter as Filter} from "@/lib/episode-rail";
import {UiIcon} from "./ui-icon";

type Analysis="idle"|"queued"|"waiting"|"running"|"done"|"failed";
type Row={key:string;file:File|null;jobId?:string;name:string;parse:"pending"|"parsed"|"failed";parseError:string|null;analysis:Analysis;waitUntil:number;error:string|null;outcome:UploadOutcome|null;selected:boolean;progress:string|null;percent:number};
type Loaded={kind:"folder"|"file";title:string;ignored:number;runId:string};
type Item={file:File;path:string};

const jobs=createJobClient();
const plural=(count:number,word:string)=>`${count} ${word}${count===1?"":"s"}`;

async function parseScript(file:File):Promise<{title:string}|{error:string}>{
  if(file.size>MAX_SCRIPT_BYTES)return {error:"Larger than the 256 KiB limit."};
  const bytes=await file.arrayBuffer();
  try{new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return {error:"Not UTF-8 plain text. Export it as UTF-8 and load it again."};}
  const body=new FormData();body.append("file",new File([bytes],file.name,{type:"text/plain"}));
  try{
    const response=await fetch("/api/parse",{method:"POST",body,signal:AbortSignal.timeout(35000)});const data=await response.json().catch(()=>null);
    if(response.ok&&typeof data?.title==="string")return {title:data.title};
    return {error:typeof data?.error?.message==="string"?data.error.message:"The script could not be checked."};
  }catch{return {error:"The studio server could not be reached. Check your connection and try again."};}
}

async function readDropped(entry:FileSystemEntry,prefix:string,out:Item[]):Promise<void>{
  if(entry.isFile){out.push({file:await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject)),path:prefix+entry.name});return;}
  const reader=(entry as FileSystemDirectoryEntry).createReader();
  // readEntries returns children in batches until it returns an empty one.
  for(let batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));batch.length;batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject)))
    for(const child of batch)await readDropped(child,`${prefix}${entry.name}/`,out);
}

function downloadOutputs(outcome:UploadOutcome){const url=URL.createObjectURL(new Blob([JSON.stringify(outcome.archive,null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`promo-studio-upload-${outcome.archive.runId}-outputs.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function downloadAll(loaded:Loaded,rows:Row[]){const url=URL.createObjectURL(new Blob([JSON.stringify({runId:loaded.runId,showTitle:loaded.title,episodes:rows.flatMap(row=>row.outcome?[row.outcome.archive]:[])},null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`promo-studio-${loaded.runId}-all-outputs.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function AnalysisProgress({name,label,percent}:{name:string;label:string;percent:number}){
  return <div className="analysis-meter"><div className="analysis-progress" role="progressbar" aria-label={`Analysing ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% · ${label}`}><span aria-hidden="true" style={{width:`${percent}%`}}/></div><strong aria-hidden="true">{percent}%</strong></div>;
}

// Keep the results workspace beside episode management as scripts finish.
export function ScriptWorkbench({onResults,onFocusEpisode,children}:{onResults:(results:Results|null)=>void;onFocusEpisode:(episodeId:string,mark?:boolean)=>void;children:ReactNode}){
  const [loaded,setLoaded]=useState<Loaded|null>(null);const [rows,setRows]=useState<Row[]>([]);const [notice,setNotice]=useState<string|null>(null);
  const [running,setRunning]=useState(false);const [stopping,setStopping]=useState(false);const [paused,setPaused]=useState<string|null>(null);const [dragging,setDragging]=useState(false);const [now,setNow]=useState(0);const [focusKey,setFocusKey]=useState<string|null>(null);
  const [batch,setBatch]=useState<string[]>([]);const [filter,setFilter]=useState<Filter>("all");
  const [selectedModel,setSelectedModel]=useState(AUTO_MODEL);
  const generation=useRef(0);const stop=useRef(false);const rowsRef=useRef(rows);rowsRef.current=rows;
  const connection=useRef<AbortController|null>(null);
  const folderInput=useRef<HTMLInputElement>(null);const fileInput=useRef<HTMLInputElement>(null);
  const active=running||rows.some(row=>["queued","running"].includes(row.analysis));const waiting=rows.some(row=>row.analysis==="waiting");
  const update=(gen:number,key:string,patch:Partial<Row>)=>{if(gen===generation.current)setRows(current=>current.map(row=>row.key===key?{...row,...patch}:row));};

  useEffect(()=>{
    const controller=new AbortController();connection.current=controller;const gen=generation.current;
    void (async()=>{
      const ids=readJobIds(localStorage);if(!ids.length)return;
      const restored:Row[]=[];
      for(const id of ids){
        try{
          const job=await jobs.get(id,controller.signal);let outcome:UploadOutcome|null=null;
          if(job.state==="succeeded"||job.state==="failed")try{outcome=await jobs.result(id,controller.signal);}catch(error){if(!(error instanceof JobClientError&&error.code==="NO_OUTCOME"))throw error;}
          restored.push({key:id,jobId:id,file:null,name:job.title,parse:"parsed",parseError:null,analysis:job.state==="succeeded"?"done":job.state==="failed"||job.state==="expired"?"failed":"idle",waitUntil:job.recheckAt??job.retryAt??0,error:job.error?.message??null,outcome,selected:false,progress:job.message,percent:job.percent});
        }catch(error){
          if(controller.signal.aborted)return;
          if(error instanceof JobClientError&&["JOB_UNAVAILABLE","JOB_EXPIRED"].includes(error.code))continue;
          restored.push({key:id,jobId:id,file:null,name:"Saved episode",parse:"parsed",parseError:null,analysis:"idle",waitUntil:0,error:null,outcome:null,selected:false,progress:"Connection interrupted. Reconnect to check saved progress.",percent:0});
        }
      }
      if(controller.signal.aborted||gen!==generation.current)return;
      if(!restored.length){saveJobIds(localStorage,[]);setNotice("Previous analysis records expired or were removed from this server. Load your scripts again.");return;}
      rowsRef.current=restored;setRows(restored);setLoaded({kind:restored.length>1?"folder":"file",title:restored.length>1?"Recovered episodes":restored[0]!.name,ignored:0,runId:crypto.randomUUID()});
      const pending=restored.filter(row=>row.analysis==="idle");if(pending.length)void run(pending.map(row=>row.key));
    })();
    return()=>{controller.abort();connection.current?.abort();generation.current++;};
  },[]);
  useEffect(()=>{if(!waiting)return;const tick=()=>setNow(Date.now());tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);},[waiting]);
  useEffect(()=>{
    const finished=rows.filter(row=>row.outcome);const failed=rows.filter(row=>row.analysis==="failed");
    if(!loaded||(!finished.length&&!failed.length)){onResults(null);return;}
    onResults(combineResults({showTitle:loaded.kind==="file"?rows[0]?.name??loaded.title:loaded.title,runId:loaded.runId,total:rows.filter(row=>row.parse==="parsed").length,
      results:finished.map(row=>row.outcome!.results),failures:failed.map(row=>({episode:row.name,code:row.outcome?.error?.code??"ANALYSIS_FAILED"}))}));
  },[rows,loaded,onResults]);

  async function load(items:Item[],droppedName?:string){
    if(active&&!confirm("Analysis is still running. Load these scripts and discard the current results?"))return;
    const runningRow=rowsRef.current.find(row=>row.analysis==="running"||row.analysis==="waiting");if(runningRow?.jobId)void jobs.cancel(runningRow.jobId).catch(()=>{});connection.current?.abort();saveJobIds(localStorage,[]);
    const gen=++generation.current;stop.current=true;setFocusKey(null);onFocusEpisode("");setRunning(false);setStopping(false);setPaused(null);setNotice(null);setBatch([]);setFilter("all");
    const scripts=items.filter(item=>/\.txt$/i.test(item.file.name)).sort((a,b)=>compareNames(a.file.name,b.file.name)||compareNames(a.path,b.path));
    if(!scripts.length){setLoaded(null);setRows([]);setNotice("No .txt scripts were found. Choose a show folder or one UTF-8 .txt episode.");return;}
    const firstPath=items[0]?.path??"";const folder=items.length>1||firstPath.includes("/");
    setLoaded({kind:folder?"folder":"file",title:droppedName??firstPath.split("/")[0]??firstPath,ignored:items.length-scripts.length,runId:crypto.randomUUID()});
    setRows(scripts.map(({file,path})=>({key:path,file,name:file.name.replace(/\.txt$/i,""),parse:"pending",parseError:null,analysis:"idle",waitUntil:0,error:null,outcome:null,selected:false,progress:null,percent:0})));
    for(const {path,file} of scripts){
      if(gen!==generation.current)return;
      const result=await parseScript(file);update(gen,path,"title" in result?{parse:"parsed",name:result.title}:{parse:"failed",parseError:result.error});
    }
  }
  async function drop(event:React.DragEvent){
    event.preventDefault();setDragging(false);
    const entries=[...event.dataTransfer.items].map(item=>item.webkitGetAsEntry()).filter((entry):entry is FileSystemEntry=>entry!==null);
    const items:Item[]=[];for(const entry of entries)await readDropped(entry,"",items);
    void load(items,entries.length===1&&entries[0]?.isDirectory?entries[0].name:entries.length>1?"Dropped scripts":undefined);
  }
  async function stopBatch(){
    stop.current=true;setStopping(true);
    const pending=rowsRef.current.filter(item=>item.jobId&&["running","waiting","queued"].includes(item.analysis));
    try{await Promise.all(pending.map(row=>jobs.cancel(row.jobId!)));}catch{setNotice("Could not confirm the stop with the server. Reconnect before starting another analysis.");}
    finally{connection.current?.abort();}
  }
  async function run(requestedKeys:string[]){
    const keys=requestedKeys.slice(0,MANUAL_BATCH_SIZE);if(!keys.length)return;
    const gen=generation.current;stop.current=false;setPaused(null);setRunning(true);setBatch(keys);
    const controller=new AbortController();connection.current=controller;
    const patch=(key:string,fields:Partial<Row>)=>{rowsRef.current=rowsRef.current.map(row=>row.key===key?{...row,...fields}:row);update(gen,key,fields);};
    const remember=()=>saveJobIds(localStorage,rowsRef.current.flatMap(row=>row.jobId?[row.jobId]:[]));
    let currentKey=keys[0]!;
    const showStatus=(key:string,job:AnalysisJob)=>patch(key,{name:job.title,analysis:job.state==="waiting"?"waiting":job.state==="queued"?"queued":"running",progress:job.message,percent:job.percent,waitUntil:job.recheckAt??job.retryAt??0});
    try{
      // Upload the requested batch before starting it so queued episodes can reconnect after reload.
      for(const key of keys){
        currentKey=key;const row=rowsRef.current.find(item=>item.key===key);if(!row||stop.current||gen!==generation.current)return;
        if(row.analysis==="done"||row.analysis==="failed"&&row.outcome?.error?.code!=="STOPPED"){
          if(!row.file){setNotice("Load this episode’s source file again to start a new analysis. Its saved results are kept.");continue;}
          patch(key,{jobId:undefined});
        }
        const latest=rowsRef.current.find(item=>item.key===key)!;
        if(!latest.jobId){
          if(!latest.file)throw new Error("This job has no saved source. Load the script again.");
          const id=crypto.randomUUID();patch(key,{jobId:id,analysis:"queued",progress:"Saving script for analysis…"});remember();
          const job=await jobs.create(latest.file,selectedModel,id,controller.signal);showStatus(key,job);
        }else {
          try{await jobs.get(latest.jobId,controller.signal);}
          catch(error){if(!(error instanceof JobClientError&&error.code==="JOB_UNAVAILABLE"&&latest.file))throw error;await jobs.create(latest.file,selectedModel,latest.jobId,controller.signal);}
          patch(key,{analysis:"queued"});
        }
      }
      for(const key of keys){
        currentKey=key;if(stop.current||gen!==generation.current)break;
        const row=rowsRef.current.find(item=>item.key===key);if(!row?.jobId||row.analysis==="done")continue;
        await jobs.resume(row.jobId,controller.signal);
        const step=await jobs.watch(row.jobId,controller.signal,job=>showStatus(key,job));
        if(step.kind==="waiting"){patch(key,{analysis:"waiting",progress:step.job.message,waitUntil:step.job.recheckAt??step.job.retryAt??0});setPaused(step.job.message);break;}
        if(step.outcome?.status==="succeeded")patch(key,{analysis:"done",outcome:step.outcome,error:null,percent:100});
        else {patch(key,{...settleFailedRun(row.outcome,step.outcome),error:step.job.error?.message??step.job.message,percent:100});setPaused(step.job.message);break;}
      }
    }catch(error){
      if(gen!==generation.current)return;
      if(stop.current){patch(currentKey,{analysis:"idle",progress:"Stopped. Saved steps can be resumed."});}
      else{const message=error instanceof JobClientError||error instanceof Error&&error.name!=="TypeError"?error.message:"Connection interrupted. Reconnect to check saved progress; completed steps are kept.";
        patch(currentKey,{analysis:"idle",progress:message});setPaused(message);}
    }finally{
      if(gen===generation.current){setRows(current=>current.map(row=>row.analysis==="queued"?{...row,analysis:revertedAnalysis(row)}:row));setRunning(false);setStopping(false);setBatch([]);}
    }
  }

  const parsed=rows.filter(row=>row.parse==="parsed");const parseFailed=rows.filter(row=>row.parse==="failed").length;const parsing=rows.some(row=>row.parse==="pending");
  const remaining=parsed.filter(row=>row.analysis!=="done");const selected=remaining.filter(row=>row.selected);const done=rows.filter(row=>row.analysis==="done").length;
  const failedRows=rows.filter(row=>row.parse==="parsed"&&row.analysis==="failed");
  const visible=rows.filter(row=>isVisible(row,filter));
  const selectable=visible.filter(row=>row.parse==="parsed"&&row.analysis!=="done");
  const next=parsed.filter(row=>row.analysis==="idle").slice(0,MANUAL_BATCH_SIZE);
  const current=rows.find(row=>row.analysis==="running"||row.analysis==="waiting");
  const batchDone=rows.filter(row=>batch.includes(row.key)&&(row.analysis==="done"||row.analysis==="failed")).length;
  const folder=loaded?.kind==="folder";
  const summary=loaded&&[plural(rows.length,"script"),`${parsed.length} parsed`,parseFailed?`${parseFailed} failed`:"",parsing?"checking…":"",loaded.ignored?`${plural(loaded.ignored,"other file")} ignored`:""].filter(Boolean).join(" · ");
  const pickFiles=(list:FileList|null)=>{if(list?.length)void load([...list].map(file=>({file,path:file.webkitRelativePath||file.name})));};
  // The right pane follows the clicked episode, else the first finished one, else the first script.
  const focus=rows.find(row=>row.key===focusKey)??rows.find(row=>row.analysis==="done")??rows[0];
  const focusCuts=focus?.outcome?.results.candidates.length??0;
  const userFocused=focusKey!==null;
  const focusEpisode=userFocused&&focusCuts?focus?.outcome?.archive.episodeId??"":"";
  useEffect(()=>onFocusEpisode(focusEpisode,folder),[focusEpisode,folder,onFocusEpisode]);
  // Report directly so a repeat click re-applies a highlight the user cleared.
  const pick=(row:Row)=>{setFocusKey(row.key);if(row.outcome?.results.candidates.length)onFocusEpisode(row.outcome.archive.episodeId,folder);};
  const analyse=(row:Row)=>{pick(row);void run([row.key]);};
  const parsePill=(row:Row)=>row.parse==="pending"?<span className="status-pill">Parsing…</span>:row.parse==="failed"?<span className="status-pill is-bad">Parse failed</span>:null;
  const analysisPill=(row:Row)=>row.parse!=="parsed"?null:row.analysis==="done"?doneLabel(row)
    :row.analysis==="failed"?<span className="status-pill is-bad">Failed</span>:row.analysis==="running"?<span className="status-pill is-busy">Analysing · {row.percent}%</span>
    :row.analysis==="waiting"?<span className="status-pill is-busy">{row.waitUntil?`Waiting ${Math.max(0,Math.ceil((row.waitUntil-now)/1000))}s`:"Waiting for capacity"}</span>:<span className="status-pill">{row.analysis==="queued"?"Queued":"Not started"}</span>;
  const doneLabel=(row:Row)=>{const cuts=row.outcome?.results.candidates??[];const verified=cuts.filter(cut=>!cut.checkFailures).length;
    return verified||!cuts.length?<span className="status-pill is-ok">Done · {plural(verified,"cut")}</span>:<span className="status-pill is-warn">Done · unverified clip</span>;};
  const download=(row:Row)=>row.outcome&&<button type="button" className="quiet-button" aria-label={`Download outputs for ${row.name}`} onClick={()=>downloadOutputs(row.outcome!)}>Download outputs</button>;

  const verifiedCuts=focus?.outcome?.results.candidates.filter(cut=>!cut.checkFailures).length??0;
  const episodeStatus=!focus?null:focus.parse==="pending"?<span>Checking this script…</span>:focus.parse==="failed"?<span>{focus.parseError}</span>
    :focus.analysis==="idle"?<span>{focus.progress??"Not analysed yet."}</span>:focus.analysis==="queued"?<span>Queued.</span>
    :focus.analysis==="waiting"?<span>{focus.waitUntil?`Waiting ${Math.max(0,Math.ceil((focus.waitUntil-now)/1000))}s for the free-plan cooldown.`:focus.progress??"Waiting for provider capacity."}</span>
    :focus.analysis==="running"?<span>{focus.progress??"Analysing this episode…"}</span>
    :focus.analysis==="failed"?<span>{focus.error??"Analysis could not complete."}</span>
    :!verifiedCuts?<span>No cut passed the source checks.</span>
    :<span>{plural(verifiedCuts,"cut")}</span>;
  const episodeActions=!focus||focus.parse!=="parsed"?null:focus.analysis==="idle"?<button type="button" disabled={running} onClick={()=>analyse(focus)}>{focus.jobId?"Reconnect to analysis":"Analyse this episode"}</button>
    :focus.analysis==="failed"?<><button type="button" disabled={running} onClick={()=>analyse(focus)}>Retry this episode</button>{download(focus)}</>:focus.analysis==="done"?download(focus):null;

  const rowAction=(row:Row)=>{
    if(row.parse!=="parsed")return null;
    if(row.analysis==="idle"||row.analysis==="failed"||row.analysis==="waiting"){const retry=row.analysis==="failed"||!!row.jobId;return <button type="button" className="quiet-button rail-icon" disabled={running} aria-label={`${retry?"Retry":"Analyse"} ${row.name}`} title={`${retry?"Retry":"Analyse"} ${row.name}`} onClick={()=>analyse(row)}><UiIcon name={retry?"retry":"play"}/></button>;}
    // Finished rows keep both actions in the trailing slot so the row never grows.
    if(row.analysis==="done")return <span className="rail-actions">{row.outcome&&<button type="button" className="quiet-button rail-icon" aria-label={`Download ${row.name} outputs`} title={`Download ${row.name} outputs`} onClick={()=>downloadOutputs(row.outcome!)}><UiIcon name="download"/></button>}<button type="button" className="quiet-button rail-icon" disabled={running} aria-label={`Re-analyse ${row.name}`} title={`Re-analyse ${row.name}`} onClick={()=>analyse(row)}><UiIcon name="retry"/></button></span>;
    return null;
  };

  return <section className="workbench" aria-label="Your scripts">
    <div className="workbench-toolbar">
    <div className={["dropzone",loaded&&"is-compact",dragging&&"is-dragging"].filter(Boolean).join(" ")} onDragOver={event=>{event.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={drop}>
      <div><h2>{loaded?"Load different scripts.":"Bring in your scripts."}</h2><p>Drop a show folder or one .txt episode here. UTF-8 plain text, up to 256 KiB per episode. Scripts are checked before any analysis.</p></div>
      <div className="dropzone-actions">
        <button type="button" className={loaded?"quiet-button":undefined} onClick={()=>folderInput.current?.click()}>Choose folder</button>
        <button type="button" className="quiet-button" onClick={()=>fileInput.current?.click()}>Choose file</button>
        {!loaded&&<a className="text-link" href="/examples/night-platform.txt" download>Download an example</a>}
      </div>
      <input ref={folderInput} type="file" hidden aria-label="Show folder" multiple {...{webkitdirectory:""}} onChange={event=>{pickFiles(event.target.files);event.target.value="";}}/>
      <input ref={fileInput} type="file" hidden aria-label="Episode file" accept=".txt,text/plain" onChange={event=>{pickFiles(event.target.files);event.target.value="";}}/>
    </div>
    <ModelPicker value={selectedModel} onChange={setSelectedModel} disabled={running}/>
    </div>
    {paused&&!running&&<div className="run-notice" role="status"><div><strong>Analysis paused.</strong><p>{paused}</p><button type="button" onClick={()=>void run(rowsRef.current.filter(row=>row.analysis!=="done"&&row.jobId).map(row=>row.key))}>Reconnect / resume analysis</button></div></div>}
    {notice&&<div className="upload-error" role="alert"><p>{notice}</p></div>}
    {loaded&&focus?<div className="studio-split">
      <aside className="episode-rail" aria-label="Episodes">
        <div className="workbench-head"><span className="workbench-label">{folder?"Show":"Episode"}</span><h2>{folder?loaded.title:focus.name}</h2><p>{summary}</p></div>
        {folder&&<div className="workbench-actions">
          <div className="batch-buttons"><button type="button" aria-describedby="batch-analysis-help" disabled={running||parsing||(selected.length?false:!next.length)} onClick={()=>{void run((selected.length?selected:next).map(row=>row.key));}}><UiIcon name="play"/>{selected.length?`Analyse selected (${Math.min(selected.length,MANUAL_BATCH_SIZE)})`:`Analyse next batch (${next.length})`}</button>
          {running&&<button type="button" className="quiet-button batch-stop" disabled={stopping} onClick={()=>void stopBatch()}><UiIcon name="pause"/>{stopping?"Stopping…":"Stop analysis"}</button>}
          {failedRows.length>0&&!running&&<button type="button" className="quiet-button" onClick={()=>{void run(failedRows.map(row=>row.key));}}><UiIcon name="retry"/>Retry failed ({Math.min(failedRows.length,MANUAL_BATCH_SIZE)})</button>}</div>
          <p id="batch-analysis-help">Up to {MANUAL_BATCH_SIZE} episodes, one at a time.</p>
        </div>}
        {folder&&paused&&<div className="upload-error" role="alert"><strong>Batch paused.</strong><p>{paused}</p><p>Earlier results and completed steps are kept. Resume the episode when capacity or the connection is available.</p></div>}
        {folder&&<div className="rail-filters" role="group" aria-label="Filter episodes">{(["all","todo","done","failed"] as const).map(which=><button key={which} type="button" className="quiet-button" aria-pressed={filter===which} onClick={()=>setFilter(which)}>{{all:"All",todo:"To do",done:"Done",failed:"Failed"}[which]} {rows.filter(row=>matchesFilter(row,which)).length}</button>)}</div>}
        {folder&&<div className="rail-selection" role="group" aria-label="Episode selection"><label className="rail-select-all"><input type="checkbox" disabled={running||!selectable.length} checked={selectable.length>0&&selectable.every(row=>row.selected)} onChange={event=>{const keys=new Set(selectable.map(row=>row.key));setRows(current=>current.map(row=>keys.has(row.key)?{...row,selected:event.target.checked}:row));}}/>Select all</label>
          <button type="button" className="quiet-button" disabled={running||!selected.length} onClick={()=>setRows(current=>current.map(row=>({...row,selected:false})))}>Clear</button>
        </div>}
        <ol className="rail-list">{visible.map(row=><li key={row.key} className={row===focus?"is-current":undefined}>
          {folder&&<label className="episode-select"><input type="checkbox" aria-label={`Select ${row.name}`} disabled={running||row.parse!=="parsed"||row.analysis==="done"} checked={row.selected} onChange={event=>update(generation.current,row.key,{selected:event.target.checked})}/></label>}
          <button type="button" className="rail-pick" aria-current={row.key===focusKey||undefined} onClick={()=>pick(row)}><span className="rail-name">{row.name}</span><span className="rail-status">{parsePill(row)??analysisPill(row)}</span></button>
          {rowAction(row)}
        </li>)}{!visible.length&&<li className="rail-empty">No episodes match this filter.</li>}</ol>
        {folder&&<div className="rail-footer"><button type="button" className="quiet-button" aria-label="Download all outputs" disabled={!rows.some(row=>row.outcome)} onClick={()=>downloadAll(loaded,rows)}><UiIcon name="download"/>Download all</button></div>}
        <p className="fine-print">Analysis can recover across configured free providers. Refresh to reconnect while server records remain.</p>
      </aside>
      <div className="episode-view">
        <div className="episode-bar"><div><span className="workbench-label">Episode</span><strong>{focus.name}</strong></div><div className="panel-actions">{episodeStatus}{episodeActions}</div></div>
        {focus.analysis==="failed"&&focusCuts>0&&<section className="run-notice" role="alert"><div><strong>Analysis is incomplete. Partial results are available below.</strong><p>{focus.error} These clips stay outside the leaderboard until the episode completes successfully.</p></div></section>}
        {current&&batch.length>0&&<div className="batch-progress"><p>Episode {batchDone+1} of {batch.length} · {current.name} · {current.analysis==="waiting"?current.progress??"Waiting for provider capacity":current.progress??"Waiting for the model response…"}</p><AnalysisProgress name={`${current.name} (episode ${batchDone+1} of ${batch.length})`} label={current.analysis==="waiting"?current.progress??"Waiting for provider capacity":current.progress??"Waiting for the model response"} percent={batchPercent(batchDone,batch.length,current.percent)}/></div>}
        {children}
      </div>
    </div>:<div className="studio-split"><aside className="episode-rail empty-episode-rail" aria-label="Episodes"><h2>Episode library</h2><p>No scripts loaded.</p><p>Choose a show folder to manage episodes together, or a single file to review one episode.</p><p className="fine-print">Your episode list and analysis progress will appear here.</p></aside><div className="episode-view">{children}</div></div>}
    <p className="sr-only" role="status" aria-live="polite">{parsing?"Checking scripts…":current?`${current.name}: ${current.progress??"Analysing…"} ${done} of ${parsed.length} done.`:loaded?`${done} of ${parsed.length} episodes analysed.`:""}</p>
  </section>;
}
