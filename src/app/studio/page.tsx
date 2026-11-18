import "./dashboard.css";
import {PromoBrowser} from "@/components/promo-browser";

export const dynamic="force-dynamic";
export default async function Studio({searchParams}:{searchParams:Promise<{run?:string|string[]}>}){const {run}=await searchParams;return <PromoBrowser publicDemo={process.env.PUBLIC_DEMO==="true"} savedRun={run==="saved"}/>;}
