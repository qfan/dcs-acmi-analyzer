/** Scores for one item and one set. Accuracy and time are kept apart and both shown. */

export interface ItemResult {
  /** 0..100. */
  score: number;
  /** Seconds from the end of the player's own call to the answer (0 if answered during it). */
  timeS: number;
  /** Adaptive sub-case this item exercised. */
  subCase: number;
  correct: boolean;
  /** Drill whose sub-case this is, when a set mixes drills (Mixed records bullseye and BRAA items). */
  drill?: string;
}

/**
 * Score for a placed point: full marks within the call's own rounding plus 1 nm, falling to 0 at
 * 10 nm beyond that.
 */
export function pointScore(errNm: number, toleranceNm: number): number {
  const over = errNm - (toleranceNm + 1);
  if (over <= 0) return 100;
  return Math.max(0, Math.round(100 * (1 - over / 10)));
}

/** Position uncertainty a bullseye call carries: ±0.5° of bearing and ±0.5 nm of range. */
export const roundingToleranceNm = (rangeFromBullsNm: number): number =>
  0.5 + rangeFromBullsNm * Math.tan((0.5 * Math.PI) / 180);

export interface SetSummary {
  items: number;
  score: number;
  avgTimeS: number;
  correct: number;
}

export function summarize(results: ItemResult[]): SetSummary {
  const n = results.length;
  if (n === 0) return { items: 0, score: 0, avgTimeS: 0, correct: 0 };
  return {
    items: n,
    score: Math.round(results.reduce((s, r) => s + r.score, 0) / n),
    avgTimeS: results.reduce((s, r) => s + r.timeS, 0) / n,
    correct: results.filter((r) => r.correct).length,
  };
}
