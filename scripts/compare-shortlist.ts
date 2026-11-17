import {randomUUID} from "node:crypto";
import {mkdir,readFile} from "node:fs/promises";
import {dirname,join,resolve} from "node:path";
import {parseArgs} from "node:util";
import {qualifyCandidate,resolveSuggestions} from "../src/lib/analyze";
import {CandidateSuggestionSchema} from "../src/lib/contracts";
import {compareClips,compareShortlist,GEMINI_ENDPOINT,GEMINI_MODEL,GeminiConfigSchema} from "../src/lib/compare";
import {parseEpisode} from "../src/lib/parse-script";

async function main(){
  const args=process.argv.slice(2);if(args[0]==="--")args.shift();
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{demo:{type:"boolean"},output:{type:"string"},help:{type:"boolean"}}});
  const usage="Usage: bun run compare:shortlist -- <run-directory> [--output <new-directory>]\n       bun run compare:shortlist -- --demo [--output <new-directory>]";
  if(values.help){console.log(usage);return;}
  if(values.demo?positionals.length!==0:positionals.length!==1)throw new Error(usage);
  if(process.env.GEMINI_FREE_PLAN_CONFIRMED!=="true")throw new Error("Confirm the Gemini key project is Free Tier, then set GEMINI_FREE_PLAN_CONFIRMED=true. Paid comparison is disabled.");
  const config=GeminiConfigSchema.parse({endpoint:GEMINI_ENDPOINT,model:GEMINI_MODEL,apiKeyEnv:"GEMINI_API_KEY",freePlanConfirmed:true,timeoutMs:60000});
  const outputDirectory=resolve(values.output??join("runs/comparisons",randomUUID()));await mkdir(dirname(outputDirectory),{recursive:true,mode:0o700});
  let summary;
  if(values.demo){
    const text=await readFile(new URL("../tests/fixtures/synthetic-episode.txt",import.meta.url),"utf8");const episode=parseEpisode(text,"synthetic-episode.txt");
    const fixture=JSON.parse(await readFile(new URL("../tests/fixtures/model-responses/valid.json",import.meta.url),"utf8"));
    const suggestion=CandidateSuggestionSchema.parse({...fixture.candidates[0],episodeId:episode.id});
    const qualified=qualifyCandidate(suggestion,new Map([["open",episode.events[0]!.id],["close",episode.events[6]!.id]]));
    const proposal=resolveSuggestions(episode,{candidates:[qualified]}).candidates[0];if(!proposal)throw new Error("Bundled synthetic cut is invalid.");
    const candidate={...proposal,standaloneReview:{standaloneClarity:proposal.scores.standaloneClarity,explanation:proposal.standaloneExplanation,unsupportedContext:proposal.unsupportedContext,unresolved:proposal.cliffhanger.unresolved,sexualOrSuggestive:proposal.contentFlags.sexualOrSuggestive}};
    summary=await compareClips({outputDirectory,config,baseline:{kind:"synthetic-fixture"},clips:[{episode,candidate}]});
  }else summary=await compareShortlist({runDirectory:positionals[0]!,outputDirectory,config});
  console.log(JSON.stringify({status:summary.status,baseline:summary.baseline,assessed:summary.results.filter(result=>result.status==="succeeded").length,total:summary.results.length,usage:summary.usage,outputDirectory}));
  if(summary.status!=="succeeded")process.exitCode=1;
}
main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:"Gemini comparison failed.");process.exitCode=1;});
