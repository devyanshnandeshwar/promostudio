# Protected hosted studio implementation plan

Goal: expose the existing full studio behind the shared password chosen by the user.
Spec: ../specs/2026-11-18-hosted-studio-design.md

1. Add failing access tests for hosted credentials, exact host/origin, missing
   configuration and localhost preservation. Implement a shared access module
   and Next proxy; move the existing localhost predicate into that module.
2. Apply the shared access check to parse, analyze, models, results and reviews.
   Test arbitrary hosted script parsing and rejection before model calls. Add a
   non-sensitive health endpoint and remove misleading local-only UI copy.
3. Update Render config, secret build guard, environment template and hosting docs.
   Run tests/typecheck/build, then a Docker production browser upload smoke test.
4. Publish a review branch and PR, wait for CI, merge and deploy. Configure the
   shared password privately and approved inference credentials. Verify live
   authentication, folder upload and analysis (if provider setup permits).

Security review focus: missing/weak password, spoofed Host/Origin, cross-site POST,
auth bypass through API routes, credentials or private scripts in browser assets.
