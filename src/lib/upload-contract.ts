import {z} from "zod";
import {ResultsSchema} from "./results-contract";

export const UPLOAD_TIMEOUT_MS=540_000;
export const UploadErrorSchema=z.object({code:z.string(),message:z.string()});
export const UploadArchiveSchema=z.object({version:z.literal("upload-export-v1"),provider:z.enum(["groq","google","openrouter","mixed"]),models:z.array(z.string()).optional(),runId:z.string(),episodeId:z.string(),model:z.string(),promptVersion:z.string(),schemaVersion:z.string(),sourceHash:z.string(),files:z.array(z.object({name:z.string(),content:z.string()}))});
const outcome={results:ResultsSchema,archive:UploadArchiveSchema};
export const UploadOutcomeSchema=z.discriminatedUnion("status",[
  z.object({...outcome,status:z.literal("succeeded"),error:z.null()}),
  z.object({...outcome,status:z.literal("failed"),error:UploadErrorSchema}),
]);
export const UploadEventSchema=z.discriminatedUnion("event",[
  z.object({event:z.literal("progress"),stage:z.literal("analyzing"),message:z.string().optional(),percent:z.number().int().min(0).max(100).optional()}),
  z.object({event:z.literal("result"),outcome:UploadOutcomeSchema}),
  z.object({event:z.literal("error"),error:UploadErrorSchema}),
]);
export type UploadOutcome=z.infer<typeof UploadOutcomeSchema>;

export async function readUploadResponse(response:Response,onAnalyzing:(message?:string,percent?:number)=>void):Promise<UploadOutcome>{
  if(!response.ok){const value=z.object({error:UploadErrorSchema}).safeParse(await response.json().catch(()=>null));throw new Error(value.success?value.data.error.message:"The upload could not start. Check the file and local server, then retry.");}
  const reader=response.body?.getReader();if(!reader)throw new Error("The server did not provide an analysis response.");
  const decoder=new TextDecoder();let buffer="";let total=0;let outcome:UploadOutcome|null=null;
  const consume=(line:string)=>{if(!line.trim())return;const event=UploadEventSchema.parse(JSON.parse(line));if(event.event==="progress")onAnalyzing(event.message,event.percent);else if(event.event==="result")outcome=event.outcome;else throw new Error(event.error.message);};
  try{while(true){const item=await reader.read();if(item.done)break;total+=item.value.length;if(total>32*1024*1024)throw new Error("The analysis export is too large for this page. Check the temporary local records.");buffer+=decoder.decode(item.value,{stream:true});let newline:number;while((newline=buffer.indexOf("\n"))>=0){consume(buffer.slice(0,newline));buffer=buffer.slice(newline+1);if(outcome){void reader.cancel().catch(()=>{});return outcome;}}}buffer+=decoder.decode();consume(buffer);}catch(error){await reader.cancel().catch(()=>{});if(error instanceof Error&&["SyntaxError","ZodError","TypeError"].includes(error.name))throw new Error("The analysis response was interrupted or invalid. Check the connection and local run before retrying.");throw error;}finally{reader.releaseLock();}
  if(!outcome)throw new Error("The connection ended before analysis finished. No replacement results were used; check the local run before retrying.");
  return outcome;
}
