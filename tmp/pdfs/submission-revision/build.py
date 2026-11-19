from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from pathlib import Path
OUT=Path('output/pdf/promo-studio-submission-revised.pdf')
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('Body', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'))
pdfmetrics.registerFont(TTFont('BodyBold', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='BodyBold',italic='Body',boldItalic='BodyBold')
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='DocTitle',fontName='BodyBold',fontSize=23,leading=27,spaceAfter=5,textColor=colors.black))
styles.add(ParagraphStyle(name='Deck',fontName='Body',fontSize=10,leading=14,spaceAfter=12,textColor=colors.HexColor('#444444')))
styles.add(ParagraphStyle(name='Section',fontName='BodyBold',fontSize=12,leading=15,spaceBefore=9,spaceAfter=5,textColor=colors.black,keepWithNext=True))
styles.add(ParagraphStyle(name='Text',fontName='Body',fontSize=9.6,leading=12.8,spaceAfter=6))
styles.add(ParagraphStyle(name='CellText',fontName='Body',fontSize=9.1,leading=11.8,spaceAfter=0))
styles.add(ParagraphStyle(name='CodeText',fontName='Courier',fontSize=8.5,leading=12,spaceAfter=5))
story=[]
def p(t,style='Text'):story.append(Paragraph(t,styles[style]))
def h(t):p(t,'Section')
def table(rows,widths):
 t=Table([[Paragraph(c,styles['CellText']) for c in r] for r in rows],colWidths=widths,hAlign='LEFT')
 t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('BACKGROUND',(0,0),(-1,0),colors.HexColor('#eeeeee')),('LINEBELOW',(0,0),(-1,0),.5,colors.HexColor('#bbbbbb')),('LINEBELOW',(0,1),(-1,-1),.3,colors.HexColor('#dddddd')),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5)]));story.append(t)
