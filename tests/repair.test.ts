import {expect,test} from "bun:test";
import {readFileSync} from "node:fs";
import {fallbackCandidate,qualifyCandidate,repairSuggestion,resolveSuggestions} from "../src/lib/analyze";
import {CandidateSuggestionSchema} from "../src/lib/contracts";
import {parseEpisode} from "../src/lib/parse-script";

// A real Gemini suggestion for the public example, accepted as recorded (events 1–7, cliffhanger 6–7).
const episode=parseEpisode(readFileSync("public/examples/night-platform.txt","utf8"),"fixtures/night-platform.txt");
const aliases=new Map(episode.events.map((event,index)=>[`event-${index+1}`,event.id]));
const good={...qualifyCandidate(CandidateSuggestionSchema.parse(JSON.parse(readFileSync("tests/fixtures/night-platform-suggestion.json","utf8"))),aliases),episodeId:episode.id};
const whole={startMs:0,endMs:episode.durationMs};
// The common model mistake: ending on the start edge of the cliffhanger event, which cuts that event out.
const clipped={...good,end:{eventId:episode.events[6]!.id,edge:"start" as const}};

test("the recorded suggestion passes and the clipped one fails for cutting off cited evidence",()=>{
  expect(resolveSuggestions(episode,{candidates:[good]}).rejectedSuggestions).toHaveLength(0);
  expect(resolveSuggestions(episode,{candidates:[clipped]}).rejectedSuggestions[0]?.reasons).toContain("EVIDENCE_OUTSIDE_CLIP");
});

test("repair widens to whole events covering the cited evidence and then passes every source rule",()=>{
  const repaired=repairSuggestion(episode,clipped,whole);
  expect(repaired?.end).toEqual({eventId:episode.events[6]!.id,edge:"end"});
  expect(resolveSuggestions(episode,{candidates:[repaired]}).rejectedSuggestions).toHaveLength(0);
});

test("repair gives up rather than leave the analysis window",()=>{
  expect(repairSuggestion(episode,clipped,{startMs:0,endMs:episode.events[6]!.startMs})).toBeNull();
});

test("fallback picks the highest-scoring buildable rejected suggestion and keeps its reasons",()=>{
  const weaker={...clipped,scores:{...clipped.scores,hook:0}};
  const rejected=resolveSuggestions(episode,{candidates:[weaker,clipped]}).rejectedSuggestions;
  const fallback=fallbackCandidate(episode,rejected);
  expect(fallback?.candidate.scoreTotal).toBe(Object.values(good.scores).reduce((a,b)=>a+b,0));
  expect(fallback?.reasons).toContain("EVIDENCE_OUTSIDE_CLIP");
  expect(fallbackCandidate(episode,[])).toBeNull();
});
