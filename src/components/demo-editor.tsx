"use client";

import {useState,type KeyboardEvent} from "react";
import type {CandidateView} from "@/lib/results-contract";
import {UiIcon} from "./ui-icon";
import styles from "./demo-editor.module.css";

const views=[{id:"cut",label:"Suggested cut"},{id:"emotion",label:"Emotion"},{id:"scores",label:"Scores"},{id:"evidence",label:"Evidence"}] as const;
const rubric=[{key:"hook",label:"Hook"},{key:"cliffhanger",label:"Unresolved ending"},{key:"standaloneClarity",label:"Standalone clarity"},{key:"emotionalProgression",label:"Emotional progression"},{key:"pacing",label:"Pacing"}] as const;
type Event=CandidateView["clipEvents"][number];

// Print a cue’s parenthetical direction separately from the speaker.
const direction=(event:Event)=>event.label.match(/\(([^)]+)\)\s*$/)?.[1];
const seconds=(ms:number)=>`${Math.round(ms/100)/10}s`;

export function DemoEditor({candidate,model,show}:{candidate:CandidateView;model:string;show:string}){
  const [view,setView]=useState<(typeof views)[number]["id"]>("cut");
  const [selectedId,setSelectedId]=useState(candidate.clipEvents[0]?.id??"");
  const events=candidate.clipEvents;
  const selected=events.find(event=>event.id===selectedId)??events[0];
  const showEvidence=(id:string)=>{setSelectedId(id);setView("evidence");};
  const cited=(ids:string[])=>events.filter(event=>ids.includes(event.id));
  // Quote the spoken line where the model's cited evidence has one; fall back to the first cited event.
  const quote=(ids:string[],last:boolean)=>{const list=cited(ids);const spoken=list.filter(event=>event.kind==="dialogue");return (last?spoken.at(-1):spoken[0])??list[0];};
  const hookLine=quote(candidate.hook.eventIds,false);const endLine=quote(candidate.cliffhanger.eventIds,true);
  const role=(id:string)=>candidate.hook.eventIds.includes(id)?"Hook":candidate.cliffhanger.eventIds.includes(id)?"Ending":null;
  const first=events[0];const last=events.at(-1);
  function navigate(event:KeyboardEvent<HTMLButtonElement>,index:number){
    let next=index;
    if(event.key==="ArrowRight")next=(index+1)%views.length;
    else if(event.key==="ArrowLeft")next=(index+views.length-1)%views.length;
    else if(event.key==="Home")next=0;
    else if(event.key==="End")next=views.length-1;
    else return;
    event.preventDefault();const target=views[next]??views[0];setView(target.id);document.getElementById(`demo-tab-${target.id}`)?.focus();
  }
  const moment=(title:string,line:Event|undefined,explanation:string)=><section className={styles.moment}>
    <h3>{title}</h3>
    {line&&<button type="button" className={styles.quote} onClick={()=>showEvidence(line.id)} aria-label={`${title}: inspect source line ${line.sourceLine}`}><span className={styles.quoteText}>{line.text}</span><span className={styles.quoteMeta}>{line.kind==="dialogue"?line.speaker:line.label} · {line.startTimestamp}</span></button>}
    <p>{explanation}</p>
  </section>;

  return <section id="demo-editor" className={styles.editor} aria-label="Recorded studio demo">
    <header className={styles.titlebar}>
      <div className={styles.trafficLights} aria-hidden="true"><i/><i/><i/></div>
      <h2 className={styles.title}><span>{show}</span><span className={styles.episode}> — {candidate.episodeTitle}</span></h2>
      <div className={styles.verdict}><p className={styles.score} aria-label={`AI score ${candidate.scoreTotal} of 25`}><strong>{candidate.scoreTotal}</strong>/25</p><span className={styles.verified}><UiIcon name="check"/>Source checked</span></div>
    </header>
    <div className={styles.workspace}>
      <div className={styles.sourcePane}>
        <div className={styles.paneHeading}><h3>Screenplay</h3><span><span className={styles.range}><code>{candidate.segment.startTimestamp}–{candidate.segment.endTimestamp}</code> · </span>{seconds(candidate.durationMs)} cut · lines {first?.sourceLine}–{last?.sourceLine}</span></div>
        <div className={styles.sourceScroll} role="region" aria-label="Example script editor" tabIndex={0}>
          <ol className={styles.script}>{events.map(event=>{const tag=role(event.id);const note=direction(event);return <li key={event.id}><button type="button" className={styles.line} data-kind={event.kind==="dialogue"?"dialogue":"direction"} aria-label={`Inspect source line ${event.sourceLine}`} aria-pressed={selectedId===event.id} onClick={()=>showEvidence(event.id)}>
            <span className={styles.gutter}><code>{event.startTimestamp}</code>{tag&&<span className={styles.tag}>{tag}</span>}</span>
            {event.kind==="dialogue"?<span className={styles.speech}><span className={styles.cue}>{event.speaker}</span>{note&&<span className={styles.parenthetical}>({note})</span>}<span className={styles.dialogue}>{event.text}</span></span>
              :<span className={styles.action}><span className={styles.kind}>{event.label}</span>{event.text}</span>}
          </button></li>;})}</ol>
        </div>
      </div>
      <div className={styles.inspector}>
        <div className={styles.tabs} role="tablist" aria-label="Explore the recorded demo">{views.map((item,index)=><button type="button" role="tab" id={`demo-tab-${item.id}`} key={item.id} aria-selected={view===item.id} aria-controls={`demo-panel-${item.id}`} tabIndex={view===item.id?0:-1} onClick={()=>setView(item.id)} onKeyDown={event=>navigate(event,index)}>{item.label}</button>)}</div>
        {views.map(item=><div key={item.id} className={styles.panel} id={`demo-panel-${item.id}`} role="tabpanel" aria-labelledby={`demo-tab-${item.id}`} hidden={view!==item.id} tabIndex={0}>
          {item.id==="cut"&&<>{moment("The hook",hookLine,candidate.hook.explanation)}{moment("The unresolved ending",endLine,candidate.cliffhanger.explanation)}<p className={styles.note}>Recorded {model} run · not human reviewed. Check the source before you decide.</p></>}
          {item.id==="emotion"&&<ol className={styles.beats}>{candidate.emotionalBeats.map((beat,index)=>{const at=cited(beat.evidenceEventIds)[0];return <li key={index}><code>{at?.startTimestamp}</code><div><h4>{beat.characterEmotion}</h4><p>Viewer: {beat.viewerResponse}</p>{at&&<button type="button" className={styles.evidenceLink} onClick={()=>showEvidence(at.id)}>Inspect cited source<UiIcon name="arrow-right"/></button>}</div></li>;})}</ol>}
          {item.id==="scores"&&<><dl className={styles.scores}>{rubric.map(row=><div key={row.key}><dt>{row.label}</dt><dd><span className={styles.meter} aria-hidden="true">{[1,2,3,4,5].map(step=><i key={step} data-on={step<=candidate.scores[row.key]||undefined}/>)}</span>{candidate.scores[row.key]}<span>/5</span></dd></div>)}<div className={styles.scoreTotal}><dt>Total</dt><dd>{candidate.scoreTotal}<span>/25</span></dd></div></dl><p className={styles.note}>Five criteria, equal weight. Editorial judgments by {model}, not engagement predictions.</p></>}
          {item.id==="evidence"&&selected&&<div className={styles.evidence}><p className={styles.evidenceMeta}><strong>Line {selected.sourceLine}</strong><code>{selected.startTimestamp}–{selected.endTimestamp}</code></p><p className={styles.evidenceLabel}>{selected.label}</p><blockquote>{selected.text}</blockquote>{role(selected.id)&&<p className={styles.citedBy}><UiIcon name="check"/>Cited by the {role(selected.id)==="Hook"?"opening hook":"unresolved ending"}</p>}<p className={styles.note}>Select any line in the screenplay to see its original timing and text.</p></div>}
        </div>)}
      </div>
    </div>
  </section>;
}
