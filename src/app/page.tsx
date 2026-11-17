import type {Metadata} from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./landing.module.css";

export const metadata:Metadata={
  title:"Promo Studio · Find the moment",
  description:"Turn timestamped screenplays into source-backed promo cuts, ready for your editorial review.",
};

export default function Home(){
  return <div className={styles.landing}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className={styles.header}>
      <Link href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></Link>
      <nav aria-label="Main navigation"><a className={styles.navLink} href="#how-it-works">How it works</a><Link className={styles.navCta} href="/studio">Open studio <span aria-hidden="true">↗</span></Link></nav>
    </header>
    <main id="main" tabIndex={-1}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <p className={styles.eyebrow}>Good stories deserve a great first impression.</p>
        <h1 id="hero-title">Find the moment.<br/><em>Make them watch.</em></h1>
        <div className={styles.heroBottom}>
          <p>Turn timestamped screenplays into source-backed promo cuts, ready for your editorial review.</p>
          <div className={styles.actions}><Link className={styles.primary} href="/studio">Open studio <span aria-hidden="true">↗</span></Link><a className={styles.secondary} href="#how-it-works">See how it works <span aria-hidden="true">↓</span></a></div>
        </div>
      </section>
      <figure className={styles.preview}>
        <div className={styles.previewBar}><span>The story, under a closer lens.</span><span>Night Platform · Invented example</span></div>
        <div className={styles.previewImage}><Image src="/images/studio-preview.png" alt="Night Platform example in Promo Studio, showing a suggested cut and its source-backed story beats." width={1020} height={2002} priority sizes="(max-width: 700px) 650px, 1200px"/></div>
        <figcaption><span>A hook. An emotional turn. A reason to keep watching.</span><span>Script-based suggestions. Your editorial call.</span></figcaption>
      </figure>
      <section id="how-it-works" className={styles.workflow} aria-labelledby="workflow-title">
        <div className={styles.workflowIntro}><h2 id="workflow-title">Less searching.<br/><em>More story.</em></h2><p>Go from a full screenplay to the cuts worth a closer look. Keep the evidence beside every decision.</p><a className={styles.example} href="/examples/night-platform.txt" download>Download an example screenplay <span aria-hidden="true">↗</span></a></div>
        <ol className={styles.steps}>
          <li><span className={styles.stepNumber} aria-hidden="true">01</span><div><h3>Start with the script.</h3><p>Upload a timestamped .txt episode. The story, dialogue, and scene timing give the analysis its starting point.</p></div></li>
          <li><span className={styles.stepNumber} aria-hidden="true">02</span><div><h3>Find the cut worth keeping.</h3><p>Inspect suggested 20–60 second cuts. Review the opening hook, emotional progression, and cliffhanger against source evidence.</p></div></li>
          <li><span className={styles.stepNumber} aria-hidden="true">03</span><div><h3>Take it into your edit.</h3><p>Export the review JSON with clip boundaries and original script events. Use it as a reference for your editorial review.</p></div></li>
        </ol>
      </section>
      <section className={styles.closing} aria-labelledby="closing-title"><div><h2 id="closing-title">Your next promo<br/>is already <em>in the story.</em></h2><p>Let’s find where it begins.</p></div><Link className={styles.primary} href="/studio">Explore the studio <span aria-hidden="true">↗</span></Link></section>
    </main>
    <footer className={styles.footer}><Link href="/" aria-label="Promo Studio home">promo studio</Link><p>Built for editorial judgment. Every cut needs a human eye.</p><a href="#hero-title">Back to top <span aria-hidden="true">↑</span></a></footer>
  </div>;
}
