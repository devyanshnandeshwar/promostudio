# Free model selector

Approved scope: Gemini plus compatible OpenRouter free models, using one server-side key per provider. Additional keys do not increase account quota. No key rotation, paid models, paid fallback, or automatic provider switching.

The local studio gets a model dropdown and Refresh models button. The OpenRouter catalog is filtered to text chat models with strict structured-output support, zero pricing and adequate context. Missing keys and catalog failures are visible. Freeze selection while a batch runs; subsequent clicks may use another model without losing results. Preserve model provenance in per-episode exports and the combined leaderboard.

Server validates the selected ID against a fresh compatible free catalog, uses a fixed OpenRouter endpoint, requires supported parameters and zero input/output routing prices, and never accepts a caller endpoint or key. Gemini's existing confirmed-free configuration remains required. Keys are entered by the user in .env.local and stay server-side. No live inference is needed for deterministic checks.

Approach chosen: refreshable compatible free catalog. A static list would go stale; arbitrary model IDs could select paid or unsupported models. The existing serial batches, source validation and scoring remain intact. Free endpoint capacity and output quality cannot be guaranteed.
