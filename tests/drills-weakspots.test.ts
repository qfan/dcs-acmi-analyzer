import { describe, expect, it } from "vitest";
import type { Progress } from "../src/drills/progress.ts";
import { recordItem } from "../src/drills/progress.ts";
import { SUBCASE_COUNTS, weakSpots } from "../src/drills/weakSpots.ts";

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
