import assert from 'node:assert/strict';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {createShowFixture} from '../tests/helpers/show-fixture';
import {createAnalysisJob,readAnalysisJob,resumeAnalysisJob,analysisJobResult,stopAnalysisJob} from '../src/lib/analysis-jobs';
import {GEMINI_MODEL} from '../src/lib/model-options';

const fixture=await createShowFixture(true);const output=resolve('output/playwright');await mkdir(output,{recursive:true});
let release=()=>{};const gate=new Promise<void>(done=>{release=done;});let primaryCalls=0;let fallbackCalls=0;
process.env.RECOVERY_BROWSER_PRIMARY='synthetic-primary';
const primary=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
 primaryCalls++;const body=await request.json();const input=JSON.parse(body.messages[1].content);
 if(!input.episodeId){await gate;return new Response('Synthetic capacity limit',{status:429,headers:{'Retry-After':'60'}});}
 return Response.json({model:GEMINI_MODEL,choices:[{message:{content:JSON.stringify({candidates:[{...fixture.template.candidates[0],episodeId:input.episodeId}]})},finish_reason:'stop'}]});
}});
const fallback=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){fallbackCalls++;return fetch(fixture.server.url,{method:'POST',headers:{'content-type':'application/json'},body:await request.text()});}});
const options={rootDirectory:join(fixture.root,'jobs'),cooldownMs:0,routes:[
 {id:'primary',projectId:'synthetic-primary',provider:'google' as const,config:{...fixture.config,model:GEMINI_MODEL,apiKeyEnv:'RECOVERY_BROWSER_PRIMARY',endpoint:primary.url.href,timeoutMs:30000,spendingLimitUsd:0,freePlanConfirmed:true}},
 {id:'backup',projectId:'synthetic-backup',provider:'groq' as const,config:{...fixture.config,endpoint:fallback.url.href,timeoutMs:30000,spendingLimitUsd:0,freePlanConfirmed:true}},
]};
let creates=0;
const bridge=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
 const url=new URL(request.url);if(url.pathname==='/release'){release();return new Response('released');}
 // Test bridge supplies local same-origin request metadata; production access checks remain unchanged.
 const local=new Request('http://localhost:3000'+url.pathname+url.search,{method:request.method,headers:{...Object.fromEntries(request.headers),host:'localhost:3000',origin:'http://localhost:3000'},...(['GET','HEAD'].includes(request.method)?{}:{body:await request.arrayBuffer()})});
 const match=url.pathname.match(/^\/api\/jobs\/([^/]+)(\/result)?$/);
 if(url.pathname==='/api/jobs'){creates++;return createAnalysisJob(local,options);}
 if(!match)return new Response('not found',{status:404});
 const id=match[1]!;return match[2]?analysisJobResult(local,id,options):request.method==='POST'?resumeAnalysisJob(local,id,options):request.method==='DELETE'?stopAnalysisJob(local,id,options):readAnalysisJob(local,id,options);
}});
const wrapper=join(homedir(),'.codex/skills/playwright/scripts/playwright_cli.sh');const base='http://127.0.0.1:3108';
const server=Bun.spawn([process.execPath,'run','start','--port','3108'],{cwd:process.cwd(),env:{...process.env,PUBLIC_DEMO:'false',HOSTED_STUDIO:'false',GEMINI_API_KEY:'',GEMINI_API_KEY_2:'',GEMINI_API_KEY_3:'',OPENROUTER_API_KEY:'',GROQ_API_KEY:''},stdout:'ignore',stderr:'pipe'});
async function cli(...args:string[]){const command=await Bun.file(wrapper).exists()?[wrapper]:['npx','--yes','--package','@playwright/cli','playwright-cli'];const child=Bun.spawn([...command,'--session=kuku-recovery',...args],{stdout:'pipe',stderr:'pipe'});const [out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);assert(code===0&&!out.includes('### Error'),(out+err).slice(-6000));return out;}
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await Bun.sleep(250);}assert(ready,'Production server unavailable');
 await cli('open',base+'/studio','--browser','chrome');
 const script=join(output,'analysis-recovery-browser.js');await writeFile(script,`async page=>{
 const check=(value,message)=>{if(!value)throw Error(message)};const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/models',route=>route.fulfill({json:{models:[],warning:null}}));
 await page.route('**/api/jobs**',async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:${JSON.stringify(bridge.url.href.slice(0,-1))}+url.pathname+url.search});await route.fulfill({response});});
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await page.getByLabel('Episode file').setInputFiles(${JSON.stringify(resolve('tests/fixtures/synthetic-episode.txt'))});
 await page.getByRole('button',{name:'Analyse The Last Signal — Episode 1',exact:true}).waitFor();
 check(await page.getByLabel('Analysis model',{exact:true}).inputValue()==='auto','Auto is not the default');
 await page.getByRole('button',{name:'Analyse The Last Signal — Episode 1',exact:true}).click();
 try{await page.getByRole('progressbar').waitFor({timeout:5000});}catch{throw Error(await page.locator('.workbench').innerText());}await page.reload();
 await page.getByText('The Last Signal — Episode 1',{exact:true}).first().waitFor();
 await page.request.get(${JSON.stringify(bridge.url.href+'release')});
 await page.locator('article[data-candidate-id]').waitFor({timeout:15000});
 check((await page.locator('.clip-model').innerText()).includes('gemini-3.6-flash'),'Generation provenance lost');
 check((await page.locator('.clip-model').innerText()).includes('openai/gpt-oss-120b'),'Fallback assessment provenance lost');
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('promo-studio-job-ids-v1')));
 check(stored.length===1&&stored.every(id=>/^[a-f0-9-]{36}$/.test(id)),'Browser stored more than job IDs');
 await page.reload();await page.locator('article[data-candidate-id]').waitFor({timeout:10000});
 await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Recovery UI overflows mobile');
 await page.screenshot({path:${JSON.stringify(join(output,'analysis-recovery-mobile.png'))},fullPage:true});
 check(!errors.length,'Runtime errors: '+errors.join('; '));return {recovered:true,storage:'IDs only',provenance:'generation and assessment retained'};
}`);
 console.log(await cli('run-code','--filename',script));assert.equal(creates,1,'Reload created a duplicate job');assert.equal(primaryCalls,2,'Completed generation was repeated');assert.equal(fallbackCalls,1,'Fallback did more than the unfinished assessment');
 console.log('PASS: browser reload recovered one job; Gemini generation was reused and Groq assessment finished; provenance and mobile layout verified.');
}finally{release();await cli('close').catch(()=>{});server.kill();bridge.stop(true);primary.stop(true);fallback.stop(true);fixture.server.stop(true);await rm(fixture.root,{recursive:true,force:true});}
