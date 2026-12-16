/**
 * The controller (AIC): reads a snapshot of the world, names groups and builds the calls. The
 * snapshot is what the controller saw; by the time the call ends, the world may have moved on.
 */
import { FT } from "../../game/sim/atmosphere.ts";
import type { GroupFacts } from "../calls/format.ts";
import type { SopProfile } from "../settings/sop.ts";
import { cardinal4, polarOf, roundAltK } from "./geo.ts";
import { type GroupView, groupView } from "./groups.ts";
import type { DrillWorld, Snapshot } from "./world.ts";

/** Hostile group ids in the world, in order of first appearance. */
export function hostileGroupIds(w: DrillWorld): string[] {
  const out: string[] = [];
  for (const c of w.contacts) if (c.role === "hostile" && !out.includes(c.groupId)) out.push(c.groupId);
  return out;
}

export const groupMembers = (w: DrillWorld, gid: string): string[] =>
  w.contacts.filter((c) => c.groupId === gid).map((c) => c.id);

export function viewOfGroup(w: DrillWorld, gid: string, snap: Snapshot): GroupView {
  return groupView(groupMembers(w, gid), snap);
}

/**
 * Group name for a single-group call: SINGLE GROUP when it is alone, else the cardinal direction
 * in which it sits furthest out from the other groups ("NORTH GROUP"), or MIDDLE GROUP.
 */
export function nameGroup(target: GroupView, others: GroupView[]): string {
  if (others.length === 0) return "SINGLE GROUP";
  let best: { name: string; margin: number } | null = null;
  for (const [axis, sign, deg] of [
    ["y", 1, 0],
    ["x", 1, 90],
    ["y", -1, 180],
    ["x", -1, 270],
  ] as const) {
    const t = target.pos[axis] * sign;
    const margin = Math.min(...others.map((o) => t - o.pos[axis] * sign));
    if (margin > 0 && (!best || margin > best.margin)) best = { name: `${cardinal4(deg)} GROUP`, margin };
  }
  return best?.name ?? "MIDDLE GROUP";
}

const TYPES = ["FLANKER", "FULCRUM", "FOXBAT"];

/** Facts the controller reads out for a group. `typeRoll` in [0,1) decides whether a type is known. */
export function groupFacts(g: GroupView, name: string, sop: SopProfile, typeRoll: number): GroupFacts {
  const altFt = g.pos.z / FT;
  return {
    name,
    altK: roundAltK(g.pos.z),
    declaration: "HOSTILE",
    strength: g.strength,
    heavy: g.strength >= sop.heavyContacts,
    type: typeRoll < 0.4 ? TYPES[Math.floor((typeRoll / 0.4) * TYPES.length)] : undefined,
    high: altFt > sop.highFt || undefined,
    fast: g.mach >= sop.veryFastMach ? "VERY FAST" : g.mach >= sop.fastMach ? "FAST" : undefined,
  };
}

/** Bullseye bearing and range of a point, as the controller rounds them. */
export function bullseyeOf(w: DrillWorld, p: { x: number; y: number }) {
  const pol = polarOf(w.bulls, p);
  return { bearingDeg: Math.round(pol.bearingDeg) % 360, rangeNm: Math.round(pol.rangeNm) };
}
