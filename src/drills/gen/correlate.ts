/**
 * Drill 6 items, correlate part (B2): the controller makes a BRAA call while the radar shows a few
 * contacts. Either one group sits inside the correlation tolerance of the call (SOP: bearing and
 * range, default 5° and 5 nm) and the player designates it, or nothing does and the answer is
 * CLEAN. Near misses (a group just outside the tolerance in bearing or in range) are what make it
 * a skill rather than "click the nearest one".
 *
 * The call is built from the called bearing and range, not from the group's true position: the
 * controller's picture is a little off, as it is in the game.
 */
import { FT, NM } from "../../game/sim/atmosphere.ts";
import { makeRng, type Rng } from "../../game/sim/rng.ts";
import { braaCall } from "../calls/format.ts";
import type { CallScript } from "../calls/script.ts";
import type { CorrelateDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { type SopProfile, threatRangeNm } from "../settings/sop.ts";
import { groupFacts, groupMembers, nameGroup, viewOfGroup } from "../world/controller.ts";
import { angleDiffDeg, aspectCall, fromPolar, polarOf, targetAspectDeg, wrap360 } from "../world/geo.ts";
import {
  altitudeCoverageFt,
  inVolume,
  lineOfSight,
  type RadarOptions,
  type RadarState,
  scanLimits,
  setScan,
} from "../world/radar.ts";
import { type DrillWorld, makeDrillWorld, takeSnapshot } from "../world/world.ts";
import { addGroup, between, weightedIndex } from "./common.ts";

/**
 * Sub-cases, for adaptive weighting:
 * - match: the called group is on the scope, other groups are well away.
 * - nearMiss: the called group is on the scope, and another group sits just outside the tolerance.
 * - clean: nothing correlates; usually a group sits just outside the tolerance.
 */
export const CORRELATE_CASES = ["match", "nearMiss", "clean"] as const;
export type CorrelateCase = (typeof CORRELATE_CASES)[number];

/** Answer: a contact id (designate) or "clean". */
export type CorrelateAnswer = string | "clean";

export interface CorrelateItem {
  seed: number;
  world: DrillWorld;
  call: CallScript;
  /** Bearing (magnetic, deg) and range (nm) the controller called. */
  calledBearingDeg: number;
  calledRangeNm: number;
  /** Altitude of the called group (ft), as the call gives it in thousands. */
  calledAltFt: number;
  /** The group that correlates, or null when the right answer is CLEAN. */
  targetGid: string | null;
  /** The group just outside the tolerance, if any. */
  decoyGid: string | null;
  kind: CorrelateCase;
  subCase: number;
}

export interface Offset {
  /** Bearing and range of the point from ownship. */
  bearingDeg: number;
  rangeNm: number;
  /** Signed differences from the call (point minus call). */
  dBearingDeg: number;
  dRangeNm: number;
  inside: boolean;
}

/** How far a point is from the called bearing and range, and whether it is inside the tolerance. */
export function offsetFromCall(
  own: { x: number; y: number },
  p: { x: number; y: number },
  calledBearingDeg: number,
  calledRangeNm: number,
  sop: Pick<SopProfile, "correlationDeg" | "correlationNm">,
): Offset {
  const pol = polarOf(own, p);
  const dB = angleDiffDeg(pol.bearingDeg, calledBearingDeg);
  const dR = pol.rangeNm - calledRangeNm;
  return {
    bearingDeg: pol.bearingDeg,
    rangeNm: pol.rangeNm,
    dBearingDeg: dB,
    dRangeNm: dR,
    inside: Math.abs(dB) <= sop.correlationDeg && Math.abs(dR) <= sop.correlationNm,
  };
}

/** Offset of a contact (by id) from the item's call. */
export function contactOffset(item: CorrelateItem, id: string, sop: SopProfile): Offset | null {
  const c = item.world.contacts.find((k) => k.id === id);
  if (!c) return null;
  return offsetFromCall(item.world.own.jet.pos, c.jet.pos, item.calledBearingDeg, item.calledRangeNm, sop);
}

export function correlateCorrect(item: CorrelateItem, answer: CorrelateAnswer): boolean {
  if (answer === "clean") return item.targetGid === null;
  const c = item.world.contacts.find((k) => k.id === answer);
  return !!c && item.targetGid !== null && c.groupId === item.targetGid;
}

/** The contact nearest the call (in tolerance units), for the feedback on a CLEAN item. */
export function nearestToCall(item: CorrelateItem, sop: SopProfile): { id: string; off: Offset } | null {
  let best: { id: string; off: Offset; d: number } | null = null;
  for (const c of item.world.contacts) {
    const off = contactOffset(item, c.id, sop);
    if (!off) continue;
    const d = Math.max(
      Math.abs(off.dBearingDeg) / sop.correlationDeg,
      Math.abs(off.dRangeNm) / sop.correlationNm,
    );
    if (!best || d < best.d) best = { id: c.id, off, d };
  }
  return best ? { id: best.id, off: best.off } : null;
}

const MIN_SEPARATION_NM = 6;
/** Every member of the called group sits within this share of the tolerance. */
const INSIDE_SHARE = 0.8;
/** A near miss is outside the tolerance by at least this much (deg or nm), every member. */
const MISS_MARGIN = 1.5;

/** Every member of a group, offset from the call. */
function memberOffsets(w: DrillWorld, gid: string, b: number, r: number, sop: SopProfile): Offset[] {
  const own = w.own.jet.pos;
  return groupMembers(w, gid).map((id) => {
    const c = w.contacts.find((k) => k.id === id);
    return offsetFromCall(own, c ? c.jet.pos : own, b, r, sop);
  });
}

const insideClearly = (o: Offset, sop: SopProfile) =>
  Math.abs(o.dBearingDeg) <= sop.correlationDeg * INSIDE_SHARE &&
  Math.abs(o.dRangeNm) <= sop.correlationNm * INSIDE_SHARE;

const outsideBy = (o: Offset, sop: SopProfile, margin: number) =>
  Math.abs(o.dBearingDeg) >= sop.correlationDeg + margin ||
  Math.abs(o.dRangeNm) >= sop.correlationNm + margin;

function removeGroup(w: DrillWorld, gid: string) {
  w.contacts = w.contacts.filter((c) => c.groupId !== gid);
}

function tryMake(
  rng: Rng,
  seed: number,
  kind: CorrelateCase,
  subCase: number,
  names: Names,
  sop: SopProfile,
) {
  const own = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 10, 50));
  const ownHdg = between(rng, 0, 360);
  const ownAltFt = Math.round(between(rng, 18, 30)) * 1000;
  const w = makeDrillWorld({ x: own.x, y: own.y, altFt: ownAltFt, hdgDeg: ownHdg, mach: 0.85 });

  // The called position: in front of ownship, inside the radar's gimbals with room to spare.
  const calledBearingDeg = Math.round(wrap360(ownHdg + between(rng, -40, 40))) % 360;
  const calledRangeNm = Math.round(between(rng, 20, 50));
  const strength = () => (rng() < 0.6 ? 1 : 2);
  const groupAt = (gid: string, bearingDeg: number, rangeNm: number, altFt: number) => {
    const p = fromPolar(own, bearingDeg, rangeNm);
    const toOwn = polarOf(p, own).bearingDeg;
    addGroup(w, rng, {
      gid,
      x: p.x,
      y: p.y,
      altFt,
      hdgDeg: wrap360(toOwn + between(rng, -40, 40)),
      mach: between(rng, 0.8, 0.95),
      strength: strength(),
    });
  };
  const callAlt = Math.round(between(rng, 10, 36)) * 1000;

  // g1: the called group, close to the call (the controller's picture is a little off).
  const eb = between(rng, -0.45, 0.45) * sop.correlationDeg;
  const er = between(rng, -0.45, 0.45) * sop.correlationNm;
  groupAt("g1", wrap360(calledBearingDeg + eb), calledRangeNm + er, callAlt);

  // g2: a near miss, just outside the tolerance in bearing or in range.
  const wantDecoy = kind === "nearMiss" || (kind === "clean" && rng() < 0.8);
  if (wantDecoy) {
    const side = rng() < 0.5 ? -1 : 1;
    if (rng() < 0.5) {
      const db = side * (sop.correlationDeg + between(rng, 2.5, 6));
      const dr = between(rng, -0.4, 0.4) * sop.correlationNm;
      groupAt("g2", wrap360(calledBearingDeg + db), calledRangeNm + dr, callAlt + between(rng, -4, 4) * 1000);
    } else {
      const dr = side * (sop.correlationNm + between(rng, 2.5, 6));
      const db = between(rng, -0.4, 0.4) * sop.correlationDeg;
      groupAt("g2", wrap360(calledBearingDeg + db), calledRangeNm + dr, callAlt + between(rng, -4, 4) * 1000);
    }
  }

  // One or two groups well away from the call.
  const far = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < far; i++) {
    groupAt(
      `g${i + 3}`,
      wrap360(ownHdg + between(rng, -55, 55)),
      between(rng, 15, 60),
      Math.round(between(rng, 8, 38)) * 1000,
    );
  }

  // The call is about g1 as the controller sees it, with the called bearing and range.
  const snap = takeSnapshot(w);
  const target = viewOfGroup(w, "g1", snap);
  const others = ["g2", "g3", "g4"]
    .filter((g) => groupMembers(w, g).length > 0)
    .map((g) => viewOfGroup(w, g, snap));
  const facts = groupFacts(target, nameGroup(target, others), sop, rng());
  const ownPos = { ...w.own.jet.pos, z: ownAltFt * FT };
  const call = braaCall(names, {
    to: names.flight,
    toSpoken: names.flightSpoken,
    forOwnFlight: true,
    threat: calledRangeNm <= threatRangeNm(sop, names.controlType),
    group: facts,
    bearingDeg: calledBearingDeg,
    rangeNm: calledRangeNm,
    aspect: aspectCall(targetAspectDeg(target.pos, target.hdgDeg, ownPos), sop),
  });

  // On a CLEAN item the called group isn't there: the radar sees only the others.
  if (kind === "clean") removeGroup(w, "g1");

  // Checks: the answer must be clear-cut.
  const ok = (() => {
    const gids = [...new Set(w.contacts.map((c) => c.groupId))];
    for (const gid of gids) {
      const offs = memberOffsets(w, gid, calledBearingDeg, calledRangeNm, sop);
      if (gid === "g1") {
        if (!offs.every((o) => insideClearly(o, sop))) return false;
      } else if (gid === "g2") {
        if (!offs.every((o) => outsideBy(o, sop, MISS_MARGIN))) return false;
      } else if (!offs.every((o) => outsideBy(o, sop, 5))) return false;
    }
    // Groups far enough apart to read as separate groups.
    const views = gids.map((g) => viewOfGroup(w, g, takeSnapshot(w)).pos);
    for (let i = 0; i < views.length; i++)
      for (let j = i + 1; j < views.length; j++) {
        const a = views[i];
        const b = views[j];
        if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < MIN_SEPARATION_NM * NM) return false;
      }
    // Everything on the radar's 80 nm scale and inside its gimbals.
    for (const c of w.contacts) {
      const pol = polarOf(w.own.jet.pos, c.jet.pos);
      if (pol.rangeNm > 75 || Math.abs(angleDiffDeg(ownHdg, pol.bearingDeg)) > 65) return false;
    }
    return true;
  })();
  if (!ok) return null;

  const item: CorrelateItem = {
    seed,
    world: w,
    call,
    calledBearingDeg,
    calledRangeNm,
    calledAltFt: callAlt,
    targetGid: kind === "clean" ? null : "g1",
    decoyGid: wantDecoy ? "g2" : null,
    kind,
    subCase,
  };
  return item;
}

