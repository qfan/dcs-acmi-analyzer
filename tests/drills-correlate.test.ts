import { describe, expect, it } from "vitest";
import { subtitle } from "../src/drills/calls/script.ts";
import {
  CORRELATE_CASES,
  contactOffset,
  correlateCorrect,
  gradeMeld,
  MELD_OPTS,
  makeCorrelateItem,
  misSetScan,
  nearestToCall,
  offsetFromCall,
} from "../src/drills/gen/correlate.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP, type SopProfile, threatRangeNm } from "../src/drills/settings/sop.ts";
import { groupMembers } from "../src/drills/world/controller.ts";
import { angleDiffDeg, fromPolar, polarOf } from "../src/drills/world/geo.ts";
import { inVolume, lineOfSight, makeRadar, setScan } from "../src/drills/world/radar.ts";
import { makeRng } from "../src/game/sim/rng.ts";

const SEEDS = Array.from({ length: 300 }, (_, i) => 4100 + i * 53);
const D = { readouts: true, meld: false };

describe("drills: correlate", () => {
  it("measures a point against the call, with signs", () => {
    const own = { x: 0, y: 0 };
    const p = fromPolar(own, 194, 33);
    const o = offsetFromCall(own, p, 191, 31, DEFAULT_SOP);
    expect(o.dBearingDeg).toBeCloseTo(3, 6);
    expect(o.dRangeNm).toBeCloseTo(2, 6);
    expect(o.inside).toBe(true);
    // Across north: 358 against a call of 004 is 6° left, outside 5°.
    const q = offsetFromCall(own, fromPolar(own, 358, 30), 4, 30, DEFAULT_SOP);
    expect(q.dBearingDeg).toBeCloseTo(-6, 6);
    expect(q.inside).toBe(false);
    // Range alone can put it outside.
    expect(offsetFromCall(own, fromPolar(own, 191, 37), 191, 31, DEFAULT_SOP).inside).toBe(false);
  });

  it("builds clear-cut items for every case", () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const it = makeCorrelateItem(seed, D, DEFAULT_NAMES, DEFAULT_SOP);
      seen.add(it.kind);
      const w = it.world;
      const sop = DEFAULT_SOP;
      // Inside: every member of the called group, and nothing else.
      for (const c of w.contacts) {
        const off = contactOffset(it, c.id, sop);
        expect(off).not.toBeNull();
        if (!off) continue;
        expect(off.inside).toBe(c.groupId === it.targetGid);
      }
      if (it.kind === "clean") {
        expect(it.targetGid).toBeNull();
        expect(groupMembers(w, "g1")).toEqual([]);
        expect(correlateCorrect(it, "clean")).toBe(true);
        for (const c of w.contacts) expect(correlateCorrect(it, c.id)).toBe(false);
      } else {
        expect(it.targetGid).toBe("g1");
        expect(correlateCorrect(it, "clean")).toBe(false);
        for (const c of w.contacts) expect(correlateCorrect(it, c.id)).toBe(c.groupId === "g1");
      }
      if (it.kind === "nearMiss") expect(it.decoyGid).toBe("g2");
      // A near miss is outside by a margin, in bearing or in range, never by a hair.
      if (it.decoyGid)
        for (const id of groupMembers(w, it.decoyGid)) {
          const off = contactOffset(it, id, sop);
          if (!off) continue;
          const outB = Math.abs(off.dBearingDeg) - sop.correlationDeg;
          const outR = Math.abs(off.dRangeNm) - sop.correlationNm;
          expect(Math.max(outB, outR)).toBeGreaterThanOrEqual(1.5);
        }
      // Everything is in front, on the 80 nm scale.
      const hdg = polarOf(
        { x: 0, y: 0 },
        { x: Math.sin(w.own.jet.hdg), y: Math.cos(w.own.jet.hdg) },
      ).bearingDeg;
      for (const c of w.contacts) {
        const pol = polarOf(w.own.jet.pos, c.jet.pos);
        expect(pol.rangeNm).toBeLessThanOrEqual(75);
        expect(Math.abs(angleDiffDeg(pol.bearingDeg, hdg))).toBeLessThanOrEqual(65);
      }
    }
    expect([...seen].sort()).toEqual([...CORRELATE_CASES].sort());
  });

  it("calls the bearing and range it says it called", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const it = makeCorrelateItem(seed, D, DEFAULT_NAMES, DEFAULT_SOP);
      const text = subtitle(it.call);
      expect(text).toContain(
        `BRAA ${String(it.calledBearingDeg === 0 ? 360 : it.calledBearingDeg).padStart(3, "0")}`,
      );
      expect(text).toContain(`${it.calledRangeNm}`);
      // Inside threat range the controller makes a THREAT call.
      expect(text.includes("THREAT")).toBe(
        it.calledRangeNm <= threatRangeNm(DEFAULT_SOP, DEFAULT_NAMES.controlType),
      );
    }
  });

  it("follows the SOP tolerance", () => {
    const wide: SopProfile = { ...DEFAULT_SOP, correlationDeg: 10, correlationNm: 10 };
    for (const seed of SEEDS.slice(0, 80)) {
      const it = makeCorrelateItem(seed, D, DEFAULT_NAMES, wide);
      for (const c of it.world.contacts)
        expect(contactOffset(it, c.id, wide)?.inside).toBe(c.groupId === it.targetGid);
    }
  });

  it("weights the cases and names the nearest contact on a clean item", () => {
    let clean = 0;
    for (const seed of SEEDS.slice(0, 100)) {
      const it = makeCorrelateItem(seed, D, DEFAULT_NAMES, DEFAULT_SOP, [0, 0, 1]);
      expect(it.kind).toBe("clean");
      const n = nearestToCall(it, DEFAULT_SOP);
      expect(n).not.toBeNull();
      expect(n?.off.inside).toBe(false);
      if (it.decoyGid && n) {
        clean++;
        expect(it.world.contacts.find((c) => c.id === n.id)?.groupId).toBe(it.decoyGid);
      }
    }
    expect(clean).toBeGreaterThan(50);
  });

  it("starts the meld with the called group out of coverage, and grades the scan", () => {
    const hows = new Set<string>();
    let n = 0;
    for (const seed of SEEDS.slice(0, 120)) {
      const it = makeCorrelateItem(seed, D, DEFAULT_NAMES, DEFAULT_SOP);
      if (!it.targetGid) continue;
      n++;
      const radar = makeRadar();
      hows.add(misSetScan(makeRng(seed + 1), it, radar)); // as the drill does
      const ids = groupMembers(it.world, it.targetGid);
      const members = it.world.contacts.filter((c) => ids.includes(c.id));
      expect(members.some((c) => inVolume(radar, it.world, c.jet.pos, MELD_OPTS))).toBe(false);
      expect(radar.tracks.size).toBe(0);
      const before = gradeMeld(it, radar, it.calledRangeNm - 1.5);
      expect(before.inside).toBe(0);
      expect(before.cursorOk).toBe(true);
      expect(before.score).toBe(30);

      // The fix: antenna on the group's elevation angle, scan centred on its azimuth.
      const lead = members[0];
      if (!lead) throw new Error("no lead");
      const los = lineOfSight(it.world, lead.jet.pos);
      setScan(radar, { elevDeg: los.elDeg, azCenterDeg: los.azDeg });
      const after = gradeMeld(it, radar, it.calledRangeNm - 1.5);
      expect(after.inside).toBe(after.members);
      expect(after.score).toBe(100);
      // The coverage at the called range brackets the called altitude.
      expect(after.bottomFt).toBeLessThan(it.calledAltFt);
      expect(after.topFt).toBeGreaterThan(it.calledAltFt);
      expect(after.groupAzDeg).toBeGreaterThanOrEqual(after.azLimitsDeg[0]);
      expect(after.groupAzDeg).toBeLessThanOrEqual(after.azLimitsDeg[1]);
      // The cursor past the called range, or too far short of it, loses its 30.
      expect(gradeMeld(it, radar, it.calledRangeNm + 2).cursorOk).toBe(false);
      expect(gradeMeld(it, radar, it.calledRangeNm - 6).cursorOk).toBe(false);
      expect(gradeMeld(it, radar, it.calledRangeNm + 2).score).toBe(70);
    }
    expect(n).toBeGreaterThan(40);
    expect([...hows].sort()).toEqual(["azimuth", "both", "elevation"]);
  });
});
