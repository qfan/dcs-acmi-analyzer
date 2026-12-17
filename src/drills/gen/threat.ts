/**
 * "Threat to me?": a bullseye call heard with no scope to place it on. You know your own bullseye
 * position and heading; work out where the group is from you. Three questions, one per card:
 *
 * - BRAA: the group's bearing and range from you, from four choices. The wrong choices are the
 *   usual slips: the reciprocal (bearing from the group to you), the bearing a quarter turn off,
 *   and the right bearing at the wrong range.
 * - Side: on the nose (within 30°), left, right, or behind (more than 120° off the nose).
 * - Aspect: HOT, FLANK, BEAM or DRAG to you, from the called track, by the SOP's aspect bands.
 *
 * Cards stay clear of the band edges, so each has one answer a careful estimate reaches.
 */
import type { Rng } from "../../game/sim/rng.ts";
import { type SopProfile, threatRangeNm } from "../settings/sop.ts";
import {
  type Aspect,
  angleDiffDeg,
  aspectCall,
  CARDINALS,
  type Cardinal,
  cardinalDeg,
  fromPolar,
  polarOf,
  targetAspectDeg,
  wrap360,
} from "../world/geo.ts";
import { pick, weightedIndex } from "./common.ts";

/** The three questions. The index is the adaptive sub-case. */
export const THREAT_ASKS = ["braa", "side", "aspect"] as const;
export type ThreatAsk = (typeof THREAT_ASKS)[number];
export type ThreatAskSetting = ThreatAsk | "mixed";

export const THREAT_SIDES = ["nose", "left", "right", "tail"] as const;
export type ThreatSide = (typeof THREAT_SIDES)[number];

/** Off-nose limits (deg) for the side question. */
export const NOSE_MAX_DEG = 30;
export const TAIL_MIN_DEG = 120;
/** How far a card keeps from any band edge (deg). */
const SIDE_MARGIN_DEG = 6;
const ASPECT_MARGIN_DEG = 8;
/** Two BRAA choices count as different when the bearings differ by this much, or the ranges by RANGE_GAP. */
const BEARING_GAP_DEG = 30;
const RANGE_GAP_NM = 12;

/**
 * BRAA ranges a card uses. A controller gives a group inside threat range a THREAT BRAA call, not a
 * bullseye call, so the group stays outside it (with the Mixed drill's 3 nm margin).
 */
export function threatCardRange(sop: SopProfile, controlType: 1 | 2 | 3): readonly [number, number] {
  const threat = threatRangeNm(sop, controlType);
  return [threat + 3, threat + 35];
}

export interface BullsPos {
  bearingDeg: number;
  rangeNm: number;
}

export interface Braa {
  bearingDeg: number;
  rangeNm: number;
}

export interface ThreatCard {
  ask: ThreatAsk;
  subCase: number;
  own: BullsPos & { hdgDeg: number };
  group: BullsPos & { altK: number; track: Cardinal };
  /** The group from you, rounded as a call would be. */
  braa: Braa;
  /** Group bearing off your nose, signed (−: left), −180..180. */
  offNoseDeg: number;
  side: ThreatSide;
  /** Target aspect to you from the called track (deg). */
  aspectDeg: number;
  aspect: Aspect;
  /** Choices as keys: "213/45" for BRAA, side or aspect names otherwise. */
  options: string[];
  answer: string;
}

export const braaKey = (b: Braa): string => `${b.bearingDeg}/${b.rangeNm}`;
export function parseBraaKey(k: string): Braa {
  const [b, r] = k.split("/").map(Number);
  return { bearingDeg: b ?? 0, rangeNm: r ?? 0 };
}

export function sideOf(offNoseDeg: number): ThreatSide {
  const a = Math.abs(offNoseDeg);
  if (a <= NOSE_MAX_DEG) return "nose";
  if (a > TAIL_MIN_DEG) return "tail";
  return offNoseDeg < 0 ? "left" : "right";
}

const bearingInt = (d: number): number => {
  const r = Math.round(wrap360(d));
  return r === 0 ? 360 : r;
};

const differs = (a: Braa, b: Braa): boolean =>
  Math.abs(angleDiffDeg(a.bearingDeg, b.bearingDeg)) >= BEARING_GAP_DEG ||
  Math.abs(a.rangeNm - b.rangeNm) >= RANGE_GAP_NM;

