/**
 * Controller calls in brevity order, built as CallScripts. Formats follow the vTF-77 AIC briefs:
 * bullseye calls give group name, bullseye bearing and range, altitude, track, declaration and
 * fill-ins; BRAA calls give bearing, range, altitude, aspect and declaration.
 */
import type { Names } from "../settings/names.ts";
import type { Aspect, Cardinal } from "../world/geo.ts";
import type { CallScript, Segment } from "./script.ts";

let nextId = 1;
const newId = () => `call-${nextId++}`;

const sep: Segment = { kind: "sep" };
const word = (text: string): Segment => ({ kind: "word", text });

export interface GroupFacts {
  /** "SINGLE GROUP", "NORTH GROUP", … */
  name: string;
  altK: number;
  declaration: "HOSTILE" | "BANDIT" | "BOGEY";
  strength: number;
  heavy: boolean;
  /** NATO type name, if the controller knows it. */
  type?: string;
  high?: boolean;
  fast?: "FAST" | "VERY FAST";
}

/** Fill-ins in priority order: strength, type, altitude, speed. */
export function fillIns(g: GroupFacts): Segment[] {
  const out: Segment[] = [];
  if (g.strength > 1) {
    if (g.heavy) out.push(sep, word("HEAVY"));
    out.push(sep, { kind: "count", n: g.strength, noun: "CONTACTS" });
  }
  if (g.type) out.push(sep, word(g.type));
  if (g.high) out.push(sep, word("HIGH"));
  if (g.fast) out.push(sep, word(g.fast));
  return out;
}

function header(to: string, toSpoken: string | undefined, names: Names): Segment[] {
  return [
    { kind: "name", text: to, spoken: toSpoken },
    sep,
    { kind: "name", text: names.aic, spoken: names.aicSpoken },
    sep,
  ];
}

export interface BullseyeCallInput {
  /** Addressee: own flight or another flight. */
  to: string;
  toSpoken?: string;
  forOwnFlight: boolean;
  /** Optional directive in front of the group ("TARGET"). */
  directive?: string;
  group: GroupFacts;
  bullsBearingDeg: number;
  bullsRangeNm: number;
  track: Cardinal;
}

export function bullseyeCall(names: Names, c: BullseyeCallInput): CallScript {
  const segs: Segment[] = [...header(c.to, c.toSpoken, names)];
  if (c.directive) segs.push(word(c.directive));
  segs.push(
    word(c.group.name),
    { kind: "name", text: names.bullseye, spoken: names.bullseyeSpoken },
    { kind: "bearing", deg: c.bullsBearingDeg },
    sep,
    { kind: "range", nm: c.bullsRangeNm },
    sep,
    { kind: "altitude", k: c.group.altK },
    sep,
    word(`TRACK ${c.track}`),
    sep,
    word(c.group.declaration),
    ...fillIns(c.group),
  );
  return { id: newId(), speaker: "aic", forOwnFlight: c.forOwnFlight, segments: segs };
}

export interface BraaCallInput {
  to: string;
  toSpoken?: string;
  forOwnFlight: boolean;
  /** Inside threat range the controller makes a THREAT call. */
  threat: boolean;
  group: GroupFacts;
  bearingDeg: number;
  rangeNm: number;
  aspect: Aspect;
}

export function braaCall(names: Names, c: BraaCallInput): CallScript {
  const segs: Segment[] = [...header(c.to, c.toSpoken, names)];
  segs.push(
    word(c.threat ? "THREAT" : c.group.name),
    word("BRAA"),
    { kind: "bearing", deg: c.bearingDeg },
    sep,
    { kind: "range", nm: c.rangeNm },
    sep,
    { kind: "altitude", k: c.group.altK },
    sep,
    word(c.aspect),
    sep,
    word(c.group.declaration),
    ...fillIns(c.group),
  );
  return { id: newId(), speaker: "aic", forOwnFlight: c.forOwnFlight, segments: segs };
}

export interface PictureGroupCall {
  group: GroupFacts;
  bullsBearingDeg: number;
  bullsRangeNm: number;
  track: Cardinal;
}

/**
 * A Type 2 picture: "VIPER 1, DARKSTAR, PICTURE, 3 GROUPS, LEAD GROUP BULLSEYE 099, 46, 3 THOUSAND,
 * TRACK NORTH, HOSTILE, 2 CONTACTS, …". Groups in the order given (leading edge first).
 */
export function pictureCall(
  names: Names,
  c: { to: string; toSpoken?: string; groups: PictureGroupCall[] },
): CallScript {
  const segs: Segment[] = [...header(c.to, c.toSpoken, names), word("PICTURE"), sep];
  segs.push({ kind: "count", n: c.groups.length, noun: c.groups.length === 1 ? "GROUP" : "GROUPS" });
  for (const g of c.groups) {
    segs.push(
      sep,
      word(g.group.name),
      { kind: "name", text: names.bullseye, spoken: names.bullseyeSpoken },
      { kind: "bearing", deg: g.bullsBearingDeg },
      sep,
      { kind: "range", nm: g.bullsRangeNm },
      sep,
      { kind: "altitude", k: g.group.altK },
      sep,
      word(`TRACK ${g.track}`),
      sep,
      word(g.group.declaration),
      ...fillIns(g.group),
    );
  }
  return { id: newId(), speaker: "aic", forOwnFlight: true, segments: segs };
}
