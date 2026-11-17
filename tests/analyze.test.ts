import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseEpisode } from "../src/lib/parse-script";
import { analysisWindows, resolveSuggestions } from "../src/lib/analyze";

const suggestion = JSON.parse(readFileSync(new URL("./fixtures/model-responses/valid.json", import.meta.url), "utf8"));

function fixture(durationMs = 30_000) {
  const stamp = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2,"0")}:${String(Math.floor(ms / 1_000) % 60).padStart(2,"0")}.${String(ms % 1_000).padStart(3,"0")}`;
  const text = `EPISODE NUMBER: Fixture\n--- SCRIPT START ---\nSCENE 01\nScene start: 00:00.000\nScene end: ${stamp(durationMs)}\n**ACTION:**\nStart: (00:00.000) | End: (00:02.000)\nThe console flashes.\n**VOICE:**\nStart: (${stamp(durationMs - 2_000)}) | End: (${stamp(durationMs)})\n"Don't open the door."\n--- SCRIPT END ---`;
  const episode = parseEpisode(text,"fixture.txt");
  const raw = structuredClone(suggestion);
  raw.candidates[0].episodeId = episode.id;
  const serialized = JSON.stringify(raw).replaceAll('"open"', JSON.stringify(episode.events[0]?.id)).replaceAll('"close"', JSON.stringify(episode.events[1]?.id));
  return {episode, raw: JSON.parse(serialized)};
}

describe("source-resolved analysis", () => {
  test("covers long episodes with 100-second windows and a full 60-second overlap", () => {
    expect(analysisWindows(30_000)).toEqual([{startMs:0,endMs:30_000}]);
    expect(analysisWindows(138_000)).toEqual([{startMs:0,endMs:100_000},{startMs:40_000,endMs:138_000}]);
    expect(analysisWindows(168_000)).toEqual([{startMs:0,endMs:100_000},{startMs:40_000,endMs:140_000},{startMs:80_000,endMs:168_000}]);
    expect(()=>analysisWindows(Number.MAX_SAFE_INTEGER)).toThrow("window limit");
  });
  test("resolves times and verbatim evidence from the source and derives stable candidate IDs", () => {
    const {episode,raw} = fixture();
    const result = resolveSuggestions(episode,raw);
    expect(result.rejectedSuggestions).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.segment).toMatchObject({startMs:0,endMs:30_000});
    expect(result.candidates[0]?.durationMs).toBe(30_000);
    expect(result.candidates[0]?.evidence[0]?.text).toBe("The console flashes.");
    expect(result.candidates[0]?.scoreTotal).toBe(14);
    expect(result.candidates[0]?.eligibility).toBe("eligible");
    expect(result.candidates[0]?.id).toBe(resolveSuggestions(episode,raw).candidates[0]?.id);
  });

  test.each([[19_999,false],[20_000,true],[60_000,true],[60_001,false]])("enforces duration %i ms eligibility %s", (duration,valid) => {
    const {episode,raw} = fixture(duration);
    const result = resolveSuggestions(episode,raw);
    expect(result.candidates.length).toBe(valid ? 1 : 0);
    if (!valid) expect(result.rejectedSuggestions[0]?.reasons).toContain("DURATION_OUT_OF_RANGE");
  });

  test("rejects nonexistent source IDs and foreign episode identities", () => {
    const {episode,raw} = fixture();
    raw.candidates[0].start.eventId = "invented";
    expect(resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons).toContain("UNKNOWN_EVENT");
    raw.candidates[0].episodeId = "another-show";
    expect(resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons).toContain("EPISODE_MISMATCH");
  });

  test("does not accept model-supplied timestamps or quoted evidence", () => {
    const {episode,raw} = fixture();
    raw.candidates[0].startMs = 999_999;
    raw.candidates[0].quote = "Invented evidence";
    expect(resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons).toContain("INVALID_SUGGESTION_SCHEMA");
  });

  test("rejects reversed boundaries and emotional beats outside the selected clip", () => {
    const {episode,raw} = fixture(60_000);
    raw.candidates[0].start = {eventId:episode.events[1]?.id,edge:"end"};
    expect(resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons).toContain("INVALID_CLIP_BOUNDARIES");
    const withMiddle = parseEpisode("--- SCRIPT START ---\nSCENE 01\nScene start: 00:00.00\nScene end: 01:00.00\n**ACTION:**\nStart: (00:00.00) | End: (00:02.00)\nOpen\n**ACTION:**\nStart: (00:20.00) | End: (00:40.00)\nMiddle\n**VOICE:**\nStart: (00:58.00) | End: (01:00.00)\nClose\n--- SCRIPT END ---","beats.txt");
    const data = fixture(60_000).raw;
    data.candidates[0].episodeId = withMiddle.id;
    data.candidates[0].start = {eventId:withMiddle.events[1]?.id,edge:"start"};
    data.candidates[0].end = {eventId:withMiddle.events[2]?.id,edge:"end"};
    data.candidates[0].emotionalBeats[0].evidenceEventIds = [withMiddle.events[0]?.id];
    expect(resolveSuggestions(withMiddle,data).rejectedSuggestions[0]?.reasons).toContain("BEAT_OUTSIDE_CLIP");
  });

  test.each(["start","end"])("rejects a %s boundary through active dialogue", (edge) => {
    const {episode,raw} = fixture();
    const dialogue = episode.events[1];
    if (!dialogue) throw new Error("Missing dialogue fixture");
    episode.events.push({...dialogue,id:"overlapping-dialogue",startMs:edge==="start"?0:29_000,endMs:edge==="start"?3_000:31_000});
    if (edge==="start") {
      const opening = episode.events[0];
      if (!opening) throw new Error("Missing opening fixture");
      opening.startMs = 500;
    } else {
      episode.durationMs = 32_000;
    }
    expect(resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons).toContain("DIALOGUE_CUT");
  });

  test("rejects unsupported hooks, resolved endings, and outside narrative context", () => {
    const {episode,raw} = fixture();
    raw.candidates[0].hook.eventIds = [episode.events[1]?.id];
    raw.candidates[0].cliffhanger.unresolved = false;
    raw.candidates[0].unsupportedContext = ["Needs the synopsis"];
    raw.candidates[0].reveal.requiresOutsideContext = true;
    const reasons = resolveSuggestions(episode,raw).rejectedSuggestions[0]?.reasons;
    expect(reasons).toContain("HOOK_NOT_IN_FIRST_THREE_SECONDS");
    expect(reasons).toContain("ENDING_RESOLVED");
    expect(reasons).toContain("INSUFFICIENT_STANDALONE_CLARITY");
  });

  test("keeps sexual/suggestive candidates visible but excluded pending human approval", () => {
    const {episode,raw} = fixture();
    raw.candidates[0].contentFlags.sexualOrSuggestive = true;
    expect(resolveSuggestions(episode,raw).candidates[0]?.eligibility).toBe("needs_review");
  });

  test("records empty successful suggestions without inventing a recommendation", () => {
    expect(resolveSuggestions(fixture().episode,{candidates:[]})).toEqual({candidates:[],rejectedSuggestions:[],drafts:[]});
  });

  test("derives emotional beat bounds from full evidence intervals, including overlapping camera coverage", () => {
    const {episode,raw}=fixture();
    const source=episode.events[0];
    if(!source) throw new Error("Missing source fixture");
    episode.events.push({...source,id:"overlapping-camera",kind:"camera",startMs:0,endMs:8_000});
    raw.candidates[0].emotionalBeats=[{characterEmotion:"Alarm",viewerResponse:"Possible curiosity",explanation:"The reaction and camera direction support this reading.",evidenceEventIds:[source.id,"overlapping-camera"]}];
    const result=resolveSuggestions(episode,raw);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.emotionalBeats[0]?.startMs).toBe(0);
    expect(result.candidates[0]?.emotionalBeats[0]?.endMs).toBe(8_000);
  });

  test("rejects boundary-crossing directions rather than approving a clip with omitted context", () => {
    const {episode,raw}=fixture();
    const source=episode.events[0];
    if(!source) throw new Error("Missing source fixture");
    episode.durationMs=40_000;
    episode.events.push({...source,id:"continuous-action",kind:"action",startMs:0,endMs:40_000,text:"Continuous activity spans the entire interval."});
    const result=resolveSuggestions(episode,raw);
    expect(result.candidates).toHaveLength(0);
    expect(result.rejectedSuggestions[0]?.reasons).toContain("PARTIAL_EVENT_AT_BOUNDARY");
  });
});
