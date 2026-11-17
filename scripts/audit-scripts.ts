import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { MAX_SCRIPT_BYTES, type ScriptDiagnostic } from "../src/lib/contracts";
import { parseEpisode, ScriptParseError } from "../src/lib/parse-script";

type AuditEntry = {
  sourceName: string;
  status: "parsed" | "failed";
  diagnostics: ScriptDiagnostic[];
  episodeId?: string;
  sourceHash?: string;
  eventCount?: number;
  sourceEventCount?: number;
  sceneCount?: number;
  durationMs?: number;
  declaredDurationMs?: number;
};

async function audit() {
  const input = process.argv[2];
  if (!input || process.argv.length !== 3) throw new Error("Usage: bun run audit:scripts <folder-of-txt-episodes>");
  const inputDirectory = resolve(input);
  const files = (await readdir(inputDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".txt"))
    .map((entry) => entry.name).sort();
  if (!files.length) throw new Error("No .txt episodes found in the input folder.");
  const identities = new Set<string>();
  const episodes: AuditEntry[] = [];
  let durationMismatches = 0;
  for (const sourceName of files) {
    try {
      const buffer = await readFile(join(inputDirectory, sourceName));
      if (buffer.byteLength > MAX_SCRIPT_BYTES) throw new ScriptParseError(sourceName, [{ severity: "error", code: "INPUT_TOO_LARGE", line: 1, message: "File exceeds 256 KiB." }]);
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer); }
      catch { throw new ScriptParseError(sourceName, [{ severity: "error", code: "INVALID_UTF8", line: 1, message: "Export the screenplay as UTF-8 plain text." }]); }
      const episode = parseEpisode(text, join(inputDirectory, sourceName));
      const identity = episode.title.toLowerCase().trim();
      if (identities.has(identity)) throw new ScriptParseError(sourceName, [{ severity: "error", code: "DUPLICATE_EPISODE_IDENTITY", line: 1, message: "Another file in this show has the same episode identity. Check for duplicates before batch analysis." }]);
      identities.add(identity);
      // Compare against source declarations independently of the parser's event extraction.
      const sourceEventCount = [...text.matchAll(/^\*\*[^\r\n]+\*\*\s*$/gm)].length;
      const declaredEnds = [...text.matchAll(/^Scene end:\s*(\d+):(\d+\.\d+)\s*$/gim)]
        .map((match) => Math.round((Number(match[1]) * 60 + Number(match[2])) * 1_000));
      const declaredDurationMs = Math.max(...declaredEnds);
      if (declaredDurationMs !== episode.durationMs) durationMismatches++;
      if (declaredDurationMs !== episode.durationMs || sourceEventCount !== episode.events.length) {
        throw new ScriptParseError(sourceName, [{ severity: "error", code: "SOURCE_COVERAGE_MISMATCH", line: 1, message: "Parsed event count or duration differs from source declarations." }]);
      }
      episodes.push({
        sourceName, status: "parsed", episodeId: episode.id, sourceHash: episode.sourceHash,
        eventCount: episode.events.length, sourceEventCount, sceneCount: episode.scenes.length,
        durationMs: episode.durationMs, declaredDurationMs, diagnostics: episode.diagnostics,
      });
    } catch (error) {
      episodes.push({ sourceName, status: "failed", diagnostics: error instanceof ScriptParseError ? error.diagnostics : [{ severity: "error", code: "READ_ERROR", line: 1, message: error instanceof Error ? error.message : "Could not read screenplay." }] });
    }
  }
  const summary = {
    files: files.length,
    parsed: episodes.filter((episode) => episode.status === "parsed").length,
    failed: episodes.filter((episode) => episode.status === "failed").length,
    events: episodes.reduce((total, episode) => total + (episode.eventCount ?? 0), 0),
    durationMismatches,
  };
  await mkdir("runs", { recursive: true });
  await writeFile("runs/parser-audit.json", JSON.stringify({ auditedAt: new Date().toISOString(), inputDirectory, summary, episodes }, null, 2) + "\n");
  process.stdout.write(JSON.stringify(summary) + "\nPrivate report: runs/parser-audit.json\n");
  if (summary.failed) process.exitCode = 1;
}

audit().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : "Source audit failed") + "\n");
  process.exitCode = 1;
});
