# Manual batches and live leaderboard

Approved approach: three episodes per click, analysed sequentially. A batch ends after at most three requests; no next batch starts automatically. Completed rows are skipped, failed rows require an explicit retry or selection. Existing one-episode actions remain available.

The folder opens in a show-wide leaderboard view. Each result updates the existing combined ranking using the current equal-weight rubric, source eligibility and overlap rules. Clicking an episode opens its status/cuts; a leaderboard button returns to all episodes. Prior successful results remain visible while later episodes run or fail.

Provider/network failures pause the batch. Preserve the failed output for download, return unstarted rows to idle, and let the user retry or start a new batch. Retain the existing server cooldown and per-request retry limits. No new persistence: results remain in this tab.

Approaches: one episode per click gives more control but more clicks; three per click (chosen) limits work while keeping review practical. Processing the entire folder would defeat the requested control. No scoring/model changes, dependencies, durable jobs or automatic retries across batches.
