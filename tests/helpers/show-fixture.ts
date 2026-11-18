import {mkdtemp, mkdir, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {parseEpisode} from "../../src/lib/parse-script";
import type {ModelConfig} from "../../src/lib/model";
process.env.KUKU_BATCH_TEST_KEY = "synthetic-batch-key";

export async function createShowFixture(withCandidate = false, flagged = false) {
  const root = await mkdtemp(join(tmpdir(), "kuku-batch-"));
  const inputDirectory = join(root, "input"); const outputDirectory = join(root, "show"); await mkdir(inputDirectory);
  const source = await Bun.file(new URL("../fixtures/synthetic-episode.txt", import.meta.url)).text();
  const ids: string[] = [];
  for (const [index, file] of ["a.txt", "b.txt"].entries()) {
    const text = source.replace("The Last Signal — Episode 1", `Synthetic Episode ${index + 1}`);
    await writeFile(join(inputDirectory, file), text);
    ids.push(parseEpisode(text, join(inputDirectory, file)).id);
  }
  const partial = new Set<string>(); let currentEpisode = ""; let assessments = 0;
  const failed = new Set<string>(); const limited = new Set<string>(); const calls: string[] = [];
  const template = JSON.parse(await Bun.file(new URL("../fixtures/model-responses/valid.json", import.meta.url)).text().then(text => text.replaceAll('"open"', '"event-1"').replaceAll('"close"', '"event-7"')));
  template.candidates[0].contentFlags.sexualOrSuggestive = flagged;
  const server = Bun.serve({hostname: "127.0.0.1", port: 0, async fetch(request) {
    const body = await request.json(); const input = JSON.parse(body.messages[1].content);
    let content;
    if (input.episodeId) {
      calls.push(input.episodeId); currentEpisode = input.episodeId; assessments = 0;
      if (limited.has(input.episodeId)) return new Response("Synthetic quota exhausted", {status: 429, headers: {"retry-after": "3600"}});
      if (failed.has(input.episodeId)) return new Response("Unauthorized fixture", {status: 401});
      content = withCandidate ? {candidates: [{...template.candidates[0], episodeId: input.episodeId}]} : {candidates: []};
      if (partial.has(input.episodeId)) content.candidates.push({...JSON.parse(JSON.stringify(template.candidates[0]).replaceAll("event-7", "event-6")), episodeId: input.episodeId});
    } else {
      if (partial.has(currentEpisode) && ++assessments === 2) return new Response("Interrupted fixture assessment", {status: 401});
      const {episodeId: _episodeId, start: _start, end: _end, ...assessment} = template.candidates[0]; content = assessment;
    }
    return Response.json({model: "openai/gpt-oss-120b", choices: [{message: {content: JSON.stringify(content)}, finish_reason: "stop"}], usage: {prompt_tokens: 100, completion_tokens: 20}});
  }});
  const config: ModelConfig = {endpoint: server.url.href, model: "openai/gpt-oss-120b", apiKeyEnv: "KUKU_BATCH_TEST_KEY", timeoutMs: 2_000, retryLimit: 0, spendingLimitUsd: 1, outputDirectory};
  return {root, inputDirectory, outputDirectory, config, calls, failed, partial, limited, ids, server, template};
}
