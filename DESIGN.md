# Existing design system

Phase 5 extends the existing workspace rather than replacing its identity. Authority: the original page/CSS and verified Phase 1 desktop/mobile screenshots.

- Warm paper `#f8f7f3`, ink `#292b26`, muted olive gray `#6a6b63`, thin rules `#deded5`, restrained rust `#af401d`.
- Arial/Helvetica body and controls; Georgia editorial titles; monospace reserved for timings and measurements. The intentional system body font exception is already recorded in Impeccable configuration.
- Flat, squared surfaces, generous reading space, a narrow candidate library beside an expansive source-review pane. Stack these on mobile.
- Visible keyboard focus, native selects/disclosures, readable source text and explicit state labels. Color never carries emotional or review meaning alone.
- Operate mode: reveal the working shortlist in the first viewport. Avoid marketing hero space, ornamental cards, scene imagery and video controls.

## Studio dashboard (18 November 2026)

Approved dashboard composition: compact studio header and upload/model toolbar, an episode-management sidebar, a clip scoreboard and a persistent clip inspector. The scoreboard prioritizes rank, clip, total and human review; detailed rubric points and model provenance remain in the inspector. The inspector scrolls independently on desktop and resets when a different clip is selected. The episode sidebar scales from 320px to 400px on desktop and uses 280px at intermediate widths. Below 1200px the list and inspector stack with direct navigation links; at 800px and below episode management stacks above them. Keep all dashboard overrides scoped to the studio surface; preserve the landing page identity.


## Accessibility follow-up (18 November 2026)

Landing typography uses rem sizes and wraps at enlarged text settings. Episode selection keeps a native 15px checkbox inside a 44px clickable label, separate from episode navigation. Standalone landing and studio clip-navigation links have at least 44px-high targets. The landing demo uses recorded Night Platform data; its interactive editor replaces the earlier static dashboard capture.


## Home page readability and motion (18 November 2026)

Home body copy is 16–17px at the default font setting, preview captions and footer copy are 13px, and headings retain the sans/Georgia pairing with looser tracking and a smaller display cap. Workflow section padding is 56px on desktop, 48px on intermediate screens and 40px on mobile, with a 56px desktop column gap. Added descriptions explain folder/batch analysis, script-backed comparison, human decisions and JSON exports. Content stays visible without animation.

The user selected Transitions Agent Polish. Version 0.11.2 applied motion-only CSS changes to globals.css and landing.module.css: token-based timing and hover color/border easing. The verified scan improved from 80 to 100; the existing reduced-motion guard disables these transitions. No recipe-driven component restructuring or JavaScript behavior changes were made.


## Home process and footer (18 November 2026)

Buttons use 6px corners, consistent weight and decorative 20px line icons, retaining the approved token-based hover transitions. The analysis section uses a six-stage left-to-right connected node sequence on desktop and a vertical sequence below 1050px. Emotion and ranking details explain source-derived beat timing, character/viewer distinctions, five equally weighted 1–5 scores, source eligibility, human-review rules and same-episode overlap suppression. Source authority: src/lib/analyze.ts and src/lib/rank.ts. This is an explanation of the existing system, not a change to analysis behavior.

The footer has a product introduction, Explore navigation and public example resources, followed by the editorial-judgment note and return link. Icons are shared, lightweight SVG geometry with hidden accessibility semantics; visible link text supplies accessible names. Public downloads point only to the invented example and recorded demo outputs.


## Staged process walkthrough (18 November 2026)

The home process is a client leaf with an illustrative six-stop progress bar. It waits 2.4 seconds at each stage, advances through one pass, then stops with Replay available. Marker selection and Next pause autoplay. Play/Pause, Replay and individual 44px stage buttons provide manual control. IntersectionObserver and page visibility pause it offscreen or in hidden tabs; reduced-motion mode disables autoplay and uses immediate manual stage changes. The bar has a labelled progressbar role and stage-specific value text. It does not make analysis requests or claim live analysis progress.

