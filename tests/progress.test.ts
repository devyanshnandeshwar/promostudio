import {expect,test} from "bun:test";
import {progressPercent} from "../src/lib/analyze";

test("progressPercent maps windows to 0–80 and checks to 80–100",()=>{
  expect(progressPercent("window",0,2)).toBe(0);
  expect(progressPercent("window",1,2)).toBe(40);
  expect(progressPercent("check",0,4)).toBe(80);
  expect(progressPercent("check",3,4)).toBe(95);
});
test("progressPercent handles zero checks",()=>{expect(progressPercent("check",0,0)).toBe(100);});
