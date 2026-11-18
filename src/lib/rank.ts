import { MIN_STANDALONE_CLARITY, PromoCandidateSchema, type CandidateReview, type PromoCandidate } from "./contracts";

export function rankCandidates(candidates: PromoCandidate[], reviews: CandidateReview[], limit: number): PromoCandidate[] {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("Ranking limit must be a nonnegative integer.");
  const decisions = new Map<string, CandidateReview>();
  for (const review of reviews) {
    const previous = decisions.get(review.candidateId);
    if (!previous || Date.parse(review.timestamp) > Date.parse(previous.timestamp) || (Date.parse(review.timestamp) === Date.parse(previous.timestamp) && review.decision === "rejected")) decisions.set(review.candidateId, review);
  }
  const eligible = candidates.filter(candidate => {
    if (!PromoCandidateSchema.safeParse(candidate).success) return false;
    const decision = decisions.get(candidate.id)?.decision;
    const review = candidate.standaloneReview;
    return decision !== "rejected" && (!(candidate.contentFlags.sexualOrSuggestive || candidate.eligibility === "needs_review") || decision === "approved") &&
      candidate.durationMs === candidate.segment.endMs - candidate.segment.startMs && candidate.scoreTotal === Object.values(candidate.scores).reduce((sum, score) => sum + score, 0) &&
      candidate.scores.standaloneClarity >= MIN_STANDALONE_CLARITY && !candidate.reveal.requiresOutsideContext && candidate.cliffhanger.unresolved && review !== undefined && review.standaloneClarity >= MIN_STANDALONE_CLARITY && review.unresolved;
  }).sort((a, b) => b.scoreTotal - a.scoreTotal || a.episodeId.localeCompare(b.episodeId) || a.segment.startMs - b.segment.startMs || a.segment.endMs - b.segment.endMs || a.id.localeCompare(b.id));
  const ranked: PromoCandidate[] = [];
  for (const candidate of eligible) {
    if (ranked.length >= limit) break;
    if (ranked.some(other => {
      if (other.id === candidate.id) return true;
      if (other.episodeId !== candidate.episodeId) return false;
      const intersection = Math.max(0, Math.min(other.segment.endMs, candidate.segment.endMs) - Math.max(other.segment.startMs, candidate.segment.startMs));
      const union = Math.max(other.segment.endMs, candidate.segment.endMs) - Math.min(other.segment.startMs, candidate.segment.startMs);
      return intersection / union >= 0.70;
    })) continue;
    ranked.push(candidate);
  }
  return ranked;
}
