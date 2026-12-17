import { describe, expect, it } from "vitest";
import { subtitle } from "../src/drills/calls/script.ts";
import { focusDifficulty } from "../src/drills/focus.ts";
import {
  makeThreatCard,
  NOSE_MAX_DEG,
  parseBraaKey,
  sideOf,
  TAIL_MIN_DEG,
  THREAT_ASKS,
  type ThreatAskSetting,
  threatCardRange,
} from "../src/drills/gen/threat.ts";
import { difficultyStore } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP, threatRangeNm } from "../src/drills/settings/sop.ts";
import { threatCall } from "../src/drills/ui/ThreatDrill.tsx";
import {
  angleDiffDeg,
  aspectCall,
  cardinalDeg,
  fromPolar,
  polarOf,
  targetAspectDeg,
} from "../src/drills/world/geo.ts";
import { makeRng } from "../src/game/sim/rng.ts";

const even = THREAT_ASKS.map(() => 1);
const cards = (setting: ThreatAskSetting, n = 300, seed = 7) => {
  const rng = makeRng(seed);
  return Array.from({ length: n }, () => makeThreatCard(rng, DEFAULT_SOP, setting, even));
};

describe("sideOf", () => {
  it("splits the circle at the nose and tail limits", () => {
    expect(sideOf(0)).toBe("nose");
    expect(sideOf(NOSE_MAX_DEG - 1)).toBe("nose");
    expect(sideOf(-(NOSE_MAX_DEG - 1))).toBe("nose");
    expect(sideOf(NOSE_MAX_DEG + 1)).toBe("right");
    expect(sideOf(-(NOSE_MAX_DEG + 1))).toBe("left");
    expect(sideOf(TAIL_MIN_DEG + 1)).toBe("tail");
    expect(sideOf(-(TAIL_MIN_DEG + 1))).toBe("tail");
  });
});

describe("makeThreatCard", () => {
  it("always has the answer among the options, with no duplicates", () => {
    for (const c of cards("mixed")) {
      expect(c.options).toContain(c.answer);
      expect(new Set(c.options).size).toBe(c.options.length);
      expect(c.options.length).toBe(4);
    }
  });

  it("works the BRAA, side and aspect out from the bullseye positions", () => {
    const o = { x: 0, y: 0 };
    for (const c of cards("mixed")) {
      const me = fromPolar(o, c.own.bearingDeg, c.own.rangeNm);
      const them = fromPolar(o, c.group.bearingDeg, c.group.rangeNm);
      const p = polarOf(me, them);
      expect(Math.abs(angleDiffDeg(c.braa.bearingDeg, p.bearingDeg))).toBeLessThanOrEqual(1);
      expect(Math.abs(c.braa.rangeNm - p.rangeNm)).toBeLessThanOrEqual(0.5);
      expect(c.side).toBe(sideOf(angleDiffDeg(p.bearingDeg, c.own.hdgDeg)));
      const ta = targetAspectDeg(them, cardinalDeg(c.group.track), me);
      expect(c.aspect).toBe(aspectCall(ta, DEFAULT_SOP));
    }
  });

  it("keeps BRAA ranges usable and stays clear of the band edges", () => {
    const sop = DEFAULT_SOP;
    for (const c of cards("mixed")) {
      expect(c.braa.rangeNm).toBeGreaterThanOrEqual(10);
      expect(c.braa.rangeNm).toBeLessThanOrEqual(80);
      const off = Math.abs(c.offNoseDeg);
      expect(Math.abs(off - NOSE_MAX_DEG)).toBeGreaterThanOrEqual(6);
      expect(Math.abs(off - TAIL_MIN_DEG)).toBeGreaterThanOrEqual(6);
      for (const e of [sop.aspectHotMaxDeg, sop.aspectFlankMaxDeg, sop.aspectBeamMaxDeg]) {
        expect(Math.abs(c.aspectDeg - e)).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("makes BRAA distractors that differ clearly from the answer", () => {
    for (const c of cards("braa")) {
      const a = parseBraaKey(c.answer);
      for (const k of c.options) {
        if (k === c.answer) continue;
        const b = parseBraaKey(k);
        const far =
          Math.abs(angleDiffDeg(a.bearingDeg, b.bearingDeg)) >= 30 || Math.abs(a.rangeNm - b.rangeNm) >= 12;
        expect(far).toBe(true);
      }
    }
  });

  it("only asks what the setting allows", () => {
    for (const ask of THREAT_ASKS) {
      expect(new Set(cards(ask, 60).map((c) => c.ask))).toEqual(new Set([ask]));
    }
    expect(new Set(cards("mixed").map((c) => c.ask))).toEqual(new Set(THREAT_ASKS));
  });

  it("follows the weights when mixed", () => {
    const rng = makeRng(3);
    const w = [0, 0, 1];
    for (let i = 0; i < 40; i++) expect(makeThreatCard(rng, DEFAULT_SOP, "mixed", w).ask).toBe("aspect");
  });
});

describe("focusDifficulty for threat", () => {
  it("opens the ask setting when it would block the focused ask", () => {
    const d = structuredClone(difficultyStore.defaults);
    d.threat.ask = "braa";
    expect(focusDifficulty(d, { drill: "threat", subCase: THREAT_ASKS.indexOf("aspect") }).threat.ask).toBe(
      "mixed",
    );
    expect(focusDifficulty(d, { drill: "threat", subCase: THREAT_ASKS.indexOf("braa") }).threat.ask).toBe(
      "braa",
    );
    expect(d.threat.ask).toBe("braa");
  });
});

describe("threatCardRange", () => {
  it("keeps the group outside threat range, so a bullseye call is the right format", () => {
    for (const ct of [1, 2] as const) {
      const range = threatCardRange(DEFAULT_SOP, ct);
      expect(range[0]).toBeGreaterThan(threatRangeNm(DEFAULT_SOP, ct));
      const rng = makeRng(11);
      for (let i = 0; i < 400; i++) {
        const c = makeThreatCard(rng, DEFAULT_SOP, "mixed", even, range);
        expect(c.braa.rangeNm).toBeGreaterThanOrEqual(range[0]);
        expect(c.braa.rangeNm).toBeLessThanOrEqual(range[1]);
        expect(Math.abs(Math.abs(c.offNoseDeg) - NOSE_MAX_DEG)).toBeGreaterThanOrEqual(6);
        expect(Math.abs(Math.abs(c.offNoseDeg) - TAIL_MIN_DEG)).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe("threatCall", () => {
  it("is a bullseye call to your own flight for the card's group", () => {
    for (const c of cards("mixed", 20)) {
      const call = threatCall(DEFAULT_NAMES, c);
      expect(call.forOwnFlight).toBe(true);
      const text = subtitle(call);
      expect(text).toContain(DEFAULT_NAMES.flight);
      expect(text).toContain("SINGLE GROUP");
      expect(text).toContain(`TRACK ${c.group.track}`);
      expect(text).toContain(String(c.group.rangeNm));
    }
  });
});