export function makeCorrelateItem(
  seed: number,
  _d: CorrelateDifficulty,
  names: Names,
  sop: SopProfile,
  weights: readonly number[] = [1, 1, 1],
): CorrelateItem {
  const rng = makeRng(seed);
  const subCase = weightedIndex(rng, weights);
  const kind = CORRELATE_CASES[subCase] as CorrelateCase;
  for (let k = 0; k < 200; k++) {
    const item = tryMake(rng, seed, kind, subCase, names, sop);
    if (item) return item;
  }
  throw new Error(`correlate: no layout for seed ${seed}`);
}

// ----- Meld: set the scan so the called group is in coverage -----

/** The radar during the meld step: real elevation coverage and azimuth limits. */
export const MELD_OPTS: RadarOptions = { elevationCoverage: true, azimuthLimits: true, instantScan: true };

/** How far short of the called range the cursor may sit (nm): the brief says 1–2 nm in front. */
export const MELD_CURSOR_SHORT_NM: readonly [number, number] = [0, 3];

export interface MeldGrade {
  /** Members of the called group inside the scan volume, out of `members`. */
  inside: number;
  members: number;
  /** Cursor range within MELD_CURSOR_SHORT_NM in front of the called range. */
  cursorOk: boolean;
  /** Scan's top and bottom altitude (ft) at the called range. */
  topFt: number;
  bottomFt: number;
  /** Scan azimuth limits (deg off the nose) and the called group's azimuth. */
  azLimitsDeg: [number, number];
  groupAzDeg: number;
  /** 70 for the whole group in coverage, plus 30 for the cursor. */
  score: number;
}

