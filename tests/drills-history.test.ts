import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HISTORY_SETS,
  loadProgress,
  type Progress,
  recordSet,
  saveProgress,
} from "../src/drills/progress.ts";
import { trendPoints } from "../src/drills/ui/Trend.tsx";

const set = (score: number) => ({ items: 10, score, avgTimeS: 4, correct: 5 });

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("drills: set history", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the last sets per settings key, oldest first", () => {
    const p: Progress = { bests: {}, boxes: {}, history: {} };
    for (let i = 0; i < HISTORY_SETS + 3; i++) recordSet(p, "a", set(i));
    recordSet(p, "b", set(90));
    expect(p.history.a).toHaveLength(HISTORY_SETS);
    expect(p.history.a?.[0]).toBe(3);
    expect(p.history.a?.at(-1)).toBe(HISTORY_SETS + 2);
    expect(p.history.b).toEqual([90]);
    // A worse set still goes into the history, but not into the best.
    recordSet(p, "b", set(40));
    expect(p.history.b).toEqual([90, 40]);
    expect(p.bests.b?.score).toBe(90);
  });

  it("survives a save and load, dropping bad entries", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const p: Progress = { bests: {}, boxes: {}, history: { a: [50, 60] } };
    saveProgress(p);
    expect(loadProgress().history).toEqual({ a: [50, 60] });
    localStorage.setItem(
      "bvr-drills.progress.v1",
      JSON.stringify({ history: { a: [10, "x", 120, -1, 70], b: "no", c: [], d: Array(20).fill(5) } }),
    );
    const h = loadProgress().history;
    expect(h.a).toEqual([10, 70]);
    expect("b" in h || "c" in h).toBe(false);
    expect(h.d).toHaveLength(HISTORY_SETS);
  });

  it("loads older saves without a history", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    localStorage.setItem("bvr-drills.progress.v1", JSON.stringify({ bests: {}, boxes: { "x:0": 2 } }));
    const p = loadProgress();
    expect(p.history).toEqual({});
    expect(p.boxes["x:0"]).toBe(2);
  });

  it("draws higher scores higher, inside the box", () => {
    const pts = trendPoints([0, 100, 50])
      .split(" ")
      .map((s) => s.split(",").map(Number));
    expect(pts).toHaveLength(3);
    const ys = pts.map((p) => p[1] ?? 0);
    expect(ys[1]).toBeLessThan(ys[2] ?? 0);
    expect(ys[2]).toBeLessThan(ys[0] ?? 0);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(72);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(18);
    }
    expect(pts[0]?.[0]).toBeLessThan(pts[2]?.[0] ?? 0);
  });
});