Desktop progress connects the stage markers; mobile uses a horizontal six-stop rail above the vertical process. The selected marker is amber with a brown icon and a heavier brown outline; previous markers are sage green and upcoming markers stay neutral. Buttons lift 2px on hover, their arrow icons move 3px, and pressing returns the button to its baseline. The existing reduced-motion guard removes movement. Transitions Agent 0.11.2 Polish supplied the hover-transition coverage and the final motion scan is 100/100. The service changed CSS only.


## Extended palette (18 November 2026)

The user added three exact colors alongside the existing paper, ink and rust palette:

- `--sage: #87a96b`: completed process markers, verified-state borders and the preview’s pale green surface family.
- `--wood: #5a3e2b`: supporting headings, secondary controls, footer copy and the outlines/icons on green and amber.
- `--amber: #d5851f`: the active process marker and progress fills; warning states use a pale amber surface.

Supporting surfaces are sage `#e8efdf`, wood `#f0eae4` and amber `#f8ecd9`. Keep primary calls to action and serif emphasis rust, body text ink, and the page canvas paper. Avoid small green or amber text on paper. Brown icon contrast on exact amber is 3.34:1 and on exact sage 3.67:1; these fills contain decorative icons, not small text. Footer/secondary text contrast is 8.15:1 and verified badge text 8.27:1. The active stage also has a 2px outline and an explicit current-stage label.

Playwright verified the exact rendered token values, foreground/background pairs and eight viewport/text-size combinations through 200% text, with no overflow or page errors. A deuteranopia simulation retained the current stage’s label and heavier outline. Typecheck, production build/privacy checks and Impeccable’s detector passed. The public studio preview was recaptured from the invented example. Evidence: output/playwright/palette-evidence.json and palette-process.png.


## Interactive home demo and quieter process (19 November 2026)

(Superseded 19 November 2026: Open studio now lives in the hero; see "Landing header and hero action".) The hero contains a functional, read-only editor-style demo rather than a screenshot. Window chrome, source-line gutters and restrained tabs follow the user’s editor reference. A server-validated public candidate supplies the client leaf; no private runs are loaded and no live model calls are made. Suggested cut, Emotion, Scores and Evidence tabs show actual recorded Night Platform results. Clicking a source line or an emotion citation selects its original evidence. Tabs support arrows, Home and End with roving focus and correctly linked panels. The source and inspector are independently scrollable and stack below 900px.

For the home walkthrough, use neutral completed/upcoming nodes, one rust current marker and a rust progress line. Remove the previous green filled nodes, amber fill and brown outline from this process diagram. Keep the user’s sage/wood/amber tokens for quiet verified badges, source selection and other appropriate supporting states.

Validation: typecheck, production build/privacy checks and the complete production browser flow passed. Focused Playwright checks covered the four views, cited-source selection, keyboard navigation, 12 viewport/text-size combinations and the simplified process colors. No page errors, analysis requests or private-result requests were observed. Evidence: output/playwright/editor-demo-evidence.json and editor-demo-desktop.png.


## Episode sidebar action placement (19 November 2026)

The loaded-folder sidebar separates view navigation, batch execution and episode selection. Show leaderboard is a compact view button under the show title. Analyse next batch leads the batch group; Stop after current joins that group while a batch is running. Batch-size guidance and coverage stay with those actions. Analyse selected lives beside Select all left to analyse immediately above the episode list, in an accessible Episode selection group. Its container uses two columns where space permits and stacks at narrow widths.

When episodes are selected, Analyse selected becomes the primary action and Analyse next batch becomes secondary. Labels, selection limits and analysis/stop callbacks retain their existing behavior. Existing line icons distinguish view navigation from analysis. The layout was checked with 50 synthetic episodes at 1920, 1440, 1024, 800, 390 and 320px, including doubled root text size; no overflow or runtime errors were observed. Selected, running and stopping states passed with mocked provider responses; no live inference was submitted. Typecheck, build/privacy checks, Impeccable’s layout detector and the production studio browser flow passed. Evidence: output/playwright/sidebar-placement-evidence.json and sidebar-placement-desktop.png.


