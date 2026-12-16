/** The tracks a cockpit shows: own-radar tracks, plus datalink tracks when datalink is on. */
import type { V3 } from "../../game/sim/vec.ts";
import type { RadarState } from "../world/radar.ts";
import { type DrillWorld, hdgDeg } from "../world/world.ts";

export interface DisplayTrack {
  id: string;
  pos: V3;
  hdgDeg: number;
  /** Own radar, datalink only, or both. */
  source: "radar" | "datalink" | "both";
  /** Declared hostile (datalink carries the controller's declaration). */
  hostile: boolean;
  /** Friendly (PPLI), never a hostile group. */
  friendly: boolean;
}

export function displayTracks(w: DrillWorld, radar: RadarState, datalink: boolean): DisplayTrack[] {
  const out = new Map<string, DisplayTrack>();
  for (const tr of radar.tracks.values()) {
    const c = w.contacts.find((k) => k.id === tr.id);
    out.set(tr.id, {
      id: tr.id,
      pos: tr.pos,
      hdgDeg: tr.hdgDeg,
      source: "radar",
      hostile: false,
      friendly: c?.role === "friend",
    });
  }
  if (datalink)
    for (const c of w.contacts) {
      const own = out.get(c.id);
      if (own) {
        own.source = "both";
        own.hostile = c.role === "hostile";
        continue;
      }
      out.set(c.id, {
        id: c.id,
        pos: { ...c.jet.pos },
        hdgDeg: hdgDeg(c.jet),
        source: "datalink",
        hostile: c.role === "hostile",
        friendly: c.role === "friend",
      });
    }
  return [...out.values()];
}
