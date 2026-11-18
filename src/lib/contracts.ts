import { z } from "zod";

export const MAX_SCRIPT_BYTES = 256 * 1024;
export const MAX_SCRIPT_EVENTS = 2_000;

const milliseconds = z.number().int().nonnegative();
const interval = {
  startMs: milliseconds,
  endMs: milliseconds,
  startTimestamp: z.string().min(1),
  endTimestamp: z.string().min(1),
};
const validInterval = (value: { startMs: number; endMs: number }) => value.endMs > value.startMs;

export const ScriptDiagnosticSchema = z.object({
  severity: z.enum(["warning", "error"]),
  code: z.string().min(1),
  line: z.number().int().positive(),
  message: z.string().min(1),
});

const event = z.object({
  id: z.string().min(1),
  sceneId: z.string().min(1),
  label: z.string().min(1),
  text: z.string().min(1),
  sourceLine: z.number().int().positive(),
  ...interval,
});

export const ScriptEventSchema = z.discriminatedUnion("kind", [
  event.extend({ kind: z.literal("dialogue"), speaker: z.string().min(1) }),
  event.extend({ kind: z.enum(["action", "camera", "sound"]) }),
]).refine(validInterval, { message: "Event end must be after its start", path: ["endMs"] });

export const SceneSchema = z.object({
  id: z.string().min(1),
  number: z.string().min(1),
  heading: z.string(),
  sourceLine: z.number().int().positive(),
  ...interval,
}).refine(validInterval, { message: "Scene end must be after its start", path: ["endMs"] });

export const EpisodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  sourceName: z.string().min(1),
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  logline: z.string().optional(),
  continuityNotes: z.string().optional(),
  durationMs: z.number().int().positive(),
  scenes: z.array(SceneSchema).min(1),
  events: z.array(ScriptEventSchema).min(1).max(MAX_SCRIPT_EVENTS),
  diagnostics: z.array(ScriptDiagnosticSchema),
});

export type ScriptDiagnostic = z.infer<typeof ScriptDiagnosticSchema>;
export type ScriptEvent = z.infer<typeof ScriptEventSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type Episode = z.infer<typeof EpisodeSchema>;

const explanation = z.string().trim().min(1).max(2_000);
const eventIds = z.array(z.string().min(1)).min(1).max(MAX_SCRIPT_EVENTS);
export const BoundarySchema = z.strictObject({ eventId: z.string().min(1), edge: z.enum(["start", "end"]) });
// Five anchored criteria, each scored 1–5 (equal weight, total out of 25).
export const SCORE_MAX = 5;
export const TOTAL_MAX = SCORE_MAX * 5;
// Lowest standalone clarity that can rank: "Central situation is understandable".
export const MIN_STANDALONE_CLARITY = 3;
const rubricShape = (score: z.ZodNumber) => z.strictObject({hook: score, cliffhanger: score, standaloneClarity: score, emotionalProgression: score, pacing: score});
// Model output must use 1–5. Stored candidates also accept 0 so pre-promo-v8 records (0–4) still parse before conversion.
export const RubricScoresSchema = rubricShape(z.number().int().min(1).max(SCORE_MAX));
export const StoredRubricScoresSchema = rubricShape(z.number().int().min(0).max(SCORE_MAX));

const beatSuggestion = z.strictObject({
  characterEmotion: explanation, viewerResponse: explanation,
  explanation, evidenceEventIds: eventIds,
});
export const CandidateSuggestionSchema = z.strictObject({
  episodeId: z.string().min(1), start: BoundarySchema, end: BoundarySchema,
  hook: z.strictObject({ eventIds, explanation }),
  cliffhanger: z.strictObject({ eventIds, explanation, unresolved: z.boolean() }),
  evidenceEventIds: eventIds,
  emotionalBeats: z.array(beatSuggestion).min(1).max(12),
  scores: RubricScoresSchema,
  standaloneExplanation: explanation,
  unsupportedContext: z.array(explanation).max(12),
  rationale: explanation, audienceAppeal: explanation,
  reveal: z.strictObject({ revealed: explanation, remainingQuestion: explanation, requiresOutsideContext: z.boolean() }),
  contentFlags: z.strictObject({ sexualOrSuggestive: z.boolean(), other: z.array(explanation).max(12) }),
});
export const SuggestionBatchSchema = z.strictObject({ candidates: z.array(CandidateSuggestionSchema).max(8) });
export const ClipAssessmentSchema = CandidateSuggestionSchema.omit({episodeId: true, start: true, end: true});
export const StandaloneReviewSchema = z.strictObject({
  standaloneClarity: z.number().int().min(1).max(SCORE_MAX),
  explanation,
  unsupportedContext: z.array(explanation).max(12),
  unresolved: z.boolean(),
  sexualOrSuggestive: z.boolean(),
});

export const PromoCandidateSchema = CandidateSuggestionSchema.omit({ start: true, end: true, emotionalBeats: true }).extend({
  id: z.string().min(1),
  suggestionIndex: z.number().int().nonnegative(),
  segment: z.object({ ...interval }).refine(validInterval),
  durationMs: z.number().int().min(20_000).max(60_000),
  sourceEventIds: eventIds,
  evidence: z.array(ScriptEventSchema).min(1),
  emotionalBeats: z.array(beatSuggestion.extend({startMs: milliseconds, endMs: milliseconds})).min(1),
  scores: StoredRubricScoresSchema,
  scoreTotal: z.number().int().min(0).max(TOTAL_MAX),
  eligibility: z.enum(["eligible", "needs_review"]),
  standaloneReview: StandaloneReviewSchema.extend({standaloneClarity: z.number().int().min(0).max(SCORE_MAX)}).optional(),
  generationModel: z.string().optional(),
  assessmentModel: z.string().optional(),
  generationRoute: z.string().optional(),
  assessmentRoute: z.string().optional(),
});
export const RejectedSuggestionSchema = z.object({
  index: z.number().int().nonnegative(),
  reasons: z.array(z.string()).min(1),
  suggestion: z.unknown(),
});
export const ProviderFailureSchema = z.object({
  code: z.string(), message: z.string(), attempt: z.number().int().nonnegative(),
  retryable: z.boolean(), status: z.number().int().optional(),
});
const analysis = {
  episodeId: z.string(), runId: z.string(), artifactDirectory: z.string(),
  candidates: z.array(PromoCandidateSchema),
  rejectedSuggestions: z.array(RejectedSuggestionSchema),
  providerFailures: z.array(ProviderFailureSchema),
};
export const EpisodeAnalysisSchema = z.discriminatedUnion("status", [
  z.object({ ...analysis, status: z.literal("succeeded") }),
  z.object({ ...analysis, status: z.literal("failed"), error: z.object({ code: z.string(), message: z.string() }) }),
]);
export type CandidateSuggestion = z.infer<typeof CandidateSuggestionSchema>;
export type PromoCandidate = z.infer<typeof PromoCandidateSchema>;
export type RejectedSuggestion = z.infer<typeof RejectedSuggestionSchema>;
export type ProviderFailure = z.infer<typeof ProviderFailureSchema>;
export type EpisodeAnalysis = z.infer<typeof EpisodeAnalysisSchema>;

export const CandidateReviewSchema = z.strictObject({
  candidateId: z.string().min(1), decision: z.enum(["approved", "rejected"]),
  reviewer: z.string().trim().min(1), timestamp: z.iso.datetime({offset: true}), note: z.string().trim().min(1),
});
export type CandidateReview = z.infer<typeof CandidateReviewSchema>;
