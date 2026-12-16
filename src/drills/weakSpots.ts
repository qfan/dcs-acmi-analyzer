/**
 * Weak spots: the drill sub-cases missed most recently, read from the Leitner boxes in Progress.
 * A miss drops a sub-case to box 1 and each hit lifts it one box, so box 1 is "missed last time"
 * and box 2 is "one right since a miss". The drills already lean toward these; the menu lists them
 * so the player can see what to work on.
 */
import { BREVITY } from "./content/brevity.ts";
import { CORRELATE_CASES } from "./gen/correlate.ts";
import { FORMATIONS } from "./gen/picture.ts";
import { SORT_CASES } from "./gen/sort.ts";
import { TIMELINE_SUBCASES } from "./gen/timeline.ts";
import type { Progress } from "./progress.ts";
import { ASPECTS } from "./world/geo.ts";

/** Drills that record sub-cases, in menu order, with how many sub-cases each has. */
export const SUBCASE_COUNTS = {
  bullseye: 8,
  braa: ASPECTS.length,
  correlate: CORRELATE_CASES.length,
  picture: FORMATIONS.length,
  labels: FORMATIONS.length,
  sort: SORT_CASES.length,
  timeline: TIMELINE_SUBCASES.length,
  brevity: BREVITY.length,
} as const;

export type WeakDrill = keyof typeof SUBCASE_COUNTS;
const ORDER = Object.keys(SUBCASE_COUNTS) as WeakDrill[];

export interface WeakSpot {
  drill: WeakDrill;
  subCase: number;
  box: 1 | 2;
}

/** Sub-cases in box 1, then box 2, in menu order; unknown drills and stale indexes are skipped. */
export function weakSpots(p: Progress, max = 8): WeakSpot[] {
  const out: WeakSpot[] = [];
  for (const [k, box] of Object.entries(p.boxes)) {
    if (box !== 1 && box !== 2) continue;
    const i = k.lastIndexOf(":");
    const drill = k.slice(0, i) as WeakDrill;
    const subCase = Number(k.slice(i + 1));
    if (!(drill in SUBCASE_COUNTS) || !Number.isInteger(subCase)) continue;
    if (subCase < 0 || subCase >= SUBCASE_COUNTS[drill]) continue;
    out.push({ drill, subCase, box });
  }
  out.sort(
    (a, b) => a.box - b.box || ORDER.indexOf(a.drill) - ORDER.indexOf(b.drill) || a.subCase - b.subCase,
  );
  return out.slice(0, max);
}

/** The bullseye octant a sub-case stands for: the target's bearing from the bullseye, 45° wide. */
export const OCTANTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
