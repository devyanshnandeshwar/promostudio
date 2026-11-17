import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseEpisode } from "../src/lib/parse-script";
import { resolveSuggestions } from "../src/lib/analyze";
import { rankCandidates } from "../src/lib/rank";
import type { PromoCandidate } from "../src/lib/contracts";

export function candidate(id: string, startMs = 0, endMs = 30_000, episodeId = "episode-a"): PromoCandidate {
  const episode = parseEpisode(readFileSync(new URL("./fixtures/synthetic-episode.txt", import.meta.url), "utf8"), "rank.txt");
  const raw = JSON.parse(readFileSync(new URL("./fixtures/model-responses/valid.json", import.meta.url), "utf8")
    .replace('"fixture"', JSON.stringify(episode.id)).replaceAll('"open"', JSON.stringify(episode.events[0]?.id)).replaceAll('"close"', JSON.stringify(episode.events[6]?.id)));
  const value = resolveSuggestions(episode, raw).candidates[0];
  if (!value) throw new Error("Invalid ranking fixture");
  const shift = (time: number) => Math.round(startMs + time * (endMs - startMs) / 30_000);
  return {...value, id, episodeId, durationMs: endMs - startMs, segment: {...value.segment, startMs, endMs},
    evidence: value.evidence.map(event => ({...event, startMs: shift(event.startMs), endMs: shift(event.endMs)})),
    emotionalBeats: value.emotionalBeats.map(beat => ({...beat, startMs: shift(beat.startMs), endMs: shift(beat.endMs)})),
    standaloneReview: {standaloneClarity: 3, explanation: "Understandable selected interval.", unsupportedContext: [], unresolved: true, sexualOrSuggestive: false}};
}

test("ranking is stable under input order and recomputes equal-weight scores", () => {
  const a = candidate("a"); const b = candidate("b", 60_000, 90_000);
  const stronger = {...b, scores: {...b.scores, hook: 4}, scoreTotal: 15};
  expect(rankCandidates([a, stronger], [], 10).map(item => item.id)).toEqual(["b", "a"]);
  expect(rankCandidates([stronger, a], [], 10).map(item => item.id)).toEqual(["b", "a"]);
});

test("suppresses same-episode overlap at IoU 0.70, retaining distinct episodes and alternatives in input", () => {
  const a = candidate("a", 0, 34_000); const b = candidate("b", 6_000, 40_000);
  const c = candidate("c", 6_000, 40_000, "episode-b");
  expect(rankCandidates([c, b, a], [], 10).map(item => item.id)).toEqual(["a", "c"]);
  expect(rankCandidates([a, candidate("d", 6_001, 40_001)], [], 10)).toHaveLength(2);
});

test("requires human approval for flagged candidates and honors the latest rejection", () => {
  const flagged = {...candidate("flagged"), eligibility: "needs_review", contentFlags: {sexualOrSuggestive: true, other: []}} satisfies PromoCandidate;
  expect(rankCandidates([flagged], [], 10)).toEqual([]);
  const approved = {candidateId: flagged.id, decision: "approved", reviewer: "editor", timestamp: "2026-11-16T00:00:00Z", note: "Reviewed source."} as const;
  expect(rankCandidates([flagged], [approved], 10)).toHaveLength(1);
  const rejected = {...approved, decision: "rejected", timestamp: "2026-11-16T01:00:00Z"} as const;
  expect(rankCandidates([flagged], [rejected, approved], 10)).toEqual([]);
  expect(flagged.eligibility).toBe("needs_review");
});

test("never pads a shortlist, approves invalid content, or trusts a forged score", () => {
  const a = candidate("a");
  expect(rankCandidates([a], [], 10)).toHaveLength(1);
  expect(rankCandidates([a], [], 0)).toEqual([]);
  expect(rankCandidates([{...a, scoreTotal: 20}], [], 10)).toEqual([]);
  expect(rankCandidates([{...a, standaloneReview: undefined}], [], 10)).toEqual([]);
  expect(rankCandidates([{...a, cliffhanger: {...a.cliffhanger, unresolved: false}}], [], 10)).toEqual([]);
});
