/**
 * Flat-earth geometry for the drills. World axes as in the Trainer: x east, y north, z altitude, in
 * metres. Every bearing and heading here is magnetic: the drill world's "north" is magnetic north,
 * and no magnetic variation is modelled.
 */
import { DEG, FT, NM } from "../../game/sim/atmosphere.ts";
import type { V3 } from "../../game/sim/vec.ts";
import type { SopProfile } from "../settings/sop.ts";

export interface Polar {
  /** Bearing (deg, 0 ≤ b < 360). */
  bearingDeg: number;
  rangeNm: number;
}

/** Wraps degrees to [0, 360). */
export const wrap360 = (d: number): number => ((d % 360) + 360) % 360;

/** Signed difference a − b in degrees, in (−180, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = wrap360(a - b);
  if (d > 180) d -= 360;
  return d;
}

/** Bearing and range from `from` to `to`, horizontal. */
export function polarOf(from: { x: number; y: number }, to: { x: number; y: number }): Polar {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return { bearingDeg: wrap360(Math.atan2(dx, dy) / DEG), rangeNm: Math.hypot(dx, dy) / NM };
}

/** The point at a bearing and range from `origin` (z copied from origin). */
export function fromPolar(origin: { x: number; y: number }, bearingDeg: number, rangeNm: number): V3 {
  const b = bearingDeg * DEG;
  return { x: origin.x + Math.sin(b) * rangeNm * NM, y: origin.y + Math.cos(b) * rangeNm * NM, z: 0 };
}

/** Horizontal distance in nm. */
export const distNm = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y) / NM;

/** A bearing as the controller says it: three digits, 360 for north. */
export function bearingText(deg: number): string {
  const r = Math.round(wrap360(deg));
  return String(r === 0 ? 360 : r).padStart(3, "0");
}

/** Range as called: nearest whole mile. */
export const roundRange = (nm: number): number => Math.max(0, Math.round(nm));

/** Altitude as called: nearest thousand feet (never below 1,000 in a call). */
export const roundAltK = (altM: number): number => Math.max(1, Math.round(altM / FT / 1000));

/**
 * Target aspect (deg, 0..180): the angle between the target's heading and the line from the
 * target to the viewer. 0 = pointing straight at the viewer.
 */
export function targetAspectDeg(target: { x: number; y: number }, targetHdgDeg: number, viewer: V3): number {
  const toViewer = polarOf(target, viewer).bearingDeg;
  return Math.abs(angleDiffDeg(targetHdgDeg, toViewer));
}

export type Aspect = "HOT" | "FLANK" | "BEAM" | "DRAG";
export const ASPECTS: Aspect[] = ["HOT", "FLANK", "BEAM", "DRAG"];

export function aspectCall(taDeg: number, sop: SopProfile): Aspect {
  if (taDeg <= sop.aspectHotMaxDeg) return "HOT";
  if (taDeg <= sop.aspectFlankMaxDeg) return "FLANK";
  if (taDeg <= sop.aspectBeamMaxDeg) return "BEAM";
  return "DRAG";
}

export type Cardinal =
  | "NORTH"
  | "NORTHEAST"
  | "EAST"
  | "SOUTHEAST"
  | "SOUTH"
  | "SOUTHWEST"
  | "WEST"
  | "NORTHWEST";
export const CARDINALS: Cardinal[] = [
  "NORTH",
  "NORTHEAST",
  "EAST",
  "SOUTHEAST",
  "SOUTH",
  "SOUTHWEST",
  "WEST",
  "NORTHWEST",
];

/** Eight-point track direction for a heading. */
export const cardinal8 = (hdgDeg: number): Cardinal =>
  CARDINALS[Math.round(wrap360(hdgDeg) / 45) % 8] as Cardinal;

/** Four-point direction (for group names: NORTH / EAST / SOUTH / WEST group). */
export const cardinal4 = (hdgDeg: number): Cardinal =>
  (["NORTH", "EAST", "SOUTH", "WEST"] as const)[Math.round(wrap360(hdgDeg) / 90) % 4] as Cardinal;

/** Centre heading (deg) of a cardinal direction. */
export const cardinalDeg = (c: Cardinal): number => CARDINALS.indexOf(c) * 45;
