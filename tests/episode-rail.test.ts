import {expect,test} from "bun:test";
import {isVisible,matchesFilter,revertedAnalysis,settleFailedRun,type RailFilter} from "../src/lib/episode-rail";

type A="idle"|"queued"|"waiting"|"running"|"done"|"failed";
const row=(analysis:A,parse:"pending"|"parsed"|"failed"="parsed",outcome:{status:"succeeded"|"failed"}|null=null)=>({parse,analysis,outcome});
const names=(f:RailFilter,rows:ReturnType<typeof row>[])=>rows.filter(r=>matchesFilter(r,f)).length;

test("filters count the right rows",()=>{
  const rows=[row("idle"),row("queued"),row("done"),row("failed"),row("idle","failed"),row("idle","pending")];
  expect(names("all",rows)).toBe(6);
  expect(names("todo",rows)).toBe(2);
  expect(names("done",rows)).toBe(1);
  expect(names("failed",rows)).toBe(1);
});
test("parse-failed rows only appear under All",()=>{
  const bad=row("idle","failed");
  expect(isVisible(bad,"all")).toBe(true);
  for(const f of ["todo","done","failed"] as const)expect(isVisible(bad,f)).toBe(false);
});
test("running and waiting rows stay visible under any filter",()=>{
  for(const a of ["running","waiting"] as const)for(const f of ["all","todo","done","failed"] as const)expect(isVisible(row(a),f)).toBe(true);
});
test("an interrupted re-analysis restores the previous terminal state",()=>{
  expect(revertedAnalysis({outcome:{status:"succeeded"}})).toBe("done");
  expect(revertedAnalysis({outcome:{status:"failed"}})).toBe("failed");
  expect(revertedAnalysis({outcome:null})).toBe("idle");
});

test("a failed re-run keeps an earlier successful result",()=>{
  const ok={status:"succeeded" as const},bad={status:"failed" as const};
  expect(settleFailedRun(ok,null)).toEqual({analysis:"done",outcome:ok});
  expect(settleFailedRun(ok,bad)).toEqual({analysis:"done",outcome:ok});
  expect(settleFailedRun(null,bad)).toEqual({analysis:"failed",outcome:bad});
  expect(settleFailedRun(bad,{status:"failed"}).analysis).toBe("failed");
});