p('Promo Studio','DocTitle')
p('Problem 1 Find the Promos  |  Solution submission  |  20 November 2026','Deck')
p('<b>Prototype:</b> <link href="https://promos.devyansh.tech" color="#174b72">promos.devyansh.tech</link>  |  Protected studio access supplied separately.')
p('Promo Studio turns timestamped screenplays into ranked, source-linked 20-60-second promo candidates. Editors can inspect the hook, cliffhanger, exact cut and reasoning before deciding what to post. The working prototype reduces the search task; its rankings still need editorial validation.')
h('Why this problem and what I assumed')
p('Weekly show releases make repeated manual discovery a concrete workflow to improve. I chose a result an editor can check against the source: a shortlist of precise intervals. I scoped the first version to <b>continuous cuts from one episode</b>; assembled and cross-episode promos are outside this version. Timestamps are treated as the intended timeline. Without footage, acting, visual impact and final video alignment remain unchecked. Input must follow the supplied timestamped UTF-8 text format.')
h('How the solution works')
table([
 ['<b>Stage</b>','<b>Responsibility and output</b>'],
 ['<b>Parse with code</b>','Preserve scene and event timing, source hashes and event identities. Reject malformed input rather than guess missing timing.'],
 ['<b>Propose with AI</b>','Read 100-second windows with 60-second overlap and suggest intervals with source evidence. Overlap avoids missing a cut at a window boundary.'],
 ['<b>Validate with code</b>','Check 20-60-second duration, whole events, evidence inside the cut, a hook within the opening three seconds and ending evidence within the final three seconds.'],
 ['<b>Reassess with AI</b>','Give the selected model only the fixed clip events. Recreate all explanations and scores, then validate again. This limits context leakage; it is not an independent benchmark.'],
 ['<b>Rank and review</b>','Sum five 1-5 rubric scores: hook, cliffhanger, clarity, emotion and pacing, for a total /25. Require standalone clarity, suppress heavily overlapping alternatives and retain source evidence for editor review.']
],[98,413])
h('What the editor receives')
p('Each candidate contains the episode, start and end timestamps, hook, unresolved ending, rationale, emotional beats and model provenance. Eligible candidates rank across completed episodes, so the highest-scoring valid cuts are the first posting suggestions. Equal weights make the ordering explainable, but are not calibrated to ad results. Sexual or suggestive content needs human approval before shortlisting; rejection excludes a cut without rewriting AI scores.')
story.append(PageBreak())
p('Evidence and practical limits','DocTitle')
p('Measured outputs, observed mistakes and a path to repeatable show analysis','Deck')
h('What has actually been demonstrated')
table([
 ['<b>Evidence</b>','<b>Observed result</b>','<b>What it establishes</b>'],
 ['Supplied show subset','10 completed episodes; 13 candidates; one needs review; no human decisions recorded.','Real input processing on a subset. This is not completion of the 50-episode pack.'],
 ['Five invented test episodes','10 provider requests; about 203 seconds; three retained cuts; two episodes produced those cuts.','A repeatable end-to-end run. Empty results are preserved rather than replaced with invented recommendations.'],
 ['Saved synthetic run audit','Passed artifact and source checks with no findings.','Recorded provenance and deterministic validity, not audience appeal or editorial correctness.']
],[112,203,196])
h('Where AI and the approach fail')
p('<b>A reveal outside the cut.</b> A development draft described a later identity reveal as if it appeared in the chosen interval. Valid timestamps did not catch this narrative error. The final assessment now receives only clip events and rewrites every claim. An editor must still check subjective interpretations.')
p('<b>Unusable structured output.</b> Some responses were malformed or truncated. Compatible-model filtering and bounded repairs reduce failures, while original responses remain unchanged. A failed episode stays visibly incomplete. Conservative whole-event checks can also reject a cut an editor could make from actual footage.')
p('<b>Quality is still unproven.</b> There is no editor-labelled benchmark, measured time saving or ad-performance test. Mixed-model scores may differ, and similar story beats across episodes are not semantically deduplicated. Next, compare the top cuts with editor selections and measure acceptance rate, unsupported claims, time to shortlist and requests per accepted cut.')
h('Scaling and cost')
p('The recorded pack inventory is <b>50 scripts, 3,727 events and 104 proposal windows</b>. A planning estimate is 104 generation calls plus one assessment per valid unique proposal, then repairs and retries; 100 assessed proposals would mean about 204 calls before those extras. This is a workload estimate, not a completed full-pack measurement. The synthetic run used a confirmed free plan; its recorded $0.0125 list-price equivalent is not a bill, and one response lacked token usage.')
p('Today, web analysis runs manual batches of up to three episodes; export before reloading. The CLI checkpoints completed episodes and can resume after quota interruptions. To support every show, add durable queues and storage, provider quota scheduling and individual access controls. Keep the source checks and use a consistent scoring model when comparing cuts. These are proposed extensions, not current guarantees.')
h('Reproduce and evaluate')
p('The Next.js, TypeScript and Bun project shares parsing and validation between web and CLI. The web selector supports Gemini, Groq and compatible OpenRouter free models; the folder CLI currently uses Gemini. Run steps and server-side key configuration are in the repository README.')
p('bun install --frozen-lockfile<br/>bun run analyze:show -- --input "/path/to/show" --output runs/submission-show<br/>bun run audit:run -- runs/submission-show','CodeText')
p('<b>AI assistance:</b> Antigravity and Cursor supported development; Codex helped review evidence and revise this document. Analysis runs use hosted models. The outside-cut reveal above is a concrete example of a model error and the resulting design change.')
p('<b>Submission completion:</b> full-pack raw outputs remain outstanding. Preserve original responses, sanitized requests, failures and usage; a review export alone is insufficient. Deliver confidential pack outputs only through the evaluator channel, and verify evaluator access to every submitted link.')
def footer(canvas,doc):
 canvas.setFont('Body',8);canvas.setFillColor(colors.HexColor('#666666'));canvas.drawString(42,25,'Promo Studio  |  Problem 1');canvas.drawRightString(A4[0]-42,25,str(doc.page))
doc=SimpleDocTemplate(str(OUT),pagesize=A4,rightMargin=42,leftMargin=42,topMargin=35,bottomMargin=38,title='Promo Studio solution submission',author='Devyansh')
doc.build(story,onFirstPage=footer,onLaterPages=footer)
print(OUT)
