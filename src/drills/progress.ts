/**
 * Personal bests and adaptive weights, saved per browser. Each drill has a few sub-cases (bearing
 * octant from the bullseye, aspect band, brevity term); misses raise a sub-case's weight so the next
 * items lean toward it, and hits lower it again (a light Leitner box).
 */
import { type Focus, focusWeights } from "./focus.ts";
import type { ItemResult, SetSummary } from "./scoring.ts";
import { readKey, writeKey } from "./settings/store.ts";

const KEY = "bvr-drills.progress.v1";

export interface Best {
  score: number;
  avgTimeS: number;
  at: string;
}

export interface Progress {
  bests: Record<string, Best>;
  /** Leitner box (1 = weakest … 5 = known) per drill sub-case: `${drill}:${subCase}`. */
  boxes: Record<string, number>;
  /** Scores (0–100) of the last HISTORY_SETS finished sets per settings key, oldest first. */
  history: Record<string, number[]>;
}

/** How many recent set scores are kept per settings key, for the trend on the menu. */
export const HISTORY_SETS = 12;

export const loadProgress = (): Progress => sanitizeProgress(readKey(KEY));

/** Keeps only well-formed entries of a saved or imported progress object. */
export function sanitizeProgress(raw: unknown): Progress {
  const v = raw as Partial<Progress> | null;
  const bests: Record<string, Best> = {};
  const boxes: Record<string, number> = {};
  const history: Record<string, number[]> = {};
  if (v && typeof v === "object") {
    for (const [k, b] of Object.entries(v.bests ?? {}))
      if (b && typeof b.score === "number" && typeof b.avgTimeS === "number")
        bests[k] = { score: b.score, avgTimeS: b.avgTimeS, at: String(b.at ?? "") };
    for (const [k, n] of Object.entries(v.boxes ?? {}))
      if (typeof n === "number" && n >= 1 && n <= 5) boxes[k] = Math.round(n);
    for (const [k, h] of Object.entries(v.history ?? {})) {
      if (!Array.isArray(h)) continue;
      const scores = h.filter((x): x is number => typeof x === "number" && x >= 0 && x <= 100);
      if (scores.length) history[k] = scores.slice(-HISTORY_SETS);
    }
  }
  return { bests, boxes, history };
}

export const saveProgress = (p: Progress): void => writeKey(KEY, p);

export const resetProgress = (): Progress => {
  writeKey(KEY, null);
  return { bests: {}, boxes: {}, history: {} };
};

/**
 * Weight per sub-case 0..n-1: box 1 → 2, box 3 (unseen) → 0.5, box 5 → 0.125. With a focus on
 * this drill, the focused sub-case is lifted well above the rest (see focus.ts).
 */
export function subCaseWeights(p: Progress, drill: string, n: number, focus?: Focus | null): number[] {
  const w = Array.from({ length: n }, (_, i) => 2 ** (3 - (p.boxes[`${drill}:${i}`] ?? 3)) / 2);
  return focus && focus.drill === drill ? focusWeights(w, focus.subCase) : w;
}

export function recordItem(p: Progress, drill: string, r: ItemResult): void {
  const k = `${drill}:${r.subCase}`;
  const box = p.boxes[k] ?? 3;
  p.boxes[k] = r.correct ? Math.min(5, box + 1) : 1;
}

/** Records a finished set; returns true when it is a new personal best (higher score, or same score faster). */
export function recordSet(p: Progress, key: string, s: SetSummary): boolean {
  p.history[key] = [...(p.history[key] ?? []), s.score].slice(-HISTORY_SETS);
  const old = p.bests[key];
  const better = !old || s.score > old.score || (s.score === old.score && s.avgTimeS < old.avgTimeS);
  if (better) p.bests[key] = { score: s.score, avgTimeS: s.avgTimeS, at: new Date().toISOString() };
  return better;
}
