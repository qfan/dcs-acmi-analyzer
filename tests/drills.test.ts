import { describe, expect, it } from "vitest";
import { braaCall, bullseyeCall } from "../src/drills/calls/format.ts";
import { cacheKey, nameWords, numberWords, spokenWords, subtitle } from "../src/drills/calls/script.ts";
import { BREVITY, termsForTier } from "../src/drills/content/brevity.ts";
import { makeBraaItem } from "../src/drills/gen/braa.ts";
import { makeBullseyeItem } from "../src/drills/gen/bullseye.ts";
import { nextCallInPicture } from "../src/drills/gen/followUp.ts";
import { type MixedItem, makeMixedItem } from "../src/drills/gen/mixed.ts";
import { gradeBraa, gradeBullseyePlot, gradeBullseyeReverse } from "../src/drills/grade.ts";
import { recordItem, subCaseWeights } from "../src/drills/progress.ts";
import { pointScore, summarize } from "../src/drills/scoring.ts";
import { DEFAULT_DIFFICULTY } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";
import { mergeDefaults } from "../src/drills/settings/store.ts";
import { itemsPerSet, setKey } from "../src/drills/ui/CockpitDrill.tsx";
import { groupMembers, hostileGroupIds, nameGroup } from "../src/drills/world/controller.ts";
import {
  aspectCall,
  bearingText,
  cardinal8,
  distNm,
  fromPolar,
  polarOf,
  targetAspectDeg,
} from "../src/drills/world/geo.ts";
import { clusterGroups, groupView } from "../src/drills/world/groups.ts";
import {
  altitudeCoverageFt,
  frameTimeS,
  makeRadar,
  type RadarOptions,
  setScan,
  stepRadar,
} from "../src/drills/world/radar.ts";
import { addContact, hdgDeg, makeDrillWorld, stepWorld, takeSnapshot } from "../src/drills/world/world.ts";
import { FT, NM } from "../src/game/sim/atmosphere.ts";

const SOP = DEFAULT_SOP;
const NAMES = DEFAULT_NAMES;
const SEEDS = Array.from({ length: 60 }, (_, i) => 1000 + i * 37);

describe("drills: geometry (magnetic, flat earth)", () => {
  it("round-trips bearing and range", () => {
    for (const [b, r] of [
      [0, 10],
      [45, 33],
      [210, 26],
      [359, 80],
    ]) {
      const p = fromPolar({ x: 1000, y: -2000 }, b as number, r as number);
      const pol = polarOf({ x: 1000, y: -2000 }, p);
      expect(pol.bearingDeg).toBeCloseTo(b as number, 6);
      expect(pol.rangeNm).toBeCloseTo(r as number, 6);
    }
  });

  it("calls north 360 and pads bearings to three digits", () => {
    expect(bearingText(0)).toBe("360");
    expect(bearingText(359.6)).toBe("360");
    expect(bearingText(5)).toBe("005");
    expect(bearingText(210.4)).toBe("210");
  });

  it("splits target aspect into the SOP's bands", () => {
    expect(aspectCall(0, SOP)).toBe("HOT");
    expect(aspectCall(35, SOP)).toBe("HOT");
    expect(aspectCall(50, SOP)).toBe("FLANK");
    expect(aspectCall(95, SOP)).toBe("BEAM");
    expect(aspectCall(150, SOP)).toBe("DRAG");
    // A target flying straight at the viewer has 0 target aspect; flying away, 180.
    expect(targetAspectDeg({ x: 0, y: 10 * NM }, 180, { x: 0, y: 0, z: 0 })).toBeCloseTo(0, 6);
    expect(targetAspectDeg({ x: 0, y: 10 * NM }, 0, { x: 0, y: 0, z: 0 })).toBeCloseTo(180, 6);
    expect(targetAspectDeg({ x: 0, y: 10 * NM }, 90, { x: 0, y: 0, z: 0 })).toBeCloseTo(90, 6);
  });

  it("names eight-point tracks", () => {
    expect(cardinal8(0)).toBe("NORTH");
    expect(cardinal8(350)).toBe("NORTH");
    expect(cardinal8(140)).toBe("SOUTHEAST");
    expect(cardinal8(250)).toBe("WEST");
  });
});

