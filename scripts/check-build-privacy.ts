import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {dirname,join,relative,resolve} from "node:path";

const root=process.cwd();
const privatePath=(path:string)=>/^(runs|private|output|I Married a Broken Soldier\. He was a Duke)(\/|$)/.test(path)||/^\.env/.test(path)||path==="Kuku - AI Generalist Assignment.pdf";
const paths=await readdir(".next",{recursive:true});
for(const path of paths.filter(path=>path.startsWith("standalone/"))){
  assert(!privatePath(path.slice("standalone/".length)),"Standalone output includes private inputs, run artifacts or environment files.");
}
for(const path of paths.filter(path=>path.endsWith(".nft.json"))){
  const filename=join(".next",path);const trace:unknown=JSON.parse(await readFile(filename,"utf8"));
  assert(trace&&typeof trace==="object"&&"files" in trace&&Array.isArray(trace.files),"Invalid Next.js trace.");
  for(const file of trace.files){assert(typeof file==="string");assert(!privatePath(relative(root,resolve(dirname(filename),file))),"Server trace includes private inputs, run artifacts or environment files.");}
}
const browserPaths=paths.filter(path=>path.startsWith("static/")||path.startsWith("server/app/")&&path.endsWith(".html"));
const secrets=[process.env.GROQ_API_KEY,process.env.GEMINI_API_KEY,process.env.GEMINI_API_KEY_2,process.env.GEMINI_API_KEY_3,process.env.OPENROUTER_API_KEY,process.env.STUDIO_PASSWORD].filter((key):key is string=>!!key);
const loglines:string[]=[];
for(const file of await readdir("I Married a Broken Soldier. He was a Duke").catch(()=>[])){if(!file.endsWith(".txt"))continue;const text=await readFile(join("I Married a Broken Soldier. He was a Duke",file),"utf8");const logline=text.match(/^EPISODE LOGLINE:\s*(.+)$/m)?.[1];if(logline)loglines.push(logline.trim());}
for(const path of browserPaths){
  if(!/\.(js|html|json)$/.test(path))continue;
  const content=await readFile(join(".next",path),"utf8");
  for(const secret of secrets)assert(!content.includes(secret),"Credential found in browser output.");
  for(const logline of loglines)assert(!content.includes(logline)&&!content.includes(JSON.stringify(logline).slice(1,-1)),"Private source logline found in browser output.");
}
console.log("PASS: deployment traces exclude private inputs/runs/env; browser assets exclude configured keys and private loglines.");
