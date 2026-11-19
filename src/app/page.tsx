import type {Metadata} from "next";
import Link from "next/link";
import styles from "./landing.module.css";
import {AnalysisProcess} from "@/components/analysis-process";
import {UiIcon} from "@/components/ui-icon";
import {DemoEditor} from "@/components/demo-editor";
import {landingDemoResults,LANDING_SHOW_TITLE} from "@/lib/public-demo";

export const metadata:Metadata={
  title:"Promo Studio · Find the moment",
  description:"Turn timestamped screenplays into source-backed promo cuts, ready for your editorial review.",
};

export default function Home(){
  const demo=landingDemoResults();
  const candidate=demo.candidates[0];
  return <div className={styles.landing}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className={styles.header}>
      <Link href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></Link>
    </header>
    <main id="main" tabIndex={-1}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <h1 id="hero-title">Find the moment.<br/><em>Make them watch.</em></h1>
        <div className={styles.heroBottom}>
          <p>Turn timestamped screenplays into 20–60 second promo cuts. Compare the opening hook, emotional turn and unresolved ending, with the source beside every suggestion.</p>
          <Link className={styles.primary} href="/studio">Open studio <UiIcon name="arrow-right"/></Link>
        </div>
        <aside className={styles.judgeAccess} aria-label="Judge access">
          <strong>Judge access</strong>
          <span>Username <code>studio</code></span>
          <span>Password <code>promos.studio</code></span>
        </aside>
        {candidate&&<DemoEditor candidate={candidate} model={demo.model} show={LANDING_SHOW_TITLE}/>}
      </section>
      <section id="how-it-works" className={styles.workflow} aria-labelledby="workflow-title">
        <div className={styles.workflowIntro}><h2 id="workflow-title">Less searching.<br/><em>More story.</em></h2><p>A shortlist you can question, compare and take into your edit. Every suggestion stays connected to the lines that support it.</p><p>Work across a show folder or focus on one episode. Inspect the evidence, record your decision, then export the details you need.</p><a className={styles.example} href="/examples/broken-soldier-episodes-1-10.zip" download>Download an example screenplay <UiIcon name="download"/></a></div>
        <ol className={styles.steps}>
          <li><span className={styles.stepNumber} aria-hidden="true">01</span><div><h3>Start with the script.</h3><p>Load a show folder or one timestamped .txt episode. Choose an available free model and analyse an episode or a small batch. Dialogue, action and scene timing give the analysis its starting point.</p></div></li>
          <li><span className={styles.stepNumber} aria-hidden="true">02</span><div><h3>Find the cut worth keeping.</h3><p>Compare suggested 20–60 second cuts in the scoreboard. Open a clip to inspect its hook, emotional progression and unresolved ending against the original script. Scores guide the comparison; you make the editorial call.</p></div></li>
          <li><span className={styles.stepNumber} aria-hidden="true">03</span><div><h3>Take it into your edit.</h3><p>Record an approval or rejection with a source-based note. Download the review JSON with timestamps, scores and original script events as a reference for your edit. These are script suggestions; finished video still needs review.</p></div></li>
        </ol>
      </section>
      <AnalysisProcess/>
      <section className={styles.closing} aria-labelledby="closing-title"><div><h2 id="closing-title">Your next promo<br/>is already <em>in the story.</em></h2><p>Start with your scripts, or explore the downloadable example. Keep the strongest moments and the evidence behind them.</p></div><Link className={styles.primary} href="/studio">Explore the studio <UiIcon name="arrow-right"/></Link></section>
    </main>
    <footer className={styles.footer}>
      <div className={styles.footerMain}>
        <div className={styles.footerAbout}><Link href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></Link><p>A workspace for finding the moments worth a closer look. Compare script-backed cuts, inspect the evidence and bring your editorial judgment.</p></div>
        <nav aria-label="Explore Promo Studio"><h2>Explore</h2><Link href="/studio">Open studio <UiIcon name="arrow-right"/></Link><a href="#how-it-works">How it works</a><a href="#analysis-process">The analysis process</a></nav>
        <nav aria-label="Example resources"><h2>Try the example</h2><Link href="/studio?run=saved">Open saved show run <UiIcon name="arrow-right"/></Link><a href="/examples/broken-soldier-episodes-1-10.zip" download>Download screenplay <UiIcon name="download"/></a><a href="/demo/broken-soldier-episodes-1-10-outputs.json" download>Recorded AI outputs (10 episodes) <UiIcon name="download"/></a><p>Episodes 1–10 of I Married a Broken Soldier. He Was a Duke.</p></nav>
      </div>
      <div className={styles.footerBottom}><p>Built for editorial judgment. Every cut needs a human eye.</p><a href="#hero-title">Back to top <UiIcon name="arrow-up"/></a></div>
    </footer>
  </div>;
}
