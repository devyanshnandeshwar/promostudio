import {expect,test} from "bun:test";
import {readFile} from "node:fs/promises";
import {upgradeLegacyScores} from "../src/lib/score-scale";
import {ResultsSchema} from "../src/lib/results-contract";
import {RubricScoresSchema} from "../src/lib/contracts";
import {applyReviews} from "../src/lib/review-results";

const legacy=async()=>JSON.parse(await readFile("public/demo/landing-results.json","utf8"));

test("pre-v8 results gain one point per criterion and five on the total, once",async()=>{
  const raw=await legacy();const before=raw.candidates[0];
  const results=ResultsSchema.parse(raw);const after=results.candidates[0]!;
  expect(results.scoreScale).toBe("1-5");
  expect(after.scores).toEqual(Object.fromEntries(Object.entries(before.scores).map(([key,value])=>[key,(value as number)+1])) as typeof after.scores);
  expect(after.scoreTotal).toBe(before.scoreTotal+5);
  expect(after.standaloneReview?.standaloneClarity).toBe(before.standaloneReview.standaloneClarity+1);
  expect(ResultsSchema.parse(results).candidates[0]?.scoreTotal).toBe(after.scoreTotal);
});

test("current-scale results and non-results values pass through unchanged",async()=>{
  const current={...await legacy(),promptVersion:"promo-v8"};
  expect(upgradeLegacyScores(current)).toBe(current);
  expect(upgradeLegacyScores(null)).toBeNull();
  expect(upgradeLegacyScores({promptVersion:"promo-v7",candidates:[],scoreScale:"1-5"})).toEqual({promptVersion:"promo-v7",candidates:[],scoreScale:"1-5"});
});

test("model output must use 1–5 and a converted clarity of 3 still ranks",async()=>{
  expect(RubricScoresSchema.safeParse({hook:0,cliffhanger:3,standaloneClarity:3,emotionalProgression:3,pacing:3}).success).toBe(false);
  expect(RubricScoresSchema.safeParse({hook:5,cliffhanger:1,standaloneClarity:3,emotionalProgression:3,pacing:3}).success).toBe(true);
  const results=ResultsSchema.parse(await legacy());const candidate=results.candidates[0]!;
  expect(applyReviews(results,[]).candidates[0]?.shortlistRank).toBe(1);
  const unclear={...candidate,scores:{...candidate.scores,standaloneClarity:2},scoreTotal:candidate.scoreTotal-candidate.scores.standaloneClarity+2};
  expect(applyReviews({...results,candidates:[unclear]},[]).candidates[0]?.shortlistRank).toBeNull();
});
