/**
 * Drill 5 items: a melded group on the radar, the player's role in the section, and sometimes a call
 * from the other fighter. The answer is which contacts you shoot and what you say.
 *
 * The sort contract (BVR deck and MQT brief): lead sorts left / lead / high, wing right / trail / low;
 * azimuth first, no comm when the group is strength 2 and sortable in azimuth. Not sortable in
 * azimuth: lead directs "sort range", wing answers "sorted trail". Single contact: "single only",
 * answered "same"; wing shoots, lead holds. Strength 3: lead shoots the two left contacts, wing the
 * right one. Disagreement: he who sees two shoots two, he who sees one shoots none.
 *
 * Our own wording, where the briefs give none: "sort altitude" / "sorted low" for the elevation sort,
 * "same" to agree with a strength call, "strength 2" to disagree with "single only".
 */
import { makeRng } from "../../game/sim/rng.ts";
import type { CallScript, Segment } from "../calls/script.ts";
import type { SortDifficulty } from "../settings/difficulty.ts";
import type { Names } from "../settings/names.ts";
import { fromPolar, wrap360 } from "../world/geo.ts";
import { addContact, type DrillWorld, makeDrillWorld } from "../world/world.ts";
import { between, weightedIndex } from "./common.ts";

export const SORT_CASES = ["azimuth", "range", "altitude", "single", "strength3", "sees2", "sees1"] as const;
export type SortCase = (typeof SORT_CASES)[number];
export const BASIC_CASES: readonly SortCase[] = ["azimuth", "range", "altitude"];

export const SORT_COMMS = [
  "NONE",
  "SORT RANGE",
  "SORTED TRAIL",
  "SORT ALTITUDE",
  "SORTED LOW",
  "SINGLE ONLY",
  "SAME",
  "STRENGTH 2",
  "STRENGTH 3",
] as const;
export type SortComm = (typeof SORT_COMMS)[number];
export const BASIC_COMMS: readonly SortComm[] = [
  "NONE",
  "SORT RANGE",
  "SORTED TRAIL",
  "SORT ALTITUDE",
  "SORTED LOW",
];

export type Role = "lead" | "wing";

/** Azimuth separation (deg) below which a pair is not sortable in azimuth. */
export const AZ_SORTABLE_DEG = 3;

/** One contact as the player's radar sees it. */
export interface SortContact {
  id: string;
  azDeg: number;
  rangeNm: number;
  altFt: number;
}

export interface SortSituation {
  role: Role;
  sortCase: SortCase;
  /** Contacts on the player's own radar. */
  contacts: SortContact[];
  /** What the other fighter already said, if anything. */
  partnerSaid: SortComm | null;
}

export interface SortSolution {
  shoot: string[];
  comm: SortComm;
}

const byAz = (cs: SortContact[]) => [...cs].sort((a, b) => a.azDeg - b.azDeg);

/** The right answer for a situation: which contacts the player shoots, and the call to make. */
export function solveSort(s: SortSituation): SortSolution {
  const cs = s.contacts;
  const lead = s.role === "lead";
  switch (s.sortCase) {
    case "azimuth": {
      const [l, r] = byAz(cs);
      return { shoot: [(lead ? l : r)?.id ?? ""], comm: "NONE" };
    }
    case "range": {
      const [near, far] = [...cs].sort((a, b) => a.rangeNm - b.rangeNm);
      return { shoot: [(lead ? near : far)?.id ?? ""], comm: lead ? "SORT RANGE" : "SORTED TRAIL" };
    }
    case "altitude": {
      const [high, low] = [...cs].sort((a, b) => b.altFt - a.altFt);
      return { shoot: [(lead ? high : low)?.id ?? ""], comm: lead ? "SORT ALTITUDE" : "SORTED LOW" };
    }
    case "single":
      return {
        shoot: lead ? [] : [cs[0]?.id ?? ""],
        comm: s.partnerSaid === "SINGLE ONLY" ? "SAME" : "SINGLE ONLY",
      };
    case "strength3": {
      const sorted = byAz(cs);
      return {
        shoot: lead ? sorted.slice(0, 2).map((c) => c.id) : [sorted[2]?.id ?? ""],
        comm: s.partnerSaid === "STRENGTH 3" ? "SAME" : "STRENGTH 3",
      };
    }
    case "sees2":
      return { shoot: cs.map((c) => c.id), comm: "STRENGTH 2" };
    case "sees1":
      return { shoot: [], comm: "NONE" };
  }
}

