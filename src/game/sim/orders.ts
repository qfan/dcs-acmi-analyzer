/**
 * Checks the shape of an order before the world applies it. In multiplayer the host receives
 * guests' orders from the network, where a modified or out-of-date game can send anything, so
 * every field is checked here: a heading of NaN, say, would leave a jet with no position.
 * Each refusal is a sentence the player sees.
 */
const THROTTLES: readonly string[] = ["idle", "mil", "ab"];
const EFFORTS: readonly string[] = ["sustain", "normal", "max"];
/** Longest id (jet, missile) an order may name. */
const MAX_ID_LENGTH = 32;
/** Longest steering label (shown in the jet's status line). */
export const MAX_STEER_LABEL = 48;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= MAX_ID_LENGTH;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isDir = (x: unknown) => x === 1 || x === -1;
const isLabel = (x: unknown) => typeof x === "string" && x.length <= MAX_STEER_LABEL;

const refused = (why: string) => `Order refused: ${why}.`;

/** Null when `c` is a well-formed order, otherwise why it was refused. */
export function checkCommand(c: unknown): string | null {
  if (!isObj(c)) return refused("it isn't an order");
  if (!isId(c.jetId)) return refused("it names no jet");
  switch (c.type) {
    case "steer":
      return checkSteer(c.steer);
    case "throttle":
      return THROTTLES.includes(c.throttle as string) ? null : refused("unknown throttle setting");
    case "effort":
      return EFFORTS.includes(c.effort as string) ? null : refused("unknown turn effort");
    case "altitude":
      return isNum(c.altM) ? null : refused("the altitude isn't a number");
    case "target":
      return c.targetId === null || isId(c.targetId) ? null : refused("unknown target");
    case "fire":
      return c.targetId === undefined || isId(c.targetId) ? null : refused("unknown target");
    case "chaff":
    case "flare":
      return null;
    default:
      return refused("unknown order");
  }
}

function checkSteer(s: unknown): string | null {
  if (!isObj(s)) return refused("no steering given");
  switch (s.mode) {
    case "heading":
      return isNum(s.hdg) ? null : refused("the heading isn't a number");
    case "relative":
      if (!isId(s.threatId)) return refused("unknown threat");
      if (!isNum(s.offsetDeg) || s.offsetDeg < 0 || s.offsetDeg > 180)
        return refused("the angle off the threat must be 0 to 180 degrees");
      if (!isDir(s.dir)) return refused("the turn direction must be left or right");
      if (!isLabel(s.label)) return refused("the steering label is too long");
      if (s.lastHdg !== undefined && !isNum(s.lastHdg)) return refused("the heading isn't a number");
      return null;
    case "notch":
      if (!isId(s.threatId)) return refused("unknown threat");
      if (!isDir(s.dir)) return refused("the turn direction must be left or right");
      if (!isLabel(s.label)) return refused("the steering label is too long");
      if (!isNum(s.hdg)) return refused("the heading isn't a number");
      return null;
    default:
      return refused("unknown steering mode");
  }
}
