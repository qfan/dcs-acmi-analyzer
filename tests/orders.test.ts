import { describe, expect, it } from "vitest";
import { checkCommand, MAX_STEER_LABEL } from "../src/game/sim/orders.ts";
import { DEFAULT_PARAMS } from "../src/game/sim/params.ts";
import { buildMultiplayer } from "../src/game/sim/scenarios.ts";
import { command, step } from "../src/game/sim/world.ts";

const fight = () => buildMultiplayer("2v2", DEFAULT_PARAMS, 25000, 7, {});
const finite = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].every(Number.isFinite);

describe("order checks", () => {
  it("accepts every well-formed order", () => {
    const ok = [
      { type: "steer", jetId: "B1", steer: { mode: "heading", hdg: 1.5 } },
      {
        type: "steer",
        jetId: "B1",
        steer: { mode: "relative", threatId: "R1", offsetDeg: 50, dir: 1, label: "crank" },
      },
      {
        type: "steer",
        jetId: "B1",
        steer: { mode: "notch", threatId: "R1", dir: -1, label: "notch", hdg: 0 },
      },
      { type: "throttle", jetId: "B1", throttle: "ab" },
      { type: "effort", jetId: "B1", effort: "max" },
      { type: "altitude", jetId: "B1", altM: 6000 },
      { type: "target", jetId: "B1", targetId: null },
      { type: "fire", jetId: "B1" },
      { type: "chaff", jetId: "B1" },
    ];
    for (const c of ok) expect(checkCommand(c)).toBeNull();
  });

  it("refuses malformed orders with a sentence the player can read", () => {
    const steer = (s: object) => ({ type: "steer", jetId: "B1", steer: s });
    const rel = { mode: "relative", threatId: "R1", offsetDeg: 50, dir: 1, label: "" };
    const bad: [unknown, RegExp][] = [
      [null, /isn't an order/],
      [{ type: "chaff" }, /names no jet/],
      [{ type: "warp", jetId: "B1" }, /unknown order/],
      [steer({ mode: "heading", hdg: Number.NaN }), /heading/],
      [steer({ mode: "heading", hdg: null }), /heading/],
      [steer({ mode: "orbit" }), /steering mode/],
      [steer({ ...rel, offsetDeg: 500 }), /0 to 180/],
      [steer({ ...rel, dir: 2 }), /left or right/],
      [steer({ ...rel, label: "x".repeat(MAX_STEER_LABEL + 1) }), /label/],
      [{ type: "throttle", jetId: "B1", throttle: "warp" }, /throttle/],
      [{ type: "effort", jetId: "B1", effort: 9 }, /effort/],
      [{ type: "altitude", jetId: "B1", altM: Number.POSITIVE_INFINITY }, /altitude/],
      [{ type: "fire", jetId: "B1", targetId: 7 }, /target/],
    ];
    for (const [c, why] of bad) expect(checkCommand(c)).toMatch(why);
  });

  it("leaves the jet as it was when an order is refused", () => {
    const w = fight();
    const before = structuredClone(w.jets[0]?.steer);
    const nan = { type: "steer", jetId: "B1", steer: { mode: "heading", hdg: Number.NaN } } as const;
    expect(command(w, nan)).toMatch(/^Order refused/);
    expect(command(w, { type: "altitude", jetId: "B1", altM: Number.NaN })).toMatch(/^Order refused/);
    expect(w.jets[0]?.steer).toEqual(before);
    for (let i = 0; i < 500; i++) step(w);
    for (const j of w.jets) expect(finite(j.pos)).toBe(true);
  });

  it("keeps only the known steering fields", () => {
    const w = fight();
    const steer = {
      ...{ mode: "relative", threatId: "R1", offsetDeg: 50, dir: 1, label: "crank" },
      junk: "x".repeat(1000),
    };
    expect(command(w, { type: "steer", jetId: "B1", steer } as never)).toBeNull();
    const keys = Object.keys(w.jets[0]?.steer ?? {}).sort();
    expect(keys).toEqual(["dir", "label", "mode", "offsetDeg", "threatId"]);
  });
});
