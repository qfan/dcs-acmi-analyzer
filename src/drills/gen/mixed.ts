/**
 * Mixed calls: each item is a bullseye call or a THREAT BRAA call, drawn at random by the player's
 * ratio. The geometry matches how a controller picks the format: groups inside threat range of the
 * flight get a THREAT BRAA call, groups outside it get a bullseye call.
 */
import { makeRng } from "../../game/sim/rng.ts";
import type { MixedDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { type SopProfile, threatRangeNm } from "../settings/sop.ts";
import { type BraaItem, makeBraaItem } from "./braa.ts";
import { type BullseyeItem, makeBullseyeItem } from "./bullseye.ts";

export type MixedItem = { kind: "bullseye"; item: BullseyeItem } | { kind: "braa"; item: BraaItem };

/** Margin (nm) kept from the threat range, so movement during the controller's delay can't cross it. */
const THREAT_MARGIN_NM = 3;

export function mixedRanges(sop: SopProfile, names: Names) {
  const threat = threatRangeNm(sop, names.controlType);
  return {
    braa: [Math.min(12, threat - 8), threat - THREAT_MARGIN_NM] as const,
    bullseye: [threat + THREAT_MARGIN_NM, threat + 25] as const,
  };
}

export function makeMixedItem(
  seed: number,
  d: MixedDifficulty,
  names: Names,
  sop: SopProfile,
  weights: { bullseye?: readonly number[]; braa?: readonly number[] } = {},
): MixedItem {
  // A separate stream from the item's own, so the kind doesn't shift the item's geometry.
  const isBulls = makeRng(seed ^ 0x5bd1e995)() * 100 < d.bullseyePct;
  const ranges = mixedRanges(sop, names);
  if (isBulls)
    return {
      kind: "bullseye",
      item: makeBullseyeItem(
        seed,
        { ...d, mode: "plot", askTrack: false, gradeAgainst: "call" },
        names,
        sop,
        weights.bullseye,
        ranges.bullseye,
      ),
    };
  return {
    kind: "braa",
    item: makeBraaItem(seed, { ...d, mode: "braa" }, names, sop, weights.braa, ranges.braa),
  };
}
