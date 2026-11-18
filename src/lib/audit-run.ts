import assert from "node:assert/strict";
import {readFile, readdir, realpath} from "node:fs/promises";
import {join, resolve} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {z} from "zod";
import {analysisWindows, qualifyCandidate, resolveSuggestions} from "./analyze";
import {CandidateSuggestionSchema, ClipAssessmentSchema, StoredRubricScoresSchema, EpisodeAnalysisSchema, EpisodeSchema, PromoCandidateSchema, type Episode, type PromoCandidate} from "./contracts";
import {ModelConfigSchema} from "./model";
import {parseProviderJson} from "./provider-json";
import {buildReport, configurationHash, episodeStatus, inputFiles, readAttemptResult, readShowRun, readSource, ShowReportSchema} from "./show-run";
// Saved runs from before promo-v8 hold 0–4 scores; the audit checks consistency, not the current scale.
const StoredSuggestionSchema = CandidateSuggestionSchema.extend({scores: StoredRubricScoresSchema});
const StoredAssessmentSchema = ClipAssessmentSchema.extend({scores: StoredRubricScoresSchema});

const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, "utf8"));

export function verifyCandidate(episode: Episode, candidate: PromoCandidate) {
  const edge = (time: number) => {
    const starting = episode.events.find(event => event.startMs === time);
    if (starting) return {eventId: starting.id, edge: "start" as const};
    const ending = episode.events.find(event => event.endMs === time);
    assert(ending, "Boundary missing from source"); return {eventId: ending.id, edge: "end" as const};
  };
  const suggestion = Object.fromEntries(Object.keys(CandidateSuggestionSchema.shape).map(key => [key, key === "start" ? edge(candidate.segment.startMs) : key === "end" ? edge(candidate.segment.endMs) : key === "emotionalBeats" ? candidate.emotionalBeats.map(({startMs: _start, endMs: _end, ...beat}) => beat) : candidate[key as keyof PromoCandidate]]));
  const resolved = resolveSuggestions(episode, {candidates: [suggestion]});
  assert.equal(resolved.rejectedSuggestions.length, 0, "Candidate fails deterministic source rules");
  const rebuilt = resolved.candidates[0]; assert(rebuilt);
  assert.deepEqual({...rebuilt, suggestionIndex: candidate.suggestionIndex, standaloneReview: candidate.standaloneReview,
    ...(candidate.generationModel?{generationModel:candidate.generationModel}:{}),...(candidate.assessmentModel?{assessmentModel:candidate.assessmentModel}:{}),
    ...(candidate.generationRoute?{generationRoute:candidate.generationRoute}:{}),...(candidate.assessmentRoute?{assessmentRoute:candidate.assessmentRoute}:{})}, candidate, "Candidate differs from source-derived timing, evidence or score");
  assert(candidate.standaloneReview, "Missing standalone assessment");
  assert.deepEqual(candidate.standaloneReview, {standaloneClarity: candidate.scores.standaloneClarity, explanation: candidate.standaloneExplanation, unsupportedContext: candidate.unsupportedContext, unresolved: candidate.cliffhanger.unresolved, sexualOrSuggestive: candidate.standaloneReview.sexualOrSuggestive});
}