## Landing demo editor redesign (19 November 2026)

Temporarily (user request, 19 November 2026) the home editor shows the recorded Gemini run of the supplied show's episode 1 (`public/demo/landing-results.json`), and the landing offers episodes 1–10 as `public/examples/broken-soldier-episodes-1-10.zip`; the studio public demo stays on Night Platform. The brief forbids publishing the input pack, so both must revert to Night Platform before any deploy or submission. Four stacked bars became two: a macOS-style title bar (red/amber/green traffic lights, centred "show — episode" title in the system UI font, compact 21/25 score and "Source checked" on the right; below 560px the episode suffix and badge hide) and one shared row holding the Screenplay caption with time range, cut length and source lines, plus the tabs. The status bar is gone. The source pane is set as a screenplay: timestamp gutter, centred character cues, parentheticals, indented dialogue, and camera/action lines with a small wood label; lines cited by the hook or ending carry a rust tag. Suggested cut leads with the cited hook and ending lines as large Georgia quotes that open their evidence, with the model's explanation underneath. Scores add a decorative five-step meter beside each value. Tabs use a rust underline. Below 900px the panes stack; below 560px the gutter sits above each line and the window dots hide. Typecheck, unit tests, build/privacy check and the production browser flow passed.


## Score scale 1–5 (19 November 2026)

Each criterion is scored 1–5 on the same five anchors (total /25); promo-v8 prompts send anchors keyed "1"–"5". Results from earlier prompts (0–4) are converted when read by adding one per criterion, and are marked `scoreScale: "1-5"` so they never convert twice. The minimum standalone clarity to rank is 3, the same anchor as the old 2. Score meters in the landing demo have five squares, each filled square in its own step colour: rust, amber, gold, sage, deep green. The number beside the meter always carries the value, so colour is never the only signal.


## Studio rail actions and inspector placement (19 November 2026)

On desktop the clip inspector sits left of the clip scoreboard. Source order stays scoreboard → inspector, so the stacked layouts below 1200px still lead with the list. Finished episode rows replace the ⋯ disclosure with two 44px icon buttons in the trailing slot: Download (named "Download <episode> outputs") and Re-analyse. Rows therefore never expand. A running row's pill reads "Analysing · N%"; the step message ("Analysing script window 1 of 2…") appears only in the centre panel beside the progress bar. Rail rows keep the parsed episode title ("Episode 1"); loglines and file names are omitted because they are too long.


## Global leaderboard focus (19 November 2026)

The studio centre always shows the global scoreboard and clip inspector; picking an episode no longer swaps them for a status panel and the Leaderboard footer button is gone. An episode bar above the scoreboard names the focused episode and carries its status on the right: "Not analysed yet." with Analyse this episode, Queued, the cooldown wait, a determinate progress bar while running, the failure with Retry this episode and download, "No cut passed the source checks.", or "{n} cuts · best #{rank}" with download. Clicking an episode with clips highlights its rows across the leaderboard, clears the View, Episode and Character emotion filters, and selects its best clip; clicking one without clips only clears the highlight, leaving filters and selection alone. A highlight set before analysis finishes applies when its results arrive. The focused rail row carries aria-current. Rows keep the accent mark and an sr-only " (focused episode)" for non-colour cues.


## Landing header and hero action (19 November 2026)

The header carries only the brand. Open studio is the hero's single primary action (rust `.primary` button, right of the intro on desktop, below it under 900px), so the page's one conversion path sits where visitors read first. "How it works" left the header: it jumped to the section directly under the demo and the footer's Explore links already cover it. The closing section keeps its own "Explore the studio" action.
