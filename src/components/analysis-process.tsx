"use client";

import {useEffect,useRef,useState} from "react";
import {UiIcon} from "./ui-icon";
import styles from "@/app/landing.module.css";

const stages=[
  {icon:"file",title:"Read the script",text:"Parse dialogue, action, camera and sound into timestamped events. Keep every event tied to its original source line."},
  {icon:"search",title:"Find possible cuts",text:"The selected model examines script windows and proposes continuous 20–60 second clips with an opening hook and an unresolved ending."},
  {icon:"check",title:"Check the evidence",text:"Code checks the cited events, duration and boundaries. Cuts that split dialogue or rely on evidence outside the clip fail the source checks."},
  {icon:"emotion",title:"Review the clip alone",text:"A separate AI pass reads only the selected events. It reassesses clarity, emotional progression and the ending without the surrounding story."},
  {icon:"rank",title:"Build the shortlist",text:"Eligible clips are ordered by their total score. Near-duplicate cuts from the same episode are suppressed, keeping distinct alternatives inspectable."},
  {icon:"review",title:"Make the editorial call",text:"Inspect the source and record an approval or rejection. Human decisions affect eligibility; they do not rewrite the model’s scores."},
] as const;

export function AnalysisProcess(){
  const [stage,setStage]=useState(0);
  const [playing,setPlaying]=useState(true);
  const [visible,setVisible]=useState(false);
  const [reducedMotion,setReducedMotion]=useState(false);
  const section=useRef<HTMLElement>(null);
  useEffect(()=>{
    const preference=matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference=()=>{setReducedMotion(preference.matches);if(preference.matches)setPlaying(false);};
    updatePreference();preference.addEventListener("change",updatePreference);
    let inView=false;const updateVisibility=()=>setVisible(inView&&!document.hidden);
    const observer=new IntersectionObserver(entries=>{inView=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.15);updateVisibility();},{threshold:.15});
    if(section.current)observer.observe(section.current);
    document.addEventListener("visibilitychange",updateVisibility);
    return()=>{observer.disconnect();preference.removeEventListener("change",updatePreference);document.removeEventListener("visibilitychange",updateVisibility);};
  },[]);
  useEffect(()=>{
    if(!playing||!visible||reducedMotion)return;
    if(stage===stages.length-1){setPlaying(false);return;}
    const timer=setTimeout(()=>setStage(current=>Math.min(current+1,stages.length-1)),2400);
    return()=>clearTimeout(timer);
  },[playing,visible,reducedMotion,stage]);
  const selectStage=(index:number)=>{setStage(index);setPlaying(false);};
  const togglePlayback=()=>{if(stage===stages.length-1){setStage(0);setPlaying(true);}else setPlaying(current=>!current);};
  const currentStage=stages[stage]??stages[0];
  return <section ref={section} id="analysis-process" className={styles.process} aria-labelledby="process-title">
    <div className={styles.processHeading}><h2 id="process-title">From script to shortlist.<br/><em>Every step has a reason.</em></h2><p>The model proposes and interprets. Code checks the evidence and ranks eligible cuts. You decide what belongs in the edit.</p></div>
    <div className={styles.processPlayback}>
      <div><strong>Illustrated walkthrough</strong><p>{reducedMotion?"Reduced motion is on. Choose a stage or use Next stage.":"The line pauses at each stage. This is an illustration, not a live analysis."}</p></div>
      <div className={styles.processControls}><button type="button" onClick={togglePlayback} disabled={reducedMotion}><UiIcon name={playing?"pause":"play"}/>{stage===stages.length-1?"Replay walkthrough":playing?"Pause walkthrough":"Play walkthrough"}</button><button type="button" disabled={stage===stages.length-1} onClick={()=>selectStage(stage+1)}>Next stage<UiIcon name="arrow-right"/></button></div>
    </div>
    <p className={styles.processCurrent}>Stage {stage+1} of {stages.length}: <strong>{currentStage.title}</strong></p>
    <div className={styles.processTimeline}>
      <div className={styles.processProgress} role="progressbar" aria-label="Illustrated analysis progress" aria-valuemin={1} aria-valuemax={stages.length} aria-valuenow={stage+1} aria-valuetext={`Stage ${stage+1} of ${stages.length}: ${currentStage.title}`}><span className={styles.processFill} style={{transform:`scaleX(${stage/(stages.length-1)})`}}/>{stages.map((item,index)=><i key={item.title} className={styles.processStop} data-reached={index<=stage} style={{left:`${index/(stages.length-1)*100}%`}} aria-hidden="true"/>)}</div>
      <ol className={styles.processFlow} aria-label="AI analysis process">{stages.map((item,index)=><li key={item.title} aria-current={index===stage?"step":undefined} data-stage={index===stage?"current":index<stage?"complete":"upcoming"}><div className={styles.processNode}><button type="button" className={styles.processStage} aria-label={`Show stage ${index+1}: ${item.title}`} aria-pressed={index===stage} onClick={()=>selectStage(index)}><UiIcon name={item.icon}/></button><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ol>
    </div>
    <div className={styles.processNotes}>
      <section><h3><UiIcon name="emotion"/>How emotion is interpreted</h3><p>Each emotional beat cites events inside the clip. Its timing comes from those events, so the progression stays anchored to the script.</p><p>Character emotion and possible viewer response are described separately. They are interpretations, not measured audience reactions.</p></section>
      <section><h3><UiIcon name="rank"/>How the ranking works</h3><p>Five equal-weight criteria receive 1–5 points each, for a total out of 25.</p><ul className={styles.rubricList}><li>Hook</li><li>Unresolved ending</li><li>Standalone clarity</li><li>Emotional progression</li><li>Pacing</li></ul><p>Eligibility comes first: the clip must make sense on its own and retain an unresolved ending. Human-rejected clips are excluded; sexual or suggestive flags require approval. Cuts from the same episode are treated as duplicates when their shared time covers at least 70% of their combined span.</p></section>
    </div>
    <p className={styles.processDisclaimer}>These are script-based editorial judgments. A score is not an engagement prediction, and the analysis does not verify finished video.</p>
  </section>;
}
