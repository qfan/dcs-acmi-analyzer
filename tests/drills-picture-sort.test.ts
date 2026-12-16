import { describe, expect, it } from "vitest";
import { subtitle } from "../src/drills/calls/script.ts";
import {
  FORMATIONS,
  gradePicture,
  makePictureItem,
  minGroupSpacingNm,
  pictureAnswer,
} from "../src/drills/gen/picture.ts";
import {
  elementCallsign,
  gradeSort,
  makeSortItem,
  SORT_CASES,
  type SortContact,
  type SortSituation,
  solveSort,
} from "../src/drills/gen/sort.ts";
import { DEFAULT_DIFFICULTY } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";
import { hostileGroupIds } from "../src/drills/world/controller.ts";
import { distNm, polarOf } from "../src/drills/world/geo.ts";
import { clusterGroups } from "../src/drills/world/groups.ts";

const SEEDS = Array.from({ length: 80 }, (_, i) => 500 + i * 41);
const PIC = DEFAULT_DIFFICULTY.picture;

describe("drills: picture", () => {
  it("builds 2- or 3-group pictures whose groups stay apart and match the call", () => {
    for (const seed of SEEDS) {
      const it = makePictureItem(seed, PIC, DEFAULT_NAMES, DEFAULT_SOP);
      const n = it.groups.length;
      expect(FORMATIONS.indexOf(it.formation)).toBe(it.subCase);
      expect(n === 2 || n === 3).toBe(true);
      expect(hostileGroupIds(it.world)).toHaveLength(n);
      // The SOP grouping finds the same number of groups as the controller calls.
      const ids = it.world.contacts.map((c) => c.id);
      expect(clusterGroups(ids, it.snap, DEFAULT_SOP)).toHaveLength(n);
      expect(minGroupSpacingNm(it)).toBeGreaterThan(8);
      // Unique names, and the call says each one, leading edge first.
      const names = it.groups.map((g) => g.facts.name);
      expect(new Set(names).size).toBe(n);
      const sub = subtitle(it.call);
      expect(sub).toContain(`PICTURE, ${n} GROUPS`);
      let at = 0;
      for (const g of it.groups) {
        const k = sub.indexOf(`${g.facts.name} BULLSEYE`, at);
        expect(k).toBeGreaterThan(at - 1);
        at = k;
      }
    }
  });

  it("names groups by range along the threat axis and by side across it", () => {
    for (const seed of SEEDS) {
      const it = makePictureItem(seed, PIC, DEFAULT_NAMES, DEFAULT_SOP);
      const own = it.world.own.jet.pos;
      const lead = it.groups.find((g) => g.facts.name === "LEAD GROUP");
      const trail = it.groups.find((g) => g.facts.name === "TRAIL GROUP");
      if (lead && trail) expect(distNm(own, lead.pos)).toBeLessThan(distNm(own, trail.pos));
      // A NORTH group really is north of its SOUTH partner (same for east/west).
      const find = (side: string) => it.groups.find((g) => g.facts.name.startsWith(`${side} `));
      const north = find("NORTH");
      const south = find("SOUTH");
      if (north && south) expect(north.pos.y).toBeGreaterThan(south.pos.y);
      const east = find("EAST");
      const west = find("WEST");
      if (east && west) expect(east.pos.x).toBeGreaterThan(west.pos.x);
    }
  });

  it("asks questions with one clear answer", () => {
    for (const seed of SEEDS) {
      const it = makePictureItem(seed, PIC, DEFAULT_NAMES, DEFAULT_SOP);
      expect(it.question).not.toBeNull();
      const a = it.groups[it.answerIndex ?? -1];
      expect(a).toBeDefined();
      if (!a) continue;
      if (it.question === "heavy") expect(it.groups.filter((g) => g.facts.heavy)).toEqual([a]);
      if (it.question === "highest")
        for (const g of it.groups) if (g !== a) expect(a.facts.altK).toBeGreaterThan(g.facts.altK + 3);
      if (it.question === "closest") {
        const own = it.world.own.jet.pos;
        for (const g of it.groups)
          if (g !== a) expect(distNm(own, g.pos) - distNm(own, a.pos)).toBeGreaterThan(2.9);
      }
      expect(pictureAnswer(it.groups, it.question ?? "highest", it.world.own.jet.pos)).toBe(it.answerIndex);
    }
  });

  it("follows the group-count setting and can skip the question", () => {
    for (const seed of SEEDS.slice(0, 20)) {
      expect(makePictureItem(seed, { ...PIC, groups: "2" }, DEFAULT_NAMES, DEFAULT_SOP).groups).toHaveLength(
        2,
      );
      const three = makePictureItem(
        seed,
        { ...PIC, groups: "3", question: false },
        DEFAULT_NAMES,
        DEFAULT_SOP,
      );
      expect(three.groups).toHaveLength(3);
      expect(three.question).toBeNull();
    }
  });

  it("grades placement per group and the question", () => {
    const it = makePictureItem(77, PIC, DEFAULT_NAMES, DEFAULT_SOP);
    const exact = it.groups.map((g) => ({ point: g.pos, trackId: null }));
    const all = gradePicture(it, exact, it.answerIndex, 0);
    expect(all.score).toBe(100);
    expect(all.correct).toBe(true);
    // Markers swapped between two groups: both miss.
    const swapped = [exact[1] ?? null, exact[0] ?? null, ...exact.slice(2)];
    const sw = gradePicture(it, swapped, it.answerIndex, 0);
    expect(sw.correct).toBe(false);
    expect(sw.perGroup[0]?.score).toBeLessThan(70);
    // Wrong question answer: placement 70% of the score.
    const wrongQ = gradePicture(it, exact, ((it.answerIndex ?? 0) + 1) % it.groups.length, 0);
    expect(wrongQ.score).toBe(70);
    expect(wrongQ.correct).toBe(false);
    // Question only.
    expect(gradePicture(it, null, it.answerIndex, 0).score).toBe(100);
  });
});

