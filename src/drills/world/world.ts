/**
 * The drill world: ownship and a few groups flying short scripts. Jets fly the BVR Trainer's
 * point-mass model (`stepJet`), so turns and climbs look like the Trainer's; there are no missiles,
 * RWR or NPC doctrine. The world only moves when the drill's time mode lets it.
 */
import { type Jet, makeJet, stepJet } from "../../game/sim/aircraft.ts";
import { DEG, FT } from "../../game/sim/atmosphere.ts";
import { type AircraftParams, DEFAULT_AIRCRAFT } from "../../game/sim/params.ts";
import type { V3 } from "../../game/sim/vec.ts";
import { wrap360 } from "./geo.ts";

export const WORLD_DT = 0.02;

export type Role = "own" | "friend" | "hostile";

/** One script step: from `atS` (world seconds), fly this heading and/or altitude. */
export interface Leg {
  atS: number;
  hdgDeg?: number;
  altFt?: number;
}

export interface Contact {
  id: string;
  /** Group id for hostiles ("" for ownship and friends). */
  groupId: string;
  role: Role;
  jet: Jet;
  script: Leg[];
  /** Heading (deg) the autopilot flies. */
  hdgCmdDeg: number;
}

export interface DrillWorld {
  t: number;
  params: AircraftParams;
  bulls: V3;
  own: Contact;
  /** Everyone but ownship. */
  contacts: Contact[];
}

export interface ContactInit {
  id: string;
  groupId?: string;
  role: Role;
  x: number;
  y: number;
  altFt: number;
  hdgDeg: number;
  mach: number;
  script?: Leg[];
}

function makeContact(p: AircraftParams, c: ContactInit): Contact {
  const jet = makeJet(p, {
    id: c.id,
    side: c.role === "hostile" ? "red" : "blue",
    callsign: c.id,
    x: c.x,
    y: c.y,
    altM: c.altFt * FT,
    hdgDeg: c.hdgDeg,
    mach: c.mach,
  });
  jet.throttle = "mil";
  return {
    id: c.id,
    groupId: c.groupId ?? "",
    role: c.role,
    jet,
    script: [...(c.script ?? [])].sort((a, b) => a.atS - b.atS),
    hdgCmdDeg: c.hdgDeg,
  };
}

export function makeDrillWorld(
  own: Omit<ContactInit, "id" | "role">,
  bulls: V3 = { x: 0, y: 0, z: 0 },
): DrillWorld {
  const params = { ...DEFAULT_AIRCRAFT };
  return { t: 0, params, bulls, own: makeContact(params, { ...own, id: "own", role: "own" }), contacts: [] };
}

export function addContact(w: DrillWorld, c: ContactInit): Contact {
  const k = makeContact(w.params, c);
  w.contacts.push(k);
  return k;
}

export const allContacts = (w: DrillWorld): Contact[] => [w.own, ...w.contacts];

export const contactById = (w: DrillWorld, id: string): Contact | undefined =>
  id === "own" ? w.own : w.contacts.find((c) => c.id === id);

export const hdgDeg = (j: Jet): number => wrap360(j.hdg / DEG);

function applyScript(c: Contact, t: number) {
  while (c.script.length > 0 && (c.script[0]?.atS ?? Number.POSITIVE_INFINITY) <= t) {
    const leg = c.script.shift() as Leg;
    if (leg.hdgDeg !== undefined) c.hdgCmdDeg = wrap360(leg.hdgDeg);
    if (leg.altFt !== undefined) c.jet.altCmd = leg.altFt * FT;
  }
}

/** Advances the world by `dt` seconds in fixed steps. */
export function stepWorld(w: DrillWorld, dt: number): void {
  const n = Math.max(0, Math.round(dt / WORLD_DT));
  for (let i = 0; i < n; i++) {
    w.t += WORLD_DT;
    for (const c of allContacts(w)) {
      applyScript(c, w.t);
      stepJet(w.params, c.jet, c.hdgCmdDeg * DEG, WORLD_DT);
    }
  }
}

/** Positions and headings at one moment, by contact id. */
export interface Snapshot {
  t: number;
  pos: Map<string, V3>;
  hdgDeg: Map<string, number>;
  speed: Map<string, number>;
}

export function takeSnapshot(w: DrillWorld): Snapshot {
  const s: Snapshot = { t: w.t, pos: new Map(), hdgDeg: new Map(), speed: new Map() };
  for (const c of allContacts(w)) {
    s.pos.set(c.id, { ...c.jet.pos });
    s.hdgDeg.set(c.id, hdgDeg(c.jet));
    s.speed.set(c.id, c.jet.speed);
  }
  return s;
}
