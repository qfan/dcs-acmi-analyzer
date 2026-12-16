/** Drill 1 items: a bullseye call about one group, with ownship somewhere around the bullseye. */
import { NM } from "../../game/sim/atmosphere.ts";
import { makeRng } from "../../game/sim/rng.ts";
import type { CallScript } from "../calls/script.ts";
import type { BullseyeDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import type { SopProfile } from "../settings/sop.ts";
import { distNm, fromPolar, polarOf, wrap360 } from "../world/geo.ts";
import { type DrillWorld, makeDrillWorld, type Snapshot } from "../world/world.ts";
import {
  addGroup,
  between,
  bullseyeCallFor,
  isMoving,
  maybeTurn,
  snapshotThenDelay,
  strengthRoll,
  weightedIndex,
  withTraffic,
} from "./common.ts";

export interface BullseyeItem {
  seed: number;
  world: DrillWorld;
  targetGid: string;
  /** What the controller saw. */
  snap: Snapshot;
  /** Calls in play order; the player's own call is `ownCall`. */
  calls: CallScript[];
  ownCall: CallScript;
  /** Octant (0 = N, 1 = NE…) of the target's bearing from the bullseye: the adaptive sub-case. */
  octant: number;
}

export function makeBullseyeItem(
  seed: number,
  d: BullseyeDifficulty,
  names: Names,
  sop: SopProfile,
  octantWeights: readonly number[] = [1, 1, 1, 1, 1, 1, 1, 1],
  /** Range (nm) from ownship to the group; mixed calls keep bullseye calls outside threat range. */
  ownRangeNm: readonly [number, number] = [15, 60],
): BullseyeItem {
  const rng = makeRng(seed);
  const octant = weightedIndex(rng, octantWeights);
  const tBear = wrap360(octant * 45 + between(rng, -22.5, 22.5));
  const tPos = fromPolar({ x: 0, y: 0 }, tBear, between(rng, 12, 70));

  // Ownship: somewhere around the bullseye, `ownRangeNm` from the group.
  const [rLo, rHi] = ownRangeNm;
  let own = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 5, 55));
  for (let i = 0; i < 50; i++) {
    const r = distNm(own, tPos);
    if (r >= rLo && r <= rHi) break;
    own = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 5, 55));
  }
  // Rarely no luck around the bullseye: place ownship off the group instead.
  if (distNm(own, tPos) < rLo || distNm(own, tPos) > rHi)
    own = fromPolar(tPos, between(rng, 0, 360), between(rng, rLo, rHi));
  const toTarget = polarOf(own, tPos).bearingDeg;
  const ownHdg = wrap360(toTarget + between(rng, -70, 70));
  const moving = isMoving(d);
  const w = makeDrillWorld({
    x: own.x,
    y: own.y,
    altFt: Math.round(between(rng, 20, 30)) * 1000,
    hdgDeg: ownHdg,
    mach: 0.85,
    script: moving ? maybeTurn(rng, ownHdg, 0.5) : [],
  });

  const toOwn = polarOf(tPos, own).bearingDeg;
  const tHdg = rng() < 0.55 ? wrap360(toOwn + between(rng, -40, 40)) : between(rng, 0, 360);
  addGroup(w, rng, {
    gid: "g1",
    x: tPos.x,
    y: tPos.y,
    altFt: Math.round(between(rng, 6, 38)) * 1000,
    hdgDeg: tHdg,
    mach: between(rng, 0.8, 0.95),
    strength: strengthRoll(rng),
    script: moving ? maybeTurn(rng, tHdg, 0.3) : [],
  });

  // Other groups: well clear of the called one, still on the display.
  for (let i = 0; i < d.distractors; i++) {
    for (let k = 0; k < 30; k++) {
      const p = fromPolar(tPos, between(rng, 0, 360), between(rng, 12, 35));
      if (distNm(p, own) > 65 || distNm(p, own) < 8) continue;
      const others = w.contacts.map((c) => c.jet.pos);
      if (others.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 10 * NM)) continue;
      const h = between(rng, 0, 360);
      addGroup(w, rng, {
        gid: `g${i + 2}`,
        x: p.x,
        y: p.y,
        altFt: Math.round(between(rng, 6, 38)) * 1000,
        hdgDeg: h,
        mach: between(rng, 0.8, 0.95),
        strength: strengthRoll(rng),
      });
      break;
    }
  }

  const snap = snapshotThenDelay(w, d);
  const ownCall = bullseyeCallFor(w, snap, "g1", names, sop, rng, {
    name: names.flight,
    spoken: names.flightSpoken,
    own: true,
  });
  const calls = withTraffic(ownCall, w, snap, "g1", names, sop, rng, d);
  return { seed, world: w, targetGid: "g1", snap, calls, ownCall, octant };
}
