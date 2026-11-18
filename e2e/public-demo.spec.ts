import assert from "node:assert/strict";
import {mkdir,readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {homedir} from "node:os";
import {ResultsSchema} from "../src/lib/results-contract";
import {UploadArchiveSchema} from "../src/lib/upload-contract";

// This flow rejects an unapproved script; it never submits the live public example.
const base=process.env.PUBLIC_DEMO_TEST_URL??"http://127.0.0.1:3107";
const wrapper=join(homedir(),".codex/skills/playwright/scripts/playwright_cli.sh");
const command=await Bun.file(wrapper).exists()?[wrapper]:["npx","--yes","--package","@playwright/cli","playwright-cli"];
const output=resolve("output/playwright");await mkdir(output,{recursive:true});
async function cli(...args:string[]){
  const child=Bun.spawn([...command,"--session=kuku-public-demo",...args],{stdout:"pipe",stderr:"pipe",env:{...process.env,GROQ_API_KEY:"",GEMINI_API_KEY:""}});
  const [stdout,stderr,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);
  if(code!==0||stdout.includes("### Error"))throw new Error((stdout+stderr).slice(-4000));return stdout;
}
try{
  const response=await fetch(base+"/api/results");assert.equal(response.status,200);
  const expected=ResultsSchema.parse(await response.json());assert.equal(expected.showTitle,"Night Platform — Episode 1");
  await cli("open",base,"--browser","chrome");
  const result=await cli("run-code",`async page=>{
    const check=(value,message)=>{if(!value)throw new Error(message)};const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.setViewportSize({width:1440,height:1050});
    await page.getByRole('heading',{level:1,name:'Find the moment. Make them watch.'}).waitFor();await page.getByRole('link',{name:'Open studio',exact:true}).first().click();await page.getByRole('region',{name:'Public demo notice'}).waitFor();await page.getByRole('heading',{name:'Night Platform — Episode 1',exact:true}).waitFor();
    check((await page.locator('footer').innerText()).includes('Public demo · Invented screenplay'),'Public footer incorrectly promises local-only privacy');
    check(await page.locator('.candidate-choice').count()===1,'Demo did not show its single recorded cut');
    check((await page.locator('body').innerText()).includes('Not human reviewed'),'Human review label missing');
    await page.getByLabel('View',{exact:true}).selectOption('all');await page.locator('.source-details>summary').click();await page.getByText('EVACUATE',{exact:false}).first().waitFor();
    check(await page.getByRole('button',{name:'Approve clip',exact:true}).count()===0,'Public demo exposes review mutation');await page.locator('.run-details>summary').click();const reviewPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download review JSON'}).click();await(await reviewPromise).saveAs(${JSON.stringify(join(output,"phase-7-review.json"))});
    const rawPromise=page.waitForEvent('download');await page.getByRole('link',{name:'Download recorded analysis outputs'}).click();await(await rawPromise).saveAs(${JSON.stringify(join(output,"phase-7-raw.json"))});
    await page.locator('.upload-panel>summary').click();await page.getByRole('heading',{name:'Reanalyze the public example.'}).waitFor();
    await page.getByLabel('Episode screenplay').setInputFiles({name:'unapproved.txt',mimeType:'text/plain',buffer:Buffer.from('Invented unsupported input')});
    await page.getByRole('button',{name:'Analyze episode',exact:true}).click();await page.getByText('This public demo accepts only the unchanged Night Platform example.',{exact:false}).waitFor();
    check(await page.locator('article').count()===0,'Rejected upload showed stale analysis');await page.getByRole('button',{name:'Return to recorded demo'}).click();await page.locator('article').waitFor();
    await page.screenshot({path:${JSON.stringify(join(output,"phase-7-desktop.png"))},fullPage:true});
    await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Mobile page overflow');
    await page.screenshot({path:${JSON.stringify(join(output,"phase-7-mobile.png"))},fullPage:true});
    await page.reload();await page.locator('article').waitFor();await page.keyboard.press('Tab');check(await page.locator('.skip-link').evaluate(node=>node===document.activeElement),'Skip link is not first');await page.keyboard.press('Enter');check(await page.locator('#main').evaluate(node=>node===document.activeElement),'Skip link did not focus results');
    check(errors.length===0,'Demo runtime errors: '+errors.join('; '));return {passed:true};
  }`);
  const block=result.match(/### Result\s*\n([^\n]+)/)?.[1];assert(block,"Browser result missing");
  const outcome:unknown=JSON.parse(block);assert(outcome&&typeof outcome==="object"&&"passed" in outcome&&outcome.passed===true,"Public browser did not report success");
  assert.deepEqual(ResultsSchema.parse(JSON.parse(await readFile(join(output,"phase-7-review.json"),"utf8"))),expected);
  assert.deepEqual(UploadArchiveSchema.parse(JSON.parse(await readFile(join(output,"phase-7-raw.json"),"utf8"))),UploadArchiveSchema.parse(await(await fetch(base+"/demo/analysis-outputs.json")).json()));
  console.log("PASS: public demo results, evidence, exact exports, example-only rejection, recovery, mobile and keyboard; no live inference submitted.");
}finally{await cli("close").catch(()=>{});}
