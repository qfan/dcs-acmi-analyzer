/** Grading for the cockpit drills, kept apart from the UI so it can be tested. */
import type { V3 } from "../game/sim/vec.ts";
import type { BraaItem } from "./gen/braa.ts";
import type { BullseyeItem } from "./gen/bullseye.ts";
import { pointScore, roundingToleranceNm } from "./scoring.ts";
import type { SopProfile } from "./settings/sop.ts";
import { groupMembers } from "./world/controller.ts";
import {
  type Aspect,
  aspectCall,
  type Cardinal,
  cardinal8,
  distNm,
  fromPolar,
  polarOf,
  targetAspectDeg,
} from "./world/geo.ts";
import { groupView } from "./world/groups.ts";
import { takeSnapshot } from "./world/world.ts";

export interface Graded {
  score: number;
  correct: boolean;
  /** Miss distance (nm) for placed points. */
  errNm?: number;
  /** Where the group was when called, and where it is now. */
  truthCall?: V3;
  truthNow?: V3;
  truthTrack?: Cardinal;
  truthAspect?: Aspect;
  /** Contacts that were the right answer. */
  truthIds: string[];
}

export const SAY_AGAIN_PENALTY = 10;

/** Points lost for repeats: the first one is free. */
export const sayAgainPenalty = (repeats: number): number => Math.max(0, repeats - 1) * SAY_AGAIN_PENALTY;

export function gradeBullseyePlot(
  item: BullseyeItem,
  answer: { point: V3; trackId: string | null; track: Cardinal | null },
  opts: { gradeAgainst: "call" | "now"; askTrack: boolean; repeats: number },
): Graded {
  const ids = groupMembers(item.world, item.targetGid);
  const callView = groupView(ids, item.snap);
  const nowView = groupView(ids, takeSnapshot(item.world));
  const truth = opts.gradeAgainst === "now" ? nowView : callView;
  let pos: number;
  let errNm: number | undefined;
  if (answer.trackId && ids.includes(answer.trackId)) pos = 100;
  else {
    errNm = distNm(answer.point, truth.pos);
    pos = pointScore(errNm, roundingToleranceNm(polarOf(item.world.bulls, truth.pos).rangeNm));
  }
  const truthTrack = cardinal8(callView.hdgDeg);
  const trackOk = answer.track === truthTrack;
  const raw = opts.askTrack ? 0.8 * pos + 0.2 * (trackOk ? 100 : 0) : pos;
  const score = Math.max(0, Math.round(raw) - sayAgainPenalty(opts.repeats));
  return {
    score,
    correct: pos >= 70 && (!opts.askTrack || trackOk),
    errNm,
    truthCall: callView.pos,
    truthNow: nowView.pos,
    truthTrack,
    truthIds: ids,
  };
}

/** Reverse mode: the player read out the group's bullseye; graded on the position it names. */
export function gradeBullseyeReverse(item: BullseyeItem, bearingDeg: number, rangeNm: number): Graded {
  const ids = groupMembers(item.world, item.targetGid);
  const now = groupView(ids, takeSnapshot(item.world));
  const said = fromPolar(item.world.bulls, bearingDeg, rangeNm);
  const errNm = distNm(said, now.pos);
  const score = pointScore(errNm, roundingToleranceNm(polarOf(item.world.bulls, now.pos).rangeNm));
  return { score, correct: score >= 70, errNm, truthNow: now.pos, truthIds: ids };
}

export function gradeBraa(
  item: BraaItem,
  answer: { trackId: string | null; aspect: Aspect | null },
  sop: SopProfile,
  repeats: number,
): Graded {
  const ids = groupMembers(item.world, item.targetGid);
  let truthAspect = item.aspect;
  if (!item.ownCall) {
    // Aspect mode: the true aspect from ownship now.
    const g = groupView(ids, takeSnapshot(item.world));
    truthAspect = aspectCall(targetAspectDeg(g.pos, g.hdgDeg, item.world.own.jet.pos), sop);
  }
  const designated = item.ownCall ? !!answer.trackId && ids.includes(answer.trackId) : true;
  const aspectOk = answer.aspect === truthAspect;
  const raw = item.ownCall ? (designated ? 60 : 0) + (aspectOk ? 40 : 0) : aspectOk ? 100 : 0;
  return {
    score: Math.max(0, raw - sayAgainPenalty(repeats)),
    correct: designated && aspectOk,
    truthAspect,
    truthIds: ids,
  };
}
