import { describe, expect, it } from "vitest";
import { type Backup, makeBackup, parseBackup } from "../src/drills/backup.ts";
import { DEFAULT_DIFFICULTY, DEFAULT_VOICE } from "../src/drills/settings/difficulty.ts";
import { DEFAULT_NAMES } from "../src/drills/settings/names.ts";
import { DEFAULT_SOP } from "../src/drills/settings/sop.ts";

const sample = (): Backup => ({
  progress: {
    bests: { labels: { score: 88, avgTimeS: 4.2, at: "2026-12-16T21:00:00.000Z" } },
    boxes: { "labels:3": 1, "sort:0": 4 },
    history: { labels: [70, 80, 88] },
  },
  sop: { ...structuredClone(DEFAULT_SOP) },
  names: { ...structuredClone(DEFAULT_NAMES), flight: "VIPER" },
  difficulty: structuredClone(DEFAULT_DIFFICULTY),
  voice: { ...structuredClone(DEFAULT_VOICE), subtitles: true },
});

describe("drills: backup", () => {
  it("round-trips progress and settings", () => {
    const b = sample();
    expect(parseBackup(makeBackup(b))).toEqual(b);
  });

  it("refuses files that aren't a drills backup, or are from a newer version", () => {
    expect(parseBackup("not json")).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "other", version: 1 }))).toBeNull();
    expect(parseBackup(JSON.stringify({ app: "bvr-drills", version: 99 }))).toBeNull();
    expect(parseBackup("[]")).toBeNull();
  });

  it("fills missing parts with defaults and drops malformed progress entries", () => {
    const b = parseBackup(
      JSON.stringify({
        app: "bvr-drills",
        version: 1,
        progress: { boxes: { "sort:1": 2, "sort:2": 9, "sort:3": "x" }, bests: { a: { score: "high" } } },
      }),
    );
    expect(b?.progress).toEqual({ bests: {}, boxes: { "sort:1": 2 }, history: {} });
    expect(b?.names).toEqual(DEFAULT_NAMES);
    expect(b?.difficulty).toEqual(DEFAULT_DIFFICULTY);
  });
});
