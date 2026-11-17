"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {MAX_SCRIPT_BYTES} from "@/lib/contracts";
import {analyzeOnce,combineResults,compareNames,type AnalysisStep} from "@/lib/batch-upload";
import type {Results} from "@/lib/results-contract";
import type {UploadOutcome} from "@/lib/upload-contract";

type Analysis="idle"|"queued"|"waiting"|"running"|"done"|"failed";
type Row={key:string;file:File;name:string;parse:"pending"|"parsed"|"failed";parseError:string|null;analysis:Analysis;waitUntil:number;error:string|null;outcome:UploadOutcome|null;selected:boolean};
type Loaded={kind:"folder"|"file";title:string;ignored:number;runId:string};
type Item={file:File;path:string};

const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const plural=(count:number,word:string)=>`${count} ${word}${count===1?"":"s"}`;

async function parseScript(file:File):Promise<{title:string}|{error:string}>{
  if(file.size>MAX_SCRIPT_BYTES)return {error:"Larger than the 256 KiB limit."};
  const bytes=await file.arrayBuffer();
  try{new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return {error:"Not UTF-8 plain text. Export it as UTF-8 and load it again."};}
  const body=new FormData();body.append("file",new File([bytes],file.name,{type:"text/plain"}));
  try{
    const response=await fetch("/api/parse",{method:"POST",body});const data=await response.json().catch(()=>null);
    if(response.ok&&typeof data?.title==="string")return {title:data.title};
    return {error:typeof data?.error?.message==="string"?data.error.message:"The script could not be checked."};
  }catch{return {error:"The local server could not be reached. Check that the app is still running."};}
}

async function readDropped(entry:FileSystemEntry,prefix:string,out:Item[]):Promise<void>{
  if(entry.isFile){out.push({file:await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject)),path:prefix+entry.name});return;}
  const reader=(entry as FileSystemDirectoryEntry).createReader();
  // readEntries returns children in batches until it returns an empty one.
  for(let batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));batch.length;batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject)))
    for(const child of batch)await readDropped(child,`${prefix}${entry.name}/`,out);
}

