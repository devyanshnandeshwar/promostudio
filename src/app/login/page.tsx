import type {Metadata} from "next";
import Link from "next/link";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {STUDIO_SESSION_COOKIE,studioReturnPath,validStudioSession} from "@/lib/studio-access";
import {LoginForm} from "./login-form";
import styles from "./login.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · Promo Studio"};

export default async function Login({searchParams}:{searchParams:Promise<{next?:string|string[]}>}){
  const {next:value}=await searchParams;const next=studioReturnPath(typeof value==="string"?value:"");
  if(process.env.HOSTED_STUDIO!=="true"||validStudioSession((await cookies()).get(STUDIO_SESSION_COOKIE)?.value??""))redirect(next);
  return <div className={styles.page}>
    <header className={styles.header}><Link href="/" className="brand" aria-label="Promo Studio home"><span className="brand-mark" aria-hidden="true">p.</span><span>promo<span className="brand-product"> studio</span></span></Link></header>
    <main className={styles.main}>
      <h1>Sign in to the <em>studio.</em></h1>
      <p className={styles.lede}>The studio runs live analysis on your episodes. Use the shared team credentials to continue.</p>
      <LoginForm next={next}/>
      <Link href="/" className={styles.back}>Back to the public example</Link>
    </main>
  </div>;
}
