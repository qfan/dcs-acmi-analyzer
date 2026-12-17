/**
 * Drill 8 items, "Timeline" (D1, D3): quick cards on the BVR timeline against one hot group, built
 * from the player's SOP numbers.
 *
 * - Ladder: "single group, hot, 43 nm": which step of the timeline is due? Commit, tactical range,
 *   meld, employ, crank and support, or defend (when still spiked at the defend range).
 * - Closure: "group 62 nm hot, closure 1,200 kt: seconds until meld?", from the rule that the
 *   closure in knots over 60 is the nm closed each minute.
 *
 * - Crank: you have shot the hot group; which way do you crank? Away from any other group, else
 *   the short way, to the SOP's crank angle off the nose (DRILLS_PLAN C3).
 *
 * The "decide" part of Drill 8 (winning or losing: banzai, skate or abort) is not built yet.
 */
import type { Rng } from "../../game/sim/rng.ts";
import type { SopProfile } from "../settings/sop.ts";
import { angleDiffDeg, wrap360 } from "../world/geo.ts";
import { pick, weightedIndex } from "./common.ts";

/** Timeline steps, farthest first. The index is the adaptive sub-case. */
export const TIMELINE_EVENTS = ["commit", "tactical", "meld", "employ", "crank", "defend"] as const;
export type TimelineEvent = (typeof TIMELINE_EVENTS)[number];

/** Adaptive sub-cases: one per ladder step, then the closure cards, then the crank cards. */
export const TIMELINE_SUBCASES = [...TIMELINE_EVENTS, "closure", "crankDir"] as const;
const CLOSURE_SUBCASE = TIMELINE_SUBCASES.indexOf("closure");
const CRANK_SUBCASE = TIMELINE_SUBCASES.indexOf("crankDir");

export type TimelineCards = "ladder" | "closure" | "crank" | "mixed";

/** Closures offered on closure cards (kt); each is a whole number of nm per minute. */
export const CLOSURES_KT = [600, 900, 1200, 1500, 1800] as const;

/** Shortest range a defend card uses (nm). */
const DEFEND_MIN_NM = 3;

export interface LadderStep {
  event: TimelineEvent;
  /** The step is due from this range in (nm). */
  fromNm: number;
}

/**
 * The timeline as the SOP sets it: commit, the tactical range call, meld, employ from, employ by
 * (after which the missile is off and you crank and support it), defend no later than.
 */
export function timelineLadder(sop: SopProfile): LadderStep[] {
  const steps: LadderStep[] = [
    { event: "commit", fromNm: sop.commitRangeNm },
    { event: "tactical", fromNm: sop.tacRangeNm },
    { event: "meld", fromNm: sop.meldRangeNm },
    { event: "employ", fromNm: sop.employMaxNm },
    { event: "crank", fromNm: sop.employMinNm },
    { event: "defend", fromNm: sop.defendNltNm },
  ];
  // A hand-edited SOP can put steps out of order; the ladder always runs farthest first.
  return steps.sort((a, b) => b.fromNm - a.fromNm);
}

/** Steps due at a range: the nearest step already reached, and any step that starts at the same range. */
export function dueAt(ladder: LadderStep[], rangeNm: number): TimelineEvent[] {
  const reached = ladder.filter((s) => s.fromNm >= rangeNm);
  const last = reached[reached.length - 1];
  if (!last) return [];
  return reached.filter((s) => s.fromNm === last.fromNm).map((s) => s.event);
}

/** Whole-nm ranges at which a step is the one due (empty when a neighbour shares its range). */
export function rangesFor(ladder: LadderStep[], event: TimelineEvent): number[] {
  const i = ladder.findIndex((s) => s.event === event);
  const s = ladder[i];
  if (!s) return [];
  const lower = ladder.slice(i + 1).find((x) => x.fromNm < s.fromNm)?.fromNm ?? 0;
  const lo = Math.max(Math.floor(lower) + 1, event === "defend" ? DEFEND_MIN_NM : 1);
  const out: number[] = [];
  for (let r = lo; r <= Math.floor(s.fromNm); r++) if (dueAt(ladder, r).includes(event)) out.push(r);
  return out;
}

