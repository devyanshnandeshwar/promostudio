import assert from "node:assert/strict";
import {mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {homedir} from "node:os";
import {createShowFixture} from "../tests/helpers/show-fixture";
import {runShow} from "../src/lib/show-run";
import {ResultsSchema} from "../src/lib/results-contract";
import {handleEpisodeUpload} from "../src/lib/upload";
import {UploadArchiveSchema,UploadEventSchema} from "../src/lib/upload-contract";

const root=process.cwd();const wrapper=join(homedir(),".codex/skills/playwright/scripts/playwright_cli.sh");
const command=await Bun.file(wrapper).exists()?[wrapper]:["npx","--yes","--package","@playwright/cli","playwright-cli"];
const fixture=await createShowFixture(true);const output=resolve("output/playwright");await mkdir(output,{recursive:true});
const port=3105;const base=`http://127.0.0.1:${port}`;let server:ReturnType<typeof Bun.spawn>|undefined;
async function cli(...args:string[]){
  if(args[0]==="run-code"&&args[1]){const codeFile=join(output,"promo-review-browser.js");await writeFile(codeFile,args[1]);args=["run-code","--filename",codeFile];}
  const child=Bun.spawn([...command,"--session=kuku-phase5",...args],{stdout:"pipe",stderr:"pipe",env:{...process.env,GROQ_API_KEY:"",GEMINI_API_KEY:"",PUBLIC_DEMO:"false"}});const [stdout,stderr,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);if(code!==0||stdout.includes("### Error"))throw new Error((stdout+stderr).slice(-4500));return stdout;}
try{
  const path=join(fixture.inputDirectory,"b.txt");await writeFile(path,(await readFile(path,"utf8")).replace("The console lights up","The backup console flashes red"));
  await runShow({...fixture,onProgress(event){if(event.event==="finished"&&event.fileName==="a.txt"){const template=fixture.template.candidates[0];template.scores.hook=4;template.hook.explanation="An urgent signal demands immediate attention. In an empty radio station, the console lights up and three deliberate knocks break through the static. The operator discovers a transmission log dated tomorrow, making the warning feel immediate and personal.";template.rationale="A future-dated transmission makes the warning urgent.";template.emotionalBeats[0].characterEmotion="Fear";}}});
  const example=await readFile("public/examples/night-platform.txt","utf8");
  const uploadRequest=()=>{const form=new FormData();form.append("file",new File([example],"night-platform.txt"));return new Request("http://localhost:3000/api/analyze",{method:"POST",body:form});};
  const uploadSettings={rootDirectory:join(fixture.root,"uploads"),cooldownMs:0,bodyTimeoutMs:30000,config:{...fixture.config,spendingLimitUsd:0,freePlanConfirmed:true}};
  const uploadBody=await(await handleEpisodeUpload(uploadRequest(),uploadSettings)).text();
  const showFolder=join(output,"Synthetic Show");await rm(showFolder,{recursive:true,force:true});await mkdir(join(showFolder,"extras"),{recursive:true});
  await writeFile(join(showFolder,"episode-01.txt"),example);await writeFile(join(showFolder,"broken.txt"),example.replace(/Scene start: 00:00\.000\r?\n/,""));await writeFile(join(showFolder,"extras","notes.md"),"Not a script.");
  const batchFolder=join(output,"Batch Show");await rm(batchFolder,{recursive:true,force:true});await mkdir(batchFolder,{recursive:true});
  for(let index=1;index<=5;index++)await writeFile(join(batchFolder,`episode-0${index}.txt`),example.replace("EPISODE NUMBER: Night Platform — Episode 1",`EPISODE NUMBER: Batch Episode ${index}`));
  const failedProvider=Bun.serve({hostname:"127.0.0.1",port:0,fetch(){return new Response("Synthetic unavailable provider",{status:503});}});
  let uploadFailureBody:string;try{uploadFailureBody=await(await handleEpisodeUpload(uploadRequest(),{...uploadSettings,config:{...uploadSettings.config,endpoint:failedProvider.url.href}})).text();}finally{failedProvider.stop(true);}
  fixture.server.stop(true);
  server=Bun.spawn([process.execPath,"run","start","--port",String(port)],{cwd:root,env:{...process.env,RESULTS_RUN_DIRECTORY:fixture.outputDirectory,GROQ_API_KEY:"",GEMINI_API_KEY:"",GROQ_FREE_PLAN_CONFIRMED:"false",GEMINI_FREE_PLAN_CONFIRMED:"false",PUBLIC_DEMO:"false"},stdout:"pipe",stderr:"pipe"});
  let ready=false;for(let index=0;index<80;index++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await Bun.sleep(250);}assert(ready,"Production server did not start");
  const productionResults=await fetch(base+"/api/results",{signal:AbortSignal.timeout(15000)});assert.equal(productionResults.status,200,"Production results endpoint failed");const initialResults=ResultsSchema.parse(await productionResults.json());
  const noLiveCalls=new FormData();noLiveCalls.append("file",new File([example],"night-platform.txt"));assert.equal((await fetch(base+"/api/analyze",{method:"POST",body:noLiveCalls})).status,503,"Browser-test server unexpectedly permits live inference");
  await cli("open",base,"--browser","chrome");
  const result=await cli("run-code",`async page => {
    const check=(value,message)=>{if(!value)throw new Error(message)};
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/models',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({models:[{id:'gemini-3.6-flash',name:'Google · Gemini (free tier)',provider:'google',configured:true},{id:'test/structured:free',name:'OpenRouter · Test structured (free)',provider:'openrouter',configured:true}],warning:null})}));
    await page.getByRole('heading',{level:1,name:'Find the moment. Make them watch.'}).waitFor({timeout:7000});
    check(await page.locator('.studio-dashboard').count()===0,'Landing mounted the private studio');
    const demoEditor=page.getByRole('region',{name:'Recorded studio demo'});
    await demoEditor.waitFor();
    await demoEditor.getByRole('tab',{name:'Emotion',exact:true}).click();
    check(await demoEditor.getByRole('heading',{name:'Heartbroken and betrayed',exact:true}).isVisible(),'Demo emotion data missing');
    await demoEditor.getByRole('tab',{name:'Scores',exact:true}).click();
    check((await demoEditor.getByRole('tabpanel').innerText()).includes('21/25'),'Demo scores do not match recorded results');
    await demoEditor.getByRole('tab',{name:'Scores',exact:true}).press('ArrowRight');
    check(await demoEditor.getByRole('tab',{name:'Evidence',exact:true}).getAttribute('aria-selected')==='true','Demo tabs do not support keyboard navigation');
    await demoEditor.getByRole('button',{name:'Inspect source line 278',exact:true}).click();
    check((await demoEditor.getByRole('tabpanel').innerText()).includes('Embarrassed you?'),'Demo source selection is stale');
    await demoEditor.getByRole('tab',{name:'Suggested cut',exact:true}).click();
    check(await page.locator('header').getByRole('link',{name:'Open studio',exact:true}).count()===0&&await page.locator('#hero-title').locator('..').getByRole('link',{name:'Open studio',exact:true}).count()===1,'Open studio should be the hero action, not a header link');
    await page.reload();await demoEditor.waitFor();
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:${JSON.stringify(join(output,"landing-desktop.png"))},fullPage:true});
    await page.setViewportSize({width:390,height:844});
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Landing overflows mobile viewport');
    await page.screenshot({path:${JSON.stringify(join(output,"landing-mobile.png"))},fullPage:true});
    const landingDescription=page.locator('main section').first().locator('p').last();
    const originalDescriptionSize=await landingDescription.evaluate(node=>parseFloat(getComputedStyle(node).fontSize));
    await page.evaluate(()=>document.documentElement.style.fontSize='200%');
    check(await landingDescription.evaluate(node=>parseFloat(getComputedStyle(node).fontSize))>=originalDescriptionSize*2,'Landing description ignores increased text size');
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Enlarged landing text overflows mobile');
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
    check(await page.locator('header nav a,footer a').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44)),'Landing navigation targets are too small');
    await page.keyboard.press('Tab');check(await page.locator('.skip-link').evaluate(element=>element===document.activeElement),'Landing skip link is not first');
    await page.keyboard.press('Enter');check(await page.locator('#main').evaluate(element=>element===document.activeElement),'Landing skip link failed');
    await page.getByRole('navigation',{name:'Explore Promo Studio'}).getByRole('link',{name:'The analysis process'}).click();
    check(new URL(page.url()).hash==='#analysis-process','Footer did not navigate to the AI process');
    check(await page.locator('#analysis-process').evaluate(node=>{const top=node.getBoundingClientRect().top;return top>=0&&top<innerHeight;}),'AI process is not visible after footer navigation');
    const walkthrough=page.getByRole('progressbar',{name:'Illustrated analysis progress'});
    await page.getByRole('button',{name:'Show stage 1: Read the script',exact:true}).click();
    await page.getByRole('button',{name:'Play walkthrough',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Illustrated analysis progress"]')?.getAttribute('aria-valuenow')==='2',null,{timeout:6000});
    await page.getByRole('button',{name:'Pause walkthrough',exact:true}).click();
    await page.waitForTimeout(2600);check(await walkthrough.getAttribute('aria-valuenow')==='2','Paused walkthrough advanced');
    await page.getByRole('button',{name:'Next stage',exact:true}).click();check(await walkthrough.getAttribute('aria-valuenow')==='3','Walkthrough skipped a process stop');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.getByRole('button',{name:'Show stage 6: Make the editorial call',exact:true}).click();
    check(await walkthrough.getAttribute('aria-valuenow')==='6','Reduced motion blocked manual stage selection');
    check(await page.getByRole('button',{name:'Replay walkthrough',exact:true}).isDisabled(),'Reduced motion permits walkthrough autoplay');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.getByRole('link',{name:'Open studio',exact:true}).first().click();
    await page.waitForURL('**/studio');
    check(new URL(page.url()).pathname==='/studio','Landing did not open the studio');
    await page.getByRole('button',{name:'Choose folder'}).waitFor();check(await page.locator('article[data-candidate-id]').count()===0,'Studio did not open blank');check(await page.locator('.studio-skeleton').isVisible(),'Studio skeleton missing');
    await page.getByRole('button',{name:'Open saved show run'}).click();await page.waitForURL('**/studio?run=saved');
    await page.locator('article[data-candidate-id]').waitFor({timeout:7000});
    const response=await page.request.get('${base}/api/results');check(response.status()===200,'Local results were denied');const data=await response.json();
    check(data.candidates.length===2,'Expected two synthetic candidates');check(data.rankingStatus==='final','Synthetic run should be complete');
    const first=data.candidates.find(candidate=>candidate.shortlistRank===1);check(await page.locator('article').getAttribute('data-candidate-id')===first.id,'Initial selection does not follow saved rank');
    await page.setViewportSize({width:1440,height:1050});
    await page.getByRole('table',{name:'Clip scoreboard'}).waitFor({timeout:5000});
    for(const name of ['Rank','Clip','Score','Human review'])check(await page.getByRole('columnheader',{name,exact:true}).isVisible(),'Missing scoreboard column: '+name);
    check(await page.locator('.review-workspace').evaluate(node=>{const [library,inspector]=[...node.children].map(child=>child.getBoundingClientRect());return inspector.right<=library.left&&Math.abs(library.top-inspector.top)<2;}),'Desktop inspector is not beside the clip library');
    check(await page.locator('.results-dashboard .clip-inspector').evaluate(node=>getComputedStyle(node).position==='sticky'&&node.clientHeight<innerHeight),'Inspector is not persistent within the desktop viewport');
    check((await page.locator('.clip-inspector article').innerText()).includes(first.analysisModel??data.model),'Selected clip model missing from inspector');
    check(await page.locator('.full-analysis').getAttribute('open')===null,'Long analysis should start collapsed');
    const prose=page.locator('.decision-brief section').first().locator('p');
    check(await prose.evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=16&&getComputedStyle(node).webkitLineClamp==='none'&&node.scrollHeight<=node.clientHeight+1),'Decision description is small or truncated');
    await page.locator('.full-analysis>summary').click();
    check(await page.locator('.emotional-arc p').first().evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=16),'Expanded explanation is too small');
    await page.locator('.full-analysis>summary').click();
    await page.screenshot({path:${JSON.stringify(join(output,'scoreboard-desktop.png'))},fullPage:true});
    for(const width of [720,390,320]){
      await page.setViewportSize({width,height:844});
      check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Scoreboard overflows page at '+width);
      if(width<=700){
        check(await page.locator('.scoreboard-table tbody tr').first().evaluate(row=>[...row.querySelectorAll('th,td')].every(cell=>{const rect=cell.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth})),'Mobile comparison values are outside viewport');
        check(await page.locator('.review-status').evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=13),'Mobile review status is too small');
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>document.documentElement.style.fontSize='200%');
    check(await prose.evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=32&&node.scrollHeight<=node.clientHeight+1),'Descriptions do not respect user text size');
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Enlarged text overflows mobile page');
    check(await page.locator('.rubric-points dt').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth)),'Enlarged score labels overlap adjacent columns');
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
    check(await page.locator('.mobile-inspector-link').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44)),'Clip navigation targets are too small');
    await page.getByRole('link',{name:'View selected clip'}).click();
    check(await page.locator('#candidate-title').evaluate(node=>node===document.activeElement),'Mobile inspector link did not focus clip details');
    await page.getByRole('link',{name:'Back to clips'}).click();
    check(await page.locator('#clip-library').evaluate(node=>node===document.activeElement),'Mobile return link did not focus clip library');
    await page.screenshot({path:${JSON.stringify(join(output,'scoreboard-mobile.png'))},fullPage:true});
    await page.setViewportSize({width:1440,height:1050});
    for(const candidate of data.candidates){
      const previousId=await page.locator('article').getAttribute('data-candidate-id');
      await page.locator('.results-dashboard .clip-inspector').evaluate(node=>node.scrollTop=node.scrollHeight);
      await page.locator('.candidate-choice').filter({hasText:candidate.episodeTitle}).click();
      if(previousId!==candidate.id)check(await page.locator('.results-dashboard .clip-inspector').evaluate(node=>node.scrollTop===0),'New clip did not reset inspector scroll');
      const article=page.locator('article');check(await article.getAttribute('data-candidate-id')===candidate.id,'Selection ID is stale');
      check(await article.locator('h2').textContent()===candidate.episodeTitle,'Episode heading is stale');
      const text=await article.textContent();for(const field of [candidate.hook.explanation,candidate.cliffhanger.explanation,candidate.rationale,candidate.audienceAppeal,candidate.standaloneExplanation,candidate.emotionalBeats[0].characterEmotion])check(text.includes(field),'Selected candidate fields do not agree');
      await article.locator('.source-details>summary').click();check(await article.locator('.source-details').textContent().then(text=>text.includes(candidate.clipEvents[0].text)),'Source evidence is stale');
    }
    await page.getByLabel('View',{exact:true}).selectOption('all');
    const alarm=data.candidates.find(candidate=>candidate.emotionalBeats[0].characterEmotion==='Alarm');
    await page.getByLabel('Episode',{exact:true}).selectOption(alarm.episodeId);await page.getByLabel('Character emotion').selectOption('Fear');
    await page.getByText('No cuts match these filters.').waitFor();check(await page.locator('article').count()===0,'Filtered-out selection remained visible');
    await page.getByRole('button',{name:'Show all candidates'}).click();check(await page.locator('.candidate-choice').count()===2,'Reset filters failed');
    await page.locator('.run-details>summary').click();
    const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download review JSON'}).click();const download=await downloadPromise;
    check(download.suggestedFilename().includes(data.runId)&&download.suggestedFilename().includes(data.reportId),'Download identity changed');await download.saveAs(${JSON.stringify(join(output,"phase-5-download.json"))});
    await page.setViewportSize({width:1440,height:1050});await page.screenshot({path:${JSON.stringify(join(output,"phase-5-desktop.png"))},fullPage:true});
    await page.setViewportSize({width:390,height:844});await page.locator('.candidate-choice').last().click();await page.waitForFunction(()=>document.getElementById('candidate-title')===document.activeElement,null,{timeout:5000}).catch(()=>check(false,'Mobile selection did not move focus to its details'));check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile page overflows');await page.screenshot({path:${JSON.stringify(join(output,"phase-5-mobile.png"))},fullPage:true});
    await page.reload();await page.locator('article').waitFor();await page.keyboard.press('Tab');check(await page.locator('.skip-link').evaluate(element=>element===document.activeElement),'Skip link is not keyboard accessible');await page.keyboard.press('Enter');
    const denied=await page.request.get('${base}/api/results',{headers:{origin:'https://example.com'}});check(denied.status()===403,'Cross-origin read was allowed');
    check(errors.length===0,'Browser runtime errors: '+errors.join('; '));
    await page.route('**/api/results',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));await page.reload();await page.getByRole('heading',{name:'No saved results yet.'}).waitFor();
    await page.unroute('**/api/results');await page.route('**/api/results',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));await page.reload();await page.getByRole('heading',{name:'Results are unavailable.'}).waitFor();
    await page.unroute('**/api/results');await page.route('**/api/results',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...data,candidates:[]})}));await page.reload();await page.getByText('No candidates passed the source checks.').waitFor();
    await page.unroute('**/api/results');await page.route('**/api/results',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...data,rankingStatus:'incomplete',reportId:null,coverage:{total:2,succeeded:1,failed:0,pending:1},candidates:[]})}));await page.reload();await page.getByText('Analysis is incomplete',{exact:true}).waitFor();
    await page.unroute('**/api/results');const flagged=structuredClone(data);flagged.candidates[0].shortlistRank=null;flagged.candidates[0].contentFlags.sexualOrSuggestive=true;flagged.candidates[0].eligibility='needs_review';flagged.candidates[1].shortlistRank=1;
    await page.route('**/api/results',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(flagged)}));await page.reload();await page.locator('article').waitFor();check(await page.locator('.candidate-choice').count()===1,'Flagged cut entered the default shortlist');await page.getByLabel('View',{exact:true}).selectOption('all');await page.locator('.candidate-choice').filter({hasText:flagged.candidates[0].episodeTitle}).click();await page.getByText('Content review required',{exact:true}).waitFor();
    await page.unroute('**/api/results');let unblock;const gate=new Promise(resolve=>{unblock=resolve});await page.route('**/api/results',async route=>{await gate;await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})});await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('status').waitFor();unblock();await page.locator('article').waitFor();
    await page.unroute('**/api/results');await page.reload();await page.locator('article').waitFor();
    check(errors.length===0,'Runtime errors while handling states: '+errors.join('; '));
    const uploadBody=${JSON.stringify(uploadBody)};
    let analysisHandler=null;const jobs=new Map();
    const mockAnalysis=handler=>{analysisHandler=handler;};
    await page.route('**/api/jobs**',async route=>{
      const request=route.request();const url=new URL(request.url());const parts=url.pathname.split('/');const id=parts[3];
      if(url.pathname==='/api/jobs'){
        const key=request.headers()['idempotency-key'];
        if(!jobs.has(key)){const title=request.postData()?.match(/EPISODE NUMBER: *([^\\r\\n]+)/)?.[1]??'Uploaded episode';jobs.set(key,{request,outcome:null,job:{version:'analysis-job-v1',id:key,title,state:'queued',message:'Ready to analyse.',percent:0,retryAt:null,requiresAction:false,expiresAt:Date.now()+86400000,error:null}});}
        return route.fulfill({status:202,json:{job:jobs.get(key).job}});
      }
      const saved=jobs.get(id);if(!saved)return route.fulfill({status:410,json:{error:{code:'JOB_UNAVAILABLE',message:'Upload again.'}}});
      if(parts[4]==='result')return saved.outcome?route.fulfill({json:saved.outcome}):route.fulfill({status:409,json:{error:{code:'NO_OUTCOME',message:saved.job.message}}});
      if(request.method()==='POST'&&saved.job.state!=='running'&&saved.job.state!=='succeeded'&&saved.job.state!=='failed'){
        if(saved.job.retryAt&&saved.job.retryAt>Date.now())return route.fulfill({status:202,json:{job:saved.job}});
        saved.job={...saved.job,state:'running',message:'Analysing script window…',retryAt:null};const handler=analysisHandler;
        Promise.resolve(handler({request:()=>saved.request,fulfill:async response=>{
          if(response.status===429){saved.job={...saved.job,state:'waiting',message:'Waiting before retry.',retryAt:Date.now()+Number(response.headers?.['Retry-After']??1)*1000};return;}
          if(response.status>=400){const {error}=JSON.parse(response.body);saved.job={...saved.job,state:'failed',message:error.message,error};return;}
          const events=response.body.trim().split(String.fromCharCode(10)).map(line=>JSON.parse(line));saved.outcome=events.findLast(item=>item.event==='result').outcome;saved.job={...saved.job,state:saved.outcome.status,percent:100,message:saved.outcome.error?.message??'Analysis complete.',error:saved.outcome.error};
        }})).catch(error=>{saved.job={...saved.job,state:'failed',message:String(error),error:{code:'FIXTURE_ERROR',message:String(error)}};});
      }
      return route.fulfill({status:request.method()==='POST'?202:200,json:{job:saved.job}});
    });

    await page.setViewportSize({width:1440,height:1050});await page.getByRole('button',{name:'Back to your scripts'}).click();check(!new URL(page.url()).search,'Scripts view kept the saved-run address');
    let uploads=0;let releaseUpload=()=>{};const uploadGate=new Promise(resolve=>{releaseUpload=resolve;});mockAnalysis(async route=>{uploads++;await uploadGate;await route.fulfill({status:200,contentType:'application/x-ndjson',body:uploadBody})});
    await page.getByLabel('Episode file').setInputFiles(${JSON.stringify(resolve('public/examples/night-platform.txt'))});await page.getByText('Not started',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Analyse Night Platform — Episode 1'}).click();
    try{
      const progress=page.getByRole('progressbar',{name:'Analysing Night Platform — Episode 1'});await progress.waitFor({timeout:5000});
      check(await progress.getAttribute('aria-valuenow')==='0','Progress should start at 0 percent, got '+await progress.getAttribute('aria-valuenow'));
      await page.emulateMedia({reducedMotion:'no-preference'});check(await progress.locator('span').evaluate(node=>getComputedStyle(node).animationName)==='none','Progress bar must not use a fake sweep animation');
      await page.screenshot({path:${JSON.stringify(join(output,"analysis-progress-desktop.png"))},fullPage:true});
      await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Analysis progress overflows mobile');await page.screenshot({path:${JSON.stringify(join(output,"analysis-progress-mobile.png"))},fullPage:true});
      await page.emulateMedia({reducedMotion:'reduce'});check(await progress.locator('span').evaluate(node=>getComputedStyle(node).transitionDuration)==='0s','Progress ignores reduced motion');
      await page.emulateMedia({reducedMotion:'no-preference'});await page.setViewportSize({width:1440,height:1050});
    }finally{releaseUpload();}
    await page.locator('article[data-candidate-id]').waitFor();check(await page.getByRole('progressbar').count()===0,'Progress remained after completion');
    check(await page.locator('article h2').textContent()==='Night Platform — Episode 1','Uploaded cut heading missing');check(uploads===1,'Upload was accidentally submitted twice');
    const uploadedId=await page.locator('article').getAttribute('data-candidate-id');check(!data.candidates.some(candidate=>candidate.id===uploadedId),'New show reused a prepared candidate');
    const exportPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download outputs for Night Platform — Episode 1'}).click();const exportDownload=await exportPromise;await exportDownload.saveAs(${JSON.stringify(join(output,"phase-6-upload-outputs.json"))});
    await page.getByRole('button',{name:'Open saved show run'}).click();await page.locator('article').waitFor();const preparedId=await page.locator('article').getAttribute('data-candidate-id');check(data.candidates.some(candidate=>candidate.id===preparedId),'Prepared show was replaced');
    await page.getByRole('button',{name:'Back to your scripts'}).click();check(await page.locator('article').getAttribute('data-candidate-id')===uploadedId,'Returning to scripts changed the upload result');
    mockAnalysis(null);mockAnalysis(route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:{code:'INVALID_SCRIPT',message:'Line 4: Scene start is missing.'}})}));
    await page.getByLabel('Episode file').setInputFiles(${JSON.stringify(resolve('public/examples/night-platform.txt'))});await page.getByText('Not started',{exact:true}).waitFor();check(await page.locator('article').count()===0,'Loading new scripts kept earlier results');
    await page.getByRole('button',{name:'Analyse Night Platform — Episode 1'}).click();await page.getByText('Line 4: Scene start is missing.',{exact:true}).first().waitFor();check(await page.locator('article').count()===0,'Invalid upload displayed earlier results');
    mockAnalysis(null);mockAnalysis(route=>route.fulfill({status:200,contentType:'application/x-ndjson',body:${JSON.stringify(uploadFailureBody)}}));await page.getByRole('button',{name:'Retry Night Platform — Episode 1'}).click();await page.getByText('The provider could not complete this analysis. Download its output for inspection, then retry.',{exact:true}).first().waitFor();check(await page.locator('article').count()===0,'Provider failure fabricated a cut');check(await page.getByRole('button',{name:'Download outputs for Night Platform — Episode 1'}).isVisible(),'Failed analysis outputs are not downloadable');
    const partial=JSON.parse(uploadBody.trim().split(String.fromCharCode(10)).at(-1)).outcome;partial.status='failed';partial.error={code:'INVALID_STRUCTURED_OUTPUT',message:'A later clip check returned invalid JSON.'};partial.results.coverage={total:1,succeeded:0,failed:1,pending:0};partial.results.rankingStatus='incomplete';for(const candidate of partial.results.candidates)candidate.shortlistRank=null;
    mockAnalysis(null);mockAnalysis(route=>route.fulfill({status:200,contentType:'application/x-ndjson',body:JSON.stringify({event:'result',outcome:partial})+String.fromCharCode(10)}));
    await page.getByRole('button',{name:'Retry Night Platform — Episode 1'}).click();await page.locator('article[data-candidate-id]').waitFor();await page.getByText('Analysis is incomplete. Partial results are available below.',{exact:true}).waitFor();
    check((await page.getByLabel('View',{exact:true}).inputValue())==='all','Partial clips were hidden by shortlist filter');check((await page.locator('.scoreboard-rank').innerText())==='—','Partial failed result was ranked');check(await page.getByRole('button',{name:'Download outputs for Night Platform — Episode 1'}).isVisible(),'Partial failure archive missing');
    mockAnalysis(null);let folderCalls=0;mockAnalysis(route=>{folderCalls++;return route.fulfill(folderCalls===1?{status:429,contentType:'application/json',headers:{'Retry-After':'1'},body:JSON.stringify({error:{code:'UPLOAD_COOLDOWN',message:'Wait 1 seconds before another upload.'}})}:{status:200,contentType:'application/x-ndjson',body:uploadBody})});
    await page.getByLabel('Show folder').setInputFiles(${JSON.stringify(showFolder)});await page.getByRole('heading',{name:'Synthetic Show',exact:true}).waitFor();await page.getByText('Parse failed',{exact:true}).waitFor();await page.waitForFunction(()=>!document.querySelector('.workbench-head p')?.textContent?.includes('checking'));
    const summary=await page.locator('.workbench-head p').first().textContent();check(summary.includes('2 scripts · 1 parsed · 1 failed · 1 other file ignored'),'Folder summary is wrong: '+summary);check(await page.getByLabel('Select broken').isDisabled(),'A script that failed to parse can be selected');
    await page.getByRole('button',{name:'Analyse next batch (1)'}).click();await page.getByText(/^Waiting [0-9]+s$/).waitFor();await page.locator('article[data-candidate-id]').waitFor({timeout:10000});check(folderCalls===2,'Cooldown was not retried exactly once');check(await page.locator('.status-pill.is-ok',{hasText:'Done'}).count()===1,'Folder episode did not finish');
    await page.locator('.rail-pick',{hasText:'broken'}).click();await page.locator('.episode-bar .panel-actions span').filter({hasNotText:/Checking this script|Not analysed/}).first().waitFor();check(await page.getByRole('button',{name:'Analyse this episode'}).count()===0,'A script that failed to parse offers analysis');
    mockAnalysis(null);
    let batchCalls=0;const batchOutcome=JSON.parse(uploadBody.trim().split(String.fromCharCode(10)).at(-1)).outcome;
    mockAnalysis(async route=>{
      const index=++batchCalls;await new Promise(resolve=>setTimeout(resolve,350));
      if(index===5){await route.fulfill({status:200,contentType:'application/x-ndjson',body:${JSON.stringify(uploadFailureBody)}});return;}
      const outcome=structuredClone(batchOutcome);if(index>=4){check(new URL(route.request().url()).searchParams.get('model')==='test/structured:free','Selected model not sent');outcome.results.model='test/structured:free';outcome.archive.model='test/structured:free';outcome.archive.provider='openrouter';}outcome.results.showTitle='Batch Episode '+index;outcome.archive.episodeId='batch-episode-'+index;
      for(const candidate of outcome.results.candidates){candidate.id+='-batch-'+index;candidate.episodeId=outcome.archive.episodeId;candidate.episodeTitle=outcome.results.showTitle;candidate.scores.hook=index===4?4:2;candidate.scores.pacing=index===4?4:2;candidate.scoreTotal=Object.values(candidate.scores).reduce((sum,value)=>sum+value,0);}
      await route.fulfill({status:200,contentType:'application/x-ndjson',body:JSON.stringify({event:'result',outcome})+String.fromCharCode(10)});
    });
    await page.getByLabel('Show folder').setInputFiles(${JSON.stringify(batchFolder)});
    await page.getByRole('button',{name:'Analyse next batch (3)'}).waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('.workbench-head p')?.textContent?.includes('checking'));
    const episodeCheckbox=page.getByLabel('Select Batch Episode 1',{exact:true});
    const checkboxTarget=episodeCheckbox.locator('..');
    check(await checkboxTarget.evaluate(node=>{const r=node.getBoundingClientRect();return r.width>=44&&r.height>=44;}),'Episode selection target is too small');
    await checkboxTarget.click({position:{x:3,y:3}});
    check(await episodeCheckbox.isChecked(),'Clicking outside the checkbox glyph did not select the episode');
    await episodeCheckbox.uncheck();
    await page.getByText('Select all',{exact:true}).click();check(await page.getByRole('button',{name:'Analyse selected (3)'}).isVisible(),'Selected batch is not capped at three');
    await page.getByRole('button',{name:'Analyse selected (3)'}).click();
    check(await page.getByLabel('Analysis model',{exact:true}).isDisabled(),'Model selection changed during a batch');await page.locator('article[data-candidate-id]').waitFor();check(await page.getByLabel('Episode',{exact:true}).inputValue()==='','Leaderboard was filtered to one episode');
    await page.getByRole('button',{name:'Analyse selected (2)'}).waitFor();await page.waitForFunction(()=>!document.querySelector('.workbench-actions button')?.disabled);
    check(batchCalls===3,'A batch analysed more than three episodes');check(await page.locator('.candidate-choice').count()===3,'Leaderboard did not accumulate the first batch');
    await page.getByLabel('Episode',{exact:true}).selectOption('batch-episode-1');await page.getByLabel('Character emotion',{exact:true}).selectOption({index:1});
    const filteredCount=await page.locator('.candidate-choice').count();const inspectorBefore=await page.locator('article h2').innerText();
    await page.locator('.rail-pick',{hasText:'Batch Episode 4'}).click();await page.getByText('Not analysed yet.',{exact:false}).waitFor();
    check(await page.locator('.candidate-choice').count()===filteredCount&&filteredCount>0,'Clicking an unanalysed episode hid or changed the scoreboard');check(await page.getByRole('button',{name:'Analyse this episode'}).isVisible(),'Unanalysed episode bar has no analyse button');check((await page.locator('article h2').innerText())===inspectorBefore,'Inspector jumped after clicking an unanalysed episode');
    await page.getByLabel('Episode',{exact:true}).selectOption('');await page.getByLabel('Character emotion',{exact:true}).selectOption('');
    check(await page.locator('.candidate-choice').count()===3,'Returning from an unstarted episode lost the combined ranking');
    await page.getByRole('button',{name:'Refresh models'}).click();await page.getByRole('button',{name:'Refresh models'}).waitFor();await page.getByLabel('Analysis model',{exact:true}).selectOption('test/structured:free');
    await page.getByRole('button',{name:'Analyse selected (2)'}).click();await page.getByText('Batch paused.',{exact:true}).waitFor();
    check(batchCalls===5,'Selected batch retried completed episodes or continued after failure');check(await page.locator('.candidate-choice').count()===4,'Failed batch discarded earlier cuts');
    check((await page.locator('.candidate-choice').first().innerText()).includes('Batch Episode 4'),'Better cut did not move to first place');
    check(await page.locator('article h2').innerText()==='Batch Episode 4','Leaderboard did not display the new top cut');check((await page.locator('article').innerText()).includes('test/structured:free'),'Model provenance missing from leaderboard');
    check(await page.locator('tr[data-highlight]').count()>0,'Episode focused before analysis was not highlighted once it finished');
    await page.locator('.rail-pick',{hasText:'Batch Episode 5'}).click();await page.getByRole('button',{name:'Download outputs for Batch Episode 5'}).waitFor();
    check(await page.locator('.candidate-choice').count()===4,'Returning to leaderboard kept the failed-episode filter');
    await page.locator('.rail-pick',{hasText:'Batch Episode 2'}).click();await page.locator('article[data-candidate-id]').waitFor();
    check(await page.locator('.candidate-choice').count()===4,'Clicking a finished episode hid other episodes');await page.locator('tr[data-highlight]').first().waitFor({timeout:3000});check((await page.locator('article h2').innerText())==='Batch Episode 2','Inspector did not show the clicked episode clip');
    await page.getByLabel('Episode',{exact:true}).selectOption('batch-episode-1');await page.locator('.rail-pick',{hasText:'Batch Episode 2'}).click();await page.locator('tr[data-highlight]').first().waitFor({timeout:3000});check(await page.getByLabel('Episode',{exact:true}).inputValue()==='','Repeat rail click kept the Episode filter');
    await page.locator('.rail-pick',{hasText:'Batch Episode 4'}).click();
    await page.screenshot({path:${JSON.stringify(join(output,"manual-batch-leaderboard.png"))},fullPage:true});
    await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Batch leaderboard overflows mobile');await page.screenshot({path:${JSON.stringify(join(output,"manual-batch-mobile.png"))},fullPage:true});
    mockAnalysis(null);
    await page.route('**/api/reviews',async route=>{const input=route.request().postDataJSON();check(input.source==='upload'&&input.runId===batchOutcome.results.runId,'Upload review lost analysis identity');await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({review:{candidateId:input.candidateId,decision:input.decision,reviewer:input.reviewer,note:input.note,timestamp:input.decision==='rejected'?'2026-11-18T12:01:00Z':'2026-11-18T12:02:00Z'}})});});
    await page.setViewportSize({width:1440,height:1050});await page.locator('.human-review>summary').click();await page.getByLabel('Reviewer name').fill('Synthetic editor');await page.getByLabel('Review note').fill('The synthetic source supports this editorial decision.');
    await page.getByRole('button',{name:'Reject clip',exact:true}).click();await page.locator('article .review-status').getByText('Human rejected',{exact:true}).waitFor();check(await page.locator('.scoreboard-table tr[data-selected=true] .scoreboard-rank').innerText()==='—','Rejected clip stayed ranked');
    await page.getByRole('button',{name:'Approve clip',exact:true}).click();await page.locator('article .review-status').getByText('Human approved',{exact:true}).waitFor();check(await page.locator('.scoreboard-table tr[data-selected=true] .scoreboard-rank').innerText()==='1','Approved clip was not re-ranked');check((await page.locator('article .clip-total').innerText()).startsWith('16'),'Human review changed AI points');await page.unroute('**/api/reviews');
    await page.getByRole('button',{name:'Open saved show run'}).click();await page.locator('article').waitFor();await page.locator('.candidate-choice').filter({hasText:first.episodeTitle}).click();await page.locator('.human-review>summary').click();await page.getByLabel('Reviewer name').fill('Synthetic editor');await page.getByLabel('Review note').fill('The synthetic source supports the selected opening and ending.');
    await page.getByRole('button',{name:'Approve clip',exact:true}).click();await page.locator('article .review-status').getByText('Human approved',{exact:true}).waitFor();
    const reviewed=await(await page.request.get('${base}/api/results')).json();check(reviewed.reportId!==data.reportId,'Human decision did not create a new snapshot');check(reviewed.candidates.find(candidate=>candidate.id===first.id).review.reviewer==='Synthetic editor','Human review was not persisted');
    await page.reload();await page.locator('.candidate-choice').filter({hasText:first.episodeTitle}).click();await page.locator('article .review-status').getByText('Human approved',{exact:true}).waitFor();await page.locator('.human-review>summary').click();check(await page.getByLabel('Reviewer name').inputValue()==='Synthetic editor','Saved reviewer was not restored');
    check(errors.length===0,'Upload produced a browser runtime error: '+errors.join('; '));
    return {passed:true,candidates:data.candidates.length,runId:data.runId};
  }`);
  const resultBlock=result.match(/### Result\s*\n([^\n]+)/)?.[1];assert(resultBlock,"Browser result missing");const outcome:unknown=JSON.parse(resultBlock);assert(outcome&&typeof outcome==="object"&&"passed" in outcome&&outcome.passed===true,"Browser did not report success");
  const saved=ResultsSchema.parse(JSON.parse(await readFile(join(output,"phase-5-download.json"),"utf8")));assert.deepEqual(saved,initialResults);
  const exported=UploadArchiveSchema.parse(JSON.parse(await readFile(join(output,"phase-6-upload-outputs.json"),"utf8")));const expected=UploadEventSchema.parse(JSON.parse(uploadBody.trim().split("\n").at(-1)!));assert.equal(expected.event,"result");if(expected.event!=="result")throw new Error("Synthetic upload outcome missing");assert.deepEqual(exported,expected.outcome.archive);assert(exported.files.some(file=>/^response-\d+\.txt$/.test(file.name)));
  const html=await(await fetch(base)).text();assert(!html.includes("backup console")&&!html.includes("Synthetic Episode"),"Private fixture source was serialized into HTML");
  console.log("PASS: production browser selection, filters, evidence, exact download, mobile, keyboard, local access, upload success/failure/isolation/export and missing/error/empty/incomplete states; no inference server running.");
}finally{await cli("close").catch(()=>{});if(server){server.kill();await server.exited;}fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}
