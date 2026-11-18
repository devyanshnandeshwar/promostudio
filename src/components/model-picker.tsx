"use client";

import {useEffect,useState} from "react";
import {GEMINI_MODEL,ModelCatalogSchema,type ModelOption} from "@/lib/model-options";

export function ModelPicker({value,onChange,disabled}:{value:string;onChange:(id:string)=>void;disabled:boolean}){
  const [models,setModels]=useState<ModelOption[]>([{id:GEMINI_MODEL,name:"Google · Gemini 3.6 Flash (free tier)",provider:"google",configured:true}]);
  const [revision,setRevision]=useState(0);const [loading,setLoading]=useState(true);const [warning,setWarning]=useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);
    void fetch("/api/models",{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error("The model catalog could not be loaded. Refresh to try again.");
      const catalog=ModelCatalogSchema.parse(await response.json());setModels(catalog.models);setWarning(catalog.warning);
    }).catch(error=>{if(!controller.signal.aborted)setWarning(error instanceof Error?error.message:"Models could not be loaded.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision]);
  const available=models.some(model=>model.id===value);
  return <div className="model-picker">
    <label>Analysis model<select aria-label="Analysis model" value={value} disabled={disabled||loading} onChange={event=>onChange(event.target.value)}>
      {!available&&<option value={value} disabled>Selected model unavailable — refresh and choose another</option>}
      {models.map(model=><option key={model.id} value={model.id} disabled={!model.configured}>{model.name}{model.configured?"":" · server key/setup needed"}</option>)}
    </select></label>
    <button type="button" className="quiet-button" disabled={disabled||loading} onClick={()=>setRevision(value=>value+1)}>{loading?"Loading models…":"Refresh models"}</button>
    <p className="fine-print">Free models only. Scripts go to the selected provider. Selection stays fixed during a batch.</p>
    {models.some(model=>model.provider==="openrouter"&&!model.configured)&&<p className="fine-print">To enable OpenRouter, add your key to OPENROUTER_API_KEY in the server’s .env.local and restart. Extra keys do not add quota.</p>}
    {warning&&<p role="status">{warning}</p>}
  </div>;
}
