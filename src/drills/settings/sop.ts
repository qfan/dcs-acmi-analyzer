/**
 * The SOP profile: every procedural number the drills use, editable by the player and saved per
 * browser. Defaults follow the source order agreed in DRILLS_PLAN.md: vTF-77 AIC briefs first, then
 * the "Beyond Visual Range Combat" deck, then the MQT II brief; a source that is silent on an item
 * doesn't count.
 */
import { settingsBlock } from "./store.ts";

export interface SopProfile {
  /** Contacts within this horizontal distance and altitude band are one group. */
  groupRangeNm: number;
  groupAltFt: number;
  /** A group with at least this many contacts is "heavy". */
  heavyContacts: number;
  /** Fill-ins: "high" above this altitude; "fast" and "very fast" from these Mach numbers. */
  highFt: number;
  fastMach: number;
  veryFastMach: number;
  /** Threat-call range by control type. */
  threatRangeType1Nm: number;
  threatRangeType2Nm: number;
  tacRangeNm: number;
  commitRangeNm: number;
  commitMaxTaDeg: number;
  correlationDeg: number;
  correlationNm: number;
  meldRangeNm: number;
  employMaxNm: number;
  employMinNm: number;
  crankAtaDeg: number;
  defendNltNm: number;
  banzaiNextGroupNm: number;
  closureNmPerMin: number;
  /** Aspect bands (target aspect, deg): HOT up to hotMax, FLANK to flankMax, BEAM to beamMax, else DRAG. */
  aspectHotMaxDeg: number;
  aspectFlankMaxDeg: number;
  aspectBeamMaxDeg: number;
}

export const DEFAULT_SOP: SopProfile = {
  groupRangeNm: 3,
  groupAltFt: 5000,
  heavyContacts: 3,
  highFt: 40000,
  fastMach: 1.0,
  veryFastMach: 1.5,
  threatRangeType1Nm: 45,
  threatRangeType2Nm: 35,
  tacRangeNm: 45,
  commitRangeNm: 50,
  commitMaxTaDeg: 60,
  correlationDeg: 5,
  correlationNm: 5,
  meldRangeNm: 40,
  employMaxNm: 35,
  employMinNm: 30,
  crankAtaDeg: 50,
  defendNltNm: 8,
  banzaiNextGroupNm: 30,
  closureNmPerMin: 20,
  aspectHotMaxDeg: 35,
  aspectFlankMaxDeg: 75,
  aspectBeamMaxDeg: 115,
};

export type SopSource = "aic" | "bvrDeck" | "mqt" | "brevity";
export type SopSection = "groups" | "calls" | "timeline" | "aspect";

export interface SopField {
  key: keyof SopProfile;
  section: SopSection;
  unit: "nm" | "ft" | "deg" | "mach" | "count" | "nmPerMin";
  min: number;
  max: number;
  step: number;
  /** Where the default comes from (shown as a hint in the editor). */
  source: SopSource;
}

export const SOP_FIELDS: SopField[] = [
  { key: "groupRangeNm", section: "groups", unit: "nm", min: 0.5, max: 10, step: 0.5, source: "aic" },
  { key: "groupAltFt", section: "groups", unit: "ft", min: 1000, max: 20000, step: 1000, source: "bvrDeck" },
  { key: "heavyContacts", section: "groups", unit: "count", min: 2, max: 6, step: 1, source: "aic" },
  { key: "highFt", section: "groups", unit: "ft", min: 20000, max: 60000, step: 1000, source: "aic" },
  { key: "fastMach", section: "groups", unit: "mach", min: 0.5, max: 2, step: 0.1, source: "aic" },
  { key: "veryFastMach", section: "groups", unit: "mach", min: 1, max: 3, step: 0.1, source: "aic" },
  { key: "threatRangeType1Nm", section: "calls", unit: "nm", min: 10, max: 80, step: 1, source: "aic" },
  { key: "threatRangeType2Nm", section: "calls", unit: "nm", min: 10, max: 80, step: 1, source: "aic" },
  { key: "tacRangeNm", section: "calls", unit: "nm", min: 10, max: 80, step: 1, source: "aic" },
  { key: "correlationDeg", section: "calls", unit: "deg", min: 1, max: 15, step: 1, source: "bvrDeck" },
  { key: "correlationNm", section: "calls", unit: "nm", min: 1, max: 15, step: 1, source: "bvrDeck" },
  { key: "commitRangeNm", section: "timeline", unit: "nm", min: 20, max: 100, step: 1, source: "bvrDeck" },
  { key: "commitMaxTaDeg", section: "timeline", unit: "deg", min: 0, max: 180, step: 5, source: "bvrDeck" },
  { key: "meldRangeNm", section: "timeline", unit: "nm", min: 10, max: 80, step: 1, source: "bvrDeck" },
  { key: "employMaxNm", section: "timeline", unit: "nm", min: 5, max: 60, step: 1, source: "bvrDeck" },
  { key: "employMinNm", section: "timeline", unit: "nm", min: 5, max: 60, step: 1, source: "bvrDeck" },
  { key: "crankAtaDeg", section: "timeline", unit: "deg", min: 20, max: 70, step: 5, source: "bvrDeck" },
  { key: "defendNltNm", section: "timeline", unit: "nm", min: 3, max: 30, step: 1, source: "bvrDeck" },
  { key: "banzaiNextGroupNm", section: "timeline", unit: "nm", min: 5, max: 60, step: 1, source: "bvrDeck" },
  {
    key: "closureNmPerMin",
    section: "timeline",
    unit: "nmPerMin",
    min: 5,
    max: 40,
    step: 1,
    source: "bvrDeck",
  },
  { key: "aspectHotMaxDeg", section: "aspect", unit: "deg", min: 10, max: 60, step: 5, source: "brevity" },
  { key: "aspectFlankMaxDeg", section: "aspect", unit: "deg", min: 40, max: 90, step: 5, source: "brevity" },
  { key: "aspectBeamMaxDeg", section: "aspect", unit: "deg", min: 90, max: 150, step: 5, source: "brevity" },
];

export const SOP_SECTIONS: SopSection[] = ["groups", "calls", "timeline", "aspect"];

export const sopStore = settingsBlock<SopProfile>("bvr-drills.sop.v1", DEFAULT_SOP);

/** Threat-call range for the player's control type (Type 3 uses the Type 2 contract). */
export const threatRangeNm = (sop: SopProfile, controlType: 1 | 2 | 3): number =>
  controlType === 1 ? sop.threatRangeType1Nm : sop.threatRangeType2Nm;

/** Clamps every field to its editor range (for imported or hand-edited profiles). */
export function sanitizeSop(sop: SopProfile): SopProfile {
  const out = { ...sop };
  for (const f of SOP_FIELDS) out[f.key] = Math.max(f.min, Math.min(f.max, out[f.key]));
  return out;
}
