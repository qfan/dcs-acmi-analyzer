/**
 * Contacts → groups, and the numbers a controller reads out for a group. Grouping follows the SOP
 * profile's definition (contacts within `groupRangeNm` and `groupAltFt` of another contact).
 */
import { FT, NM, speedOfSoundMs } from "../../game/sim/atmosphere.ts";
import type { V3 } from "../../game/sim/vec.ts";
import type { SopProfile } from "../settings/sop.ts";
import { angleDiffDeg, wrap360 } from "./geo.ts";
import type { Snapshot } from "./world.ts";

export interface GroupView {
  ids: string[];
  /** Centroid position (m). */
  pos: V3;
  /** Mean heading (deg). */
  hdgDeg: number;
  mach: number;
  strength: number;
}

/** Single-linkage clustering of the given contacts at one snapshot. */
export function clusterGroups(ids: string[], snap: Snapshot, sop: SopProfile): string[][] {
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    return r;
  };
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = snap.pos.get(ids[i] as string);
      const b = snap.pos.get(ids[j] as string);
      if (!a || !b) continue;
      const near = Math.hypot(a.x - b.x, a.y - b.y) <= sop.groupRangeNm * NM;
      const level = Math.abs(a.z - b.z) <= sop.groupAltFt * FT;
      if (near && level) parent.set(find(ids[i] as string), find(ids[j] as string));
    }
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const r = find(id);
    out.set(r, [...(out.get(r) ?? []), id]);
  }
  return [...out.values()];
}

/** Centroid, mean heading and strength of a set of contacts at a snapshot. */
export function groupView(ids: string[], snap: Snapshot): GroupView {
  let x = 0;
  let y = 0;
  let z = 0;
  let sx = 0;
  let sy = 0;
  let mach = 0;
  for (const id of ids) {
    const p = snap.pos.get(id);
    const h = snap.hdgDeg.get(id) ?? 0;
    if (!p) continue;
    x += p.x;
    y += p.y;
    z += p.z;
    sx += Math.sin((h * Math.PI) / 180);
    sy += Math.cos((h * Math.PI) / 180);
    mach += (snap.speed.get(id) ?? 0) / speedOfSoundMs(p.z);
  }
  const n = Math.max(1, ids.length);
  return {
    ids,
    pos: { x: x / n, y: y / n, z: z / n },
    hdgDeg: wrap360((Math.atan2(sx, sy) * 180) / Math.PI),
    mach: mach / n,
    strength: ids.length,
  };
}

/** True when every contact of a group heads within `tolDeg` of the group's mean heading. */
export function headingsAgree(ids: string[], snap: Snapshot, tolDeg = 20): boolean {
  const g = groupView(ids, snap);
  return ids.every((id) => Math.abs(angleDiffDeg(snap.hdgDeg.get(id) ?? 0, g.hdgDeg)) <= tolDeg);
}
