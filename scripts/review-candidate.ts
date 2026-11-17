import {parseArgs} from "node:util";
import {CandidateReviewSchema} from "../src/lib/contracts";
import {prepareReviewPacket,recordReview} from "../src/lib/review";

async function main() {
  const args=process.argv.slice(2);if(args[0]==="--") args.shift();
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{id:{type:"string"},decision:{type:"string"},reviewer:{type:"string"},note:{type:"string"},prepare:{type:"boolean"},help:{type:"boolean"}}});
  const usage="Usage: bun run review:candidate -- <run-directory> --prepare\n       bun run review:candidate -- <run-directory> --id <candidate-id> --decision <approved|rejected> --reviewer <your-name> --note <source-based-reason>";
  if(values.help){console.log(usage);return;}
  const directory=positionals[0];if(positionals.length!==1||!directory) throw new Error(usage);
  if(values.prepare){if(values.id||values.decision||values.reviewer||values.note) throw new Error(usage);console.log(JSON.stringify(await prepareReviewPacket(directory)));return;}
  const review=CandidateReviewSchema.parse({candidateId:values.id,decision:values.decision,reviewer:values.reviewer,note:values.note,timestamp:new Date().toISOString()});
  const report=await recordReview(directory,review);const current=new Set(report.allCandidates.map(candidate=>candidate.id));const latest=new Map<string,typeof review>();
  for(const item of report.reviews) if(current.has(item.candidateId)){const previous=latest.get(item.candidateId);if(!previous||Date.parse(item.timestamp)>Date.parse(previous.timestamp)||(item.timestamp===previous.timestamp&&item.decision==="rejected")) latest.set(item.candidateId,item);}
  console.log(JSON.stringify({decision:review.decision,candidateId:review.candidateId,reviewer:review.reviewer,reviewed:latest.size,totalCandidates:report.allCandidates.length,approved:[...latest.values()].filter(item=>item.decision==="approved").length,rejected:[...latest.values()].filter(item=>item.decision==="rejected").length,rankingStatus:report.rankingStatus,shortlistSize:report.top10.length}));
}
main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:"Human review failed.");process.exitCode=1;});
