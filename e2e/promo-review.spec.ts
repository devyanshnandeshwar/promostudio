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
async function cli(...args:string[]){const child=Bun.spawn([...command,"--session=kuku-phase5",...args],{stdout:"pipe",stderr:"pipe",env:{...process.env,GROQ_API_KEY:"",GEMINI_API_KEY:"",PUBLIC_DEMO:"false"}});const [stdout,stderr,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);if(code!==0||stdout.includes("### Error"))throw new Error((stdout+stderr).slice(-4500));return stdout;}
try{
  const path=join(fixture.inputDirectory,"b.txt");await writeFile(path,(await readFile(path,"utf8")).replace("The console lights up","The backup console flashes red"));
  await runShow({...fixture,onProgress(event){if(event.event==="finished"&&event.fileName==="a.txt"){const template=fixture.template.candidates[0];template.scores.hook=4;template.hook.explanation="An urgent signal demands immediate attention.";template.rationale="A future-dated transmission makes the warning urgent.";template.emotionalBeats[0].characterEmotion="Fear";}}});
  const example=await readFile("public/examples/night-platform.txt","utf8");
  const uploadRequest=()=>{const form=new FormData();form.append("file",new File([example],"night-platform.txt"));return new Request("http://localhost:3000/api/analyze",{method:"POST",body:form});};
  const uploadSettings={rootDirectory:join(fixture.root,"uploads"),cooldownMs:0,bodyTimeoutMs:30000,config:{...fixture.config,spendingLimitUsd:0,freePlanConfirmed:true}};
  const uploadBody=await(await handleEpisodeUpload(uploadRequest(),uploadSettings)).text();
  const failedProvider=Bun.serve({hostname:"127.0.0.1",port:0,fetch(){return new Response("Synthetic unavailable provider",{status:503});}});
  let uploadFailureBody:string;try{uploadFailureBody=await(await handleEpisodeUpload(uploadRequest(),{...uploadSettings,config:{...uploadSettings.config,endpoint:failedProvider.url.href}})).text();}finally{failedProvider.stop(true);}
  fixture.server.stop(true);
  server=Bun.spawn([process.execPath,"run","start","--port",String(port)],{cwd:root,env:{...process.env,RESULTS_RUN_DIRECTORY:fixture.outputDirectory,GROQ_API_KEY:"",GEMINI_API_KEY:"",GROQ_FREE_PLAN_CONFIRMED:"false",PUBLIC_DEMO:"false"},stdout:"pipe",stderr:"pipe"});
  let ready=false;for(let index=0;index<80;index++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await Bun.sleep(250);}assert(ready,"Production server did not start");
  const productionResults=await fetch(base+"/api/results",{signal:AbortSignal.timeout(15000)});assert.equal(productionResults.status,200,"Production results endpoint failed");ResultsSchema.parse(await productionResults.json());
  const noLiveCalls=new FormData();noLiveCalls.append("file",new File([example],"night-platform.txt"));assert.equal((await fetch(base+"/api/analyze",{method:"POST",body:noLiveCalls})).status,503,"Browser-test server unexpectedly permits live inference");
  await cli("open",base,"--browser","chrome");
  const result=await cli("run-code",`async page => {
    const check=(value,message)=>{if(!value)throw new Error(message)};
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.locator('article[data-candidate-id]').waitFor({timeout:7000});
    const response=await page.request.get('${base}/api/results');check(response.status()===200,'Local results were denied');const data=await response.json();
    check(data.candidates.length===2,'Expected two synthetic candidates');check(data.rankingStatus==='final','Synthetic run should be complete');
    const first=data.candidates.find(candidate=>candidate.shortlistRank===1);check(await page.locator('article').getAttribute('data-candidate-id')===first.id,'Initial selection does not follow saved rank');
    for(const candidate of data.candidates){
      await page.locator('.candidate-choice').filter({hasText:candidate.episodeTitle}).click();
      const article=page.locator('article');check(await article.getAttribute('data-candidate-id')===candidate.id,'Selection ID is stale');
      check(await article.locator('h2').textContent()===candidate.episodeTitle,'Episode heading is stale');
      const text=await article.textContent();for(const field of [candidate.hook.explanation,candidate.cliffhanger.explanation,candidate.rationale,candidate.audienceAppeal,candidate.standaloneExplanation,candidate.emotionalBeats[0].characterEmotion])check(text.includes(field),'Selected candidate fields do not agree');
      await article.locator('summary').click();check(await article.locator('.source-details').textContent().then(text=>text.includes(candidate.clipEvents[0].text)),'Source evidence is stale');
    }
    await page.getByLabel('View',{exact:true}).selectOption('all');
    const alarm=data.candidates.find(candidate=>candidate.emotionalBeats[0].characterEmotion==='Alarm');
    await page.getByLabel('Episode',{exact:true}).selectOption(alarm.episodeId);await page.getByLabel('Character emotion').selectOption('Fear');
    await page.getByText('No cuts match these filters.').waitFor();check(await page.locator('article').count()===0,'Filtered-out selection remained visible');
    await page.getByRole('button',{name:'Show all candidates'}).click();check(await page.locator('.candidate-choice').count()===2,'Reset filters failed');
    const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download review JSON'}).click();const download=await downloadPromise;
    check(download.suggestedFilename().includes(data.runId)&&download.suggestedFilename().includes(data.reportId),'Download identity changed');await download.saveAs(${JSON.stringify(join(output,"phase-5-download.json"))});
    await page.setViewportSize({width:1440,height:1050});await page.screenshot({path:${JSON.stringify(join(output,"phase-5-desktop.png"))},fullPage:true});
    await page.setViewportSize({width:390,height:844});await page.locator('.candidate-choice').last().click();check(await page.locator('#candidate-title').evaluate(element=>element===document.activeElement),'Mobile selection did not move focus to its details');check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile page overflows');await page.screenshot({path:${JSON.stringify(join(output,"phase-5-mobile.png"))},fullPage:true});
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
    await page.locator('.upload-panel>summary').click();
    let uploads=0;await page.route('**/api/analyze',async route=>{uploads++;await new Promise(resolve=>setTimeout(resolve,200));await route.fulfill({status:200,contentType:'application/x-ndjson',body:${JSON.stringify(uploadBody)}})});
    await page.getByLabel('Episode screenplay').setInputFiles(${JSON.stringify(resolve('public/examples/night-platform.txt'))});
    await page.getByRole('button',{name:'Analyze episode',exact:true}).click();check(await page.getByRole('button',{name:'Analysis in progress…'}).isDisabled(),'Submit remained active during analysis');
    await page.getByRole('heading',{name:'Night Platform — Episode 1',exact:true}).waitFor();check(uploads===1,'Upload was accidentally submitted twice');
    const uploadedId=await page.locator('article').getAttribute('data-candidate-id');check(!data.candidates.some(candidate=>candidate.id===uploadedId),'New show reused a prepared candidate');
    const exportPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download analysis outputs'}).click();const exportDownload=await exportPromise;await exportDownload.saveAs(${JSON.stringify(join(output,"phase-6-upload-outputs.json"))});
    await page.getByRole('button',{name:'Return to prepared show'}).click();const preparedId=await page.locator('article').getAttribute('data-candidate-id');check(data.candidates.some(candidate=>candidate.id===preparedId),'Prepared show was replaced');
    await page.getByRole('button',{name:'View last upload'}).click();check(await page.locator('article').getAttribute('data-candidate-id')===uploadedId,'Returning to upload changed its result');
    await page.unroute('**/api/analyze');await page.route('**/api/analyze',route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:{code:'INVALID_SCRIPT',message:'Line 4: Scene start is missing.'}})}));
    await page.getByRole('button',{name:'Analyze episode',exact:true}).click();await page.getByText('Line 4: Scene start is missing.',{exact:true}).waitFor();check(await page.locator('article').count()===0,'Invalid upload displayed earlier results');
    await page.unroute('**/api/analyze');await page.route('**/api/analyze',route=>route.fulfill({status:200,contentType:'application/x-ndjson',body:${JSON.stringify(uploadFailureBody)}}));await page.getByRole('button',{name:'Analyze episode',exact:true}).click();await page.getByText('The provider could not complete this analysis. Download its output for inspection, then retry.',{exact:true}).waitFor();check(await page.locator('article').count()===0,'Provider failure fabricated a cut');await page.getByText('Analysis is incomplete',{exact:true}).waitFor();check(await page.getByRole('button',{name:'Download analysis outputs'}).isEnabled(),'Failure output export was lost');
    await page.getByRole('button',{name:'Return to prepared show'}).click();await page.unroute('**/api/analyze');
    check(errors.length===0,'Upload produced a browser runtime error: '+errors.join('; '));
    return {passed:true,candidates:data.candidates.length,runId:data.runId};
  }`);
  const resultBlock=result.match(/### Result\s*\n([^\n]+)/)?.[1];assert(resultBlock,"Browser result missing");const outcome:unknown=JSON.parse(resultBlock);assert(outcome&&typeof outcome==="object"&&"passed" in outcome&&outcome.passed===true,"Browser did not report success");
  const saved=ResultsSchema.parse(JSON.parse(await readFile(join(output,"phase-5-download.json"),"utf8")));const served=ResultsSchema.parse(await(await fetch(base+"/api/results")).json());assert.deepEqual(saved,served);
  const exported=UploadArchiveSchema.parse(JSON.parse(await readFile(join(output,"phase-6-upload-outputs.json"),"utf8")));const expected=UploadEventSchema.parse(JSON.parse(uploadBody.trim().split("\n").at(-1)!));assert.equal(expected.event,"result");if(expected.event!=="result")throw new Error("Synthetic upload outcome missing");assert.deepEqual(exported,expected.outcome.archive);assert(exported.files.some(file=>/^response-\d+\.txt$/.test(file.name)));
  const html=await(await fetch(base)).text();assert(!html.includes("backup console")&&!html.includes("Synthetic Episode"),"Private fixture source was serialized into HTML");
  console.log("PASS: production browser selection, filters, evidence, exact download, mobile, keyboard, local access, upload success/failure/isolation/export and missing/error/empty/incomplete states; no inference server running.");
}finally{await cli("close").catch(()=>{});if(server){server.kill();await server.exited;}fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}