const c = (id: string, azDeg: number, rangeNm: number, altFt: number): SortContact => ({
  id,
  azDeg,
  rangeNm,
  altFt,
});
const sit = (p: Partial<SortSituation> & Pick<SortSituation, "sortCase" | "contacts">): SortSituation => ({
  role: "lead",
  partnerSaid: null,
  ...p,
});

describe("drills: sort contract", () => {
  it("azimuth: lead left, wing right, no comm", () => {
    const cs = [c("a", 4, 20, 20000), c("b", -3, 21, 21000)];
    expect(solveSort(sit({ sortCase: "azimuth", contacts: cs }))).toEqual({ shoot: ["b"], comm: "NONE" });
    expect(solveSort(sit({ sortCase: "azimuth", contacts: cs, role: "wing" }))).toEqual({
      shoot: ["a"],
      comm: "NONE",
    });
  });

  it("range: lead takes the lead contact and directs; wing takes trail and answers", () => {
    const cs = [c("far", 1, 24, 20000), c("near", 1.2, 21, 20000)];
    expect(solveSort(sit({ sortCase: "range", contacts: cs }))).toEqual({
      shoot: ["near"],
      comm: "SORT RANGE",
    });
    expect(
      solveSort(sit({ sortCase: "range", contacts: cs, role: "wing", partnerSaid: "SORT RANGE" })),
    ).toEqual({
      shoot: ["far"],
      comm: "SORTED TRAIL",
    });
  });

  it("altitude: lead high, wing low", () => {
    const cs = [c("lo", 0, 20, 15000), c("hi", 0.2, 20.1, 22000)];
    expect(solveSort(sit({ sortCase: "altitude", contacts: cs })).shoot).toEqual(["hi"]);
    expect(solveSort(sit({ sortCase: "altitude", contacts: cs, role: "wing" })).shoot).toEqual(["lo"]);
  });

  it("single contact: wing shoots, lead holds; agree with 'same'", () => {
    const cs = [c("x", 0, 20, 20000)];
    expect(solveSort(sit({ sortCase: "single", contacts: cs }))).toEqual({ shoot: [], comm: "SINGLE ONLY" });
    expect(
      solveSort(sit({ sortCase: "single", contacts: cs, role: "wing", partnerSaid: "SINGLE ONLY" })),
    ).toEqual({
      shoot: ["x"],
      comm: "SAME",
    });
  });

  it("strength 3: lead the two left, wing the right", () => {
    const cs = [c("m", 0, 20, 20000), c("r", 4, 20, 20000), c("l", -4, 20, 20000)];
    expect(solveSort(sit({ sortCase: "strength3", contacts: cs })).shoot).toEqual(["l", "m"]);
    expect(solveSort(sit({ sortCase: "strength3", contacts: cs, role: "wing" })).shoot).toEqual(["r"]);
  });

  it("he who sees two shoots two, he who sees one shoots none", () => {
    const two = [c("a", -3, 20, 20000), c("b", 3, 20, 20000)];
    expect(
      solveSort(sit({ sortCase: "sees2", contacts: two, partnerSaid: "SINGLE ONLY" })).shoot.sort(),
    ).toEqual(["a", "b"]);
    expect(
      solveSort(sit({ sortCase: "sees1", contacts: [c("a", 0, 20, 20000)], partnerSaid: "STRENGTH 2" })),
    ).toEqual({
      shoot: [],
      comm: "NONE",
    });
  });

  it("generates each case with geometry that fits it", () => {
    const d = DEFAULT_DIFFICULTY.sort;
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const it = makeSortItem(seed, d, DEFAULT_NAMES);
      const s = it.situation;
      seen.add(s.sortCase);
      expect(SORT_CASES.indexOf(s.sortCase)).toBe(it.subCase);
      const cs = s.contacts;
      // Every contact the player sees is in the world, at the stated azimuth and range.
      for (const k of cs) {
        const w = it.world.contacts.find((x) => x.id === k.id);
        expect(w).toBeDefined();
        if (!w) continue;
        expect(polarOf(it.world.own.jet.pos, w.jet.pos).rangeNm).toBeCloseTo(k.rangeNm, 3);
      }
      const azSep = cs.length === 2 ? Math.abs((cs[0]?.azDeg ?? 0) - (cs[1]?.azDeg ?? 0)) : 0;
      if (s.sortCase === "azimuth" || s.sortCase === "sees2") expect(azSep).toBeGreaterThan(4);
      if (s.sortCase === "range" || s.sortCase === "altitude") expect(azSep).toBeLessThan(1);
      if (s.sortCase === "sees1") expect(it.hiddenIds).toHaveLength(1);
      if (s.sortCase === "strength3") expect(cs).toHaveLength(3);
      // A partner call exactly when the case needs one.
      expect(!!it.partnerCall).toBe(s.partnerSaid !== null);
      // Grading the solution gives full marks.
      expect(gradeSort(it, it.solution.shoot, it.solution.comm, false).score).toBe(100);
      expect(gradeSort(it, it.solution.shoot, it.solution.comm, true).score).toBe(0);
    }
    expect(seen.size).toBe(SORT_CASES.length);
    for (const seed of SEEDS.slice(0, 30))
      expect(["azimuth", "range", "altitude"]).toContain(
        makeSortItem(seed, { ...d, cases: "basic" }, DEFAULT_NAMES).situation.sortCase,
      );
  });

  it("names the element's fighters from the flight callsign", () => {
    expect(elementCallsign("VIPER 1", "lead")).toBe("VIPER 1-1");
    expect(elementCallsign("VIPER 1", "wing")).toBe("VIPER 1-2");
  });
});
