/**
 * More calls on the same picture: same ownship, bullseye and groups, the controller now calls a
 * group not called yet. Lets the player stay with one picture for a short burst of calls.
 */
import { makeRng } from "../../game/sim/rng.ts";
import type { CockpitDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { type SopProfile, threatRangeNm } from "../settings/sop.ts";
import { groupMembers, hostileGroupIds } from "../world/controller.ts";
import { ASPECTS, type Aspect, angleDiffDeg, polarOf, wrap360 } from "../world/geo.ts";
import { groupView } from "../world/groups.ts";
import { hdgDeg, takeSnapshot } from "../world/world.ts";
import type { BraaItem } from "./braa.ts";
import type { BullseyeItem } from "./bullseye.ts";
import { braaCallFor, bullseyeCallFor, pick, snapshotThenDelay, withTraffic } from "./common.ts";
import type { MixedItem } from "./mixed.ts";

/** Calls on one picture: the first group plus this many more, at most. */
export const MAX_CALLS_PER_PICTURE = 4;

/** Groups a follow-up may call by BRAA: in front of the nose and within the radar's reach. */
const BRAA_MAX_OFF_NOSE_DEG = 60;
const BRAA_MAX_RANGE_NM = 60;

/** Extra groups a picture needs so that `callsPerPicture` groups can be called. */
export const extraGroupsFor = (d: CockpitDifficulty): number => d.distractors + d.callsPerPicture - 1;

/**
 * The next call on the same picture, or null when no uncalled group suits.
 * - `drill` "bullseye" / "braa": every call is that kind.
 * - "mixed": the kind is drawn by `bullseyePct`, then a group whose geometry fits it is chosen
 *   (inside threat range for THREAT BRAA, outside it for bullseye); if none fits, the kind follows
 *   the geometry of whatever group is left.
 */
export function nextCallInPicture(
  prev: MixedItem,
  called: readonly string[],
  drill: "bullseye" | "braa" | "mixed",
  seed: number,
  d: CockpitDifficulty,
  names: Names,
  sop: SopProfile,
  bullseyePct = 50,
): MixedItem | null {
  const w = prev.item.world;
  const rng = makeRng(seed);
  const now = takeSnapshot(w);
  const own = w.own.jet.pos;
  const threat = threatRangeNm(sop, names.controlType);
  const geo = hostileGroupIds(w)
    .filter((g) => !called.includes(g))
    .map((gid) => {
      const v = groupView(groupMembers(w, gid), now);
      const pol = polarOf(own, v.pos);
      return {
        gid,
        rangeNm: pol.rangeNm,
        offNose: Math.abs(angleDiffDeg(pol.bearingDeg, hdgDeg(w.own.jet))),
      };
    });
  const braaOk = (g: (typeof geo)[number]) =>
    g.offNose <= BRAA_MAX_OFF_NOSE_DEG && g.rangeNm <= BRAA_MAX_RANGE_NM;

  let kind: "bullseye" | "braa";
  let pool: typeof geo;
  if (drill === "bullseye") {
    kind = "bullseye";
    pool = geo;
  } else if (drill === "braa") {
    kind = "braa";
    pool = geo.filter(braaOk);
  } else {
    const want = rng() * 100 < bullseyePct ? "bullseye" : "braa";
    const fits = (g: (typeof geo)[number]) =>
      want === "braa" ? g.rangeNm < threat && braaOk(g) : g.rangeNm > threat;
    pool = geo.filter(fits);
    kind = want;
    if (pool.length === 0) {
      // Nothing fits the drawn kind: call what's left by its own geometry.
      pool = geo.filter((g) => g.rangeNm > threat || braaOk(g));
      const g = pool.length > 0 ? pick(rng, pool) : null;
      if (!g) return null;
      pool = [g];
      kind = g.rangeNm < threat ? "braa" : "bullseye";
    }
  }
  if (pool.length === 0) return null;
  const gid = pick(rng, pool).gid;
  const snap = snapshotThenDelay(w, d);

  if (kind === "bullseye") {
    const ownCall = bullseyeCallFor(w, snap, gid, names, sop, rng, {
      name: names.flight,
      spoken: names.flightSpoken,
      own: true,
    });
    const g = groupView(groupMembers(w, gid), snap);
    const octant = Math.floor(wrap360(polarOf(w.bulls, g.pos).bearingDeg + 22.5) / 45) % 8;
    const item: BullseyeItem = {
      seed,
      world: w,
      targetGid: gid,
      snap,
      calls: withTraffic(ownCall, w, snap, gid, names, sop, rng, d),
      ownCall,
      octant,
    };
    return { kind, item };
  }
  const ownPos = snap.pos.get("own") ?? own;
  const ownCall = braaCallFor(w, snap, gid, ownPos, names, sop, rng, {
    name: names.flight,
    spoken: names.flightSpoken,
    own: true,
  });
  const aspect = (ownCall.segments.find(
    (s): s is { kind: "word"; text: string } => s.kind === "word" && (ASPECTS as string[]).includes(s.text),
  )?.text ?? "HOT") as Aspect;
  const item: BraaItem = {
    seed,
    world: w,
    targetGid: gid,
    snap,
    calls: withTraffic(ownCall, w, snap, gid, names, sop, rng, d),
    ownCall,
    aspect,
    subCase: Math.max(0, ASPECTS.indexOf(aspect)),
  };
  return { kind, item };
}