export interface SortItem {
  seed: number;
  world: DrillWorld;
  situation: SortSituation;
  solution: SortSolution;
  /** Contacts in the world the player's radar does not see ("sees 1"). */
  hiddenIds: string[];
  partnerCall: CallScript | null;
  /** Centre of the group, for the expanded radar view. */
  centre: { azDeg: number; rangeNm: number };
  /** Where the other fighter flies: abeam, on this side of ownship, this far out. */
  partner: { side: "left" | "right"; abeamNm: number };
  subCase: number;
}

/** Id of the other fighter in the item's world (a friendly contact, never on the radar answer). */
export const PARTNER_ID = "partner";

let callId = 1;

/** The other fighter's callsign: "VIPER 1" flight → "VIPER 1-1" lead, "VIPER 1-2" wing. */
export const elementCallsign = (flight: string, role: Role): string =>
  `${flight.trim()}-${role === "lead" ? 1 : 2}`;

function partnerCall(names: Names, role: Role, said: SortComm, altFt: number): CallScript {
  const partner: Role = role === "lead" ? "wing" : "lead";
  const w = (text: string): Segment => ({ kind: "word", text });
  const sep: Segment = { kind: "sep" };
  const who: Segment = { kind: "name", text: elementCallsign(names.flight, partner) };
  const flight: Segment = { kind: "name", text: names.flight, spoken: names.flightSpoken };
  const segs: Segment[] =
    said === "SORT RANGE" || said === "SORT ALTITUDE"
      ? [flight, sep, w(said)]
      : said === "SINGLE ONLY"
        ? [
            who,
            sep,
            w("SINGLE GROUP"),
            sep,
            w("SINGLE ONLY"),
            sep,
            { kind: "altitude", k: Math.round(altFt / 1000) },
          ]
        : [who, sep, w("SINGLE GROUP"), sep, w(said)];
  return { id: `sort-${callId++}`, speaker: partner, forOwnFlight: true, segments: segs };
}

export function casesFor(d: SortDifficulty): readonly SortCase[] {
  return d.cases === "basic" ? BASIC_CASES : SORT_CASES;
}

/** Relative frequency: azimuth sorts are the common case. */
const CASE_FREQ: Record<SortCase, number> = {
  azimuth: 3,
  range: 2,
  altitude: 1.5,
  single: 1.5,
  strength3: 1.5,
  sees2: 1,
  sees1: 1,
};