describe("drills: call scripts and spoken form", () => {
  it("speaks numbers as a controller does", () => {
    expect(numberWords(26)).toEqual(["twenty", "six"]);
    expect(numberWords(100)).toEqual(["one", "hundred"]);
    expect(numberWords(115)).toEqual(["one", "hundred", "fifteen"]);
    expect(nameWords("VIPER 1-1")).toEqual(["viper", "one", "one"]);
    expect(nameWords("VIPER 1-1", "Viper one-one")).toEqual(["viper", "one", "one"]);
  });

  it("builds a bullseye call: subtitle, spoken words and a stable cache key", () => {
    const call = bullseyeCall(NAMES, {
      to: "VIPER 1",
      forOwnFlight: true,
      group: { name: "SINGLE GROUP", altK: 30, declaration: "HOSTILE", strength: 2, heavy: false },
      bullsBearingDeg: 210,
      bullsRangeNm: 26,
      track: "NORTH",
    });
    expect(subtitle(call)).toBe(
      "VIPER 1, DARKSTAR, SINGLE GROUP BULLSEYE 210, 26, 30 THOUSAND, TRACK NORTH, HOSTILE, 2 CONTACTS",
    );
    expect(spokenWords(call).join(" ")).toBe(
      "viper one darkstar single group bullseye two one zero twenty six thirty thousand track north hostile two contacts",
    );
    expect(cacheKey(call)).toBe(cacheKey({ ...call, id: "other" }));
  });

  it("builds a BRAA threat call", () => {
    const call = braaCall(NAMES, {
      to: "VIPER 1",
      forOwnFlight: true,
      threat: true,
      group: {
        name: "SINGLE GROUP",
        altK: 22,
        declaration: "HOSTILE",
        strength: 1,
        heavy: false,
        type: "FLANKER",
      },
      bearingDeg: 25,
      rangeNm: 24,
      aspect: "HOT",
    });
    expect(subtitle(call)).toBe("VIPER 1, DARKSTAR, THREAT BRAA 025, 24, 22 THOUSAND, HOT, HOSTILE, FLANKER");
  });
});

describe("drills: radar model", () => {
  const opts: RadarOptions = { elevationCoverage: true, azimuthLimits: true, instantScan: false };

  it("covers about 25,000 ft at 25 nm with 6 bars (the MQT rule of thumb)", () => {
    const r = makeRadar();
    setScan(r, { bars: 6, elevDeg: 0 });
    const [top, bottom] = altitudeCoverageFt(r, 0, 25);
    expect(top - bottom).toBeGreaterThan(23000);
    expect(top - bottom).toBeLessThan(27000);
  });

  it("takes longer per frame with more bars and a wider scan", () => {
    const r = makeRadar();
    setScan(r, { azWidthDeg: 40, bars: 2 });
    const small = frameTimeS(r);
    setScan(r, { azWidthDeg: 140, bars: 6 });
    expect(frameTimeS(r)).toBeGreaterThan(small * 5);
  });

  it("paints a contact the sweep passes inside the bars, and not one above them", () => {
    const w = makeDrillWorld({ x: 0, y: 0, altFt: 20000, hdgDeg: 0, mach: 0.8 });
    addContact(w, {
      id: "low",
      role: "hostile",
      groupId: "a",
      x: 0,
      y: 30 * NM,
      altFt: 20000,
      hdgDeg: 180,
      mach: 0.8,
    });
    addContact(w, {
      id: "high",
      role: "hostile",
      groupId: "b",
      x: 3 * NM,
      y: 30 * NM,
      altFt: 45000,
      hdgDeg: 180,
      mach: 0.8,
    });
    const r = makeRadar();
    setScan(r, { azWidthDeg: 60, bars: 4, elevDeg: 0 });
    for (let i = 0; i < 100; i++) stepRadar(r, w, 0.05, opts);
    expect(r.tracks.has("low")).toBe(true);
    expect(r.tracks.has("high")).toBe(false);
    // Tilting the antenna up to bracket 45k at 30 nm finds it.
    setScan(r, { elevDeg: 7.5 });
    for (let i = 0; i < 100; i++) stepRadar(r, w, 0.05, opts);
    expect(r.tracks.has("high")).toBe(true);
    // With elevation coverage off every contact in azimuth shows at once.
    const r2 = makeRadar();
    stepRadar(r2, w, 0.05, { elevationCoverage: false, azimuthLimits: true, instantScan: true });
    expect([...r2.tracks.keys()].sort()).toEqual(["high", "low"]);
  });

  it("does not paint contacts outside the scan width", () => {
    const w = makeDrillWorld({ x: 0, y: 0, altFt: 20000, hdgDeg: 0, mach: 0.8 });
    addContact(w, {
      id: "off",
      role: "hostile",
      groupId: "a",
      x: 30 * NM,
      y: 30 * NM,
      altFt: 20000,
      hdgDeg: 0,
      mach: 0.8,
    });
    const r = makeRadar();
    setScan(r, { azWidthDeg: 40, azCenterDeg: 0 });
    for (let i = 0; i < 100; i++) stepRadar(r, w, 0.05, opts);
    expect(r.tracks.has("off")).toBe(false);
    setScan(r, { azCenterDeg: 45 });
    for (let i = 0; i < 100; i++) stepRadar(r, w, 0.05, opts);
    expect(r.tracks.has("off")).toBe(true);
  });
});