/** Ownship altitude (ft). */
const ownAltFt = (w: DrillWorld) => w.own.jet.pos.z / FT;

export function gradeMeld(item: CorrelateItem, radar: RadarState, cursorRangeNm: number): MeldGrade {
  const w = item.world;
  const ids = item.targetGid ? groupMembers(w, item.targetGid) : [];
  const members = w.contacts.filter((c) => ids.includes(c.id));
  const inside = members.filter((c) => inVolume(radar, w, c.jet.pos, MELD_OPTS)).length;
  const short = item.calledRangeNm - cursorRangeNm;
  const cursorOk = short >= MELD_CURSOR_SHORT_NM[0] && short <= MELD_CURSOR_SHORT_NM[1];
  const [topFt, bottomFt] = altitudeCoverageFt(radar, ownAltFt(w), item.calledRangeNm);
  const lead = members[0];
  const groupAzDeg = lead ? lineOfSight(w, lead.jet.pos).azDeg : 0;
  const all = members.length > 0 && inside === members.length;
  return {
    inside,
    members: members.length,
    cursorOk,
    topFt,
    bottomFt,
    azLimitsDeg: scanLimits(radar),
    groupAzDeg,
    score: (all ? 70 : 0) + (cursorOk ? 30 : 0),
  };
}