/** Three wrong BRAA choices, each a common slip, all clearly apart from the answer and each other. */
export function braaDistractors(rng: Rng, truth: Braa): Braa[] {
  const quarter = rng() < 0.5 ? 90 : -90;
  const longer = truth.rangeNm < 25 || rng() < 0.5;
  const candidates: Braa[] = [
    { bearingDeg: bearingInt(truth.bearingDeg + 180), rangeNm: truth.rangeNm },
    { bearingDeg: bearingInt(truth.bearingDeg + quarter), rangeNm: truth.rangeNm },
    { bearingDeg: truth.bearingDeg, rangeNm: Math.max(5, truth.rangeNm + (longer ? 20 : -18)) },
    { bearingDeg: bearingInt(truth.bearingDeg - quarter), rangeNm: truth.rangeNm },
    { bearingDeg: bearingInt(truth.bearingDeg + 180), rangeNm: truth.rangeNm + 20 },
  ];
  const out: Braa[] = [];
  for (const c of candidates) {
    if (out.length === 3) break;
    if (differs(c, truth) && out.every((o) => differs(c, o))) out.push(c);
  }
  return out;
}

function shuffle<T>(rng: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

const nearEdge = (v: number, edges: readonly number[], margin: number): boolean =>
  edges.some((e) => Math.abs(v - e) < margin);

/**
 * One card. `weights` are the adaptive weights over THREAT_ASKS; the setting limits which asks can
 * come up.
 */
export function makeThreatCard(
  rng: Rng,
  sop: SopProfile,
  setting: ThreatAskSetting,
  weights: readonly number[],
  braaRange: readonly [number, number] = [10, 80],
): ThreatCard {
  const allowed = THREAT_ASKS.map((a) => setting === "mixed" || a === setting);
  const w = weights.map((x, i) => (allowed[i] ? x : 0));
  const i = w.some((x) => x > 0) ? weightedIndex(rng, w) : THREAT_ASKS.indexOf(setting as ThreatAsk);
  const ask = THREAT_ASKS[i] ?? "braa";
  const origin = { x: 0, y: 0 };

  for (let tries = 0; ; tries++) {
    const own = {
      bearingDeg: bearingInt(Math.floor(rng() * 360)),
      rangeNm: 15 + Math.floor(rng() * 46),
      hdgDeg: bearingInt(Math.floor(rng() * 36) * 10),
    };
    const group = {
      bearingDeg: bearingInt(Math.floor(rng() * 360)),
      rangeNm: 10 + Math.floor(rng() * 81),
      altK: 15 + Math.floor(rng() * 21),
      track: pick(rng, CARDINALS),
    };
    const ownXY = fromPolar(origin, own.bearingDeg, own.rangeNm);
    const grpXY = fromPolar(origin, group.bearingDeg, group.rangeNm);
    const p = polarOf(ownXY, grpXY);
    const braa = { bearingDeg: bearingInt(p.bearingDeg), rangeNm: Math.round(p.rangeNm) };
    const offNoseDeg = angleDiffDeg(p.bearingDeg, own.hdgDeg);
    const aspectDeg = targetAspectDeg(grpXY, cardinalDeg(group.track), ownXY);
    if (braa.rangeNm < braaRange[0] || braa.rangeNm > braaRange[1]) continue;
    const okSide = !nearEdge(Math.abs(offNoseDeg), [NOSE_MAX_DEG, TAIL_MIN_DEG], SIDE_MARGIN_DEG);
    const okAspect = !nearEdge(
      aspectDeg,
      [sop.aspectHotMaxDeg, sop.aspectFlankMaxDeg, sop.aspectBeamMaxDeg],
      ASPECT_MARGIN_DEG,
    );
    // Give up on the margins after many tries (a hand-edited SOP can leave almost no room).
    if (tries < 400 && !(okSide && okAspect)) continue;
    const side = sideOf(offNoseDeg);
    const aspect = aspectCall(aspectDeg, sop);
    let options: string[];
    let answer: string;
    if (ask === "braa") {
      answer = braaKey(braa);
      options = shuffle(rng, [braa, ...braaDistractors(rng, braa)]).map(braaKey);
    } else if (ask === "side") {
      answer = side;
      options = [...THREAT_SIDES];
    } else {
      answer = aspect;
      options = ["HOT", "FLANK", "BEAM", "DRAG"];
    }
    return {
      ask,
      subCase: THREAT_ASKS.indexOf(ask),
      own,
      group,
      braa,
      offNoseDeg,
      side,
      aspectDeg,
      aspect,
      options,
      answer,
    };
  }
}
