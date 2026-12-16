import { describe, expect, it } from "vitest";
import { classifyLabel, LABEL_WORDS, labelCall, labelDims, makeLabelItem } from "../src/drills/gen/labels.ts";
import { FORMATIONS } from "../src/drills/gen/picture.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";
import { fromPolar } from "../src/drills/world/geo.ts";
import { FT, NM } from "../src/game/sim/atmosphere.ts";

const SEEDS = Array.from({ length: 300 }, (_, i) => 900 + i * 37);

/** Points laid out in nm along / across a threat axis, as world positions. */
function layout(axisDeg: number, pts: [along: number, across: number][]) {
  return pts.map(([al, ac]) => fromPolar(fromPolar({ x: 0, y: 0 }, axisDeg, al), axisDeg + 90, ac));
}

describe("drills: labels", () => {
  it("names hand-made pictures at any threat axis", () => {
    for (const axis of [0, 37, 90, 181, 300]) {
      expect(
        classifyLabel(
          layout(axis, [
            [0, -6],
            [1, 6],
          ]),
          axis,
        ),
      ).toBe("azimuth2");
      expect(
        classifyLabel(
          layout(axis, [
            [5, 1],
            [-5, 0],
          ]),
          axis,
        ),
      ).toBe("range2");
      expect(
        classifyLabel(
          layout(axis, [
            [0, -12],
            [1, 0],
            [-1, 12],
          ]),
          axis,
        ),
      ).toBe("wall");
      expect(
        classifyLabel(
          layout(axis, [
            [12, 0],
            [0, 1],
            [-12, -1],
          ]),
          axis,
        ),
      ).toBe("ladder");
      expect(
        classifyLabel(
          layout(axis, [
            [6, 0],
            [-6, -7],
            [-6, 7],
          ]),
          axis,
        ),
      ).toBe("vic");
      expect(
        classifyLabel(
          layout(axis, [
            [6, -7],
            [6, 7],
            [-6, 0],
          ]),
          axis,
        ),
      ).toBe("champagne");
    }
  });

  it("turns a VIC into a CHAMPAGNE when seen from the other side", () => {
    const pts = layout(0, [
      [6, 0],
      [-6, -7],
      [-6, 7],
    ]);
    expect(classifyLabel(pts, 0)).toBe("vic");
    expect(classifyLabel(pts, 180)).toBe("champagne");
  });

  it("only labels 2- and 3-group pictures", () => {
    expect(classifyLabel(layout(0, [[0, 0]]), 0)).toBeNull();
    expect(
      classifyLabel(
        layout(0, [
          [0, 0],
          [5, 0],
          [10, 0],
          [15, 0],
        ]),
        0,
      ),
    ).toBeNull();
  });

  it("measures depth and width between the outermost groups", () => {
    const d = labelDims(
      layout(45, [
        [6, 0],
        [-6, -7],
        [-6, 7],
      ]),
      45,
    );
    expect(d.deepNm).toBeCloseTo(12, 6);
    expect(d.wideNm).toBeCloseTo(14, 6);
    expect(labelCall("vic", d)).toBe("3 GROUPS VIC 12 DEEP, 14 WIDE");
    expect(labelCall("azimuth2", { deepNm: 0.4, wideNm: 11.6 })).toBe("2 GROUPS AZIMUTH 12");
    expect(labelCall("ladder", { deepNm: 24.2, wideNm: 1 })).toBe("3 GROUPS LADDER 24 DEEP");
  });

  it("agrees with the shape the generator built, seen from ownship", () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const it = makeLabelItem(seed, { groups: "mixed", level: 3 }, DEFAULT_NAMES, DEFAULT_SOP);
      expect(it.label).toBe(it.picture.formation);
      expect(it.subCase).toBe(FORMATIONS.indexOf(it.label));
      expect(it.options).toContain(it.label);
      expect(it.options).toHaveLength(it.picture.groups.length === 2 ? 2 : 4);
      seen.add(it.label);
    }
    expect(seen.size).toBe(FORMATIONS.length);
  });

  it("keeps clear margins, so no picture sits on a boundary between two labels", () => {
    for (const seed of SEEDS) {
      const it = makeLabelItem(seed, { groups: "mixed", level: 3 }, DEFAULT_NAMES, DEFAULT_SOP);
      const { deepNm, wideNm } = it.dims;
      if (it.picture.groups.length === 2) {
        expect(Math.abs(deepNm - wideNm)).toBeGreaterThan(5);
        continue;
      }
      // Ratios well away from the 0.35 cut-offs.
      const r = Math.min(deepNm, wideNm) / Math.max(deepNm, wideNm);
      if (it.label === "wall" || it.label === "ladder") expect(r).toBeLessThan(0.25);
      else expect(r).toBeGreaterThan(0.5);
    }
  });

  it("keeps the generated groups level enough to group, and spaced apart", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const it = makeLabelItem(seed, { groups: "3", level: 2 }, DEFAULT_NAMES, DEFAULT_SOP);
      expect(it.picture.groups).toHaveLength(3);
      for (const g of it.picture.groups) expect(g.pos.z / FT).toBeGreaterThan(5000);
      const [a, b] = it.picture.groups;
      expect(
        Math.hypot((a?.pos.x ?? 0) - (b?.pos.x ?? 0), (a?.pos.y ?? 0) - (b?.pos.y ?? 0)) / NM,
      ).toBeGreaterThan(5);
    }
  });

  it("has a spoken word for every label", () => {
    for (const f of FORMATIONS) expect(LABEL_WORDS[f]).toMatch(/^[A-Z]+$/);
  });
});