/**
 * Starts the meld step with the scan set wrong for the called group: too high or too low, or
 * looking to one side, or both, so the player has to move it. The group stays inside the gimbals.
 */
export function misSetScan(
  rng: Rng,
  item: CorrelateItem,
  radar: RadarState,
): "elevation" | "azimuth" | "both" {
  const w = item.world;
  const ids = item.targetGid ? groupMembers(w, item.targetGid) : [];
  const lead = w.contacts.find((c) => ids.includes(c.id));
  setScan(radar, { azWidthDeg: 60, bars: 4, azCenterDeg: 0, elevDeg: 0 });
  radar.tracks.clear();
  radar.lsId = null;
  if (!lead) return "elevation";
  const los = lineOfSight(w, lead.jet.pos);
  const how = (["elevation", "azimuth", "both"] as const)[Math.floor(rng() * 3)] ?? "elevation";
  const elevOff = () => {
    // Beyond the half-coverage (about 3.5° for 4 bars), by 2–6° either way, in half degrees.
    const off = 3.5 + between(rng, 2, 6);
    const dir = rng() < 0.5 ? -1 : 1;
    return Math.round((los.elDeg + dir * off) * 2) / 2;
  };
  const azOff = () => {
    // Centre the 60° scan so the group sits 8–20° outside its edge, on the side away from the nose.
    const dir = los.azDeg >= 0 ? -1 : 1;
    return Math.round(los.azDeg + dir * (30 + between(rng, 8, 20)));
  };
  setScan(radar, {
    elevDeg: how === "azimuth" ? Math.round(los.elDeg * 2) / 2 : elevOff(),
    azCenterDeg: how === "elevation" ? Math.round(los.azDeg / 5) * 5 : azOff(),
  });
  // Make sure it really is out: nudge the elevation further if a member still sits in coverage.
  for (
    let k = 0;
    k < 10 && w.contacts.some((c) => ids.includes(c.id) && inVolume(radar, w, c.jet.pos, MELD_OPTS));
    k++
  )
    setScan(radar, { elevDeg: radar.elevDeg + (radar.elevDeg >= los.elDeg ? 1 : -1) });
  return how;
}
