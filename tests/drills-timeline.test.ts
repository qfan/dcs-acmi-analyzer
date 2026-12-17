import { describe, expect, it } from "vitest";
import {
  CLOSURES_KT,
  crankTurn,
  makeTimelineCard,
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

  it("makes step cards on the order of the steps and their meaning", () => {
    const seen = new Set<string>();
    for (let s = 1; s < 600; s++) {
      const c = makeTimelineCard(makeRng(s), DEFAULT_SOP, "steps");
      if (c.kind !== "step") throw new Error("steps only");
      const i = TIMELINE_EVENTS.indexOf(c.answer);
      expect(c.subCase).toBe(i);
      expect(TIMELINE_SUBCASES[c.subCase]).toBe(c.answer);
      if (c.ask === "next") expect(c.given).toBe(TIMELINE_EVENTS[i - 1]);
      if (c.ask === "before") expect(c.given).toBe(TIMELINE_EVENTS[i + 1]);
      if (c.ask === "which" || c.ask === "meaning") expect(c.given).toBe(c.answer);
      expect(c.options).toHaveLength(4);
      expect(new Set(c.options).size).toBe(4);
      expect(c.options).toContain(c.answer);
      // An order card never offers the step it names, and always offers the step on its far side.
      if (c.ask === "next" || c.ask === "before") {
        expect(c.options).not.toContain(c.given);
        const far = TIMELINE_EVENTS[i + (c.ask === "next" ? -2 : 2)];
        if (far) expect(c.options).toContain(far);
      }
      expect(timelineCorrect(c, c.answer)).toBe(true);
      expect(timelineCorrect(c, c.options.find((o) => o !== c.answer) as never)).toBe(false);
      seen.add(`${c.ask}:${c.answer}`);
    }
    // Nothing comes before commit or after defend; every other pairing turns up.
    expect(seen.has("next:commit")).toBe(false);
    expect(seen.has("before:defend")).toBe(false);
    expect(seen.size).toBe(TIMELINE_EVENTS.length * 4 - 2);
  });

  it("does not use SOP ranges on step cards", () => {
    const sop: SopProfile = { ...DEFAULT_SOP, tacRangeNm: 50, meldRangeNm: 20, defendNltNm: 12 };
    for (let s = 1; s < 50; s++) {
      expect(makeTimelineCard(makeRng(s), sop, "steps")).toEqual(
        makeTimelineCard(makeRng(s), DEFAULT_SOP, "steps"),
      );
    }
  });

  it("makes closure cards: time between two steps at the SOP ranges, in whole seconds", () => {
    const ranges = new Map(timelineLadder(DEFAULT_SOP).map((x) => [x.event, x.fromNm]));
    const pairs = new Set<string>();
    for (let s = 1; s < 400; s++) {
      const c = makeTimelineCard(makeRng(s), DEFAULT_SOP, "closure");
      if (c.kind !== "closure") throw new Error("closure only");
      expect(CLOSURES_KT).toContain(c.closureKt);
      expect(c.nmPerMin).toBe(c.closureKt / 60);
      expect(c.fromNm).toBe(ranges.get(c.from));
      expect(c.toNm).toBe(ranges.get(c.to));
      expect(TIMELINE_EVENTS.indexOf(c.from)).toBeLessThan(TIMELINE_EVENTS.indexOf(c.to));
      expect(c.answerS).toBe(((c.fromNm - c.toNm) * 60) / c.nmPerMin);
      expect(Number.isInteger(c.answerS)).toBe(true);
      expect(c.options).toHaveLength(4);
      expect(new Set(c.options).size).toBe(4);
      expect(c.options).toContain(c.answerS);
      expect(c.options.every((o) => o > 0)).toBe(true);
      expect(timelineCorrect(c, c.answerS)).toBe(true);
      expect(timelineCorrect(c, c.options.find((o) => o !== c.answerS) as number)).toBe(false);
      pairs.add(`${c.from}-${c.to}`);
    }
    expect([...pairs].sort()).toEqual(
      [
        "commit-tactical",
        "tactical-meld",
        "meld-employ",
        "employ-crank",
        "crank-defend",
        "commit-employ",
      ].sort(),
    );
  });

  it("skips step pairs that an edited SOP puts at one range", () => {
    const sop: SopProfile = { ...DEFAULT_SOP, tacRangeNm: 50 };
    for (let s = 1; s < 200; s++) {
      const c = makeTimelineCard(makeRng(s), sop, "closure");
      if (c.kind !== "closure") throw new Error("closure only");
      expect(c.fromNm - c.toNm).toBeGreaterThanOrEqual(2);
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

  it("mixes about three closure and two crank cards in ten, and leans toward weak sub-cases", () => {
    const rng = makeRng(7);
    let closure = 0;
    let crank = 0;
    for (let i = 0; i < 2000; i++) {
      const k = makeTimelineCard(rng, DEFAULT_SOP, "mixed").kind;
      if (k === "closure") closure++;
      if (k === "crank") crank++;
    }
    expect(closure / 2000).toBeGreaterThan(0.24);
    expect(closure / 2000).toBeLessThan(0.36);
    expect(crank / 2000).toBeGreaterThan(0.14);
    expect(crank / 2000).toBeLessThan(0.26);

    const w = TIMELINE_SUBCASES.map((sc) => (sc === "meld" ? 20 : 1));
    let meld = 0;
    for (let i = 0; i < 1000; i++) {
      const c = makeTimelineCard(rng, DEFAULT_SOP, "steps", w);
      if (c.kind === "step" && c.answer === "meld") meld++;
    }
    expect(meld / 1000).toBeGreaterThan(0.6);
  });
});
