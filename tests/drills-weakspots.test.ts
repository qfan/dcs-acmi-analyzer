import { describe, expect, it } from "vitest";
import type { Progress } from "../src/drills/progress.ts";
import { recordItem } from "../src/drills/progress.ts";
import {
  caseMap,
  SESSION_SETS,
  SUBCASE_COUNTS,
  sessionPlan,
  setMisses,
  weakSpots,
} from "../src/drills/weakSpots.ts";

const empty = (): Progress => ({ bests: {}, boxes: {}, history: {} });
const hit = (subCase: number) => ({ score: 100, timeS: 1, subCase, correct: true });
const miss = (subCase: number) => ({ score: 0, timeS: 1, subCase, correct: false });

describe("drills: weak spots", () => {
  it("lists misses first, then one right since a miss, in menu order", () => {
    const p = empty();
    recordItem(p, "sort", miss(4));
    recordItem(p, "bullseye", miss(2));
    recordItem(p, "bullseye", hit(2));
    recordItem(p, "timeline", miss(7));
    recordItem(p, "braa", hit(1));
    expect(weakSpots(p)).toEqual([
      { drill: "sort", subCase: 4, box: 1 },
      { drill: "timeline", subCase: 7, box: 1 },
      { drill: "bullseye", subCase: 2, box: 2 },
    ]);
  });

  it("drops a spot once it is answered right twice, and caps the list", () => {
    const p = empty();
    recordItem(p, "labels", miss(3));
    recordItem(p, "labels", hit(3));
    recordItem(p, "labels", hit(3));
    expect(weakSpots(p)).toEqual([]);
    for (let i = 0; i < 12; i++) recordItem(p, "brevity", miss(i));
    expect(weakSpots(p)).toHaveLength(8);
    expect(weakSpots(p, 3)).toHaveLength(3);
  });

  it("skips unknown drills and out-of-range sub-cases from older saves", () => {
    const p = empty();
    p.boxes["oldDrill:0"] = 1;
    p.boxes[`correlate:${SUBCASE_COUNTS.correlate}`] = 1;
    p.boxes["correlate:x"] = 1;
    p.boxes["correlate:1"] = 1;
    expect(weakSpots(p)).toEqual([{ drill: "correlate", subCase: 1, box: 1 }]);
  });
});

describe("drills: misses in one set", () => {
  it("counts misses per sub-case, most-missed first, ties in first-miss order", () => {
    const rs = [miss(3), hit(1), miss(5), miss(5), miss(2), hit(3), miss(3), miss(5)];
    expect(setMisses(rs, "sort")).toEqual([
      { drill: "sort", subCase: 5, count: 3 },
      { drill: "sort", subCase: 3, count: 2 },
      { drill: "sort", subCase: 2, count: 1 },
    ]);
  });

  it("uses an item's own drill in a mixed set and skips sub-cases that don't exist", () => {
    const rs = [
      { ...miss(2), drill: "bullseye" },
      { ...miss(1), drill: "braa" },
      { ...miss(99), drill: "braa" },
      { ...miss(0), drill: "nope" },
    ];
    expect(setMisses(rs, "mixed")).toEqual([
      { drill: "bullseye", subCase: 2, count: 1 },
      { drill: "braa", subCase: 1, count: 1 },
    ]);
  });

  it("is empty for a clean set", () => {
    expect(setMisses([hit(0), hit(1)], "labels")).toEqual([]);
  });
});

describe("drills: weak-spot session", () => {
  it("takes the top weak spot of each drill, misses first, up to SESSION_SETS", () => {
    const p = empty();
    p.boxes = {
      "sort:1": 2,
      "sort:0": 1,
      "labels:3": 1,
      "labels:4": 1,
      "brevity:5": 2,
      "picture:2": 2,
      "timeline:0": 5,
    };
    const plan = sessionPlan(p);
    expect(plan.length).toBe(SESSION_SETS);
    expect(plan.map((s) => `${s.drill}:${s.subCase}`)).toEqual(["labels:3", "sort:0", "picture:2"]);
  });

  it("is empty with nothing weak, and shorter when few drills have weak spots", () => {
    expect(sessionPlan(empty())).toEqual([]);
    const p = empty();
    p.boxes = { "sort:0": 1, "sort:1": 1 };
    expect(sessionPlan(p).map((s) => s.drill)).toEqual(["sort"]);
  });
});

describe("drills: case map", () => {
  it("is empty until something has been played", () => {
    expect(caseMap(empty())).toEqual([]);
  });

  it("lists every drill's sub-cases with their boxes, unseen as null", () => {
    const p = empty();
    recordItem(p, "braa", miss(2));
    recordItem(p, "bullseye", hit(0));
    p.boxes["nope:1"] = 1;
    const rows = caseMap(p);
    expect(rows.map((r) => r.drill)).toEqual(Object.keys(SUBCASE_COUNTS));
    for (const r of rows) expect(r.boxes).toHaveLength(SUBCASE_COUNTS[r.drill]);
    expect(rows[0]?.boxes[0]).toBe(4);
    expect(rows[0]?.boxes[1]).toBeNull();
    expect(rows[1]?.boxes[2]).toBe(1);
  });
});
