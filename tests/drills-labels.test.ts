import { describe, expect, it } from "vitest";
import {
  classifyLabel,
  dimOk,
  gradeBuild,
  isBuildItem,
  LABEL_WORDS,
  labelCall,
  labelDims,
  makeLabelItem,
} from "../src/drills/gen/labels.ts";
import { FORMATIONS } from "../src/drills/gen/picture.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";
import { labelsSetKey } from "../src/drills/ui/LabelsDrill.tsx";
import { fromPolar } from "../src/drills/world/geo.ts";
import { clusterGroups } from "../src/drills/world/groups.ts";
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

  it("labels 2- to 4-group pictures, and four only as a wall, ladder or box", () => {
    expect(classifyLabel(layout(0, [[0, 0]]), 0)).toBeNull();
    const five = layout(0, [
      [0, 0],
      [5, 0],
      [10, 0],
      [15, 0],
      [20, 0],
    ]);
    expect(classifyLabel(five, 0)).toBeNull();
    for (const axis of [0, 37, 200]) {
      const ladder = layout(axis, [
        [0, 0],
        [9, 1],
        [18, 0],
        [27, -1],
      ]);
      expect(classifyLabel(ladder, axis)).toBe("ladder");
      const wall = layout(axis, [
        [0, -15],
        [1, -5],
        [-1, 5],
        [0, 15],
      ]);
      expect(classifyLabel(wall, axis)).toBe("wall");
      const box = layout(axis, [
        [6, -7],
        [7, 7],
        [-6, -6],
        [-7, 7],
      ]);
      expect(classifyLabel(box, axis)).toBe("box");
      // Seen from behind it is still a box: two pairs, one behind the other.
      expect(classifyLabel(box, axis + 180)).toBe("box");
      // A vic with one more group behind it is not a box.
      const notBox = layout(axis, [
        [10, 0],
        [0, -7],
        [0, 7],
        [-10, 0],
      ]);
      expect(classifyLabel(notBox, axis)).toBeNull();
    }
    expect(labelCall("box", { deepNm: 12.4, wideNm: 14.6 })).toBe("4 GROUPS BOX 15 WIDE, 12 DEEP");
    expect(labelCall("wall", { deepNm: 1, wideNm: 30.2 }, 4)).toBe("4 GROUPS WALL 30 WIDE");
    expect(labelCall("ladder", { deepNm: 27, wideNm: 1 }, 4)).toBe("4 GROUPS LADDER 27 DEEP");
  });

  it("builds four-group pictures that read as the shape meant", () => {
    const seen = new Set<string>();
    for (const seed of SEEDS.slice(0, 150)) {
      const it = makeLabelItem(
        seed,
        { groups: "4", level: 3, mode: "recognise" },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
      expect(it.picture.groups).toHaveLength(4);
      expect(it.label).toBe(it.picture.formation);
      expect(it.options).toEqual(["wall", "ladder", "box"]);
      expect(new Set(it.picture.groups.map((g) => g.facts.name)).size).toBe(4);
      const ids = it.picture.world.contacts.map((c) => c.id);
      expect(clusterGroups(ids, it.picture.snap, DEFAULT_SOP)).toHaveLength(4);
      seen.add(it.label);
    }
    expect([...seen].sort()).toEqual(["box", "ladder", "wall"]);
    // Mixed sets bring in four-group walls and ladders as well as three-group ones.
    const counts = new Set<string>();
    for (const seed of SEEDS) {
      const it = makeLabelItem(
        seed,
        { groups: "mixed", level: 3, mode: "recognise" },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
      if (it.label === "wall" || it.label === "ladder") counts.add(`${it.label}${it.picture.groups.length}`);
    }
    expect([...counts].sort()).toEqual(["ladder3", "ladder4", "wall3", "wall4"]);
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
      const it = makeLabelItem(
        seed,
        { groups: "mixed", level: 3, mode: "recognise" },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
      expect(it.label).toBe(it.picture.formation);
      expect(it.subCase).toBe(FORMATIONS.indexOf(it.label));
      expect(it.options).toContain(it.label);
      expect(it.options).toHaveLength([0, 0, 2, 4, 3][it.picture.groups.length] ?? 0);
      seen.add(it.label);
    }
    expect(seen.size).toBe(FORMATIONS.length);
  });

  it("keeps clear margins, so no picture sits on a boundary between two labels", () => {
    for (const seed of SEEDS) {
      const it = makeLabelItem(
        seed,
        { groups: "mixed", level: 3, mode: "recognise" },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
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
      const it = makeLabelItem(
        seed,
        { groups: "3", level: 2, mode: "recognise" },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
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

describe("drills: labels, build mode", () => {
  const D = { groups: "mixed", level: 3, mode: "build" } as const;
  const item = (seed: number) => makeLabelItem(seed, D, DEFAULT_NAMES, DEFAULT_SOP);
  /** Ownship-relative frame: points in nm along (toward ownship) and across the item's threat axis. */
  const around = (it: ReturnType<typeof item>, pts: [number, number][]) => {
    const own = it.picture.world.own.jet.pos;
    const centre = fromPolar(own, it.threatAxisDeg + 180, 50);
    return pts.map(([along, across]) =>
      fromPolar(fromPolar(centre, it.threatAxisDeg, along), it.threatAxisDeg + 90, across),
    );
  };

  it("gives full marks for the picture the call came from", () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const it = item(seed);
      const g = gradeBuild(
        it,
        it.picture.groups.map((x) => x.pos),
      );
      expect(g.label).toBe(it.label);
      expect(g.correct).toBe(true);
      expect(g.score).toBe(100);
    }
  });

  it("marks the label and each called dimension", () => {
    let azimuth = 0;
    let vic = 0;
    for (const seed of SEEDS) {
      const it = item(seed);
      if (it.label === "azimuth2") {
        azimuth++;
        const wide = Math.round(it.dims.wideNm);
        // Right label and width.
        expect(
          gradeBuild(
            it,
            around(it, [
              [0, -wide / 2],
              [0, wide / 2],
            ]),
          ).score,
        ).toBe(100);
        // Right label, width 10 nm out: label points only.
        const off = gradeBuild(
          it,
          around(it, [
            [0, -(wide + 10) / 2],
            [0, (wide + 10) / 2],
          ]),
        );
        expect(off.labelOk).toBe(true);
        expect(off.wideOk).toBe(false);
        expect(off.deepOk).toBeNull();
        expect(off.score).toBe(60);
        expect(off.correct).toBe(false);
        // Drawn in range instead: no points.
        const wrong = gradeBuild(
          it,
          around(it, [
            [wide / 2, 0],
            [-wide / 2, 0],
          ]),
        );
        expect(wrong.label).toBe("range2");
        expect(wrong.score).toBe(0);
      }
      if (it.label === "vic") {
        vic++;
        const deep = Math.round(it.dims.deepNm);
        const wide = Math.round(it.dims.wideNm);
        const g = gradeBuild(
          it,
          around(it, [
            [deep / 2, 0],
            [-deep / 2, -wide / 2],
            [-deep / 2, wide / 2],
          ]),
        );
        expect(g.score).toBe(100);
        // Width right, depth far out: half the dimension points.
        const half = gradeBuild(
          it,
          around(it, [
            [(deep + 12) / 2, 0],
            [-(deep + 12) / 2, -wide / 2],
            [-(deep + 12) / 2, wide / 2],
          ]),
        );
        expect(half.labelOk).toBe(true);
        expect(half.score).toBe(80);
      }
    }
    expect(azimuth).toBeGreaterThan(5);
    expect(vic).toBeGreaterThan(5);
  });

  it("gives nothing until every group is placed", () => {
    const it = item(SEEDS[0] ?? 1);
    const g = gradeBuild(
      it,
      it.picture.groups.slice(1).map((x) => x.pos),
    );
    expect(g.label).toBeNull();
    expect(g.score).toBe(0);
  });

  it("splits mixed sets about half and half, and keeps the recognise key", () => {
    const builds = SEEDS.filter((s) => isBuildItem(s, "mixed")).length / SEEDS.length;
    expect(builds).toBeGreaterThan(0.35);
    expect(builds).toBeLessThan(0.65);
    expect(SEEDS.every((s) => isBuildItem(s, "build") && !isBuildItem(s, "recognise"))).toBe(true);
    expect(labelsSetKey({ groups: "mixed", level: 3, mode: "recognise" })).toBe("labels:mixed:L3");
    expect(labelsSetKey({ groups: "2", level: 2, mode: "build" })).toBe("labels:2:L2:build");
    expect(dimOk(15, 12)).toBe(true);
    expect(dimOk(16, 12)).toBe(false);
    expect(dimOk(30, 24)).toBe(true);
  });
});
