/**
 * Drill 4 items, "recognise" part: a picture of 2–3 groups shown as datalink tracks on the SA page;
 * the player names its label (AZIMUTH, RANGE, WALL, LADDER, VIC, CHAMPAGNE). The pictures come from
 * the Picture drill's generator, with ownship kept close to the threat axis so the label reads the
 * same from where the player sits. `classifyLabel` grades from the geometry alone, and the tests
 * check that it agrees with the shape the generator meant to build.
 */
import { NM } from "../../game/sim/atmosphere.ts";
import { makeRng } from "../../game/sim/rng.ts";
import type { LabelsDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import type { SopProfile } from "../settings/sop.ts";
import { polarOf } from "../world/geo.ts";
import { FORMATIONS, type Formation, makePictureItem, type PictureItem } from "./picture.ts";

/** The spoken label for each picture shape. */
export const LABEL_WORDS: Record<Formation, string> = {
  azimuth2: "AZIMUTH",
  range2: "RANGE",
  wall: "WALL",
  ladder: "LADDER",
  vic: "VIC",
  champagne: "CHAMPAGNE",
};

/** Ownship stays within this many nm of the threat axis, so the shape isn't skewed by the view. */
const LABEL_LATERAL_NM = 5;

export interface LabelDims {
  /** Spread along the threat axis, outermost groups (nm). */
  deepNm: number;
  /** Spread across the threat axis, outermost groups (nm). */
  wideNm: number;
}

/** Group positions split into along (toward the fighters) and across the threat axis, in nm. */
function axisFrame(points: { x: number; y: number }[], threatAxisDeg: number) {
  const a = (threatAxisDeg * Math.PI) / 180;
  const ux = Math.sin(a);
  const uy = Math.cos(a);
  return points.map((p) => ({
    along: (p.x * ux + p.y * uy) / NM,
    across: (p.x * uy - p.y * ux) / NM,
  }));
}

export function labelDims(points: { x: number; y: number }[], threatAxisDeg: number): LabelDims {
  const f = axisFrame(points, threatAxisDeg);
  const al = f.map((p) => p.along);
  const ac = f.map((p) => p.across);
  return { deepNm: Math.max(...al) - Math.min(...al), wideNm: Math.max(...ac) - Math.min(...ac) };
}

/**
 * Names a 2- or 3-group picture from the groups' positions and the threat axis (the bearing from
 * the picture toward the fighters). Two groups: AZIMUTH when they are spread more across the axis
 * than along it, else RANGE. Three groups: WALL when they are nearly abreast, LADDER when nearly in
 * trail, otherwise VIC (one group out in front, two behind) or CHAMPAGNE (two in front, one behind).
 * Returns null for any other number of groups.
 */
export function classifyLabel(points: { x: number; y: number }[], threatAxisDeg: number): Formation | null {
  const { deepNm, wideNm } = labelDims(points, threatAxisDeg);
  if (points.length === 2) return wideNm >= deepNm ? "azimuth2" : "range2";
  if (points.length !== 3) return null;
  if (deepNm < 0.35 * wideNm) return "wall";
  if (wideNm < 0.35 * deepNm) return "ladder";
  const al = axisFrame(points, threatAxisDeg)
    .map((p) => p.along)
    .sort((x, y) => y - x);
  const [a0, a1, a2] = al as [number, number, number];
  // The bigger gap along the axis splits the picture: one in front and two behind is a VIC.
  return a0 - a1 > a1 - a2 ? "vic" : "champagne";
}

/** The label as a Type 3 picture starts it, with its dimensions rounded to whole nm. */
export function labelCall(f: Formation, dims: LabelDims): string {
  const deep = Math.round(dims.deepNm);
  const wide = Math.round(dims.wideNm);
  switch (f) {
    case "azimuth2":
      return `2 GROUPS AZIMUTH ${wide}`;
    case "range2":
      return `2 GROUPS RANGE ${deep}`;
    case "wall":
      return `3 GROUPS WALL ${wide} WIDE`;
    case "ladder":
      return `3 GROUPS LADDER ${deep} DEEP`;
    case "vic":
      return `3 GROUPS VIC ${deep} DEEP, ${wide} WIDE`;
    case "champagne":
      return `3 GROUPS CHAMPAGNE ${deep} DEEP, ${wide} WIDE`;
  }
}

export interface LabelItem {
  picture: PictureItem;
  /** The label `classifyLabel` gives from where ownship sits: the answer. */
  label: Formation;
  /** Bearing from the picture's centre to ownship. */
  threatAxisDeg: number;
  dims: LabelDims;
  /** The labels offered: those for this picture's number of groups. */
  options: Formation[];
  subCase: number;
}

export function makeLabelItem(
  seed: number,
  d: LabelsDifficulty,
  names: Names,
  sop: SopProfile,
  formationWeights: readonly number[] = FORMATIONS.map(() => 1),
): LabelItem {
  const picture = makePictureItem(
    seed,
    { groups: d.groups, place: false, question: false, level: d.level, datalink: true, leadIn: "none" },
    names,
    sop,
    formationWeights,
    LABEL_LATERAL_NM,
  );
  const pts = picture.groups.map((g) => g.pos);
  const centre = {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
  const threatAxisDeg = polarOf(centre, picture.world.own.jet.pos).bearingDeg;
  const label = classifyLabel(pts, threatAxisDeg) ?? picture.formation;
  const n = pts.length;
  return {
    picture,
    label,
    threatAxisDeg,
    dims: labelDims(pts, threatAxisDeg),
    options: FORMATIONS.filter((f) => (n === 2 ? f.endsWith("2") : !f.endsWith("2"))),
    subCase: FORMATIONS.indexOf(label),
  };
}

/** Labels drill modes: name the shape (recognise), place the groups from the call (build), or both. */
export const LABELS_MODES = ["recognise", "build", "mixed"] as const;
export type LabelsMode = (typeof LABELS_MODES)[number];

/** Whether this item asks the player to build the picture. Mixed sets split about half and half. */
export function isBuildItem(seed: number, mode: LabelsMode): boolean {
  if (mode !== "mixed") return mode === "build";
  // Not seed itself: the first draw for a seed is the same in every generator, so it would follow
  // the picture's shape.
  return makeRng(seed + 2)() < 0.5;
}

/** Which dimensions a label's call gives, and so which are graded in build mode. */
export function labelDimsUsed(f: Formation): { deep: boolean; wide: boolean } {
  switch (f) {
    case "azimuth2":
    case "wall":
      return { deep: false, wide: true };
    case "range2":
    case "ladder":
      return { deep: true, wide: false };
    case "vic":
    case "champagne":
      return { deep: true, wide: true };
  }
}

/** A dimension passes within 3 nm or a quarter of the called value, whichever is larger. */
export const dimOk = (yours: number, called: number) =>
  Math.abs(yours - called) <= Math.max(3, 0.25 * called);

export interface BuildGrade {
  /** The label the placed groups read as, from ownship (null with the wrong number of groups). */
  label: Formation | null;
  dims: LabelDims;
  labelOk: boolean;
  /** Null when the call gives no such dimension. */
  deepOk: boolean | null;
  wideOk: boolean | null;
  score: number;
  correct: boolean;
}

/**
 * Grades a picture the player placed from the label call. The threat axis runs from the placed
 * groups' centre to ownship, as it does when the label is read. The label is 60 points; the
 * dimensions the call gives share the other 40, and only count when the label is right.
 */
export function gradeBuild(item: LabelItem, points: { x: number; y: number }[]): BuildGrade {
  const own = item.picture.world.own.jet.pos;
  const centre = {
    x: points.reduce((s, p) => s + p.x, 0) / Math.max(1, points.length),
    y: points.reduce((s, p) => s + p.y, 0) / Math.max(1, points.length),
  };
  const axis = polarOf(centre, own).bearingDeg;
  const label = points.length === item.picture.groups.length ? classifyLabel(points, axis) : null;
  const dims = labelDims(points.length ? points : [own], axis);
  const used = labelDimsUsed(item.label);
  const labelOk = label === item.label;
  const deepOk = used.deep ? dimOk(dims.deepNm, Math.round(item.dims.deepNm)) : null;
  const wideOk = used.wide ? dimOk(dims.wideNm, Math.round(item.dims.wideNm)) : null;
  const checks = [deepOk, wideOk].filter((x): x is boolean => x !== null);
  const dimScore = labelOk ? (40 * checks.filter(Boolean).length) / checks.length : 0;
  const score = Math.round((labelOk ? 60 : 0) + dimScore);
  return { label, dims, labelOk, deepOk, wideOk, score, correct: labelOk && checks.every(Boolean) };
}
