/** Shared pieces of the drill item generators. */
import { DEG, NM } from "../../game/sim/atmosphere.ts";
import { type Rng, randNormal } from "../../game/sim/rng.ts";
import { braaCall, bullseyeCall } from "../calls/format.ts";
import type { CallScript } from "../calls/script.ts";
import type { CockpitDifficulty } from "../settings/difficulty.ts";
import { type Names, otherFlights } from "../settings/names.ts";
import { type SopProfile, threatRangeNm } from "../settings/sop.ts";
import { bullseyeOf, groupFacts, hostileGroupIds, nameGroup, viewOfGroup } from "../world/controller.ts";
import { aspectCall, cardinal8, polarOf, roundRange, targetAspectDeg, wrap360 } from "../world/geo.ts";
import {
  addContact,
  type DrillWorld,
  type Leg,
  type Snapshot,
  stepWorld,
  takeSnapshot,
} from "../world/world.ts";

export const between = (rng: Rng, a: number, b: number): number => a + (b - a) * rng();
export const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length) % xs.length] as T;

/** Picks an index with probability proportional to its weight. */
export function weightedIndex(rng: Rng, weights: readonly number[]): number {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (!(total > 0)) return Math.floor(rng() * weights.length);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= Math.max(0, weights[i] ?? 0);
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

export interface GroupSpec {
  gid: string;
  x: number;
  y: number;
  altFt: number;
  hdgDeg: number;
  mach: number;
  strength: number;
  script?: Leg[];
}

/** Adds a group: contacts 1–2 nm apart, line abreast across the heading, within 1,000 ft. */
export function addGroup(w: DrillWorld, rng: Rng, g: GroupSpec): void {
  const across = (g.hdgDeg + 90) * DEG;
  const spacing = between(rng, 1, 2) * NM;
  for (let i = 0; i < g.strength; i++) {
    const off = (i - (g.strength - 1) / 2) * spacing;
    addContact(w, {
      id: `${g.gid}-${i + 1}`,
      groupId: g.gid,
      role: "hostile",
      x: g.x + Math.sin(across) * off,
      y: g.y + Math.cos(across) * off,
      altFt: g.altFt + (i === 0 ? 0 : Math.round(randNormal(rng, 1) * 500)),
      hdgDeg: g.hdgDeg,
      mach: g.mach,
      script: g.script,
    });
  }
}

export const strengthRoll = (rng: Rng): number => {
  const r = rng();
  return r < 0.5 ? 1 : r < 0.85 ? 2 : 3;
};

/** A random turn some time into the item, for the moving time modes. */
export function maybeTurn(rng: Rng, hdgDeg: number, chance: number): Leg[] {
  if (rng() >= chance) return [];
  const turn = between(rng, 30, 90) * (rng() < 0.5 ? -1 : 1);
  return [{ atS: between(rng, 6, 20), hdgDeg: wrap360(hdgDeg + turn) }];
}

export const isMoving = (d: CockpitDifficulty): boolean => d.timeMode !== "frozen";

/**
 * The controller's snapshot is taken now; in moving modes the world then runs on for the
 * controller's delay before the call starts.
 */
export function snapshotThenDelay(w: DrillWorld, d: CockpitDifficulty): Snapshot {
  const snap = takeSnapshot(w);
  if (isMoving(d) && d.controllerDelayS > 0) stepWorld(w, d.controllerDelayS * d.timeScale);
  return snap;
}

/** A bullseye call about `gid`, addressed to `to`. */
export function bullseyeCallFor(
  w: DrillWorld,
  snap: Snapshot,
  gid: string,
  names: Names,
  sop: SopProfile,
  rng: Rng,
  to: { name: string; spoken?: string; own: boolean },
): CallScript {
  const gids = hostileGroupIds(w);
  const target = viewOfGroup(w, gid, snap);
  const others = gids.filter((g) => g !== gid).map((g) => viewOfGroup(w, g, snap));
  const facts = groupFacts(target, nameGroup(target, others), sop, rng());
  const be = bullseyeOf(w, target.pos);
  return bullseyeCall(names, {
    to: to.name,
    toSpoken: to.spoken,
    forOwnFlight: to.own,
    directive: to.own && rng() < 0.3 ? "TARGET" : undefined,
    group: facts,
    bullsBearingDeg: be.bearingDeg,
    bullsRangeNm: be.rangeNm,
    track: cardinal8(target.hdgDeg),
  });
}

/** A BRAA call about `gid` from the viewpoint of `viewer` (a position), addressed to `to`. */
export function braaCallFor(
  w: DrillWorld,
  snap: Snapshot,
  gid: string,
  viewer: { x: number; y: number; z: number },
  names: Names,
  sop: SopProfile,
  rng: Rng,
  to: { name: string; spoken?: string; own: boolean },
): CallScript {
  const gids = hostileGroupIds(w);
  const target = viewOfGroup(w, gid, snap);
  const others = gids.filter((g) => g !== gid).map((g) => viewOfGroup(w, g, snap));
  const facts = groupFacts(target, nameGroup(target, others), sop, rng());
  const pol = polarOf(viewer, target.pos);
  const ta = targetAspectDeg(target.pos, target.hdgDeg, { ...viewer });
  return braaCall(names, {
    to: to.name,
    toSpoken: to.spoken,
    forOwnFlight: to.own,
    threat: pol.rangeNm <= threatRangeNm(sop, names.controlType),
    group: facts,
    bearingDeg: Math.round(pol.bearingDeg) % 360,
    rangeNm: roundRange(pol.rangeNm),
    aspect: aspectCall(ta, sop),
  });
}

/**
 * In traffic mode, a call to another flight about another group, placed before or after the
 * player's own call. Returns the calls in play order.
 */
export function withTraffic(
  own: CallScript,
  w: DrillWorld,
  snap: Snapshot,
  targetGid: string,
  names: Names,
  sop: SopProfile,
  rng: Rng,
  d: CockpitDifficulty,
): CallScript[] {
  const flights = otherFlights(names);
  if (d.timeMode !== "traffic" || flights.length === 0) return [own];
  const gids = hostileGroupIds(w);
  const about = gids.find((g) => g !== targetGid) ?? targetGid;
  const other = bullseyeCallFor(w, snap, about, names, sop, rng, { name: pick(rng, flights), own: false });
  return rng() < 0.5 ? [other, own] : [own, other];
}
