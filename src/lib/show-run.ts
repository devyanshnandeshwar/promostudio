import {createHash, randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {mkdir, open, readFile, readdir, realpath, rename, writeFile} from "node:fs/promises";
import {dirname, join, resolve} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {z} from "zod";
import {analyzeEpisode} from "./analyze";
import {CandidateReviewSchema, CandidateSuggestionSchema, ClipAssessmentSchema, EpisodeAnalysisSchema, EpisodeSchema, MAX_SCRIPT_BYTES, PromoCandidateSchema, type Episode, type EpisodeAnalysis} from "./contracts";
import {ModelConfigSchema, PROMPT_VERSION, SCHEMA_VERSION, type ModelConfig} from "./model";
import {parseEpisode} from "./parse-script";
import {rankCandidates} from "./rank";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const errorSchema = z.object({code: z.string(), message: z.string()});
const attemptBase = {id: z.uuid(), fingerprint: hash, startedAt: z.iso.datetime()};
const AttemptSchema = z.discriminatedUnion("status", [
  z.object({...attemptBase, status: z.literal("running"), finishedAt: z.null(), analysisRunId: z.null(), resultHash: z.null(), error: z.null()}),
  z.object({...attemptBase, status: z.literal("succeeded"), finishedAt: z.iso.datetime(), analysisRunId: z.uuid(), resultHash: hash, error: z.null()}),
  z.object({...attemptBase, status: z.enum(["failed", "interrupted"]), finishedAt: z.iso.datetime(), analysisRunId: z.uuid().nullable(), resultHash: hash.nullable(), error: errorSchema}),
]);
const EntrySchema = z.object({fileName: z.string().regex(/^[^/\\]+\.txt$/i), sourceHash: hash.nullable(), episodeId: z.string().nullable(), fingerprint: hash, attempts: z.array(AttemptSchema)});
export const ShowRunSchema = z.object({
  version: z.literal("show-v1"), id: z.uuid(), inputDirectory: z.string(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  status: z.enum(["running", "completed", "interrupted", "quota_limited"]), configuration: ModelConfigSchema,
  configurationHash: hash, pipelineHash: hash, promptVersion: z.string(), modelSchemaVersion: z.string(), concurrency: z.literal(1),
  episodes: z.array(EntrySchema).min(1), reportPath: z.string().regex(/^reports\/[a-f0-9-]+\.json$/).nullable(), runtimeMs: z.number().nonnegative(),
  reviewsPath: z.string().regex(/^(reviews\.json|reviews\/[a-f0-9-]+\.json)$/).default("reviews.json"),
});
export const ShowReportSchema = z.object({
  runId: z.uuid(), createdAt: z.iso.datetime(), configurationHash: hash, pipelineHash: hash,
  rankingStatus: z.enum(["final", "provisional"]), missingEpisodes: z.array(z.string()),
  counts: z.object({total: z.number().int(), succeeded: z.number().int(), failed: z.number().int()}),
  usage: z.object({promptTokens: z.number().nonnegative(), completionTokens: z.number().nonnegative(), estimatedCostUsd: z.number().nonnegative(), requestsWithoutUsage: z.number().int().nonnegative()}),
  costBasis: z.literal("Published-rate estimate, not a bill; unknown usage is reported separately."), freePlanConfirmed: z.boolean(),
  reviews: z.array(CandidateReviewSchema), allCandidates: z.array(PromoCandidateSchema), top10: z.array(PromoCandidateSchema).max(10),
});
export type ShowRun = z.infer<typeof ShowRunSchema>;
export type ShowEntry = z.infer<typeof EntrySchema>;
export type Attempt = z.infer<typeof AttemptSchema>;
export type ShowReport = z.infer<typeof ShowReportSchema>;
export type Progress = {event: "started" | "finished"; fileName: string; completed: number; total: number};
type Source = {kind: "parsed"; sourceHash: string; episode: Episode} | {kind: "invalid"; sourceHash: string | null; error: z.infer<typeof errorSchema>};
export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export const attemptDirectory = (root: string, index: number, attempt: Attempt) => join(root, "episodes", String(index).padStart(3, "0"), attempt.id);

export async function atomicJson(path: string, value: unknown): Promise<string> {
  const content = JSON.stringify(value, null, 2) + "\n";
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const temporary = path + "." + randomUUID() + ".tmp";
  const file = await open(temporary, "wx", 0o600);
  try { await file.writeFile(content); await file.sync(); } finally { await file.close(); }
  await rename(temporary, path);
  return sha256(content);
}

export async function lockRun(root: string): Promise<() => Promise<void>> {
  // Kernel flock is released on a crash; the child exits when its parent's stdin pipe closes.
  const lock = spawn("flock", ["-w", "0.25", join(root, ".lock"), "sh", "-c", "printf 'locked\\n'; cat >/dev/null"], {stdio: ["pipe", "pipe", "pipe"]});
  const exited = new Promise<void>(resolve=>lock.once("close",()=>resolve()));
  try { await new Promise<void>((resolve,reject)=>{
    lock.stdout.once("data",chunk=>String(chunk).includes("locked")?resolve():reject(new Error("Lock refused")));
    lock.once("error",reject); lock.once("exit",()=>reject(new Error("Lock refused")));
  }); } catch { lock.stdin.end(); await exited; throw new Error("This show run is already locked by another process, or flock is unavailable."); }
  return async () => { lock.stdin.end(); await exited; };
}

export function episodeStatus(entry: ShowEntry): "pending" | Attempt["status"] {
  const attempt = entry.attempts.at(-1);
  return attempt?.fingerprint === entry.fingerprint ? attempt.status : "pending";
}
export async function readShowRun(directory: string): Promise<ShowRun> { return ShowRunSchema.parse(JSON.parse(await readFile(join(directory, "run.json"), "utf8"))); }
export async function inputFiles(directory: string): Promise<string[]> { return (await readdir(directory, {withFileTypes: true})).filter(item => item.isFile() && /\.txt$/i.test(item.name)).map(item => item.name).sort(); }
export async function readSource(path: string): Promise<Source> {
  let sourceHash: string | null = null;
  try {
    const buffer = await readFile(path); sourceHash = sha256(buffer);
    if (buffer.length > MAX_SCRIPT_BYTES) throw new Error("File exceeds the 256 KiB limit.");
    const text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(buffer);
    return {kind: "parsed", sourceHash, episode: parseEpisode(text, resolve(path))};
  } catch (error) { return {kind: "invalid", sourceHash, error: {code: "INVALID_INPUT", message: error instanceof Error ? error.message : "Cannot read screenplay."}}; }
}
export function configurationHash(config: ModelConfig): string { const {outputDirectory: _output, ...settings} = config; return sha256(JSON.stringify(settings)); }
async function pipelineHash(): Promise<string> {
  const files = await Promise.all(["./analyze.ts", "./model.ts", "./provider-json.ts", "./parse-script.ts"].map(file => readFile(new URL(file, import.meta.url), "utf8")));
  return sha256(JSON.stringify({files, prompt: PROMPT_VERSION, schema: SCHEMA_VERSION, wire: [CandidateSuggestionSchema, ClipAssessmentSchema, EpisodeSchema, PromoCandidateSchema, EpisodeAnalysisSchema].map(schema => z.toJSONSchema(schema))}));
}

export async function readAttemptResult(root: string, index: number, attempt: Attempt): Promise<EpisodeAnalysis> {
  const directory = attemptDirectory(root, index, attempt);
  if (await realpath(directory) !== resolve(directory)) throw new Error("Attempt directory must not be a symlink.");
  const raw = await readFile(join(directory, "analysis.json"), "utf8");
  if (attempt.status === "running" || attempt.resultHash !== sha256(raw)) throw new Error("Cached result hash does not match the completed attempt.");
  const analysis = EpisodeAnalysisSchema.parse(JSON.parse(raw));
  if (analysis.runId !== attempt.analysisRunId || resolve(analysis.artifactDirectory) !== resolve(directory, analysis.runId)) throw new Error("Analysis artifact directory does not match this attempt.");
  if (await realpath(analysis.artifactDirectory) !== resolve(analysis.artifactDirectory)) throw new Error("Analysis directory must not be a symlink.");
  return analysis;
}

async function reusable(root: string, index: number, entry: ShowEntry, run: ShowRun): Promise<Attempt | null> {
  const attempt = entry.attempts.at(-1);
  if (!attempt || attempt.fingerprint !== entry.fingerprint) return null;
  if (attempt.status === "succeeded") {
    try {
      const result = await readAttemptResult(root, index, attempt);
      if (result.status !== "succeeded" || result.episodeId !== entry.episodeId) return null;
      const child = resolve(result.artifactDirectory);
      const manifest = JSON.parse(await readFile(join(child, "manifest.json"), "utf8"));
      const savedSource = JSON.parse(await readFile(join(child, "episode.json"), "utf8"));
      if (manifest.promptVersion !== run.promptVersion || manifest.schemaVersion !== run.modelSchemaVersion || configurationHash(ModelConfigSchema.parse(manifest.config)) !== run.configurationHash || savedSource.sourceHash !== entry.sourceHash) return null;
      if (!isDeepStrictEqual(EpisodeAnalysisSchema.parse(JSON.parse(await readFile(join(child, "result.json"), "utf8"))), result)) return null;
      return attempt;
    } catch { return null; }
  }
  if (attempt.status !== "running") return null;
  const directory = attemptDirectory(root, index, attempt);
  for (const child of await readdir(directory, {withFileTypes: true}).catch(() => [])) {
    if (!child.isDirectory() || !z.uuid().safeParse(child.name).success) continue;
    try {
      const path = join(/* turbopackIgnore: true */ directory, child.name);
      const result = EpisodeAnalysisSchema.parse(JSON.parse(await readFile(join(path, "result.json"), "utf8")));
      const manifest = JSON.parse(await readFile(join(path, "manifest.json"), "utf8"));
      const source = JSON.parse(await readFile(join(path, "episode.json"), "utf8"));
      if (result.status !== "succeeded" || result.episodeId !== entry.episodeId || result.runId !== child.name || resolve(result.artifactDirectory) !== resolve(/* turbopackIgnore: true */ path) || source.sourceHash !== entry.sourceHash || manifest.promptVersion !== run.promptVersion || manifest.schemaVersion !== run.modelSchemaVersion || configurationHash(ModelConfigSchema.parse(manifest.config)) !== run.configurationHash) continue;
      const resultHash = await atomicJson(join(directory, "analysis.json"), result);
      return {id: attempt.id, fingerprint: attempt.fingerprint, startedAt: attempt.startedAt, status: "succeeded", finishedAt: new Date().toISOString(), analysisRunId: result.runId, resultHash, error: null};
    } catch { /* Incomplete attempts remain intact; a fresh attempt will be created. */ }
  }
  return null;
}

export async function buildReport(root: string, run: ShowRun): Promise<ShowReport> {
  const missingEpisodes = run.episodes.filter(entry => episodeStatus(entry) !== "succeeded").map(entry => entry.fileName);
  const allCandidates: ShowReport["allCandidates"] = []; const eligible: ShowReport["allCandidates"] = [];
  const usage = {promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0, requestsWithoutUsage: 0};
  for (const [index, entry] of run.episodes.entries()) {
    const attempt = entry.attempts.at(-1);
    if (!attempt || attempt.status === "running" || !attempt.analysisRunId || !attempt.resultHash) continue;
    const result = await readAttemptResult(root, index, attempt);
    allCandidates.push(...result.candidates);
    if (result.status === "succeeded" && episodeStatus(entry) === "succeeded") eligible.push(...result.candidates);
  }
  // Include abandoned and retried requests, not just the most recent successful attempt.
  for (const [index, entry] of run.episodes.entries()) for (const attempt of entry.attempts) {
    const directory = attemptDirectory(root, index, attempt);
    for (const child of await readdir(directory, {withFileTypes: true}).catch(() => [])) {
      if (!child.isDirectory() || !z.uuid().safeParse(child.name).success) continue;
      const childDirectory = join(/* turbopackIgnore: true */ directory, child.name);
      const files = await readdir(/* turbopackIgnore: true */ childDirectory);
      if (files.includes("run-summary.json")) {
        const summary = z.object({usage: ShowReportSchema.shape.usage}).parse(JSON.parse(await readFile(join(childDirectory, "run-summary.json"), "utf8")));
        for (const key of ["promptTokens", "completionTokens", "estimatedCostUsd", "requestsWithoutUsage"] as const) usage[key] += summary.usage[key];
      } else for (const request of files.filter(file => /^request-\d+\.json$/.test(file))) {
        const number = request.match(/\d+/)?.[0];
        let tokens: {prompt_tokens: number; completion_tokens: number} | undefined;
        try { tokens = z.object({usage: z.object({prompt_tokens: z.number().nonnegative(), completion_tokens: z.number().nonnegative()})}).parse(JSON.parse(await readFile(join(childDirectory, `response-${number}.txt`), "utf8"))).usage; } catch { /* A killed request can have no response or usage. */ }
        if (tokens) { usage.promptTokens += tokens.prompt_tokens; usage.completionTokens += tokens.completion_tokens; usage.estimatedCostUsd += (tokens.prompt_tokens * 0.15 + tokens.completion_tokens * 0.60) / 1_000_000; }
        else usage.requestsWithoutUsage++;
      }
    }
  }
  const reviews = z.array(CandidateReviewSchema).parse(JSON.parse(await readFile(join(root, run.reviewsPath), "utf8")));
  return ShowReportSchema.parse({runId: run.id, createdAt: new Date().toISOString(), configurationHash: run.configurationHash, pipelineHash: run.pipelineHash,
    rankingStatus: missingEpisodes.length ? "provisional" : "final", missingEpisodes, counts: {total: run.episodes.length, succeeded: run.episodes.length - missingEpisodes.length, failed: missingEpisodes.length},
    usage, costBasis: "Published-rate estimate, not a bill; unknown usage is reported separately.", freePlanConfirmed: run.configuration.freePlanConfirmed === true,
    reviews, allCandidates, top10: rankCandidates(eligible, reviews, 10)});
}

export async function runShow(options: {inputDirectory?: string; outputDirectory: string; config: ModelConfig; resume?: boolean; onProgress?: (event: Progress) => void}): Promise<ShowRun> {
  const root = resolve(options.outputDirectory); const config = ModelConfigSchema.parse({...options.config, outputDirectory: root});
  if (!options.resume) { await mkdir(dirname(root), {recursive: true, mode: 0o700}); await mkdir(root, {mode: 0o700}); await writeFile(join(root, ".gitignore"), "*\n", {flag: "wx"}); }
  const release = await lockRun(root); let run: ShowRun | undefined; const began = Date.now();
  const persist = async () => { if (run) { run.updatedAt = new Date().toISOString(); await atomicJson(join(root, "run.json"), ShowRunSchema.parse(run)); } };
  try {
    const previous = options.resume ? await readShowRun(root) : undefined;
    const inputDirectory = resolve(/* turbopackIgnore: true */ options.inputDirectory ?? previous?.inputDirectory ?? "");
    if (!options.inputDirectory && !previous) throw new Error("A show input directory is required.");
    if (previous && inputDirectory !== previous.inputDirectory) throw new Error("Resume cannot change the input directory.");
    const files = await inputFiles(inputDirectory);
    if (!files.length) throw new Error("No .txt episodes found.");
    if (previous && !isDeepStrictEqual(files, previous.episodes.map(entry => entry.fileName))) throw new Error("The source inventory changed; start a new show run.");
    const currentPipeline = await pipelineHash(); const currentConfig = configurationHash(config);
    const sources: Source[] = []; const identities = new Set<string>();
    for (const file of files) {
      let source = await readSource(join(inputDirectory, file));
      if (source.kind === "parsed") {
        const identity = source.episode.title.toLowerCase().trim();
        if (identities.has(identity)) source = {kind: "invalid", sourceHash: source.sourceHash, error: {code: "DUPLICATE_EPISODE_IDENTITY", message: "Repeated episode identity within this show."}};
        else identities.add(identity);
      }
      sources.push(source);
    }
    run = {version: "show-v1", id: previous?.id ?? randomUUID(), inputDirectory, createdAt: previous?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString(), status: "running",
      configuration: config, configurationHash: currentConfig, pipelineHash: currentPipeline, promptVersion: PROMPT_VERSION, modelSchemaVersion: SCHEMA_VERSION, concurrency: 1, reportPath: null, reviewsPath: previous?.reviewsPath ?? "reviews.json", runtimeMs: previous?.runtimeMs ?? 0,
      episodes: files.map((fileName, index) => { const source = sources[index]; if (!source) throw new Error("Source inventory mismatch."); return {fileName, sourceHash: source.sourceHash, episodeId: source.kind === "parsed" ? source.episode.id : null,
        fingerprint: sha256(JSON.stringify({fileName, sourceHash: source.sourceHash, episodeId: source.kind === "parsed" ? source.episode.id : null, pipeline: currentPipeline, configuration: currentConfig})), attempts: previous?.episodes[index]?.attempts ?? []}; })};
    if (!previous) await atomicJson(join(root, "reviews.json"), []);
    await persist();
    for (const [index, entry] of run.episodes.entries()) {
      const reused = await reusable(root, index, entry, run);
      if (reused) { entry.attempts[entry.attempts.length - 1] = reused; await persist(); continue; }
      const last = entry.attempts.at(-1);
      if (last?.status === "running") entry.attempts[entry.attempts.length - 1] = {...last, status: "interrupted", finishedAt: new Date().toISOString(), error: {code: "INTERRUPTED", message: "Previous process ended before committing this attempt."}};
      const attempt: Attempt = {id: randomUUID(), fingerprint: entry.fingerprint, startedAt: new Date().toISOString(), status: "running", finishedAt: null, analysisRunId: null, resultHash: null, error: null};
      entry.attempts.push(attempt); const directory = attemptDirectory(root, index, attempt); await mkdir(directory, {recursive: true, mode: 0o700}); await persist();
      options.onProgress?.({event: "started", fileName: entry.fileName, completed: run.episodes.filter(item => ["succeeded", "failed"].includes(episodeStatus(item))).length, total: run.episodes.length});
      let completed: Attempt | undefined; let result: EpisodeAnalysis | undefined;
      const source = sources[index];
      try {
        if (!source || source.kind === "invalid") throw new Error(source?.error.message ?? "Source unavailable.");
        const current = await readSource(join(inputDirectory, entry.fileName));
        if (current.sourceHash !== entry.sourceHash) throw new Error("Source changed while the batch was running; resume with the new source.");
        result = await analyzeEpisode(source.episode, {}, {...config, outputDirectory: directory});
      } catch (error) { completed = {...attempt, status: "failed", finishedAt: new Date().toISOString(), analysisRunId: null, resultHash: null, error: {code: source?.kind === "invalid" ? source.error.code : "EPISODE_ERROR", message: error instanceof Error ? error.message : "Episode analysis failed."}}; }
      if (result) {
        // A checkpoint failure must leave the running attempt recoverable from its saved child result.
        const resultHash = await atomicJson(join(directory, "analysis.json"), result);
        completed = result.status === "succeeded" ? {...attempt, status: "succeeded", finishedAt: new Date().toISOString(), analysisRunId: result.runId, resultHash, error: null} : {...attempt, status: "failed", finishedAt: new Date().toISOString(), analysisRunId: result.runId, resultHash, error: result.error};
      }
      if (!completed) throw new Error("Episode attempt produced no outcome.");
      entry.attempts[entry.attempts.length - 1] = completed; await persist();
      options.onProgress?.({event: "finished", fileName: entry.fileName, completed: run.episodes.filter(item => ["succeeded", "failed"].includes(episodeStatus(item))).length, total: run.episodes.length});
      if (completed.status === "failed" && completed.error.code === "RATE_LIMITED") { run.status = "quota_limited"; break; }
    }
    if (run.episodes.every(entry => ["succeeded", "failed"].includes(episodeStatus(entry)))) {
      const report = await buildReport(root, run); const reportPath = `reports/${randomUUID()}.json`; await atomicJson(join(root, reportPath), report); run.reportPath = reportPath; run.status = "completed";
    }
    run.runtimeMs += Date.now() - began; await persist(); return run;
  } catch (error) { if (run) { run.status = "interrupted"; run.runtimeMs += Date.now() - began; await persist(); } throw error; }
  finally { await release(); }
}