function downloadOutputs(outcome:UploadOutcome){const url=URL.createObjectURL(new Blob([JSON.stringify(outcome.archive,null,2)+"\n"],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=`promo-studio-upload-${outcome.archive.runId}-outputs.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

// children: the results workspace, shown full width before scripts load and beside the episode list after.
export function ScriptWorkbench({onResults,onFocusEpisode,children}:{onResults:(results:Results|null)=>void;onFocusEpisode:(episodeId:string)=>void;children:ReactNode}){
  const [loaded,setLoaded]=useState<Loaded|null>(null);const [rows,setRows]=useState<Row[]>([]);const [notice,setNotice]=useState<string|null>(null);
  const [running,setRunning]=useState(false);const [stopping,setStopping]=useState(false);const [paused,setPaused]=useState<string|null>(null);const [dragging,setDragging]=useState(false);const [now,setNow]=useState(0);const [focusKey,setFocusKey]=useState<string|null>(null);
  const generation=useRef(0);const stop=useRef(false);const rowsRef=useRef(rows);rowsRef.current=rows;
  const folderInput=useRef<HTMLInputElement>(null);const fileInput=useRef<HTMLInputElement>(null);
  const active=rows.some(row=>["queued","waiting","running"].includes(row.analysis));const waiting=rows.some(row=>row.analysis==="waiting");
  const update=(gen:number,key:string,patch:Partial<Row>)=>{if(gen===generation.current)setRows(current=>current.map(row=>row.key===key?{...row,...patch}:row));};

  useEffect(()=>{if(!active)return;const warn=(event:BeforeUnloadEvent)=>event.preventDefault();addEventListener("beforeunload",warn);return()=>removeEventListener("beforeunload",warn);},[active]);
  useEffect(()=>{if(!waiting)return;const tick=()=>setNow(Date.now());tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);},[waiting]);
  useEffect(()=>{
    const finished=rows.filter(row=>row.outcome);const failed=rows.filter(row=>row.analysis==="failed");
    if(!loaded||(!finished.length&&!failed.length)){onResults(null);return;}
    onResults(combineResults({showTitle:loaded.kind==="file"?rows[0]?.name??loaded.title:loaded.title,runId:loaded.runId,total:rows.filter(row=>row.parse==="parsed").length,
      results:finished.map(row=>row.outcome!.results),failures:failed.map(row=>({episode:row.name,code:row.outcome?.error?.code??"ANALYSIS_FAILED"}))}));
  },[rows,loaded,onResults]);

  async function load(items:Item[],droppedName?:string){
    if(active&&!confirm("Analysis is still running. Load these scripts and discard the current results?"))return;
    const gen=++generation.current;stop.current=true;setFocusKey(null);setRunning(false);setStopping(false);setPaused(null);setNotice(null);
    const scripts=items.filter(item=>/\.txt$/i.test(item.file.name)).sort((a,b)=>compareNames(a.file.name,b.file.name)||compareNames(a.path,b.path));
    if(!scripts.length){setLoaded(null);setRows([]);setNotice("No .txt scripts were found. Choose a show folder or one UTF-8 .txt episode.");return;}
    const firstPath=items[0]?.path??"";const folder=items.length>1||firstPath.includes("/");
    setLoaded({kind:folder?"folder":"file",title:droppedName??firstPath.split("/")[0]??firstPath,ignored:items.length-scripts.length,runId:crypto.randomUUID()});
    setRows(scripts.map(({file,path})=>({key:path,file,name:file.name.replace(/\.txt$/i,""),parse:"pending",parseError:null,analysis:"idle",waitUntil:0,error:null,outcome:null,selected:false})));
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
  async function run(keys:string[]){
    if(!keys.length)return;
    const gen=generation.current;stop.current=false;setPaused(null);setRunning(true);let pausedBy:string|null=null;
    setRows(current=>current.map(row=>keys.includes(row.key)?{...row,analysis:"queued",error:null}:row));
    for(const key of keys){
      const row=rowsRef.current.find(item=>item.key===key);if(stop.current||gen!==generation.current||!row)break;
      let step:AnalysisStep;
      while(true){
        update(gen,key,{analysis:"running"});step=await analyzeOnce(row.file);if(step.kind!=="wait")break;
        update(gen,key,{analysis:"waiting",waitUntil:Date.now()+step.seconds*1000});
        for(let left=step.seconds;left>0&&!stop.current&&gen===generation.current;left--)await sleep(1000);
        if(stop.current||gen!==generation.current)break;
      }
      if(gen!==generation.current)return;
      if(step.kind==="wait"){update(gen,key,{analysis:"idle"});break;}
      if(step.kind==="stop"){pausedBy=step.message;update(gen,key,{analysis:"queued"});break;}
      update(gen,key,step.kind==="done"?{analysis:"done",outcome:step.outcome,error:null}:{analysis:"failed",outcome:step.outcome,error:step.message});
    }
    if(gen!==generation.current)return;
    // A pause keeps the rest queued for Resume; a user stop returns them to Not started.
    if(pausedBy)setPaused(pausedBy);else setRows(current=>current.map(row=>row.analysis==="queued"?{...row,analysis:"idle"}:row));
    setRunning(false);setStopping(false);
  }

  const parsed=rows.filter(row=>row.parse==="parsed");const parseFailed=rows.filter(row=>row.parse==="failed").length;const parsing=rows.some(row=>row.parse==="pending");
  const remaining=parsed.filter(row=>row.analysis!=="done");const selected=remaining.filter(row=>row.selected);const done=rows.filter(row=>row.analysis==="done").length;
  const current=rows.find(row=>row.analysis==="running"||row.analysis==="waiting");
  const folder=loaded?.kind==="folder";
  const summary=loaded&&[plural(rows.length,"script"),`${parsed.length} parsed`,parseFailed?`${parseFailed} failed`:"",parsing?"checking…":"",loaded.ignored?`${plural(loaded.ignored,"other file")} ignored`:""].filter(Boolean).join(" · ");
  const pickFiles=(list:FileList|null)=>{if(list?.length)void load([...list].map(file=>({file,path:file.webkitRelativePath||file.name})));};
  // The right pane follows the clicked episode, else the first finished one, else the first script.
  const focus=rows.find(row=>row.key===focusKey)??rows.find(row=>row.analysis==="done")??rows[0];
  const focusCuts=focus?.outcome?.results.candidates.length??0;
  const focusEpisode=focus?.analysis==="done"&&focusCuts?focus.outcome?.archive.episodeId??"":"";
  useEffect(()=>onFocusEpisode(focusEpisode),[focusEpisode,onFocusEpisode]);
  const analyse=(row:Row)=>{setFocusKey(row.key);void run([row.key]);};
  const parsePill=(row:Row)=>row.parse==="pending"?<span className="status-pill">Parsing…</span>:row.parse==="parsed"?<span className="status-pill is-ok">Parsed</span>:<span className="status-pill is-bad">Parse failed</span>;
  const analysisPill=(row:Row)=>row.parse!=="parsed"?null:row.analysis==="done"?doneLabel(row)
    :row.analysis==="failed"?<span className="status-pill is-bad">Failed</span>:row.analysis==="running"?<span className="status-pill is-busy">Analysing…</span>
    :row.analysis==="waiting"?<span className="status-pill is-busy">Waiting {Math.max(0,Math.ceil((row.waitUntil-now)/1000))}s</span>:<span className="status-pill">{row.analysis==="queued"?"Queued":"Not started"}</span>;
  const doneLabel=(row:Row)=>{const cuts=row.outcome?.results.candidates??[];const verified=cuts.filter(cut=>!cut.checkFailures).length;
    return verified||!cuts.length?<span className="status-pill is-ok">Done · {plural(verified,"cut")}</span>:<span className="status-pill is-warn">Done · unverified clip</span>;};
  const download=(row:Row)=>row.outcome&&<button type="button" className="quiet-button" aria-label={`Download outputs for ${row.name}`} onClick={()=>downloadOutputs(row.outcome!)}>Download outputs</button>;

  return <section className="workbench" aria-label="Your scripts">
    <div className={["dropzone",loaded&&"is-compact",dragging&&"is-dragging"].filter(Boolean).join(" ")} onDragOver={event=>{event.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={drop}>
      <div><h2>{loaded?"Load different scripts.":"Bring in your scripts."}</h2><p>Drop a show folder or one .txt episode here. UTF-8 plain text, up to 256 KiB per episode. Scripts are checked on this computer before any analysis.</p></div>
      <div className="dropzone-actions">
        <button type="button" className={loaded?"quiet-button":undefined} onClick={()=>folderInput.current?.click()}>Choose folder</button>
        <button type="button" className="quiet-button" onClick={()=>fileInput.current?.click()}>Choose file</button>
        {!loaded&&<a className="text-link" href="/examples/night-platform.txt" download>Download an example</a>}
      </div>
      <input ref={folderInput} type="file" hidden aria-label="Show folder" multiple {...{webkitdirectory:""}} onChange={event=>{pickFiles(event.target.files);event.target.value="";}}/>
      <input ref={fileInput} type="file" hidden aria-label="Episode file" accept=".txt,text/plain" onChange={event=>{pickFiles(event.target.files);event.target.value="";}}/>
    </div>
    {notice&&<div className="upload-error" role="alert"><p>{notice}</p></div>}
    {loaded&&focus?<div className="studio-split">
      <aside className="episode-rail" aria-label="Episodes">
        <div className="workbench-head"><span className="workbench-label">{folder?"Show":"Episode"}</span><h2>{folder?loaded.title:focus.name}</h2><p>{summary}</p></div>
        {folder&&<div className="workbench-actions">
          <button type="button" disabled={running||parsing||!remaining.length} onClick={()=>void run(remaining.map(row=>row.key))}>Analyse all</button>
          {running?<button type="button" className="quiet-button" disabled={stopping} onClick={()=>{stop.current=true;setStopping(true);}}>{stopping?"Stopping after current…":"Stop after current"}</button>
            :<button type="button" className="quiet-button" disabled={!selected.length} onClick={()=>void run(selected.map(row=>row.key))}>Analyse selected ({selected.length})</button>}
          <p>{remaining.length?`${plural(remaining.length,"episode")} left · at least ${plural(remaining.length,"minute")} on the free plan`:parsed.length?"Every parsed episode is analysed.":""}</p>
        </div>}
        {paused&&<div className="upload-error" role="alert"><strong>Analysis paused.</strong><p>{paused}</p><button type="button" className="quiet-button" disabled={running} onClick={()=>void run(rows.filter(row=>row.analysis==="queued").map(row=>row.key))}>Resume</button></div>}
        {folder&&<label className="rail-select-all"><input type="checkbox" disabled={running||!remaining.length} checked={remaining.length>0&&selected.length===remaining.length} onChange={event=>{const keys=new Set(remaining.map(row=>row.key));setRows(current=>current.map(row=>keys.has(row.key)?{...row,selected:event.target.checked}:row));}}/>Select all left to analyse</label>}
        <ol className="rail-list">{rows.map(row=><li key={row.key} className={row===focus?"is-current":undefined}>
          {folder&&<input type="checkbox" aria-label={`Select ${row.name}`} disabled={running||row.parse!=="parsed"||row.analysis==="done"} checked={row.selected} onChange={event=>update(generation.current,row.key,{selected:event.target.checked})}/>}
          <button type="button" className="rail-pick" aria-current={row===focus||undefined} onClick={()=>setFocusKey(row.key)}><span className="rail-name">{row.name}</span><span className="rail-status">{parsePill(row)}{analysisPill(row)}</span></button>
          {row.parse==="parsed"&&(row.analysis==="idle"||row.analysis==="failed")&&<button type="button" className="quiet-button rail-action" disabled={running} aria-label={`${row.analysis==="failed"?"Retry":"Analyse"} ${row.name}`} onClick={()=>analyse(row)}>{row.analysis==="failed"?"Retry":"Analyse"}</button>}
        </li>)}</ol>
        <p className="fine-print">Analysis uses Google’s Gemini on a confirmed free tier. Keep this page open while it runs.</p>
      </aside>
      <div className="episode-view">
        {focus.analysis==="done"&&focusCuts>0?<>
          <div className="episode-bar"><div><span className="workbench-label">Episode</span><strong>{focus.name}</strong></div>{download(focus)}</div>
          {children}
        </>:<section className="state-panel episode-panel" aria-label={`${focus.name} status`}>
          <span className="workbench-label">Episode</span><h2>{focus.name}</h2>
          {focus.parse==="pending"?<p>Checking this script…</p>
            :focus.parse==="failed"?<><p><strong>This script could not be parsed.</strong></p><p>{focus.parseError}</p><p>Fix the file and load it again. It cannot be analysed until it parses.</p></>
            :focus.analysis==="failed"?<><p><strong>Analysis could not complete.</strong></p><p>{focus.error}</p><div className="panel-actions"><button type="button" disabled={running} onClick={()=>analyse(focus)}>Retry this episode</button>{download(focus)}</div></>
            :focus.analysis==="done"?<><p><strong>Analysed. No cut passed the source checks.</strong></p><p>The model’s suggestions for this episode were not supported by its script events, so nothing is recommended. Its raw outputs are available for inspection.</p><div className="panel-actions">{download(focus)}</div></>
            :focus.analysis==="idle"?<><p>Not analysed yet. Its promo cuts, story beats and source evidence will appear here.</p><div className="panel-actions"><button type="button" disabled={running} onClick={()=>analyse(focus)}>Analyse this episode</button></div></>
            :<p>{focus.analysis==="running"?"Analysing this episode and checking its source evidence. This can take a few minutes.":focus.analysis==="waiting"?"Waiting for the free-plan cooldown before this episode starts.":"Queued. It starts when the episodes ahead of it finish."}</p>}
        </section>}
      </div>
    </div>:children}
    <p className="sr-only" role="status" aria-live="polite">{parsing?"Checking scripts…":current?`Analysing ${current.name}. ${done} of ${parsed.length} done.`:loaded?`${done} of ${parsed.length} episodes analysed.`:""}</p>
  </section>;
}
