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
import { THREAT_ASKS } from "./gen/threat.ts";
import { TIMELINE_SUBCASES } from "./gen/timeline.ts";
import type { Progress } from "./progress.ts";
import type { ItemResult } from "./scoring.ts";
import { ASPECTS } from "./world/geo.ts";

/** Drills that record sub-cases, in menu order, with how many sub-cases each has. */
export const SUBCASE_COUNTS = {
  bullseye: 8,
  braa: ASPECTS.length,
  threat: THREAT_ASKS.length,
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

export interface DrillCases {
  drill: WeakDrill;
  /** Leitner box per sub-case, or null when the sub-case hasn't come up yet. */
  boxes: (number | null)[];
}

/** Every drill's sub-cases with their boxes, in menu order; empty when nothing has been played. */
export function caseMap(p: Progress): DrillCases[] {
  const rows = ORDER.map((drill) => ({
    drill,
    boxes: Array.from({ length: SUBCASE_COUNTS[drill] }, (_, i) => p.boxes[`${drill}:${i}`] ?? null),
  }));
  return rows.some((r) => r.boxes.some((b) => b !== null)) ? rows : [];
}

/** Sets in a weak-spot session. */
export const SESSION_SETS = 3;

/**
 * A short session: the first weak spot of each drill, in weak-spot order, up to `max` sets. One set
 * per drill keeps the session varied; the rest stay on the list for next time.
 */
export function sessionPlan(p: Progress, max = SESSION_SETS): WeakSpot[] {
  const out: WeakSpot[] = [];
  for (const s of weakSpots(p, Number.POSITIVE_INFINITY)) {
    if (out.length >= max) break;
    if (!out.some((o) => o.drill === s.drill)) out.push(s);
  }
  return out;
}

export interface SetMiss {
  drill: WeakDrill;
  subCase: number;
  count: number;
}

/**
 * The sub-cases missed in one set, most-missed first (ties keep the order of the first miss).
 * `drill` names the set's drill; an item's own `drill` wins over it.
 */
export function setMisses(results: readonly ItemResult[], drill: string): SetMiss[] {
  const out: SetMiss[] = [];
  for (const r of results) {
    if (r.correct) continue;
    const d = (r.drill ?? drill) as WeakDrill;
    if (!(d in SUBCASE_COUNTS) || r.subCase < 0 || r.subCase >= SUBCASE_COUNTS[d]) continue;
    const m = out.find((x) => x.drill === d && x.subCase === r.subCase);
    if (m) m.count++;
    else out.push({ drill: d, subCase: r.subCase, count: 1 });
  }
  // Array.prototype.sort is stable, so equal counts stay in first-miss order.
  return out.sort((a, b) => b.count - a.count);
}

/** The bullseye octant a sub-case stands for: the target's bearing from the bullseye, 45° wide. */
export const OCTANTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