describe("drills: world and groups", () => {
  it("flies scripts with the Trainer's flight model", () => {
    const w = makeDrillWorld({
      x: 0,
      y: 0,
      altFt: 20000,
      hdgDeg: 0,
      mach: 0.85,
      script: [{ atS: 1, hdgDeg: 90 }],
    });
    stepWorld(w, 30);
    expect(w.t).toBeCloseTo(30, 6);
    expect(hdgDeg(w.own.jet)).toBeCloseTo(90, 0);
    expect(w.own.jet.pos.x).toBeGreaterThan(1 * NM);
  });

  it("groups contacts by the SOP definition", () => {
    const w = makeDrillWorld({ x: 0, y: 0, altFt: 20000, hdgDeg: 0, mach: 0.8 });
    const add = (id: string, xNm: number, altFt: number) =>
      addContact(w, { id, role: "hostile", x: xNm * NM, y: 40 * NM, altFt, hdgDeg: 180, mach: 0.8 });
    add("a", 0, 20000);
    add("b", 2, 21000); // 2 nm, 1k ft: same group
    add("c", 8, 20000); // 6 nm from b: separate
    add("d", 9, 30000); // 1 nm from c but 10k ft higher: separate
    const groups = clusterGroups(["a", "b", "c", "d"], takeSnapshot(w), SOP).map((g) => g.sort().join(""));
    expect(groups.sort()).toEqual(["ab", "c", "d"]);
  });

  it("names a lone group SINGLE GROUP and an outer one by direction", () => {
    const snap = (pos: [number, number][]) => ({
      t: 0,
      pos: new Map(pos.map(([x, y], i) => [String(i), { x: x * NM, y: y * NM, z: 0 }])),
      hdgDeg: new Map(pos.map((_, i) => [String(i), 0])),
      speed: new Map(pos.map((_, i) => [String(i), 250])),
    });
    const s = snap([
      [0, 30],
      [0, 0],
    ]);
    const north = groupView(["0"], s);
    const south = groupView(["1"], s);
    expect(nameGroup(north, [])).toBe("SINGLE GROUP");
    expect(nameGroup(north, [south])).toBe("NORTH GROUP");
    expect(nameGroup(south, [north])).toBe("SOUTH GROUP");
  });
});