export interface LadderCard {
  kind: "ladder";
  rangeNm: number;
  /** Spiked: someone's radar is on you. Shown on crank and defend cards. */
  spiked: boolean;
  /** Every right answer (more than one only when two steps share a range). */
  answers: TimelineEvent[];
  options: TimelineEvent[];
  subCase: number;
}

export interface ClosureCard {
  kind: "closure";
  rangeNm: number;
  closureKt: number;
  nmPerMin: number;
  target: TimelineEvent;
  targetNm: number;
  answerS: number;
  /** Four choices in seconds, one of them `answerS`. */
  options: number[];
  subCase: number;
}

/** A contact on a crank card, from ownship. */
export interface CrankContact {
  bearingDeg: number;
  rangeNm: number;
}

export interface CrankCard {
  kind: "crank";
  ownHdgDeg: number;
  /** The group you just shot. */
  target: CrankContact;
  /** Other groups, all on one side of the target (none on a short-way card). */
  others: CrankContact[];
  /** Why the answer is right: away from the other groups, or the short way. */
  reason: "away" | "short";
  /** The heading to crank to (whole degrees, 0 to 359). */
  answerHdgDeg: number;
  /** Four headings, one of them `answerHdgDeg`. */
  options: number[];
  subCase: number;
}

export type TimelineCard = LadderCard | ClosureCard | CrankCard;

export const timelineCorrect = (card: TimelineCard, choice: TimelineEvent | number): boolean => {
  if (card.kind === "ladder") return card.answers.includes(choice as TimelineEvent);
  if (card.kind === "closure") return choice === card.answerS;
  return choice === card.answerHdgDeg;
};

/** Which way ownship turns to reach a heading on a crank card (the short way round). */
export const crankTurn = (card: CrankCard, hdgDeg: number): "left" | "right" =>
  angleDiffDeg(hdgDeg, card.ownHdgDeg) < 0 ? "left" : "right";

/** Which side of the nose the target is on, for the explanation. */
export const targetSide = (card: CrankCard): "left" | "right" =>
  angleDiffDeg(card.target.bearingDeg, card.ownHdgDeg) < 0 ? "left" : "right";

function shuffle<T>(rng: Rng, xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [xs[i], xs[j]] = [xs[j] as T, xs[i] as T];
  }
  return xs;
}

function ladderCard(rng: Rng, ladder: LadderStep[], event: TimelineEvent): LadderCard {
  const rangeNm = pick(rng, rangesFor(ladder, event));
  const answers = dueAt(ladder, rangeNm);
  // Spiked shows only where it can't change the answer: on a defend card it is the reason to
  // defend, and on a crank card it teaches that being spiked outside the defend range isn't one.
  const spiked = event === "defend" || (event === "crank" && rng() < 0.5);
  return {
    kind: "ladder",
    rangeNm,
    spiked,
    answers,
    options: ladder.map((s) => s.event),
    subCase: TIMELINE_EVENTS.indexOf(event),
  };
}

function closureCard(rng: Rng, ladder: LadderStep[]): ClosureCard {
  const targets = ladder.filter((s) => s.fromNm >= 10 && s.event !== "crank" && s.event !== "defend");
  const t = pick(rng, targets.length ? targets : ladder);
  const closureKt = pick(rng, CLOSURES_KT);
  const nmPerMin = closureKt / 60;
  // Distances that come out in whole seconds.
  const dists: number[] = [];
  for (let d = 5; d <= 30; d++) if ((d * 60) % nmPerMin === 0) dists.push(d);
  const distNm = pick(rng, dists);
  const answerS = (distNm * 60) / nmPerMin;
  const rangeNm = Math.round(t.fromNm) + distNm;
  // Wrong answers from the usual slips: timing to the merge instead of the step, the 20 nm a
  // minute rule at the wrong closure, a factor of two either way.
  const slips = [
    Math.round((rangeNm * 60) / nmPerMin),
    distNm * 3,
    answerS * 2,
    Math.round(answerS / 2),
    Math.round(answerS * 1.5),
    Math.round((answerS * 2) / 3),
  ].filter((s, i, a) => s > 0 && s !== answerS && a.indexOf(s) === i);
  const options = shuffle(rng, [answerS, ...shuffle(rng, slips).slice(0, 3)]);
  return {
    kind: "closure",
    rangeNm,
    closureKt,
    nmPerMin,
    target: t.event,
    targetNm: Math.round(t.fromNm),
    answerS,
    options,
    subCase: CLOSURE_SUBCASE,
  };
}

