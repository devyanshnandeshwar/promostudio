import {z} from "zod";
import {CandidateReviewSchema,PromoCandidateSchema,ScriptEventSchema} from "./contracts";
import {upgradeLegacyScores} from "./score-scale";

// checkFailures marks an unverified fallback clip (never ranked); episodeDurationMs places the clip on the episode heatmap.
export const CandidateViewSchema=PromoCandidateSchema.extend({episodeTitle:z.string(),clipEvents:z.array(ScriptEventSchema),review:CandidateReviewSchema.nullable(),shortlistRank:z.number().int().min(1).max(10).nullable(),checkFailures:z.array(z.string()).min(1).optional(),episodeDurationMs:z.number().int().positive().optional(),analysisModel:z.string().optional(),analysisRunId:z.uuid().optional(),analysisComplete:z.boolean().optional()});
// Pre-promo-v8 results (0–4 per criterion) are converted to the 1–5 scale as they are read.
export const ResultsSchema=z.preprocess(upgradeLegacyScores,z.object({
  version:z.literal("results-v1"),runId:z.string(),reportId:z.string().nullable(),generatedAt:z.string(),showTitle:z.string(),
  rankingStatus:z.enum(["final","provisional","incomplete"]),coverage:z.object({total:z.number().int(),succeeded:z.number().int(),failed:z.number().int(),pending:z.number().int()}),
  model:z.string(),promptVersion:z.string(),candidates:z.array(CandidateViewSchema),failures:z.array(z.object({episode:z.string(),code:z.string()})),
  scoreScale:z.literal("1-5").optional(),
}));
export type Results=z.infer<typeof ResultsSchema>;
export type CandidateView=z.infer<typeof CandidateViewSchema>;

export const formatTimelineTime=(value:number)=>`${String(Math.floor(value/60000)).padStart(2,"0")}:${String(Math.floor(value%60000/1000)).padStart(2,"0")}.${String(value%1000).padStart(3,"0")}`;