describe("drills: item generators", () => {
  it("bullseye calls match the controller's snapshot within rounding, and groups stay apart", () => {
    for (const seed of SEEDS) {
      const d = { ...DEFAULT_DIFFICULTY.bullseye, distractors: 2 as const };
      const item = makeBullseyeItem(seed, d, NAMES, SOP);
      const ids = groupMembers(item.world, item.targetGid);
      const g = groupView(ids, item.snap);
      const be = polarOf(item.world.bulls, g.pos);
      const segs = item.ownCall.segments;
      const bearing = segs.find((x) => x.kind === "bearing");
      const range = segs.find((x) => x.kind === "range");
      const alt = segs.find((x) => x.kind === "altitude");
      expect(
        bearing?.kind === "bearing" && Math.abs(((bearing.deg - be.bearingDeg + 540) % 360) - 180),
      ).toBeLessThanOrEqual(0.5);
      expect(range?.kind === "range" && Math.abs(range.nm - be.rangeNm)).toBeLessThanOrEqual(0.5);
      expect(alt?.kind === "altitude" && Math.abs(alt.k * 1000 - g.pos.z / FT)).toBeLessThanOrEqual(1000);
      // The generator's groups are the SOP's groups.
      const all = item.world.contacts.map((c) => c.id);
      expect(clusterGroups(all, item.snap, SOP).length).toBe(hostileGroupIds(item.world).length);
      const own = item.snap.pos.get("own");
      expect(own && distNm(own, g.pos)).toBeGreaterThanOrEqual(15);
      expect(own && distNm(own, g.pos)).toBeLessThanOrEqual(60);
    }
  });

  it("is reproducible from its seed", () => {
    const a = makeBullseyeItem(42, DEFAULT_DIFFICULTY.bullseye, NAMES, SOP);
    const b = makeBullseyeItem(42, DEFAULT_DIFFICULTY.bullseye, NAMES, SOP);
    expect(subtitle(a.ownCall)).toBe(subtitle(b.ownCall));
  });

  it("weights the bullseye octant toward weak sub-cases", () => {
    const weights = [0, 0, 0, 0, 0, 1, 0, 0];
    for (const seed of SEEDS.slice(0, 10)) {
      const item = makeBullseyeItem(seed, DEFAULT_DIFFICULTY.bullseye, NAMES, SOP, weights);
      expect(item.octant).toBe(5);
      const g = groupView(groupMembers(item.world, item.targetGid), item.snap);
      const b = polarOf(item.world.bulls, g.pos).bearingDeg;
      expect(b).toBeGreaterThanOrEqual(225 - 23);
      expect(b).toBeLessThanOrEqual(225 + 23);
    }
  });

  it("moves the world for the controller's delay only in moving modes", () => {
    const frozen = makeBullseyeItem(7, { ...DEFAULT_DIFFICULTY.bullseye, timeMode: "frozen" }, NAMES, SOP);
    expect(frozen.world.t).toBe(0);
    const live = makeBullseyeItem(
      7,
      { ...DEFAULT_DIFFICULTY.bullseye, timeMode: "realtime", controllerDelayS: 4 },
      NAMES,
      SOP,
    );
    expect(live.world.t).toBeCloseTo(4, 6);
    expect(live.snap.t).toBe(0);
  });

  it("adds a call to another flight in traffic mode", () => {
    const item = makeBullseyeItem(
      9,
      { ...DEFAULT_DIFFICULTY.bullseye, timeMode: "traffic", distractors: 1 },
      NAMES,
      SOP,
    );
    expect(item.calls.length).toBe(2);
    expect(item.calls.filter((c) => c.forOwnFlight)).toEqual([item.ownCall]);
    const other = item.calls.find((c) => !c.forOwnFlight);
    expect(other && subtitle(other)).toMatch(/^(DODGE 2|COLT 3), DARKSTAR, /);
  });

  it("BRAA items call the generated aspect band from ownship, in front of the nose", () => {
    for (const seed of SEEDS) {
      const item = makeBraaItem(seed, DEFAULT_DIFFICULTY.braa, NAMES, SOP, [1, 1, 1, 1]);
      const g = groupView(groupMembers(item.world, item.targetGid), item.snap);
      const own = item.snap.pos.get("own");
      if (!own) throw new Error("no ownship");
      const ta = targetAspectDeg(g.pos, g.hdgDeg, own);
      expect(item.aspect).toBe(aspectCall(ta, SOP));
      const off = polarOf(own, g.pos).bearingDeg - (item.snap.hdgDeg.get("own") ?? 0);
      expect(Math.abs(((off + 540) % 360) - 180)).toBeLessThanOrEqual(56);
      const words = subtitle(
        item.ownCall ?? item.calls[0] ?? { id: "", speaker: "aic", forOwnFlight: true, segments: [] },
      );
      const r = polarOf(own, g.pos).rangeNm;
      if (r <= SOP.threatRangeType1Nm - 1) expect(words).toContain("THREAT BRAA");
      if (r >= SOP.threatRangeType1Nm + 1) expect(words).not.toContain("THREAT");
    }
  });
});