export function makeSortItem(
  seed: number,
  d: SortDifficulty,
  names: Names,
  caseWeights: readonly number[] = SORT_CASES.map(() => 1),
): SortItem {
  const rng = makeRng(seed);
  const allowed = casesFor(d);
  const subCase = weightedIndex(
    rng,
    SORT_CASES.map((c, i) => (allowed.includes(c) ? CASE_FREQ[c] * (caseWeights[i] ?? 1) : 0)),
  );
  const sortCase = SORT_CASES[subCase] as SortCase;
  const role: Role = d.role === "random" ? (rng() < 0.5 ? "lead" : "wing") : d.role;

  const ownHdg = between(rng, 0, 360);
  const ownAltFt = Math.round(between(rng, 18, 30)) * 1000;
  // The bullseye somewhere behind or beside the fight, so its readouts mean something.
  const bulls = fromPolar({ x: 0, y: 0 }, between(rng, 0, 360), between(rng, 15, 45));
  const world = makeDrillWorld({ x: 0, y: 0, altFt: ownAltFt, hdgDeg: ownHdg, mach: 0.9 }, bulls);
  const centre = { azDeg: between(rng, -12, 12), rangeNm: between(rng, 18, 28) };
  const baseAlt = Math.round(between(rng, 12, 32)) * 1000;
  const alt = () => baseAlt + Math.round(between(rng, -1500, 1500) / 100) * 100;

  let contacts: SortContact[];
  const mk = (i: number, azDeg: number, rangeNm: number, altFt: number): SortContact => ({
    id: `c${i + 1}`,
    azDeg,
    rangeNm,
    altFt,
  });
  if (sortCase === "range") {
    const dr = between(rng, 2, 3.5);
    const daz = between(rng, -0.8, 0.8);
    contacts = [
      mk(0, centre.azDeg + daz / 2, centre.rangeNm - dr / 2, alt()),
      mk(1, centre.azDeg - daz / 2, centre.rangeNm + dr / 2, alt()),
    ];
  } else if (sortCase === "altitude") {
    const dAlt = Math.round(between(rng, 4, 8)) * 1000;
    contacts = [
      mk(0, centre.azDeg + between(rng, -0.4, 0.4), centre.rangeNm + between(rng, -0.3, 0.3), baseAlt + dAlt),
      mk(1, centre.azDeg + between(rng, -0.4, 0.4), centre.rangeNm + between(rng, -0.3, 0.3), baseAlt),
    ];
  } else if (sortCase === "strength3") {
    const gap = between(rng, 3.5, 5);
    contacts = [-1, 0, 1].map((k, i) =>
      mk(i, centre.azDeg + k * gap, centre.rangeNm + between(rng, -1, 1), alt()),
    );
  } else {
    // Azimuth pairs; single-contact cases keep a pair in the world and hide one ("sees 1").
    const gap = between(rng, 4.5, 8);
    contacts = [
      mk(0, centre.azDeg - gap / 2, centre.rangeNm + between(rng, -1, 1), alt()),
      mk(1, centre.azDeg + gap / 2, centre.rangeNm + between(rng, -1, 1), alt()),
    ];
  }
  // Shuffle ids so c1 isn't always the left or near contact.
  const ids = contacts.map((c) => c.id).sort(() => rng() - 0.5);
  contacts = contacts.map((c, i) => ({ ...c, id: ids[i] as string }));

  const hdgHot = wrap360(ownHdg + 180 + between(rng, -15, 15));
  for (const c of contacts) {
    const p = fromPolar({ x: 0, y: 0 }, ownHdg + c.azDeg, c.rangeNm);
    addContact(world, {
      id: c.id,
      groupId: "g1",
      role: "hostile",
      x: p.x,
      y: p.y,
      altFt: c.altFt,
      hdgDeg: wrap360(hdgHot + between(rng, -5, 5)),
      mach: 0.9,
    });
  }
  // "Single" is a real single contact; "sees 1" is a pair of which the player's radar sees one.
  // The other fighter: line abreast in combat spread, on either side. Left and right in the sort
  // contract are the contacts' order across the scope, the same from both jets, so this side
  // never changes the answer.
  const partner = {
    side: rng() < 0.5 ? ("left" as const) : ("right" as const),
    abeamNm: Math.round(between(rng, 1, 2) * 2) / 2,
  };
  const pPos = fromPolar({ x: 0, y: 0 }, ownHdg + (partner.side === "left" ? -90 : 90), partner.abeamNm);
  addContact(world, {
    id: PARTNER_ID,
    role: "friend",
    x: pPos.x,
    y: pPos.y,
    altFt: ownAltFt,
    hdgDeg: ownHdg,
    mach: 0.9,
  });
  let hiddenIds: string[] = [];
  let seen = contacts;
  if (sortCase === "single") {
    const drop = contacts[1] as SortContact;
    world.contacts = world.contacts.filter((c) => c.id !== drop.id);
    seen = [contacts[0] as SortContact];
  } else if (sortCase === "sees1") {
    const drop = contacts[Math.floor(rng() * 2)] as SortContact;
    hiddenIds = [drop.id];
    seen = contacts.filter((c) => c.id !== drop.id);
  }

  let partnerSaid: SortComm | null = null;
  if (sortCase === "range" && role === "wing") partnerSaid = "SORT RANGE";
  if (sortCase === "altitude" && role === "wing") partnerSaid = "SORT ALTITUDE";
  if (sortCase === "single" && rng() < 0.5) partnerSaid = "SINGLE ONLY";
  if (sortCase === "strength3" && rng() < 0.5) partnerSaid = "STRENGTH 3";
  if (sortCase === "sees2") partnerSaid = "SINGLE ONLY";
  if (sortCase === "sees1") partnerSaid = "STRENGTH 2";

  const situation: SortSituation = { role, sortCase, contacts: seen, partnerSaid };
  return {
    seed,
    world,
    situation,
    solution: solveSort(situation),
    hiddenIds,
    partnerCall: partnerSaid ? partnerCall(names, role, partnerSaid, seen[0]?.altFt ?? baseAlt) : null,
    centre,
    partner,
    subCase,
  };
}

export interface SortGraded {
  score: number;
  correct: boolean;
  shotsOk: boolean;
  commOk: boolean;
  tooSlow: boolean;
}

/** Shots 60, call 40; over the time limit scores nothing. */
export function gradeSort(
  item: SortItem,
  shoot: string[],
  comm: SortComm | null,
  tooSlow: boolean,
): SortGraded {
  const want = [...item.solution.shoot].sort();
  const got = [...new Set(shoot)].sort();
  const shotsOk = want.length === got.length && want.every((id, i) => id === got[i]);
  const commOk = comm === item.solution.comm;
  const score = tooSlow ? 0 : (shotsOk ? 60 : 0) + (commOk ? 40 : 0);
  return { score, correct: shotsOk && commOk && !tooSlow, shotsOk, commOk, tooSlow };
}
