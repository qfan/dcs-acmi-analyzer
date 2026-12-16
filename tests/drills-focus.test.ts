import { describe, expect, it } from "vitest";
import { BREVITY } from "../src/drills/content/brevity.ts";
import { FOCUS_RATIO, type Focus, focusDifficulty, focusWeights } from "../src/drills/focus.ts";
import { makeLabelItem } from "../src/drills/gen/labels.ts";
import { FORMATIONS } from "../src/drills/gen/picture.ts";
import { makeSortItem, SORT_CASES } from "../src/drills/gen/sort.ts";
import { makeTimelineCard, TIMELINE_SUBCASES } from "../src/drills/gen/timeline.ts";
import { type Progress, subCaseWeights } from "../src/drills/progress.ts";
import { difficultyStore } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";
import { makeRng } from "../src/game/sim/rng.ts";

const empty = (): Progress => ({ bests: {}, boxes: {}, history: {} });
const defaults = () => structuredClone(difficultyStore.defaults);

describe("focusWeights", () => {
  it("lifts the focused sub-case to FOCUS_RATIO times the rest", () => {
    const w = focusWeights([1, 2, 1, 0], 2);
    expect(w).toEqual([1, 2, 3 * FOCUS_RATIO, 0]);
    const share = (w[2] ?? 0) / w.reduce((s, x) => s + x, 0);
    expect(share).toBeCloseTo(FOCUS_RATIO / (1 + FOCUS_RATIO));
  });

  it("leaves the weights alone for an index out of range", () => {
    expect(focusWeights([1, 1], 5)).toEqual([1, 1]);
    expect(focusWeights([1, 1], -1)).toEqual([1, 1]);
  });

  it("still picks the focus when it is the only sub-case with weight", () => {
    expect(focusWeights([0, 0], 1)).toEqual([0, 1]);
  });
});

describe("subCaseWeights with a focus", () => {
  it("applies only to the focused drill", () => {
    const p = empty();
    const focus: Focus = { drill: "sort", subCase: 4 };
    expect(subCaseWeights(p, "labels", 7, focus)).toEqual(subCaseWeights(p, "labels", 7));
    const w = subCaseWeights(p, "sort", 7, focus);
    expect(w[4]).toBeCloseTo(6 * 0.5 * FOCUS_RATIO);
  });
});

describe("focusDifficulty", () => {
  it("widens only the settings that would keep the sub-case out", () => {
    const d = defaults();
    d.labels.groups = "2";
    const vic = focusDifficulty(d, { drill: "labels", subCase: FORMATIONS.indexOf("vic") });
    expect(vic.labels.groups).toBe("mixed");
    expect(d.labels.groups).toBe("2");

    d.labels.groups = "3";
    expect(focusDifficulty(d, { drill: "labels", subCase: FORMATIONS.indexOf("vic") }).labels.groups).toBe(
      "3",
    );
    expect(focusDifficulty(d, { drill: "labels", subCase: FORMATIONS.indexOf("box") }).labels.groups).toBe(
      "mixed",
    );
    d.labels.groups = "4";
    expect(focusDifficulty(d, { drill: "labels", subCase: FORMATIONS.indexOf("wall") }).labels.groups).toBe(
      "4",
    );

    d.picture.groups = "3";
    expect(
      focusDifficulty(d, { drill: "picture", subCase: FORMATIONS.indexOf("range2") }).picture.groups,
    ).toBe("mixed");

    d.sort.cases = "basic";
    expect(focusDifficulty(d, { drill: "sort", subCase: SORT_CASES.indexOf("strength3") }).sort.cases).toBe(
      "all",
    );
    expect(focusDifficulty(d, { drill: "sort", subCase: SORT_CASES.indexOf("range") }).sort.cases).toBe(
      "basic",
    );

    d.timeline.cards = "ladder";
    const closure = TIMELINE_SUBCASES.indexOf("closure");
    expect(focusDifficulty(d, { drill: "timeline", subCase: closure }).timeline.cards).toBe("mixed");
    expect(focusDifficulty(d, { drill: "timeline", subCase: 0 }).timeline.cards).toBe("ladder");

    d.brevity.tier = 1;
    const t3 = BREVITY.findIndex((b) => b.tier === 3);
    expect(focusDifficulty(d, { drill: "brevity", subCase: t3 }).brevity.tier).toBe(3);
  });
});

describe("focused sets lean on the focus without giving it away", () => {
  const between = (share: number) => {
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.85);
  };

  it("labels: a vic focus with two-group settings", () => {
    const d = defaults();
    d.labels.groups = "2";
    const focus: Focus = { drill: "labels", subCase: FORMATIONS.indexOf("vic") };
    const fd = focusDifficulty(d, focus);
    const w = subCaseWeights(empty(), "labels", FORMATIONS.length, focus);
    let hits = 0;
    for (let s = 1; s <= 200; s++)
      if (makeLabelItem(s, fd.labels, DEFAULT_NAMES, DEFAULT_SOP, w).subCase === focus.subCase) hits++;
    between(hits / 200);
  });

  it("sort: a strength-3 focus with basic cases", () => {
    const d = defaults();
    d.sort.cases = "basic";
    const focus: Focus = { drill: "sort", subCase: SORT_CASES.indexOf("strength3") };
    const fd = focusDifficulty(d, focus);
    const w = subCaseWeights(empty(), "sort", SORT_CASES.length, focus);
    let hits = 0;
    for (let s = 1; s <= 200; s++)
      if (makeSortItem(s, fd.sort, DEFAULT_NAMES, w).subCase === focus.subCase) hits++;
    between(hits / 200);
  });

  it("timeline: a closure focus with ladder cards", () => {
    const d = defaults();
    d.timeline.cards = "ladder";
    const focus: Focus = { drill: "timeline", subCase: TIMELINE_SUBCASES.indexOf("closure") };
    const fd = focusDifficulty(d, focus);
    const w = subCaseWeights(empty(), "timeline", TIMELINE_SUBCASES.length, focus);
    const rng = makeRng(7);
    let hits = 0;
    for (let i = 0; i < 300; i++)
      if (makeTimelineCard(rng, DEFAULT_SOP, fd.timeline.cards, w).subCase === focus.subCase) hits++;
    between(hits / 300);
  });
});
