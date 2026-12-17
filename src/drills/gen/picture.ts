/**
 * Drill 3 items: a Type 2 picture of 2–3 groups in bullseye format, leading edge first. Group names
 * follow the AIC Type 2 brief: range names (LEAD / MIDDLE / TRAIL) along the threat axis, cardinal
 * names (NORTH / SOUTH …) across it, and combined names ("NORTH TRAIL GROUP") when both are needed.
 * The threat axis runs from the picture to ownship.
 */
import { NM } from "../../game/sim/atmosphere.ts";
import { makeRng, type Rng } from "../../game/sim/rng.ts";
import type { V3 } from "../../game/sim/vec.ts";
import { type GroupFacts, pictureCall } from "../calls/format.ts";
import type { CallScript } from "../calls/script.ts";
import { sayAgainPenalty } from "../grade.ts";
import { pointScore, roundingToleranceNm } from "../scoring.ts";
import type { PictureDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import type { SopProfile } from "../settings/sop.ts";
import { bullseyeOf, groupFacts, groupMembers, viewOfGroup } from "../world/controller.ts";
import { type Cardinal, cardinal4, cardinal8, distNm, fromPolar, polarOf, wrap360 } from "../world/geo.ts";
import { type DrillWorld, makeDrillWorld, type Snapshot, takeSnapshot } from "../world/world.ts";
import { addGroup, between, pick, weightedIndex } from "./common.ts";

/**
 * Picture shapes, by group count. The index is the adaptive sub-case, so new shapes go on the end.
 * WALL and LADDER come with 3 groups, or with 4 where four-group pictures are allowed; BOX is 4.
 */
export const FORMATIONS = ["azimuth2", "range2", "wall", "ladder", "vic", "champagne", "box"] as const;
export type Formation = (typeof FORMATIONS)[number];
const TWO: readonly Formation[] = ["azimuth2", "range2"];
const THREE: readonly Formation[] = ["wall", "ladder", "vic", "champagne"];
/** The shapes a four-group picture can take. */
export const FOUR: readonly Formation[] = ["wall", "ladder", "box"];

/** Four-group pictures: never (the Picture drill), only, or now and then (a mixed Labels set). */
export type FourGroups = "no" | "only" | "maybe";

export const PICTURE_QUESTIONS = ["closest", "heavy", "highest"] as const;
export type PictureQuestion = (typeof PICTURE_QUESTIONS)[number];

/** A "closest" question needs this clear a margin between the two closest groups. */
const CLOSEST_MARGIN_NM = 3;

export interface PictureGroup {
  gid: string;
  facts: GroupFacts;
  bullsBearingDeg: number;
  bullsRangeNm: number;
  track: Cardinal;
  /** Centroid at the controller's picture. */
  pos: V3;
}

export interface PictureItem {
  seed: number;
  world: DrillWorld;
  snap: Snapshot;
  formation: Formation;
  /** Groups in call order (leading edge first). */
  groups: PictureGroup[];
  call: CallScript;
  question: PictureQuestion | null;
  /** Index into `groups` of the right answer to the question. */
  answerIndex: number | null;
  subCase: number;
}

interface Slot {
  /** Offset toward ownship along the threat axis (nm), and across it (nm, positive = axis + 90°). */
  along: number;
  across: number;
  /** Name, with {L} / {R} for the cardinal names of the negative and positive across sides. */
  name: string;
}

function slots(f: Formation, s: number, w: number, four: boolean): Slot[] {
  // Four abreast or in trail: a little closer, so the picture stays on the page.
  if (four && f === "wall")
    return [
      { along: 0, across: -1.1 * w, name: "{L} GROUP" },
      { along: 0, across: -0.37 * w, name: "{L} MIDDLE GROUP" },
      { along: 0, across: 0.37 * w, name: "{R} MIDDLE GROUP" },
      { along: 0, across: 1.1 * w, name: "{R} GROUP" },
    ];
  if (four && f === "ladder")
    return [
      { along: 1.1 * s, across: 0, name: "LEAD GROUP" },
      { along: 0.37 * s, across: 0, name: "SECOND GROUP" },
      { along: -0.37 * s, across: 0, name: "THIRD GROUP" },
      { along: -1.1 * s, across: 0, name: "TRAIL GROUP" },
    ];
  switch (f) {
    case "azimuth2":
      return [
        { along: 0, across: -w / 2, name: "{L} GROUP" },
        { along: 0, across: w / 2, name: "{R} GROUP" },
      ];
    case "range2":
      return [
        { along: s / 2, across: 0, name: "LEAD GROUP" },
        { along: -s / 2, across: 0, name: "TRAIL GROUP" },
      ];
    case "wall":
      return [
        { along: 0, across: -w, name: "{L} GROUP" },
        { along: 0, across: 0, name: "MIDDLE GROUP" },
        { along: 0, across: w, name: "{R} GROUP" },
      ];
    case "ladder":
      return [
        { along: s, across: 0, name: "LEAD GROUP" },
        { along: 0, across: 0, name: "MIDDLE GROUP" },
        { along: -s, across: 0, name: "TRAIL GROUP" },
      ];
    case "vic":
      return [
        { along: s / 2, across: 0, name: "LEAD GROUP" },
        { along: -s / 2, across: -w / 2, name: "{L} TRAIL GROUP" },
        { along: -s / 2, across: w / 2, name: "{R} TRAIL GROUP" },
      ];
    case "champagne":
      return [
        { along: s / 2, across: -w / 2, name: "{L} LEAD GROUP" },
        { along: s / 2, across: w / 2, name: "{R} LEAD GROUP" },
        { along: -s / 2, across: 0, name: "TRAIL GROUP" },
      ];
    case "box":
      return [
        { along: s / 2, across: -w / 2, name: "{L} LEAD GROUP" },
        { along: s / 2, across: w / 2, name: "{R} LEAD GROUP" },
        { along: -s / 2, across: -w / 2, name: "{L} TRAIL GROUP" },
        { along: -s / 2, across: w / 2, name: "{R} TRAIL GROUP" },
      ];
  }
}

export function formationsFor(groups: PictureDifficulty["groups"]): readonly Formation[] {
  return groups === "2" ? TWO : groups === "3" ? THREE : [...TWO, ...THREE];
}

/** Altitudes (thousands of feet) at least 4,000 ft apart, so "highest" never hinges on rounding. */
function altitudes(rng: Rng, n: number): number[] {
  for (let k = 0; k < 100; k++) {
    const a = Array.from({ length: n }, () => Math.round(between(rng, 8, 38)));
    if (a.every((x, i) => a.every((y, j) => i === j || Math.abs(x - y) >= 4))) return a;
  }
  return Array.from({ length: n }, (_, i) => 10 + i * 8);
}

export function makePictureItem(
  seed: number,
  d: PictureDifficulty,
  names: Names,
  sop: SopProfile,
  formationWeights: readonly number[] = FORMATIONS.map(() => 1),
  /** How far ownship may sit off the threat axis, sideways (nm). */
  lateralNm = 18,
  four: FourGroups = "no",
): PictureItem {
  const rng = makeRng(seed);
  const allowed = four === "only" ? FOUR : four === "maybe" ? FORMATIONS : formationsFor(d.groups);
  const subCase = weightedIndex(
    rng,
    FORMATIONS.map((f, i) => (allowed.includes(f) ? (formationWeights[i] ?? 1) : 0)),
  );
  const formation = FORMATIONS[subCase] as Formation;
  // A wall or ladder is 4 groups in a four-only set, and sometimes in a mixed one. No extra draw
  // when four-group pictures are off, so the Picture drill's items stay as they were.
  const fourGroups =
    formation === "box" ||
    ((formation === "wall" || formation === "ladder") &&
      (four === "only" || (four === "maybe" && rng() < 0.4)));
  const wanted: PictureQuestion | null = d.question ? pick(rng, PICTURE_QUESTIONS) : null;

  // The picture somewhere around the bullseye; ownship on the threat axis, out in front of it.
  const centre = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 10, 45));
  const axisDeg = between(rng, 0, 360);
  const s = between(rng, 11, 15);
  const w = between(rng, 12, 16);
  const layout = slots(formation, s, w, fourGroups);
  const sideL = cardinal4(axisDeg - 90);
  const sideR = cardinal4(axisDeg + 90);
  const pos = layout.map((sl) => {
    const p = fromPolar(centre, axisDeg, sl.along + between(rng, -0.8, 0.8));
    return fromPolar(p, axisDeg + 90, sl.across + between(rng, -0.8, 0.8));
  });
  // For a "closest" question, slide ownship sideways until one group is clearly the closest.
  let own = fromPolar(centre, axisDeg, between(rng, 45, 65));
  let question = wanted;
  for (let k = 0; k < 40; k++) {
    own = fromPolar(
      fromPolar(centre, axisDeg, between(rng, 45, 65)),
      axisDeg + 90,
      between(rng, -lateralNm, lateralNm),
    );
    if (question !== "closest") break;
    const r = pos.map((p) => distNm(own, p)).sort((a, b) => a - b);
    if ((r[1] ?? 0) - (r[0] ?? 0) >= CLOSEST_MARGIN_NM) break;
    if (k === 39) question = "highest";
  }
  const ownHdg = wrap360(polarOf(own, centre).bearingDeg + between(rng, -20, 20));
  const world = makeDrillWorld({
    x: own.x,
    y: own.y,
    altFt: Math.round(between(rng, 20, 30)) * 1000,
    hdgDeg: ownHdg,
    mach: 0.85,
  });

  // Strengths: a "heavy" question needs exactly one heavy group.
  const heavyAt = question === "heavy" ? Math.floor(rng() * layout.length) : -1;
  const strengths = layout.map((_, i) => {
    if (heavyAt >= 0) return i === heavyAt ? Math.max(sop.heavyContacts, 3) : 1 + Math.floor(rng() * 2);
    const r = rng();
    return r < 0.45 ? 1 : r < 0.8 ? 2 : Math.max(3, sop.heavyContacts);
  });
  const alts = altitudes(rng, layout.length);
  const flow = wrap360(axisDeg + between(rng, -45, 45));
  layout.forEach((_, i) => {
    const p = pos[i] as V3;
    const h = wrap360(flow + between(rng, -25, 25));
    addGroup(world, rng, {
      gid: `g${i + 1}`,
      x: p.x,
      y: p.y,
      altFt: (alts[i] as number) * 1000,
      hdgDeg: h,
      mach: between(rng, 0.8, 0.95),
      strength: Math.min(4, strengths[i] as number),
    });
  });

  const snap = takeSnapshot(world);
  // Call order: leading edge (closest to ownship along the axis) first; ties keep the slot order.
  const order = layout.map((sl, i) => ({ i, along: sl.along })).sort((a, b) => b.along - a.along);
  const groups: PictureGroup[] = order.map(({ i }) => {
    const gid = `g${i + 1}`;
    const v = viewOfGroup(world, gid, snap);
    const name = (layout[i] as Slot).name.replace("{L}", sideL).replace("{R}", sideR);
    const be = bullseyeOf(world, v.pos);
    return {
      gid,
      facts: groupFacts(v, name, sop, rng()),
      bullsBearingDeg: be.bearingDeg,
      bullsRangeNm: be.rangeNm,
      track: cardinal8(v.hdgDeg),
      pos: v.pos,
    };
  });
  const call = pictureCall(names, {
    to: names.flight,
    toSpoken: names.flightSpoken,
    groups: groups.map((g) => ({
      group: g.facts,
      bullsBearingDeg: g.bullsBearingDeg,
      bullsRangeNm: g.bullsRangeNm,
      track: g.track,
    })),
  });

  return {
    seed,
    world,
    snap,
    formation,
    groups,
    call,
    question,
    answerIndex: question ? pictureAnswer(groups, question, world.own.jet.pos) : null,
    subCase,
  };
}