export async function auditRun(directory: string): Promise<{ok: boolean; final: boolean; findings: string[]}> {
  const findings: string[] = []; let final = false;
  try {
    const root = await realpath(resolve(directory));
    const run = await readShowRun(root);
    assert.equal(run.configurationHash, configurationHash(run.configuration), "Configuration hash mismatch");
    assert.deepEqual(await inputFiles(run.inputDirectory), run.episodes.map(entry => entry.fileName), "Source inventory changed");
    const ids = new Set<string>(); const titles = new Set<string>();
    for (const [index, entry] of run.episodes.entries()) {
      try {
        const source = await readSource(join(run.inputDirectory, entry.fileName));
        assert.equal(source.sourceHash, entry.sourceHash, "Source hash changed");
        if (source.kind === "parsed") {
          const title = source.episode.title.toLowerCase().trim();
          if (titles.has(title)) {
            const attempt = entry.attempts.at(-1);
            assert.equal(entry.episodeId, null); assert.equal(attempt?.status, "failed"); assert.equal(attempt?.error?.code, "DUPLICATE_EPISODE_IDENTITY");
            continue;
          }
          titles.add(title);
          assert.equal(source.episode.id, entry.episodeId, "Episode ID changed");
          assert(!ids.has(source.episode.id), "Duplicate episode ID"); ids.add(source.episode.id);
        }
        const attempt = entry.attempts.at(-1);
        if (!attempt || !["succeeded", "failed"].includes(episodeStatus(entry))) continue;
        if (!attempt.analysisRunId) { assert.equal(attempt.status, "failed"); continue; }
        const result = await readAttemptResult(root, index, attempt);
        assert.equal(result.status, attempt.status, "Attempt status differs from saved analysis");
        assert.equal(result.episodeId, entry.episodeId);
        const child = result.artifactDirectory;
        assert.deepEqual(EpisodeAnalysisSchema.parse(await json(join(child, "result.json"))), result, "Cached analysis differs from raw result");
        const episode = EpisodeSchema.parse(await json(join(child, "episode.json")));
        assert(source.kind === "parsed", "Analyzed source is invalid"); assert.deepEqual(episode, source.episode, "Saved episode differs from source");
        const manifest = z.object({runId: z.string(), promptVersion: z.string(), schemaVersion: z.string(), config: ModelConfigSchema}).parse(await json(join(child, "manifest.json")));
        assert.equal(manifest.runId, result.runId); assert.equal(manifest.promptVersion, run.promptVersion); assert.equal(manifest.schemaVersion, run.modelSchemaVersion);
        assert.equal(configurationHash(manifest.config), run.configurationHash, "Analysis configuration mismatch");
        const files = await readdir(child); const decoded: unknown[] = [];
        const generations: {input: unknown; outputs: unknown[]}[] = [];
        for (const request of files.filter(file => /^request-\d+\.json$/.test(file))) {
          const number = request.match(/\d+/)?.[0]; const response = `response-${number}.txt`;
          assert(files.includes(response) || files.includes(`error-${number}.json`), "Request has no raw response or transport error");
          if (!files.includes(response)) continue;
          assert(files.includes(`response-${number}-metadata.json`), "Raw response metadata missing");
          const requestBody = z.object({messages: z.array(z.object({content: z.string()})).min(2)}).parse(await json(join(child, request)));
          const input: unknown = JSON.parse(requestBody.messages[1]!.content); const outputs: unknown[] = [];
          generations.push({input, outputs});
          try {
            const envelope = z.object({choices: z.array(z.object({message: z.object({content: z.string()})})).optional(), error: z.object({failed_generation: z.string()}).optional()}).parse(await json(join(child, response)));
            const content = envelope.choices?.[0]?.message.content ?? envelope.error?.failed_generation;
            if (content) {
              const closure=parseProviderJson(content);
              if(closure.appended)assert.deepEqual(await json(join(child,`closed-json-${number}.json`)),{text:closure.text,appended:closure.appended},"JSON closure differs from the raw provider response");
              const value:unknown=closure.value;outputs.push(value);if(StoredSuggestionSchema.safeParse(value).success)outputs.push({candidates:[value]});decoded.push(...outputs);
            }
          } catch { /* Invalid raw responses are preserved and must not supply accepted content. */ }
        }
        if (result.status === "succeeded") {
          assert(files.some(file => /^request-\d+\.json$/.test(file)), "Successful analysis has no raw request");
          const windows = run.configuration.freePlanConfirmed ? analysisWindows(episode.durationMs) : [{startMs: 0, endMs: episode.durationMs}];
          assert.deepEqual(await json(join(child, "analysis-windows.json")), windows, "Analysis windows differ from the complete source timeline");
          assert.deepEqual(files.filter(file => /^window-\d+-suggestions\.json$/.test(file)).sort(), windows.map((_, windowIndex) => `window-${windowIndex}-suggestions.json`).sort(), "Analysis window artifacts are incomplete");
          const suggestions: unknown[] = [];
          for (const [windowIndex, window] of windows.entries()) {
            const batch = z.object({candidates: z.array(StoredSuggestionSchema).max(8)}).parse(await json(join(child, `window-${windowIndex}-suggestions.json`)));
            const expectedInput = {episodeId: episode.id, durationMs: episode.durationMs, window, eventColumns: ["id", "kind", "label", "startMs", "endMs", "text"],
              events: episode.events.map((event, eventIndex) => ({...event, alias: `event-${eventIndex + 1}`})).filter(event => event.startMs < window.endMs && event.endMs > window.startMs).map(event => [event.alias, event.kind, event.label, event.startMs, event.endMs, event.text]), storyContext: null};
            assert(generations.some(record => isDeepStrictEqual(record.input, expectedInput) && record.outputs.some(value => isDeepStrictEqual(value, batch))), "Window has no matching complete-source request and unedited provider response");
            suggestions.push(...batch.candidates);
          }
          assert.deepEqual(await json(join(child, "suggestions.json")), {candidates: suggestions});
        }
        const aliases = new Map(episode.events.map((event, eventIndex) => [`event-${eventIndex + 1}`, event.id]));
        for (const candidate of result.candidates) {
          verifyCandidate(episode, candidate);
          const saved = z.object({candidateId: z.string(), assessment: StoredAssessmentSchema}).parse(await json(join(child, `clip-assessment-${candidate.suggestionIndex}.json`)));
          assert.equal(saved.candidateId, candidate.id);
          assert(decoded.some(value => isDeepStrictEqual(value, saved.assessment)), "Assessment has no matching unedited provider response");
          const assessment = qualifyCandidate({...saved.assessment, episodeId: episode.id, start: {eventId: episode.events[0]!.id, edge: "start"}, end: {eventId: episode.events[0]!.id, edge: "end"}}, aliases);
          for (const key of Object.keys(ClipAssessmentSchema.shape) as (keyof z.infer<typeof ClipAssessmentSchema>)[]) {
            if (key === "emotionalBeats") assert.deepEqual(assessment[key], candidate.emotionalBeats.map(({startMs: _start, endMs: _end, ...beat}) => beat));
            else if (key === "contentFlags") { assert.deepEqual(assessment.contentFlags.other, candidate.contentFlags.other); assert(!assessment.contentFlags.sexualOrSuggestive || candidate.contentFlags.sexualOrSuggestive); }
            else assert.deepEqual(assessment[key], candidate[key], `Candidate ${key} differs from clip-only assessment`);
          }
          assert.equal(candidate.standaloneReview?.sexualOrSuggestive, saved.assessment.contentFlags.sexualOrSuggestive);
          PromoCandidateSchema.parse(candidate);
        }
      } catch (error) { findings.push(`${entry.fileName}: ${error instanceof Error ? error.message : "Invalid artifacts"}`); }
    }
    if (run.reportPath) {
      assert(run.episodes.every(entry => ["succeeded", "failed"].includes(episodeStatus(entry))), "Ranking exists before all episodes have terminal status");
      const report = ShowReportSchema.parse(await json(join(root, run.reportPath)));
      const rebuilt = await buildReport(root, run);
      assert.deepEqual({...report, createdAt: rebuilt.createdAt}, rebuilt, "Report differs from current coverage, candidates, usage or deterministic ranking");
      final = report.rankingStatus === "final";
    } else findings.push("No report: coverage is incomplete; resume the batch.");
  } catch (error) { findings.push(error instanceof Error ? error.message : "Invalid show run"); }
  return {ok: findings.length === 0, final: final && findings.length === 0, findings};
}
