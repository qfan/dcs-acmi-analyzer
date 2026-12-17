/**
 * Focused practice: a set that leans hard on one weak spot. The Practise button on a weak spot
 * starts its drill with a focus; about three items in five are then that sub-case, and the rest
 * keep their usual adaptive mix, so the answer can't be guessed from the case alone. A focused set
 * changes the Leitner boxes like any other but leaves personal bests and score history alone,
 * since it isn't a fair sample of the drill.
 */
import { BREVITY } from "./content/brevity.ts";
import { FORMATIONS } from "./gen/picture.ts";
import { BASIC_CASES, SORT_CASES } from "./gen/sort.ts";
import { THREAT_ASKS } from "./gen/threat.ts";
import { TIMELINE_SUBCASES } from "./gen/timeline.ts";
import type { DrillDifficulty } from "./settings/difficulty.ts";
import type { WeakDrill } from "./weakSpots.ts";

export interface Focus {
  drill: WeakDrill;
  subCase: number;
}

/** The focused sub-case's weight, as a multiple of all the others together (≈ 60% of items). */
export const FOCUS_RATIO = 1.5;

/** The drill's adaptive weights with the focused sub-case lifted to FOCUS_RATIO × the rest. */
export function focusWeights(weights: readonly number[], subCase: number): number[] {
  const out = [...weights];
  if (subCase < 0 || subCase >= out.length) return out;
  const rest = out.reduce((s, w, i) => (i === subCase ? s : s + Math.max(0, w)), 0);
  out[subCase] = rest > 0 ? rest * FOCUS_RATIO : 1;
  return out;
}

/**
 * The settings a focused set runs with: the player's own, changed only where they would keep the
 * focused sub-case from coming up (two-group labels for a vic, basic sort cases for strength 3, a
 * brevity tier below the term's). Returns a copy; the saved settings are not touched.
 */
export function focusDifficulty(d: DrillDifficulty, f: Focus): DrillDifficulty {
  const out = structuredClone(d);
  const i = f.subCase;
  switch (f.drill) {
    case "labels": {
      const form = FORMATIONS[i];
      const ok =
        form === "azimuth2" || form === "range2"
          ? ["2", "mixed"]
          : form === "wall" || form === "ladder"
            ? ["3", "4", "mixed"]
            : form === "box"
              ? ["4", "mixed"]
              : ["3", "mixed"];
      if (!ok.includes(out.labels.groups)) out.labels.groups = "mixed";
      break;
    }
    case "picture": {
      const form = FORMATIONS[i];
      const ok = form === "azimuth2" || form === "range2" ? ["2", "mixed"] : ["3", "mixed"];
      if (!ok.includes(out.picture.groups)) out.picture.groups = "mixed";
      break;
    }
    case "sort": {
      const c = SORT_CASES[i];
      if (c && !BASIC_CASES.includes(c)) out.sort.cases = "all";
      break;
    }
    case "timeline": {
      const sc = TIMELINE_SUBCASES[i];
      const want = sc === "closure" ? "closure" : sc === "crankDir" ? "crank" : "ladder";
      if (out.timeline.cards !== want && out.timeline.cards !== "mixed") out.timeline.cards = "mixed";
      break;
    }
    case "threat": {
      const want = THREAT_ASKS[f.subCase];
      if (want && out.threat.ask !== want && out.threat.ask !== "mixed") out.threat.ask = "mixed";
      break;
    }
    case "brevity": {
      const term = BREVITY[i];
      if (term && term.tier > out.brevity.tier) out.brevity.tier = term.tier;
      break;
    }
    default:
      break;
  }
  return out;
}
