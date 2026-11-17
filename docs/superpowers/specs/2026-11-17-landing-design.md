# Promo Studio landing page

Give visitors an introduction to the product before they enter the review workspace. The user selected an editorial direction: bold type, warm paper, and a product preview.

## Design

- `/` becomes the landing page. Move the existing review workspace to `/studio`; preserve its upload, filtering, evidence, and export behavior.
- Use the existing paper (#f8f7f3), charcoal (#292b26), and rust (#af401d) palette and wordmark. Large sans-serif headlines with restrained Georgia accents; generous spacing and fine rules.
- Compact navigation: wordmark, “How it works” anchor, and “Open studio”.
- Hero: “Find the moment. Make them watch.” Supporting copy: “Turn timestamped screenplays into source-backed promo cuts, ready for your editorial review.” Primary action opens `/studio`; secondary action jumps to the workflow explanation.
- Show a real product preview using only the bundled invented Night Platform example. Never include private saved-show content in landing assets or HTML. Identify it as an example, with no invented performance claims.
- Follow with a concise explanation of uploading a screenplay, reviewing suggested cuts and evidence, and exporting the analysis. Close with a studio entry link and a simple footer.
- Responsive desktop and mobile layouts; semantic headings, keyboard navigation, visible focus, and reduced-motion support. Reuse the current Next.js/CSS stack; no new dependencies.

## Approaches

Selected: editorial landing page matching the existing warm paper brand. Alternative: a dark cinematic direction, which would introduce a separate visual language. A hero above the full workspace would still burden first-time visitors with the entire review interface, so a separate studio route is proposed.

## Scope and verification

Touch the homepage, new studio route, scoped landing styles/assets, route-specific metadata, documentation, and both browser flows that currently assume the workspace lives at `/`. Keep API paths and analysis behavior unchanged. Verify landing-to-studio navigation, existing browser flows, mobile overflow, keyboard access, console errors, type checks, tests, and production build/privacy checks.

No authentication, pricing, live inference calls, new analysis features, or motion-service fixes are included. The route move changes bookmarked workspace URLs; `/` remains a working entry point with an explicit studio link.
