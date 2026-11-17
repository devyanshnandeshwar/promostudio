import {auditRun} from "../src/lib/audit-run";

const args = process.argv.slice(2); if (args[0] === "--") args.shift();
if (args.length !== 1 || !args[0]) { console.error("Usage: bun run audit:run -- <run-directory>"); process.exitCode = 1; }
else {
  const audit = await auditRun(args[0]); console.log(JSON.stringify(audit, null, 2));
  if (!audit.ok || !audit.final) process.exitCode = 1;
}
