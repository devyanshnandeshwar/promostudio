"use client";

import {useEffect,useState} from "react";
import {AUTO_MODEL,GEMINI_MODEL,ModelCatalogSchema,type ModelOption} from "@/lib/model-options";

export function ModelPicker({value,onChange,disabled}:{value:string;onChange:(id:string)=>void;disabled:boolean}){
  const [models,setModels]=useState<ModelOption[]>([{id:GEMINI_MODEL,name:"Google · Gemini 3.6 Flash (free tier)",provider:"google",configured:true}]);
  const [revision,setRevision]=useState(0);const [loading,setLoading]=useState(true);const [warning,setWarning]=useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);
    void fetch("/api/models",{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{
      if(!response.ok)throw new Error("The model catalog could not be loaded. Refresh to try again.");
      const catalog=ModelCatalogSchema.parse(await response.json());setModels(catalog.models);setWarning(catalog.warning);
    }).catch(error=>{if(!controller.signal.aborted)setWarning(error instanceof Error?error.message:"Models could not be loaded.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision]);
  const available=value===AUTO_MODEL||models.some(model=>model.id===value);
  return <div className="model-picker">
    <label>Analysis model<select aria-label="Analysis model" value={value} disabled={disabled||loading} onChange={event=>onChange(event.target.value)}>
      <option value={AUTO_MODEL}>Auto · recover across free providers</option>
      {!available&&<option value={value} disabled>Selected model unavailable — refresh and choose another</option>}
      {models.map(model=><option key={model.id} value={model.id} disabled={!model.configured}>{model.name}{model.configured?"":" · server key/setup needed"}</option>)}
    </select></label>
    <button type="button" className="quiet-button" disabled={disabled||loading} onClick={()=>setRevision(value=>value+1)}>{loading?"Loading models…":"Refresh models"}</button>
    <p className="fine-print">Free models only. Auto tries configured Gemini projects, Groq, then compatible OpenRouter models. A manual choice sets the first model; recovery can send the script to another configured provider.</p>
    {models.some(model=>!model.configured)&&<p className="fine-print">Unavailable providers need their key and free-tier settings in the server environment. Keys in the same project share quota.</p>}
    {warning&&<p role="status">{warning}</p>}
  </div>;
}
