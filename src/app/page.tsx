import {PromoBrowser} from "@/components/promo-browser";

export const dynamic="force-dynamic";
export default function Home(){return <PromoBrowser publicDemo={process.env.PUBLIC_DEMO==="true"}/>;}
