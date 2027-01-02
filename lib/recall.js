/**
 * Human-like recall priority.
 *
 * A memory's recall activation combines how well it matches the current cue
 * (normalized relevance R in [0, 1]) with its current retention weight w in
 * [0.05, 1]. The weight enters as a log prior, the same shape as ACT-R's
 * base-level activation, so a high-weight memory surfaces with weaker cues
 * while a clearly stronger match can still win:
 *
 *   A = R + beta * ln(w)
 *
 * beta is the user-selectable "recall weighting" (0 disables the weight
 * term and restores pure relevance ranking).
 */

export const RECALL_WEIGHTING_OPTIONS = Object.freeze([0, 0.15, 0.25, 0.5])
export const DEFAULT_RECALL_WEIGHTING = 0.25
export const MIN_RECALL_WEIGHT = 0.05

export function normalizeRecallWeighting(value) {
  const numeric = Number(value)
  if (Number.isFinite(numeric)) {
    for (const option of RECALL_WEIGHTING_OPTIONS) {
      if (Math.abs(option - numeric) < 1e-9) return option
    }
  }
  return DEFAULT_RECALL_WEIGHTING
}

export function clampRecallRelevance(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.min(1, Math.max(0, numeric))
}

export function clampRecallWeight(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 1
  return Math.min(1, Math.max(MIN_RECALL_WEIGHT, numeric))
}

/** Log-prior term added to normalized relevance; 0 when weighting is off. */
export function recallWeightPenalty(weight, weighting = DEFAULT_RECALL_WEIGHTING) {
  const beta = normalizeRecallWeighting(weighting)
  if (beta === 0) return 0
  return beta * Math.log(clampRecallWeight(weight))
}

/** Combined recall activation used to rank memories for one query. */
export function recallActivation(relevance, weight, weighting = DEFAULT_RECALL_WEIGHTING) {
  return clampRecallRelevance(relevance) + recallWeightPenalty(weight, weighting)
}

export function roundRecallScore(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.round(numeric * 10000) / 10000
}

/** Weight shown to the model / users: one decimal below 10%, integer otherwise. */
export function formatRecallWeight(weight) {
  const percent = clampRecallWeight(weight) * 100
  if (percent < 10) return `${(Math.floor(percent * 10 + 1e-9) / 10).toFixed(1)}%`
  return `${Math.round(percent)}%`
}

function updatedMs(row) {
  const parsed = Date.parse(row && row.updatedAt)
  return Number.isFinite(parsed) ? parsed : 0
}

export function compareRecallMatches(a, b) {
  return (Number(b.score) - Number(a.score))
    || (updatedMs(b) - updatedMs(a))
    || String(a.id).localeCompare(String(b.id))
}

function compareRelevance(a, b) {
  return (Number(b.relevance) - Number(a.relevance))
    || (updatedMs(b) - updatedMs(a))
    || String(a.id).localeCompare(String(b.id))
}

/**
 * Pick the top `limit` rows by recall activation. One exploration slot keeps
 * the pure-relevance leader in the result when limit >= 2, so a strong match
 * on a faded memory is not squeezed out by high-weight weak matches.
 */
export function selectRecallMatches(matches, limit) {
  const rows = Array.isArray(matches) ? matches.slice() : []
  const numericLimit = Number(limit)
  const bounded = Number.isFinite(numericLimit)
    ? Math.min(25, Math.max(1, Math.trunc(numericLimit)))
    : 8
  rows.sort(compareRecallMatches)
  if (rows.length <= bounded) return rows
  const top = rows.slice(0, bounded)
  if (bounded < 2) return top
  const relevanceLeader = rows.slice().sort(compareRelevance)[0]
  if (relevanceLeader && !top.includes(relevanceLeader)) {
    top[top.length - 1] = relevanceLeader
    top.sort(compareRecallMatches)
  }
  return top
}