const randInt = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

/**
 * A crank card: you have just shot the hot group, inside the employ range. Crank away from any
 * other group, so the turn doesn't point you at someone you haven't shot; with no other group, crank
 * the short way. Either way the target ends up at the SOP's crank angle off the nose.
 */
function crankCard(rng: Rng, sop: SopProfile): CrankCard {
  const ata = sop.crankAtaDeg;
  const ownHdgDeg = randInt(rng, 0, 359);
  // Target 8 to 30 degrees off the nose, either side.
  const off = randInt(rng, 8, 30) * (rng() < 0.5 ? -1 : 1);
  const tgtB = wrap360(ownHdgDeg + off);
  const hi = Math.max(Math.floor(sop.employMinNm), Math.ceil(sop.defendNltNm) + 2);
  const lo = Math.min(hi, Math.ceil(sop.defendNltNm) + 1);
  const target = { bearingDeg: tgtB, rangeNm: randInt(rng, lo, hi) };
  const reason: CrankCard["reason"] = rng() < 0.5 ? "short" : "away";
  const others: CrankContact[] = [];
  let crankRight: boolean;
  if (reason === "short") {
    // Target off right: turning left is the short way to put it at the crank angle.
    crankRight = off < 0;
  } else {
    // Other groups on one side of the target line; crank away from them.
    const otherSide = rng() < 0.5 ? -1 : 1;
    const n = rng() < 0.6 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const sep = randInt(rng, 15 + i * 20, 30 + i * 20);
      others.push({
        bearingDeg: wrap360(tgtB + otherSide * sep),
        rangeNm: Math.max(5, target.rangeNm + randInt(rng, -6, 12)),
      });
    }
    crankRight = otherSide < 0;
  }
  const side = crankRight ? 1 : -1;
  const answerHdgDeg = wrap360(Math.round(tgtB + side * ata));
  // Wrong answers: the mirror crank, a beam turn on the right side, and too shallow a crank.
  const slips = [
    wrap360(Math.round(tgtB - side * ata)),
    wrap360(Math.round(tgtB + side * 90)),
    wrap360(Math.round(tgtB + side * Math.round(ata / 2))),
    wrap360(Math.round(tgtB - side * 90)),
    wrap360(Math.round(tgtB + side * Math.min(170, ata + 40))),
  ].filter((h, i, a) => h !== answerHdgDeg && a.indexOf(h) === i);
  const options = shuffle(rng, [answerHdgDeg, ...slips.slice(0, 3)]);
  return { kind: "crank", ownHdgDeg, target, others, reason, answerHdgDeg, options, subCase: CRANK_SUBCASE };
}

/** One card, its sub-case drawn by the adaptive weights (one per entry of TIMELINE_SUBCASES). */
export function makeTimelineCard(
  rng: Rng,
  sop: SopProfile,
  cards: TimelineCards,
  weights: readonly number[] = TIMELINE_SUBCASES.map(() => 1),
): TimelineCard {
  const ladder = timelineLadder(sop);
  const usable = TIMELINE_SUBCASES.map((sc, i) => {
    if (sc === "closure") return cards === "closure" || cards === "mixed";
    if (sc === "crankDir") return cards === "crank" || cards === "mixed";
    return (
      (cards === "ladder" || cards === "mixed") &&
      rangesFor(ladder, TIMELINE_EVENTS[i] as TimelineEvent).length > 0
    );
  });
  // A mixed set leans toward the ladder: closure and crank are one card in five each at even weights.
  const w = TIMELINE_SUBCASES.map((sc, i) =>
    usable[i]
      ? (weights[i] ?? 1) * (sc !== "closure" && sc !== "crankDir" ? 1 : cards === "mixed" ? 2 : 1)
      : 0,
  );
  const i = weightedIndex(rng, w);
  if (!usable[i]) return cards === "crank" ? crankCard(rng, sop) : closureCard(rng, ladder);
  if (i === CRANK_SUBCASE) return crankCard(rng, sop);
  if (i === CLOSURE_SUBCASE) return closureCard(rng, ladder);
  return ladderCard(rng, ladder, TIMELINE_EVENTS[i] as TimelineEvent);
}
