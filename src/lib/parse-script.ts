import { createHash } from "node:crypto";
import { basename, extname } from "node:path";
import {
  EpisodeSchema,
  MAX_SCRIPT_BYTES,
  MAX_SCRIPT_EVENTS,
  type Episode,
  type Scene,
  type ScriptDiagnostic,
  type ScriptEvent,
} from "./contracts";

export class ScriptParseError extends Error {
  constructor(readonly sourceName: string, readonly diagnostics: ScriptDiagnostic[]) {
    super(diagnostics.map(({ line, message }) => `${sourceName}:${line}: ${message}`).join("\n"));
    this.name = "ScriptParseError";
  }
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const sceneHeader = /^SCENE\s+(\d+)$/i;
const eventHeader = /^\*\*(.+):\*\*$/;

export function parseEpisode(text: string, sourceName: string): Episode {
  function fail(code: string, line: number, message: string): never {
    throw new ScriptParseError(sourceName, [{ severity: "error", code, line, message }]);
  }

  function timestamp(value: string, line: number): number {
    const match = /^(\d{2,}):([0-5]\d)\.(\d{1,3})$/.exec(value);
    if (!match) fail("INVALID_TIMESTAMP", line, `Invalid timestamp '${value}'. Use MM:SS.f, MM:SS.ff, or MM:SS.fff, with seconds from 00 to 59.`);
    const result = Number(match[1]) * 60_000 + Number(match[2]) * 1_000 + Number(match[3]?.padEnd(3, "0"));
    if (!Number.isSafeInteger(result)) fail("INVALID_TIMESTAMP", line, "Timestamp exceeds the supported integer millisecond range.");
    return result;
  }

  function range(startTimestamp: string, endTimestamp: string, line: number) {
    const startMs = timestamp(startTimestamp, line);
    const endMs = timestamp(endTimestamp, line);
    if (endMs <= startMs) fail("INVALID_INTERVAL", line, "End must be later than start; check for reversed or zero-length timestamps.");
    return { startMs, endMs, startTimestamp, endTimestamp };
  }

  if (Buffer.byteLength(text, "utf8") > MAX_SCRIPT_BYTES) fail("INPUT_TOO_LARGE", 1, "Use one UTF-8 screenplay no larger than 256 KiB.");
  if (!text.trim()) fail("EMPTY_INPUT", 1, "The screenplay is empty. Supply a timestamped UTF-8 .txt file.");
  if (!sourceName.trim()) fail("MISSING_SOURCE_NAME", 1, "Supply a source filename to identify this episode.");
  if (text.includes("\0")) fail("INVALID_TEXT", 1, "The file contains null bytes. Export it as UTF-8 plain text.");

  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const diagnostics: ScriptDiagnostic[] = [];
  const starts = lines.flatMap((line, index) => line.trim() === "--- SCRIPT START ---" ? [index] : []);
  const ends = lines.flatMap((line, index) => line.trim() === "--- SCRIPT END ---" ? [index] : []);
  const start = starts[0];
  const end = ends[0];
  if (starts.length !== 1 || ends.length !== 1 || start === undefined || end === undefined || end <= start) {
    fail("MISSING_SCRIPT_BOUNDARIES", 1, "Wrap exactly one screenplay in --- SCRIPT START --- and --- SCRIPT END --- markers.");
  }
  const metadata = new Map<string, string>();
  for (const [index, line] of lines.slice(0, start).entries()) {
    const match = /^(EPISODE NUMBER|EPISODE LOGLINE|CONTINUITY NOTES):\s*(.*)$/i.exec(line.trim());
    if (!match?.[1]) continue;
    const key = match[1].toUpperCase();
    if (metadata.has(key)) fail("DUPLICATE_METADATA", index + 1, `Repeated ${key}. Supply exactly one episode per file.`);
    metadata.set(key, match[2]?.trim() ?? "");
  }

  for (const [index, line] of lines.entries()) {
    if (index > start && index < end) continue;
    if (!line.trim() || index === start || index === end) continue;
    if (index < start && /^(EPISODE NUMBER|EPISODE LOGLINE|CONTINUITY NOTES):/i.test(line.trim())) continue;
    fail("UNEXPECTED_LINE", index + 1, "Unexpected text outside the script. Place narrative metadata before SCRIPT START and timed events inside it.");
  }
  for (const key of ["EPISODE NUMBER", "EPISODE LOGLINE", "CONTINUITY NOTES"]) {
    if (metadata.get(key)) continue;
    diagnostics.push({ severity: "warning", code: "MISSING_METADATA", line: 1, message: `${key} is missing; no story context was inferred.` });
  }

  const sourceHash = hash(text);
  const id = `episode-${hash(`${sourceName}\0${sourceHash}`)}`;
  const scenes: Scene[] = [];
  const events: ScriptEvent[] = [];
  const sceneNumbers = new Set<string>();
  let currentScene: Scene | undefined;
  let cursor = start + 1;
  while (cursor < end) {
    const line = lines[cursor]?.trim() ?? "";
    const sourceLine = cursor + 1;
    if (!line || /^Actions and dialogue:$/i.test(line)) {
      cursor++;
      continue;
    }

    const sceneMatch = sceneHeader.exec(line);
    if (sceneMatch?.[1]) {
      const number = sceneMatch[1];
      if (sceneNumbers.has(number)) fail("DUPLICATE_SCENE", sourceLine, `Scene ${number} is repeated. Use a unique scene number within this episode.`);
      sceneNumbers.add(number);
      cursor++;
      const fields = new Map<string, { value: string; line: number }>();
      while (cursor < end) {
        const fieldLine = lines[cursor]?.trim() ?? "";
        if (!fieldLine) { cursor++; continue; }
        const field = /^Scene (heading|start|end):\s*(.*)$/i.exec(fieldLine);
        if (!field?.[1]) break;
        const key = field[1].toLowerCase();
        if (fields.has(key)) fail("DUPLICATE_SCENE_FIELD", cursor + 1, `Scene ${key} is repeated.`);
        fields.set(key, { value: field[2]?.trim() ?? "", line: cursor + 1 });
        cursor++;
      }
      const from = fields.get("start");
      const to = fields.get("end");
      if (!from || !to) fail("MISSING_SCENE_BOUNDARIES", sourceLine, "Every scene needs Scene start: MM:SS.ff and Scene end: MM:SS.ff. Missing times are never inferred.");
      currentScene = {
        id: `${id}:scene-${number}`, number, heading: fields.get("heading")?.value ?? "", sourceLine,
        ...range(from.value, to.value, from.line),
      };
      const previousScene = scenes.at(-1);
      if (previousScene && currentScene.startMs < previousScene.endMs) fail("OVERLAPPING_SCENES", sourceLine, "Scene boundaries must use the global episode timeline and cannot overlap. Overlapping events within a scene are supported.");
      scenes.push(currentScene);
      continue;
    }

    const header = eventHeader.exec(line);
    if (!header?.[1]) fail("UNEXPECTED_LINE", sourceLine, "Expected SCENE nn or a **CAMERA:**, **ACTION:**, **SOUND FX:**, or **CHARACTER (Emotion):** event header.");
    if (!currentScene) fail("MISSING_SCENE_BOUNDARIES", sourceLine, "Place every event inside a scene with explicit start and end timestamps.");
    if (events.length >= MAX_SCRIPT_EVENTS) fail("TOO_MANY_EVENTS", sourceLine, "This screenplay exceeds 2,000 events. Supply a single shorter episode.");
    const label = header[1].trim();
    cursor++;
    while (cursor < end && !lines[cursor]?.trim()) cursor++;
    const timingLine = cursor + 1;
    const timing = /^Start:\s*\(([^)]+)\)\s*\|\s*End:\s*\(([^)]+)\)$/i.exec(lines[cursor]?.trim() ?? "");
    if (!timing?.[1] || !timing[2]) fail("MISSING_EVENT_BOUNDARIES", timingLine, "Every event needs Start: (MM:SS.ff) | End: (MM:SS.ff). Missing times are never inferred.");
    const bounds = range(timing[1], timing[2], timingLine);
    if (bounds.startMs < currentScene.startMs || bounds.endMs > currentScene.endMs) {
      diagnostics.push({ severity: "warning", code: "EVENT_CROSSES_SCENE", line: timingLine, message: "This event crosses its scene boundary. Original timing is preserved; inspect the bridge before choosing a cut." });
    }
    cursor++;
    const body: string[] = [];
    while (cursor < end) {
      const bodyLine = lines[cursor] ?? "";
      if (eventHeader.test(bodyLine.trim()) || sceneHeader.test(bodyLine.trim())) break;
      if (/^(\*\*|(?:Start|End):|Scene (?:heading|start|end):|Actions and dialogue:|--- SCRIPT)/i.test(bodyLine.trim())) {
        fail("INVALID_EVENT_STRUCTURE", cursor + 1, "Found a timing line or malformed structural header inside event text. Check the preceding **TYPE:** event header; timed events cannot be merged into another event's text.");
      }
      body.push(bodyLine);
      cursor++;
    }
    while (body[0]?.trim() === "") body.shift();
    while (body.at(-1)?.trim() === "") body.pop();
    const originalText = body.join("\n");
    if (!originalText.trim()) fail("MISSING_EVENT_TEXT", sourceLine, "This timed event has no text. Add the source dialogue or direction.");
    const base = { id: `${id}:event-${events.length + 1}`, sceneId: currentScene.id, label, text: originalText, sourceLine, ...bounds };
    switch (label.toUpperCase()) {
      case "CAMERA": events.push({ ...base, kind: "camera" }); break;
      case "ACTION": events.push({ ...base, kind: "action" }); break;
      case "SOUND FX": events.push({ ...base, kind: "sound" }); break;
      default: {
        const speaker = label.replace(/\s*\([^)]*\)/g, "").trim();
        if (!speaker) fail("MISSING_SPEAKER", sourceLine, "A dialogue event needs a character name before any parenthesized direction.");
        events.push({ ...base, kind: "dialogue", speaker });
      }
    }
  }
  if (!scenes.length || !events.length) fail("EMPTY_SCRIPT", start + 1, "The script must contain at least one scene and one explicitly timed event.");
  const durationMs = Math.max(...scenes.map((scene) => scene.endMs));
  for (const event of events) {
    if (event.endMs > durationMs) fail("EVENT_OUTSIDE_EPISODE", event.sourceLine, "Event timing exceeds the declared episode duration. Correct the source boundaries.");
  }
  return EpisodeSchema.parse({
    id, sourceName, sourceHash,
    title: metadata.get("EPISODE NUMBER") || basename(sourceName, extname(sourceName)),
    logline: metadata.get("EPISODE LOGLINE") || undefined,
    continuityNotes: metadata.get("CONTINUITY NOTES") || undefined,
    durationMs,
    scenes, events, diagnostics,
  });
}
