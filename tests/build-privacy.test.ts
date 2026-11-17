import {expect,test} from "bun:test";
import {mkdtemp,mkdir,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";

test("deployment guard rejects private files copied outside standalone traces",async()=>{
  const root=await mkdtemp(join(tmpdir(),"kuku-build-privacy-"));
  const script=resolve("scripts/check-build-privacy.ts");
  const check=async()=>{
    const child=Bun.spawn([process.execPath,"run",script],{cwd:root,stdout:"pipe",stderr:"pipe",env:{...process.env,GROQ_API_KEY:"",GEMINI_API_KEY:""}});
    const [code,output]=await Promise.all([child.exited,new Response(child.stderr).text()]);
    return {code,output};
  };
  try{
    await mkdir(join(root,".next/standalone"),{recursive:true});
    expect((await check()).code).toBe(0);
    for(const path of [".env.production","runs/uploads/private.json","private/source.txt"]){
      const file=join(root,".next/standalone",path);
      await mkdir(dirname(file),{recursive:true});
      await writeFile(file,"invented private data");
      const result=await check();
      expect(result.code).not.toBe(0);
      expect(result.output).toContain("Standalone output includes private");
      await rm(join(root,".next/standalone"),{recursive:true,force:true});
      await mkdir(join(root,".next/standalone"));
    }
  }finally{await rm(root,{recursive:true,force:true});}
});
