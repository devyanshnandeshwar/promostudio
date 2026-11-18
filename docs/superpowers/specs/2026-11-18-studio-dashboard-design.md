# Studio dashboard

Approved direction: dashboard with a persistent clip inspector, selected by the user on 18 November 2026.

Keep the existing warm paper, ink and rust identity. Replace the vertical studio composition with a compact header, upload/model toolbar, episode sidebar, compact clip scoreboard and sticky inspector. The inspector shows the existing clip detail and review form; selection and filtering keep their current meaning. On narrow screens, stack panels and provide direct links between the clip list and inspector.

The alternative was Scripts / Results / Review tabs. The dashboard keeps the list and evidence together and avoids switching contexts. No new dependencies, inference calls, data storage or API changes. Preserve public-demo restrictions, source separation, batch controls, loading/error states, exports and keyboard navigation.

Scope: promo-browser.tsx owns the shell and empty workspace; script-workbench.tsx arranges upload/model controls and episode management; scoreboard-workspace.tsx arranges the library and inspector; src/app/studio/dashboard.css scopes dashboard geometry; the existing browser flow verifies desktop/mobile layout alongside its workflow checks. Existing uncommitted changes remain intact.
