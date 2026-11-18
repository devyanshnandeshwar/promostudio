# Protected hosted studio

The user requested full script and folder upload access at promos.devyansh.tech
and selected a shared studio password instead of individual accounts.

Reuse the existing ScriptWorkbench, model picker, batch queue, analysis streams,
review UI and exports. Enable full studio mode on Render. Keep the current UTF-8
`.txt` screenplay format, 256 KiB/2,000-event limit, three-episode manual batches,
one-at-a-time analysis lock, free-only routing and zero paid allowance.

Use HTTPS Basic authentication (username `studio`) with a generated server-only
password. Gate `/studio` and all private API routes before rendering or reading
bodies, and independently validate credentials and the configured host/origin
at API boundaries. Unsafe methods require the exact same origin; cross-site
requests fail. Missing hosted configuration fails closed. Local mode retains
its existing loopback checks. Render gets a separate non-sensitive health route.

Configure HOSTED_STUDIO=true, PUBLIC_DEMO=false, STUDIO_ORIGIN and a server-only
STUDIO_PASSWORD. Keep secrets out of Git, builds, browser assets and logs.
Provider credentials must be configured on Render to enable inference; do not
claim a live analysis pass without one. Use the user's approved provider setup.

Authenticated people share one workspace/password; no individual accounts or
durable job recovery are added. Uploaded source/results remain on Render's
ephemeral filesystem and browser memory; users must download outputs before
restarts. The landing page and invented public assets can remain public.

Verify unauthorized/missing-config rejection, exact origin checks, authenticated
arbitrary-script parsing, unchanged local/demo behavior, full build/privacy guard,
and a real-browser hosted-mode folder upload against a production container.
