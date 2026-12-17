import { describe, expect, it } from "vitest";
import { makeBraaItem } from "../src/drills/gen/braa.ts";
import { makeBullseyeItem } from "../src/drills/gen/bullseye.ts";
import { CORRELATE_CASES, makeCorrelateItem } from "../src/drills/gen/correlate.ts";
import { makeLabelItem } from "../src/drills/gen/labels.ts";
import { makeMixedItem } from "../src/drills/gen/mixed.ts";
import { FORMATIONS, makePictureItem } from "../src/drills/gen/picture.ts";
import { makeSortItem, SORT_CASES } from "../src/drills/gen/sort.ts";
import { difficultyStore } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";

// "Retry the misses" regenerates an item from its seed and weights, so that must give the same item.
// Calls get a fresh id ("call-12", "sort-3") each time they are built; everything else must match.
const same = (a: unknown, b: unknown) => {
  const strip = (x: unknown) => JSON.stringify(x).replace(/"id":"[a-z]+-\d+"/g, "");
  expect(strip(a)).toBe(strip(b));
};
const d = structuredClone(difficultyStore.defaults);
const skew = (n: number, i: number) => Array.from({ length: n }, (_, k) => (k === i ? 4 : 0.5));

describe("seeded items replay exactly", () => {
  it("Labels, Picture, Correlate and Sort", () => {
    for (let seed = 1; seed < 40; seed++) {
      const wf = skew(FORMATIONS.length, seed % FORMATIONS.length);
      same(
        makeLabelItem(seed, d.labels, DEFAULT_NAMES, DEFAULT_SOP, wf),
        makeLabelItem(seed, d.labels, DEFAULT_NAMES, DEFAULT_SOP, wf),
      );
      same(
        makePictureItem(seed, d.picture, DEFAULT_NAMES, DEFAULT_SOP, wf),
        makePictureItem(seed, d.picture, DEFAULT_NAMES, DEFAULT_SOP, wf),
      );
      const wc = skew(CORRELATE_CASES.length, seed % CORRELATE_CASES.length);
      same(
        makeCorrelateItem(seed, d.correlate, DEFAULT_NAMES, DEFAULT_SOP, wc),
        makeCorrelateItem(seed, d.correlate, DEFAULT_NAMES, DEFAULT_SOP, wc),
      );
      const ws = skew(SORT_CASES.length, seed % SORT_CASES.length);
      same(makeSortItem(seed, d.sort, DEFAULT_NAMES, ws), makeSortItem(seed, d.sort, DEFAULT_NAMES, ws));
    }
  });

  it("Bullseye, BRAA and Mixed", () => {
    for (let seed = 1; seed < 40; seed++) {
      const wb = skew(8, seed % 8);
      const wr = skew(4, seed % 4);
      same(
        makeBullseyeItem(seed, d.bullseye, DEFAULT_NAMES, DEFAULT_SOP, wb),
        makeBullseyeItem(seed, d.bullseye, DEFAULT_NAMES, DEFAULT_SOP, wb),
      );
      same(
        makeBraaItem(seed, d.braa, DEFAULT_NAMES, DEFAULT_SOP, wr),
        makeBraaItem(seed, d.braa, DEFAULT_NAMES, DEFAULT_SOP, wr),
      );
      same(
        makeMixedItem(seed, d.mixed, DEFAULT_NAMES, DEFAULT_SOP, { bullseye: wb, braa: wr }),
        makeMixedItem(seed, d.mixed, DEFAULT_NAMES, DEFAULT_SOP, { bullseye: wb, braa: wr }),
      );
    }
  });
});
