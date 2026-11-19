import {expect,test} from "bun:test";
import {readFile} from "node:fs/promises";
import {z} from "zod";
import {ResultsSchema} from "../src/lib/results-contract";
import {UploadArchiveSchema} from "../src/lib/upload-contract";

test("public saved-show demo covers the ten published episode outputs",async()=>{
  const results=ResultsSchema.parse(JSON.parse(await readFile("public/demo/broken-soldier-results.json","utf8")));
  const bundle=z.object({runId:z.uuid(),episodes:z.array(UploadArchiveSchema)}).parse(JSON.parse(await readFile("public/demo/broken-soldier-episodes-1-10-outputs.json","utf8")));
  const archives=bundle.episodes;
  expect(results.runId).toBe(bundle.runId);
  expect(results.coverage).toEqual({total:10,succeeded:10,failed:0,pending:0});
  expect(results.rankingStatus).toBe("final");
  expect(archives).toHaveLength(10);
  expect(new Set(archives.map(archive=>archive.episodeId)).size).toBe(10);
  expect(new Set(results.candidates.map(candidate=>candidate.episodeId))).toEqual(new Set(archives.map(archive=>archive.episodeId)));
  expect(results.candidates.every(candidate=>candidate.review===null)).toBe(true);
});
