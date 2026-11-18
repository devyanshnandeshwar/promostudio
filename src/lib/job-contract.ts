import {z} from "zod";
import {UploadErrorSchema} from "./upload-contract";

export const AnalysisJobSchema=z.object({
  version:z.literal("analysis-job-v1"),id:z.uuid(),title:z.string(),
  state:z.enum(["queued","running","waiting","succeeded","failed","expired"]),
  message:z.string(),percent:z.number().int().min(0).max(100),retryAt:z.number().finite().nullable(),
  requiresAction:z.boolean(),expiresAt:z.number().finite(),error:UploadErrorSchema.nullable(),
  recheckAt:z.number().finite().nullable().optional(),
});
export type AnalysisJob=z.infer<typeof AnalysisJobSchema>;
export const AnalysisJobResponseSchema=z.object({job:AnalysisJobSchema});
