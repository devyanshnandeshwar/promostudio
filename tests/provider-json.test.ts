import {expect,test} from "bun:test";
import {parseProviderJson} from "../src/lib/provider-json";

test("closes only missing containers while preserving every completed value",()=>{
  const text='{"items":[{"text":"quoted \\\" } ] and slash \\\\ ","ok":true}\n\t';
  const parsed=parseProviderJson(text);
  expect(parsed.value).toEqual({items:[{text:'quoted " } ] and slash \\ ',ok:true}]});
  expect(parsed.appended).toBe("]}");
  expect(parsed.text).toBe(text+"]}");
});

test.each(['{"text":"unfinished','{"ok":','{"a":1,','{"a":tru','{"a":1]','not JSON','{"ok":true} trailing','{','[','{"candidates":[','{"record":{'])("does not invent missing values or alter malformed syntax: %s",text=>{
  expect(()=>parseProviderJson(text)).toThrow();
});

test("valid JSON passes through unchanged",()=>{
  const text='{"ok":true}\n';expect(parseProviderJson(text)).toEqual({value:{ok:true},text,appended:""});
});
