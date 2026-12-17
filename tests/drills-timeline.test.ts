import { describe, expect, it } from "vitest";
import {
  CLOSURES_KT,
  crankTurn,
  dueAt,
  makeTimelineCard,
  rangesFor,
  TIMELINE_EVENTS,
  TIMELINE_SUBCASES,
  targetSide,
  timelineCorrect,
  timelineLadder,
} from "../src/drills/gen/timeline.ts";
import { DEFAULT_SOP, type SopProfile } from "../src/drills/settings/sop.ts";
import { angleDiffDeg } from "../src/drills/world/geo.ts";
import { makeRng } from "../src/game/sim/rng.ts";

describe("drills: timeline", () => {
  it("builds the ladder from the SOP, farthest first", () => {
    expect(timelineLadder(DEFAULT_SOP).map((s) => [s.event, s.fromNm])).toEqual([
      ["commit", 50],
      ["tactical", 45],
      ["meld", 40],
      ["employ", 35],
      ["crank", 30],
      ["defend", 8],
    ]);
  });

  it("says which step is due at a range", () => {
    const l = timelineLadder(DEFAULT_SOP);
    expect(dueAt(l, 60)).toEqual([]);
    expect(dueAt(l, 50)).toEqual(["commit"]);
    expect(dueAt(l, 46)).toEqual(["commit"]);
    expect(dueAt(l, 45)).toEqual(["tactical"]);
    expect(dueAt(l, 41)).toEqual(["tactical"]);
    expect(dueAt(l, 38)).toEqual(["meld"]);
    expect(dueAt(l, 33)).toEqual(["employ"]);
    expect(dueAt(l, 30)).toEqual(["crank"]);
    expect(dueAt(l, 9)).toEqual(["crank"]);
    expect(dueAt(l, 8)).toEqual(["defend"]);
  });

  it("gives each step the whole-nm ranges where it alone is due", () => {
    const l = timelineLadder(DEFAULT_SOP);
    expect(rangesFor(l, "commit")).toEqual([46, 47, 48, 49, 50]);
    expect(rangesFor(l, "employ")).toEqual([31, 32, 33, 34, 35]);
    expect(rangesFor(l, "defend")).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it("follows an edited SOP, and accepts both steps when two share a range", () => {
    const sop: SopProfile = { ...DEFAULT_SOP, tacRangeNm: 50, meldRangeNm: 36 };
    const l = timelineLadder(sop);
    expect(dueAt(l, 47)).toEqual(["commit", "tactical"]);
    expect(dueAt(l, 36)).toEqual(["meld"]);
    // Commit and tactical share 50 nm: no card can ask for either alone without accepting both.
    for (let s = 1; s < 200; s++) {
      const c = makeTimelineCard(makeRng(s), sop, "ladder");
      if (c.kind !== "ladder") throw new Error("ladder only");
      expect(c.answers.length).toBeGreaterThan(0);
      for (const a of c.answers) expect(dueAt(l, c.rangeNm)).toContain(a);
    }
  });

  it("makes ladder cards whose answer matches the range, with every step offered", () => {
    const seen = new Set<string>();
    for (let s = 1; s < 400; s++) {
      const c = makeTimelineCard(makeRng(s), DEFAULT_SOP, "ladder");
      if (c.kind !== "ladder") throw new Error("ladder only");
      expect(c.answers).toEqual(dueAt(timelineLadder(DEFAULT_SOP), c.rangeNm));
      expect(c.options).toEqual([...TIMELINE_EVENTS]);
      expect(TIMELINE_SUBCASES[c.subCase]).toBe(c.answers[0]);
      expect(timelineCorrect(c, c.answers[0] as never)).toBe(true);
      if (c.answers[0] === "defend") expect(c.spiked).toBe(true);
      if (c.answers[0] !== "defend" && c.answers[0] !== "crank") expect(c.spiked).toBe(false);
      seen.add(c.answers[0] as string);
    }
    expect(seen.size).toBe(TIMELINE_EVENTS.length);
  });

  it("makes closure cards with whole-second answers and four distinct choices", () => {
    for (let s = 1; s < 400; s++) {
      const c = makeTimelineCard(makeRng(s), DEFAULT_SOP, "closure");
      if (c.kind !== "closure") throw new Error("closure only");
      expect(CLOSURES_KT).toContain(c.closureKt);
      expect(c.nmPerMin).toBe(c.closureKt / 60);
      expect(c.answerS).toBe(((c.rangeNm - c.targetNm) * 60) / c.nmPerMin);
      expect(Number.isInteger(c.answerS)).toBe(true);
      expect(c.options).toHaveLength(4);
      expect(new Set(c.options).size).toBe(4);
      expect(c.options).toContain(c.answerS);
      expect(c.options.every((o) => o > 0)).toBe(true);
      expect(["commit", "tactical", "meld", "employ"]).toContain(c.target);
      expect(timelineCorrect(c, c.answerS)).toBe(true);
      expect(timelineCorrect(c, c.options.find((o) => o !== c.answerS) as number)).toBe(false);
    }
  });

  it("makes crank cards: away from other groups, else the short way, to the SOP crank angle", () => {
    const seen = new Set<string>();
    for (let s = 1; s < 500; s++) {
      const c = makeTimelineCard(makeRng(s), DEFAULT_SOP, "crank");
      if (c.kind !== "crank") throw new Error("crank only");
      expect(TIMELINE_SUBCASES[c.subCase]).toBe("crankDir");
      // The shot was taken inside employ range and outside the defend range.
      expect(c.target.rangeNm).toBeLessThanOrEqual(DEFAULT_SOP.employMinNm);
      expect(c.target.rangeNm).toBeGreaterThan(DEFAULT_SOP.defendNltNm);
      const off = angleDiffDeg(c.target.bearingDeg, c.ownHdgDeg);
      expect(Math.abs(off)).toBeGreaterThanOrEqual(8);
      expect(Math.abs(off)).toBeLessThanOrEqual(30);
      // The answer puts the target at the crank angle off the nose.
      expect(
        Math.abs(Math.abs(angleDiffDeg(c.target.bearingDeg, c.answerHdgDeg)) - DEFAULT_SOP.crankAtaDeg),
      ).toBeLessThanOrEqual(1);
      const dir = crankTurn(c, c.answerHdgDeg);
      if (c.reason === "short") {
        expect(c.others).toEqual([]);
        // The short way: turn away from the side the target is on.
        expect(dir).toBe(targetSide(c) === "right" ? "left" : "right");
      } else {
        expect(c.others.length).toBeGreaterThan(0);
        const sides = c.others.map((o) => Math.sign(angleDiffDeg(o.bearingDeg, c.target.bearingDeg)));
        expect(new Set(sides).size).toBe(1);
        // Away from them: others left of the target, crank right.
        expect(dir).toBe(sides[0] === -1 ? "right" : "left");
      }
      expect(c.options).toHaveLength(4);
      expect(new Set(c.options).size).toBe(4);
      expect(c.options).toContain(c.answerHdgDeg);
      expect(c.options.every((h) => Number.isInteger(h) && h >= 0 && h < 360)).toBe(true);
      // The mirror crank is always offered, so the card tests the direction.
      const mirror =
        (c.target.bearingDeg -
          (c.answerHdgDeg === (c.target.bearingDeg + DEFAULT_SOP.crankAtaDeg) % 360 ? 1 : -1) *
            DEFAULT_SOP.crankAtaDeg +
          360) %
        360;
      expect(c.options).toContain(mirror);
      expect(timelineCorrect(c, c.answerHdgDeg)).toBe(true);
      expect(timelineCorrect(c, mirror)).toBe(false);
      seen.add(`${c.reason}:${dir}`);
      // An "away" card where the away side is the long way round really tests the rule.
      if (c.reason === "away" && dir !== (targetSide(c) === "right" ? "left" : "right"))
        seen.add("away-long");
    }
    expect([...seen].sort()).toEqual(["away-long", "away:left", "away:right", "short:left", "short:right"]);
  });

  it("follows the SOP crank angle", () => {
    const sop: SopProfile = { ...DEFAULT_SOP, crankAtaDeg: 60 };
    for (let s = 1; s < 100; s++) {
      const c = makeTimelineCard(makeRng(s), sop, "crank");
      if (c.kind !== "crank") throw new Error("crank only");
      expect(Math.abs(Math.abs(angleDiffDeg(c.target.bearingDeg, c.answerHdgDeg)) - 60)).toBeLessThanOrEqual(
        1,
      );
    }
  });

  it("mixes about one closure and one crank card in five, and leans toward weak sub-cases", () => {
    const rng = makeRng(7);
    let closure = 0;
    let crank = 0;
    for (let i = 0; i < 2000; i++) {
      const k = makeTimelineCard(rng, DEFAULT_SOP, "mixed").kind;
      if (k === "closure") closure++;
      if (k === "crank") crank++;
    }
    expect(closure / 2000).toBeGreaterThan(0.14);
    expect(closure / 2000).toBeLessThan(0.27);
    expect(crank / 2000).toBeGreaterThan(0.14);
    expect(crank / 2000).toBeLessThan(0.27);

    const w = TIMELINE_SUBCASES.map((sc) => (sc === "meld" ? 20 : 1));
    let meld = 0;
    for (let i = 0; i < 1000; i++) {
      const c = makeTimelineCard(rng, DEFAULT_SOP, "ladder", w);
      if (c.kind === "ladder" && c.answers[0] === "meld") meld++;
    }
    expect(meld / 1000).toBeGreaterThan(0.6);
  });
});
