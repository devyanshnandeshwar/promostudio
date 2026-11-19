"use client";
import {useActionState} from "react";
import {UiIcon} from "@/components/ui-icon";
import {signIn} from "./actions";
import styles from "./login.module.css";

export function LoginForm({next}:{next:string}){
  const [{error,username},action,pending]=useActionState(signIn,{error:"",username:""});
  return <form action={action} className={styles.form} aria-describedby={error?"login-error":undefined}>
    <input type="hidden" name="next" value={next}/>
    <label className={styles.field}>Username<input name="username" defaultValue={username} autoComplete="username" autoCapitalize="none" spellCheck={false} required aria-invalid={!!error}/></label>
    <label className={styles.field}>Password<input name="password" type="password" autoComplete="current-password" required aria-invalid={!!error}/></label>
    <p id="login-error" className={styles.error} role="alert">{error}</p>
    <button className={styles.submit} disabled={pending}>{pending?"Signing in…":"Sign in"}<UiIcon name="arrow-right"/></button>
  </form>;
}
