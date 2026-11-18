import {expect,test} from "bun:test";
import {ResultsSchema} from "../src/lib/results-contract";
import {applyReviews} from "../src/lib/review-results";
import type {CandidateReview} from "../src/lib/contracts";

const demo=async()=>ResultsSchema.parse(await Bun.file("public/demo/results.json").json());
const decision=(candidateId:string,value:"approved"|"rejected"):CandidateReview=>({candidateId,decision:value,reviewer:"Synthetic editor",note:"Synthetic source inspection.",timestamp:"2026-11-18T12:00:00.000Z"});
test("human decisions update eligibility and labels without changing model scores",async()=>{
  const data=await demo();const candidate=data.candidates[0];if(!candidate)throw new Error("Missing fixture");
  const rejected=applyReviews(data,[decision(candidate.id,"rejected")]);
  expect(rejected.candidates[0]?.shortlistRank).toBeNull();expect(rejected.candidates[0]?.review?.decision).toBe("rejected");
  expect(rejected.candidates[0]?.scores).toEqual(candidate.scores);
  const flagged=structuredClone(data);flagged.candidates[0]!.contentFlags.sexualOrSuggestive=true;flagged.candidates[0]!.eligibility="needs_review";
  expect(applyReviews(flagged,[]).candidates[0]?.shortlistRank).toBeNull();
  expect(applyReviews(flagged,[decision(candidate.id,"approved")]).candidates[0]?.shortlistRank).toBe(1);
});
test("approval cannot rank an unverified or incomplete clip",async()=>{
  const data=await demo();const candidate=data.candidates[0];if(!candidate)throw new Error("Missing fixture");
  candidate.checkFailures=["DIALOGUE_CUT"];
  expect(applyReviews(data,[decision(candidate.id,"approved")]).candidates[0]?.shortlistRank).toBeNull();
  delete candidate.checkFailures;candidate.analysisComplete=false;
  expect(applyReviews(data,[decision(candidate.id,"approved")]).candidates[0]?.shortlistRank).toBeNull();
});
test("latest human decision uses actual time across timezone offsets",async()=>{
  const data=await demo();const candidate=data.candidates[0];if(!candidate)throw new Error("Missing fixture");
  const early={...decision(candidate.id,"approved"),timestamp:"2026-11-18T12:30:00+05:30"};
  const late={...decision(candidate.id,"rejected"),timestamp:"2026-11-18T08:00:00Z"};
  expect(applyReviews(data,[early,late]).candidates[0]?.review?.decision).toBe("rejected");
});
