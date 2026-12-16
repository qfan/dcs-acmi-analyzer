/**
 * Drill 2 items: a BRAA call about a group in front of ownship, which the player must find on the
 * radar (azimuth, range and, with elevation coverage on, altitude), designate, and call the aspect.
 */
import { FT, NM } from "../../game/sim/atmosphere.ts";
import { makeRng } from "../../game/sim/rng.ts";
import type { CallScript } from "../calls/script.ts";
import type { BraaDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import type { SopProfile } from "../settings/sop.ts";
import { ASPECTS, type Aspect, fromPolar, polarOf, wrap360 } from "../world/geo.ts";
import { type DrillWorld, makeDrillWorld, type Snapshot } from "../world/world.ts";
import {
  addGroup,
  between,
  braaCallFor,
  isMoving,
  maybeTurn,
  snapshotThenDelay,
  strengthRoll,
  weightedIndex,
  withTraffic,
} from "./common.ts";

/** Target-aspect ranges well inside each band (deg), so the answer is never a coin toss. */
const TA_RANGES: Record<Aspect, [number, number]> = {
  HOT: [0, 22],
  FLANK: [45, 65],
  BEAM: [85, 105],
  DRAG: [135, 180],
};

export interface BraaItem {
  seed: number;
  world: DrillWorld;
  targetGid: string;
  snap: Snapshot;
  calls: CallScript[];
  ownCall: CallScript | null;
  /** Aspect the controller called (or, in aspect mode, the true band). */
  aspect: Aspect;
  /** Sub-case for adaptive weighting: the aspect band. */
  subCase: number;
}

export function makeBraaItem(
  seed: number,
  d: BraaDifficulty,
  names: Names,
  sop: SopProfile,
  aspectWeights: readonly number[] = [1, 1, 1, 1],
  /** Range (nm) from ownship to the group; mixed calls keep BRAA calls inside threat range. */
  rangeNm: readonly [number, number] = [12, 55],
): BraaItem {
  const rng = makeRng(seed);
  const moving = isMoving(d) && d.mode === "braa";
  const own = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 10, 50));
  const ownHdg = between(rng, 0, 360);
  const ownAltFt = Math.round(between(rng, 15, 32)) * 1000;
  const w = makeDrillWorld({
    x: own.x,
    y: own.y,
    altFt: ownAltFt,
    hdgDeg: ownHdg,
    mach: 0.85,
    script: moving ? maybeTurn(rng, ownHdg, 0.3) : [],
  });

  const subCase = weightedIndex(rng, aspectWeights);
  const wanted = ASPECTS[subCase] as Aspect;
  const [taLo, taHi] = TA_RANGES[wanted];
  const off = between(rng, -55, 55);
  const range = between(rng, rangeNm[0], rangeNm[1]);
  const tPos = fromPolar(own, wrap360(ownHdg + off), range);
  // Altitude: anywhere from 6k to 40k, so the group is often outside a centred 4-bar scan.
  const altFt = Math.round(between(rng, 6, 40)) * 1000;
  const toOwn = polarOf(tPos, own).bearingDeg;
  const tHdg = wrap360(toOwn + between(rng, taLo, taHi) * (rng() < 0.5 ? -1 : 1));
  addGroup(w, rng, {
    gid: "g1",
    x: tPos.x,
    y: tPos.y,
    altFt,
    hdgDeg: tHdg,
    mach: between(rng, 0.8, 0.95),
    strength: Math.min(2, strengthRoll(rng)),
  });

  for (let i = 0; i < d.distractors; i++) {
    for (let k = 0; k < 30; k++) {
      const p = fromPolar(own, wrap360(ownHdg + between(rng, -60, 60)), between(rng, 12, 60));
      const others = w.contacts.map((c) => c.jet.pos);
      if (others.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 10 * NM)) continue;
      addGroup(w, rng, {
        gid: `g${i + 2}`,
        x: p.x,
        y: p.y,
        altFt: Math.round(between(rng, 6, 40)) * 1000,
        hdgDeg: between(rng, 0, 360),
        mach: between(rng, 0.8, 0.95),
        strength: strengthRoll(rng),
      });
      break;
    }
  }

  const snap = snapshotThenDelay(w, { ...d, timeMode: moving ? d.timeMode : "frozen" });
  if (d.mode === "aspect") {
    return { seed, world: w, targetGid: "g1", snap, calls: [], ownCall: null, aspect: wanted, subCase };
  }
  const ownPos = snap.pos.get("own") ?? { x: own.x, y: own.y, z: ownAltFt * FT };
  const ownCall = braaCallFor(w, snap, "g1", ownPos, names, sop, rng, {
    name: names.flight,
    spoken: names.flightSpoken,
    own: true,
  });
  const calls = withTraffic(ownCall, w, snap, "g1", names, sop, rng, d);
  const aspectSeg = ownCall.segments.find(
    (s): s is { kind: "word"; text: string } => s.kind === "word" && (ASPECTS as string[]).includes(s.text),
  );
  return {
    seed,
    world: w,
    targetGid: "g1",
    snap,
    calls,
    ownCall,
    aspect: (aspectSeg?.text as Aspect | undefined) ?? wanted,
    subCase,
  };
}