describe("drills: grading", () => {
  it("scores a bullseye placement by distance, and a matching track as exact", () => {
    const item = makeBullseyeItem(11, DEFAULT_DIFFICULTY.bullseye, NAMES, SOP);
    const ids = groupMembers(item.world, item.targetGid);
    const g = groupView(ids, item.snap);
    const opts = { gradeAgainst: "call" as const, askTrack: false, repeats: 0 };
    expect(gradeBullseyePlot(item, { point: g.pos, trackId: null, track: null }, opts).score).toBe(100);
    expect(
      gradeBullseyePlot(item, { point: { x: 0, y: 0, z: 0 }, trackId: ids[0] ?? null, track: null }, opts)
        .score,
    ).toBe(100);
    const far = { x: g.pos.x + 8 * NM, y: g.pos.y, z: 0 };
    const off = gradeBullseyePlot(item, { point: far, trackId: null, track: null }, opts);
    expect(off.score).toBeLessThan(100);
    expect(off.score).toBeGreaterThan(0);
    expect(off.errNm).toBeCloseTo(8, 3);
    // The first say-again is free, later ones cost points.
    expect(
      gradeBullseyePlot(item, { point: g.pos, trackId: null, track: null }, { ...opts, repeats: 1 }).score,
    ).toBe(100);
    expect(
      gradeBullseyePlot(item, { point: g.pos, trackId: null, track: null }, { ...opts, repeats: 3 }).score,
    ).toBe(80);
    // Track follow-up counts for a fifth.
    const withTrack = gradeBullseyePlot(
      item,
      { point: g.pos, trackId: null, track: "NORTH" },
      { ...opts, askTrack: true },
    );
    expect(withTrack.score === 100 || withTrack.score === 80).toBe(true);
  });

  it("scores a reverse readout", () => {
    const item = makeBullseyeItem(12, DEFAULT_DIFFICULTY.bullseye, NAMES, SOP);
    const g = groupView(groupMembers(item.world, item.targetGid), takeSnapshot(item.world));
    const be = polarOf(item.world.bulls, g.pos);
    expect(gradeBullseyeReverse(item, Math.round(be.bearingDeg), Math.round(be.rangeNm)).score).toBe(100);
    expect(
      gradeBullseyeReverse(item, (Math.round(be.bearingDeg) + 180) % 360, Math.round(be.rangeNm)).score,
    ).toBe(0);
  });

  it("scores BRAA designation and aspect", () => {
    const item = makeBraaItem(13, DEFAULT_DIFFICULTY.braa, NAMES, SOP);
    const id = groupMembers(item.world, item.targetGid)[0] ?? null;
    expect(gradeBraa(item, { trackId: id, aspect: item.aspect }, SOP, 0)).toMatchObject({
      score: 100,
      correct: true,
    });
    const wrongAspect = item.aspect === "HOT" ? "DRAG" : "HOT";
    expect(gradeBraa(item, { trackId: id, aspect: wrongAspect }, SOP, 0).score).toBe(60);
    expect(gradeBraa(item, { trackId: "nope", aspect: item.aspect }, SOP, 0).score).toBe(40);
  });

  it("summarizes a set and keeps point scores in range", () => {
    expect(pointScore(0, 1)).toBe(100);
    expect(pointScore(50, 1)).toBe(0);
    const s = summarize([
      { score: 100, timeS: 2, subCase: 0, correct: true },
      { score: 50, timeS: 4, subCase: 1, correct: false },
    ]);
    expect(s).toEqual({ items: 2, score: 75, avgTimeS: 3, correct: 1 });
  });
});