/** The right group for a question: closest to ownship, the heavy one, or the highest. */
export function pictureAnswer(groups: PictureGroup[], q: PictureQuestion, own: { x: number; y: number }) {
  let best = 0;
  for (let i = 1; i < groups.length; i++) {
    const a = groups[i] as PictureGroup;
    const b = groups[best] as PictureGroup;
    const better =
      q === "closest"
        ? distNm(own, a.pos) < distNm(own, b.pos)
        : q === "heavy"
          ? a.facts.heavy && !b.facts.heavy
          : a.facts.altK > b.facts.altK;
    if (better) best = i;
  }
  return best;
}

export interface PictureMark {
  point: V3;
  /** Track the marker snapped to (datalink on). */
  trackId: string | null;
}

export interface PictureGraded {
  score: number;
  correct: boolean;
  /** Per group in call order: miss distance (nm, absent on a track hit) and points. */
  perGroup: { errNm?: number; score: number }[];
  questionOk: boolean | null;
}

/** Placement: each marker against the group it was placed for. Score: 70/30 when both parts are on. */
export function gradePicture(
  item: PictureItem,
  marks: (PictureMark | null)[] | null,
  answer: number | null,
  repeats: number,
): PictureGraded {
  const perGroup = marks
    ? item.groups.map((g, i) => {
        const m = marks[i];
        if (!m) return { score: 0 };
        if (m.trackId && groupMembers(item.world, g.gid).includes(m.trackId)) return { score: 100 };
        const errNm = distNm(m.point, g.pos);
        return { errNm, score: pointScore(errNm, roundingToleranceNm(g.bullsRangeNm)) };
      })
    : [];
  const place = marks ? perGroup.reduce((s, p) => s + p.score, 0) / Math.max(1, perGroup.length) : null;
  const questionOk = item.question ? answer === item.answerIndex : null;
  const q = questionOk === null ? null : questionOk ? 100 : 0;
  const raw = place !== null && q !== null ? 0.7 * place + 0.3 * q : (place ?? q ?? 0);
  const penalty = sayAgainPenalty(repeats);
  return {
    score: Math.max(0, Math.round(raw) - penalty),
    correct: (place === null || perGroup.every((p) => p.score >= 70)) && questionOk !== false,
    perGroup,
    questionOk,
  };
}

/** Spacing between groups is always well over the SOP group range, so they never merge. */
export const minGroupSpacingNm = (item: PictureItem): number => {
  let m = Number.POSITIVE_INFINITY;
  for (const a of item.groups)
    for (const b of item.groups)
      if (a !== b) m = Math.min(m, Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) / NM);
  return m;
};
