import { describe, expect, it } from "vitest";
import {
  CLOSURES_KT,
  dueAt,
  makeTimelineCard,
  rangesFor,
  TIMELINE_EVENTS,
  TIMELINE_SUBCASES,
  timelineCorrect,
  timelineLadder,
} from "../src/drills/gen/timeline.ts";
import { DEFAULT_SOP, type SopProfile } from "../src/drills/settings/sop.ts";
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

  it("mixes about one closure card in four, and leans toward weak sub-cases", () => {
    const rng = makeRng(7);
    let closure = 0;
    for (let i = 0; i < 2000; i++)
      if (makeTimelineCard(rng, DEFAULT_SOP, "mixed").kind === "closure") closure++;
    expect(closure / 2000).toBeGreaterThan(0.18);
    expect(closure / 2000).toBeLessThan(0.32);

    const w = TIMELINE_SUBCASES.map((sc) => (sc === "meld" ? 20 : 1));
    let meld = 0;
    for (let i = 0; i < 1000; i++) {
      const c = makeTimelineCard(rng, DEFAULT_SOP, "ladder", w);
      if (c.kind === "ladder" && c.answers[0] === "meld") meld++;
    }
    expect(meld / 1000).toBeGreaterThan(0.6);
  });
});
