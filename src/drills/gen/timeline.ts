/**
 * Drill 8 items, "Timeline" (D1, D3, C3): quick cards on the BVR timeline against one hot group.
 *
 * - Steps: the order of the steps (commit, tactical range, meld, employ, crank and support, defend)
 *   and what each one means. "You have just reached meld: what comes next?", "which step is this?"
 *   No ranges: the SOP numbers are one sample for one set of conditions, so the cards teach the
 *   sequence, not the figures.
 * - Closure: two steps at the player's SOP ranges and a closure rate; how many seconds between them?
 *   From the rule that the closure in knots over 60 is the nm closed each minute. The point is how
 *   little time there is between steps at a high closure.
 * - Crank: you have shot the hot group; which way do you crank? Away from any other group, else
 *   the short way, to the SOP's crank angle off the nose (DRILLS_PLAN C3).
 *
 * The "decide" part of Drill 8 (winning or losing: banzai, skate or abort) is not built yet.
 */
import type { Rng } from "../../game/sim/rng.ts";
import type { SopProfile } from "../settings/sop.ts";
import { angleDiffDeg, wrap360 } from "../world/geo.ts";
import { pick, weightedIndex } from "./common.ts";

/** Timeline steps in the order they happen. The index is the adaptive sub-case of a step card. */
export const TIMELINE_EVENTS = ["commit", "tactical", "meld", "employ", "crank", "defend"] as const;
export type TimelineEvent = (typeof TIMELINE_EVENTS)[number];

/** Adaptive sub-cases: one per step (its order and meaning), then the closure cards, then the crank cards. */
export const TIMELINE_SUBCASES = [...TIMELINE_EVENTS, "closure", "crankDir"] as const;
const CLOSURE_SUBCASE = TIMELINE_SUBCASES.indexOf("closure");
const CRANK_SUBCASE = TIMELINE_SUBCASES.indexOf("crankDir");

export type TimelineCards = "steps" | "closure" | "crank" | "mixed";

/** Closures offered on closure cards (kt); each is a whole number of nm per minute. */
export const CLOSURES_KT = [600, 900, 1200, 1500, 1800] as const;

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

/**
 * What a step card asks: the step after a given one, the step before it, which step a meaning
 * describes, or what a step means.
 */
export type StepAsk = "next" | "before" | "which" | "meaning";

export interface StepCard {
  kind: "step";
  ask: StepAsk;
  /** The step named in the question (for "which", the answer, whose meaning is shown). */
  given: TimelineEvent;
  answer: TimelineEvent;
  /** Four steps, one of them `answer`. On a "meaning" card each is shown as its meaning. */
  options: TimelineEvent[];
  subCase: number;
}