describe("drills: settings and progress", () => {
  it("merges saved settings over defaults, dropping unknown keys and wrong types", () => {
    const merged = mergeDefaults(DEFAULT_SOP, { groupRangeNm: 5, meldRangeNm: "40", bogus: 1 });
    expect(merged.groupRangeNm).toBe(5);
    expect(merged.meldRangeNm).toBe(DEFAULT_SOP.meldRangeNm);
    expect("bogus" in merged).toBe(false);
    expect(mergeDefaults(DEFAULT_DIFFICULTY, null)).toEqual(DEFAULT_DIFFICULTY);
    const d = mergeDefaults(DEFAULT_DIFFICULTY, { bullseye: { level: 3 } });
    expect(d.bullseye.level).toBe(3);
    expect(d.bullseye.timeMode).toBe("frozen");
  });

  it("follows the agreed source order for defaults", () => {
    // AIC briefs: 3 nm groups; BVR deck over MQT: 5°/5 nm correlation, commit 50 nm, tactical 45 nm.
    expect(SOP.groupRangeNm).toBe(3);
    expect(SOP.correlationDeg).toBe(5);
    expect(SOP.correlationNm).toBe(5);
    expect(SOP.commitRangeNm).toBe(50);
    expect(SOP.tacRangeNm).toBe(45);
  });

  it("leans toward missed sub-cases", () => {
    const p = { bests: {}, boxes: {}, history: {} };
    recordItem(p, "x", { score: 0, timeS: 1, subCase: 2, correct: false });
    recordItem(p, "x", { score: 100, timeS: 1, subCase: 0, correct: true });
    const w = subCaseWeights(p, "x", 3);
    expect(w[2]).toBeGreaterThan(w[1] ?? 0);
    expect(w[1]).toBeGreaterThan(w[0] ?? 0);
  });

  it("has unique brevity terms in every tier", () => {
    expect(new Set(BREVITY.map((b) => b.term)).size).toBe(BREVITY.length);
    expect(termsForTier(1).length).toBeGreaterThanOrEqual(4);
    expect(termsForTier(3).length).toBe(BREVITY.length);
  });
});

describe("drills: mixed calls", () => {
  const mixedD = (pct: number) => ({ ...DEFAULT_DIFFICULTY.mixed, bullseyePct: pct });

  it("follows the bullseye share, at the ends exactly and in between roughly", () => {
    const kinds = (pct: number) => SEEDS.map((s) => makeMixedItem(s, mixedD(pct), NAMES, SOP).kind);
    expect(kinds(0).every((k) => k === "braa")).toBe(true);
    expect(kinds(100).every((k) => k === "bullseye")).toBe(true);
    const half = kinds(50).filter((k) => k === "bullseye").length / SEEDS.length;
    expect(half).toBeGreaterThan(0.25);
    expect(half).toBeLessThan(0.75);
  });

  it("calls groups inside threat range as THREAT BRAA, and those outside by bullseye", () => {
    const threat = SOP.threatRangeType1Nm;
    for (const seed of SEEDS) {
      const m = makeMixedItem(seed, mixedD(50), NAMES, SOP);
      const own = m.item.snap.pos.get("own");
      if (!own) throw new Error("no ownship");
      const g = groupView(groupMembers(m.item.world, m.item.targetGid), m.item.snap);
      const r = polarOf(own, g.pos).rangeNm;
      const words = subtitle(m.item.ownCall ?? { id: "", speaker: "aic", forOwnFlight: true, segments: [] });
      if (m.kind === "braa") {
        expect(r).toBeLessThan(threat);
        expect(words).toContain("THREAT BRAA");
      } else {
        expect(r).toBeGreaterThan(threat);
        expect(words).toContain("BULLSEYE");
        expect(words).not.toContain("THREAT");
      }
    }
  });

  it("is reproducible from its seed", () => {
    const a = makeMixedItem(77, mixedD(0), NAMES, SOP);
    const b = makeMixedItem(77, mixedD(0), NAMES, SOP);
    expect(subtitle(a.item.ownCall ?? { id: "", speaker: "aic", forOwnFlight: true, segments: [] })).toBe(
      subtitle(b.item.ownCall ?? { id: "", speaker: "aic", forOwnFlight: true, segments: [] }),
    );
  });

  it("gives each mixed setting its own personal best", () => {
    const d = { ...DEFAULT_DIFFICULTY, mixed: mixedD(70) };
    expect(setKey("mixed", d)).toBe("mixed:70:L3:flat:frozen");
    expect(setKey("mixed", { ...d, mixed: mixedD(30) })).not.toBe(setKey("mixed", d));
  });
});

