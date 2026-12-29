/**
 * Ebbinghaus-style forgetting curve used by the active memory tier.
 *
 * The chosen memory cycle T is the full forgetting horizon: weight starts at
 * 1 at t=0 and reaches exactly 0 at t=T. The shape between those endpoints is
 * the standard exponential forgetting curve R(t) = e^(-t/S) with S = T / 5
 * (five time constants), normalized so the residual tail is removed and the
 * curve actually reaches zero at the end of the cycle.
 *
 * Every active memory stores a normalized curve position x in [0, 1] and the
 * timestamp at which that position was anchored. Time advances x by elapsed/T
 * (so changing the cycle stretches or compresses the remaining wall time);
 * a review moves x backwards along the curve by a chosen fraction.
 */

export const DAY_MS = 86_400_000
export const MEMORY_CYCLE_DAY_OPTIONS = Object.freeze([7, 14, 28])
export const DEFAULT_MEMORY_CYCLE_DAYS = 14
export const REVIEW_BACK_FRACTION_OPTIONS = Object.freeze([1 / 8, 1 / 4, 1 / 3])
export const DEFAULT_REVIEW_BACK_FRACTION = 1 / 4
export const EBBINGHAUS_TIME_CONSTANTS = 5
export const VERIFICATION_CYCLE_SECONDS_MIN = 10
export const VERIFICATION_CYCLE_SECONDS_MAX = 600
export const DEFAULT_VERIFICATION_CYCLE_SECONDS = 0

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function normalizeMemoryCycleDays(value) {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && MEMORY_CYCLE_DAY_OPTIONS.includes(Math.trunc(numeric)) && numeric === Math.trunc(numeric)) {
    return Math.trunc(numeric)
  }
  return DEFAULT_MEMORY_CYCLE_DAYS
}

export function normalizeReviewBackFraction(value) {
  const numeric = Number(value)
  if (Number.isFinite(numeric)) {
    for (const option of REVIEW_BACK_FRACTION_OPTIONS) {
      if (Math.abs(option - numeric) < 1e-9) return option
    }
  }
  return DEFAULT_REVIEW_BACK_FRACTION
}

/**
 * Temporary verification override: an integer number of seconds in
 * [10, 600] replaces the day-based cycle; 0 disables the override.
 */
export function normalizeVerificationCycleSeconds(value) {
  const numeric = Number(value)
  if (
    Number.isFinite(numeric)
    && numeric === Math.trunc(numeric)
    && numeric >= VERIFICATION_CYCLE_SECONDS_MIN
    && numeric <= VERIFICATION_CYCLE_SECONDS_MAX
  ) {
    return numeric
  }
  return DEFAULT_VERIFICATION_CYCLE_SECONDS
}

/** Effective forgetting-cycle length in milliseconds for a config snapshot. */
export function resolveMemoryCycleMs(config = {}) {
  const verificationSeconds = normalizeVerificationCycleSeconds(config.verificationCycleSeconds)
  if (verificationSeconds > 0) return verificationSeconds * 1000
  return normalizeMemoryCycleDays(config.memoryCycleDays) * DAY_MS
}

/** Normalized Ebbinghaus weight in [0, 1] for a curve position x in [0, 1]. */
export function forgettingWeight(position) {
  const numeric = Number(position)
  if (!Number.isFinite(numeric) || numeric <= 0) return 1
  if (numeric >= 1) return 0
  const residual = Math.exp(-EBBINGHAUS_TIME_CONSTANTS)
  return clamp((Math.exp(-EBBINGHAUS_TIME_CONSTANTS * numeric) - residual) / (1 - residual), 0, 1)
}

/** Advance a stored curve position by elapsed wall-clock time. */
export function advanceCurvePosition(position, elapsedMs, cycleDays) {
  return advanceCurvePositionMs(position, elapsedMs, normalizeMemoryCycleDays(cycleDays) * DAY_MS)
}

/** Advance a stored curve position by elapsed wall-clock time with a cycle in ms. */
export function advanceCurvePositionMs(position, elapsedMs, cycleMs) {
  const start = clamp(Number.isFinite(Number(position)) ? Number(position) : 0, 0, 1)
  const elapsed = Number.isFinite(Number(elapsedMs)) ? Math.max(0, Number(elapsedMs)) : 0
  const cycle = Number.isFinite(Number(cycleMs)) && Number(cycleMs) > 0
    ? Number(cycleMs)
    : DEFAULT_MEMORY_CYCLE_DAYS * DAY_MS
  return clamp(start + elapsed / cycle, 0, 1)
}

/** Move a curve position backwards after a review. */
export function rollbackCurvePosition(position, fraction) {
  const start = clamp(Number.isFinite(Number(position)) ? Number(position) : 0, 0, 1)
  return clamp(start - normalizeReviewBackFraction(fraction), 0, 1)
}