export interface ClosureCard {
  kind: "closure";
  closureKt: number;
  nmPerMin: number;
  /** The earlier step and its SOP range. */
  from: TimelineEvent;
  fromNm: number;
  /** The later step and its SOP range. */
  to: TimelineEvent;
  toNm: number;
  /** Seconds between the two, rounded to the second. */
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

export type TimelineCard = StepCard | ClosureCard | CrankCard;

export const timelineCorrect = (card: TimelineCard, choice: TimelineEvent | number): boolean => {
  if (card.kind === "step") return choice === card.answer;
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

/** Which asks fit a step: nothing comes before commit, nothing after defend. */
const asksFor = (i: number): StepAsk[] => {
  const out: StepAsk[] = ["which", "meaning"];
  if (i > 0) out.push("next");
  if (i < TIMELINE_EVENTS.length - 1) out.push("before");
  return out;
};

/**
 * A step card about one step. An order card names the step's neighbour and asks for this one; its
 * wrong options always include the step on the other side, the usual slip.
 */
function stepCard(rng: Rng, i: number): StepCard {
  const answer = TIMELINE_EVENTS[i] as TimelineEvent;
  const ask = pick(rng, asksFor(i));
  const given =
    ask === "next"
      ? (TIMELINE_EVENTS[i - 1] as TimelineEvent)
      : ask === "before"
        ? (TIMELINE_EVENTS[i + 1] as TimelineEvent)
        : answer;
  const pool = TIMELINE_EVENTS.filter((e) => e !== answer && e !== given);
  const slips: TimelineEvent[] = [];
  // The step on the far side of the given one: "before" picked as "next", or the reverse.
  const far = ask === "next" ? TIMELINE_EVENTS[i - 2] : ask === "before" ? TIMELINE_EVENTS[i + 2] : undefined;
  if (far) slips.push(far);
  for (const e of shuffle(rng, [...pool])) if (slips.length < 3 && !slips.includes(e)) slips.push(e);
  return {
    kind: "step",
    ask,
    given,
    answer,
    options: shuffle(rng, [answer, ...slips]),
    subCase: i,
  };
}

/** Step pairs a closure card can time: each step to the next, and commit to the shot. */
function closurePairs(sop: SopProfile): [LadderStep, LadderStep][] {
  const at = new Map(timelineLadder(sop).map((s) => [s.event, s]));
  const step = (e: TimelineEvent) => at.get(e) as LadderStep;
  const pairs: [LadderStep, LadderStep][] = [];
  for (let i = 0; i + 1 < TIMELINE_EVENTS.length; i++)
    pairs.push([step(TIMELINE_EVENTS[i] as TimelineEvent), step(TIMELINE_EVENTS[i + 1] as TimelineEvent)]);
  pairs.push([step("commit"), step("employ")]);
  // A hand-edited SOP can put two steps at one range or out of order; time only real gaps.
  return pairs.filter(([a, b]) => Math.round(a.fromNm) - Math.round(b.fromNm) >= 2);
}

function closureCard(rng: Rng, sop: SopProfile): ClosureCard {
  const pairs = closurePairs(sop);
  const [a, b] = pairs.length
    ? pick(rng, pairs)
    : ([
        { event: "meld", fromNm: 40 },
        { event: "employ", fromNm: 35 },
      ] as [LadderStep, LadderStep]);
  const fromNm = Math.round(a.fromNm);
  const toNm = Math.round(b.fromNm);
  const distNm = fromNm - toNm;
  // Prefer a closure that gives whole seconds, so the sum works out in the head.
  const whole = CLOSURES_KT.filter((kt) => (distNm * 60 * 60) % kt === 0);
  const closureKt = pick(rng, whole.length ? whole : CLOSURES_KT);
  const nmPerMin = closureKt / 60;
  const answerS = Math.round((distNm * 60) / nmPerMin);
  // Wrong answers from the usual slips: timing to the merge instead of the next step, the 20 nm a
  // minute rule at the wrong closure, a factor of two either way.
  const slips = [
    Math.round((fromNm * 60) / nmPerMin),
    distNm * 3,
    answerS * 2,
    Math.round(answerS / 2),
    Math.round(answerS * 1.5),
    Math.round((answerS * 2) / 3),
  ].filter((s, i, arr) => s > 0 && s !== answerS && arr.indexOf(s) === i);
  const options = shuffle(rng, [answerS, ...shuffle(rng, slips).slice(0, 3)]);
  return {
    kind: "closure",
    closureKt,
    nmPerMin,
    from: a.event,
    fromNm,
    to: b.event,
    toNm,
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
  const usable = TIMELINE_SUBCASES.map((sc) => {
    if (sc === "closure") return cards === "closure" || cards === "mixed";
    if (sc === "crankDir") return cards === "crank" || cards === "mixed";
    return cards === "steps" || cards === "mixed";
  });
  // At even weights a mixed set is half step cards, then closure (3 in 10) and crank (2 in 10).
  const mix = (sc: string): number => {
    if (cards !== "mixed") return 1;
    return sc === "closure" ? 3 : sc === "crankDir" ? 2 : 5 / TIMELINE_EVENTS.length;
  };
  const w = TIMELINE_SUBCASES.map((sc, i) => (usable[i] ? (weights[i] ?? 1) * mix(sc) : 0));
  const i = weightedIndex(rng, w);
  if (i === CRANK_SUBCASE) return crankCard(rng, sop);
  if (i === CLOSURE_SUBCASE) return closureCard(rng, sop);
  return stepCard(rng, i);
}
