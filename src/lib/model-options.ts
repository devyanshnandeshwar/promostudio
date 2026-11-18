import {z} from "zod";

export const AUTO_MODEL="auto";
export const GEMINI_MODEL="gemini-3.6-flash";
export const GROQ_MODEL="openai/gpt-oss-120b";
export const OpenRouterFreeIdSchema=z.string().regex(/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i,"Choose an explicit OpenRouter free model.");
export const ModelOptionSchema=z.object({id:z.string(),name:z.string(),provider:z.enum(["google","groq","openrouter"]),configured:z.boolean(),disableReasoning:z.boolean().optional()});
export const ModelCatalogSchema=z.object({models:z.array(ModelOptionSchema),warning:z.string().nullable()});
export type ModelOption=z.infer<typeof ModelOptionSchema>;