describe("drills: several calls on one picture", () => {
  const withCalls = <T extends { distractors: number }>(d: T, n: 1 | 2 | 3 | 4) => ({
    ...d,
    callsPerPicture: n,
    distractors: d.distractors + n - 1,
  });

  function runPicture(kind: "bullseye" | "braa" | "mixed", seed: number, n: 1 | 2 | 3 | 4) {
    const base =
      kind === "bullseye"
        ? withCalls(DEFAULT_DIFFICULTY.bullseye, n)
        : kind === "braa"
          ? withCalls(DEFAULT_DIFFICULTY.braa, n)
          : withCalls(DEFAULT_DIFFICULTY.mixed, n);
    let cur: MixedItem =
      kind === "bullseye"
        ? { kind, item: makeBullseyeItem(seed, base as typeof DEFAULT_DIFFICULTY.bullseye, NAMES, SOP) }
        : kind === "braa"
          ? { kind, item: makeBraaItem(seed, base as typeof DEFAULT_DIFFICULTY.braa, NAMES, SOP) }
          : makeMixedItem(seed, base as typeof DEFAULT_DIFFICULTY.mixed, NAMES, SOP);
    const items = [cur];
    const called = [cur.item.targetGid];
    for (let k = 1; k < n; k++) {
      const next = nextCallInPicture(
        cur,
        called,
        kind,
        seed + k,
        { ...base, distractors: 1 },
        NAMES,
        SOP,
        50,
      );
      if (!next) break;
      items.push(next);
      called.push(next.item.targetGid);
      cur = next;
    }
    return items;
  }

  it("calls a different group each time, on the same world", () => {
    for (const kind of ["bullseye", "braa", "mixed"] as const) {
      let full = 0;
      for (const seed of SEEDS) {
        const items = runPicture(kind, seed, 3);
        if (items.length === 3) full++;
        const gids = items.map((i) => i.item.targetGid);
        expect(new Set(gids).size).toBe(gids.length);
        for (const i of items) expect(i.item.world).toBe(items[0]?.item.world);
      }
      // Almost every picture has room for all its calls.
      expect(full / SEEDS.length).toBeGreaterThan(0.9);
    }
  });

  it("keeps ownship and the bullseye still in the frozen mode", () => {
    const items = runPicture("bullseye", 31, 4);
    const own0 = items[0]?.item.snap.pos.get("own");
    for (const i of items) expect(i.item.snap.pos.get("own")).toEqual(own0);
  });

  it("mixed follow-ups use the call that fits each group's range", () => {
    const threat = SOP.threatRangeType1Nm;
    for (const seed of SEEDS) {
      for (const m of runPicture("mixed", seed, 4).slice(1)) {
        const own = m.item.snap.pos.get("own");
        if (!own) throw new Error("no ownship");
        const g = groupView(groupMembers(m.item.world, m.item.targetGid), m.item.snap);
        const r = polarOf(own, g.pos).rangeNm;
        if (m.kind === "braa") expect(r).toBeLessThan(threat);
        else expect(r).toBeGreaterThan(threat);
      }
    }
  });

  it("BRAA follow-ups stay in front of the nose, where the radar can find them", () => {
    for (const seed of SEEDS) {
      for (const m of runPicture("braa", seed, 4)) {
        const own = m.item.snap.pos.get("own");
        if (!own) throw new Error("no ownship");
        const g = groupView(groupMembers(m.item.world, m.item.targetGid), m.item.snap);
        const off = polarOf(own, g.pos).bearingDeg - (m.item.snap.hdgDeg.get("own") ?? 0);
        expect(Math.abs(((off + 540) % 360) - 180)).toBeLessThanOrEqual(61);
      }
    }
  });

  it("sizes sets so pictures come out whole and keys bests by calls per picture", () => {
    expect(itemsPerSet(1)).toBe(10);
    expect(itemsPerSet(2)).toBe(10);
    expect(itemsPerSet(3)).toBe(12);
    expect(itemsPerSet(4)).toBe(12);
    const d = { ...DEFAULT_DIFFICULTY, braa: { ...DEFAULT_DIFFICULTY.braa, callsPerPicture: 3 as const } };
    expect(setKey("braa", d)).toBe("braa:braa:flat:frozen:x3");
    expect(setKey("braa", DEFAULT_DIFFICULTY)).toBe("braa:braa:flat:frozen");
  });
});
