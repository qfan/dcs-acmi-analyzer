/**
 * A radar reduced to what the drills train: where the scan looks (azimuth width and centre, bars,
 * antenna elevation), when the B-sweep paints a contact, and how long a track lasts without a new
 * paint. No detection probability, PRF, jamming, notch or track quality.
 *
 * Numbers are Hornet-like: a 3.3° beam and 1.22° bar spacing give about 9.4° for a 6-bar scan,
 * which is the "25,000 ft of coverage at 25 nm" rule of thumb in the MQT brief.
 */
import { DEG, FT, NM } from "../../game/sim/atmosphere.ts";
import type { V3 } from "../../game/sim/vec.ts";
import { angleDiffDeg, polarOf } from "./geo.ts";
import { type DrillWorld, hdgDeg } from "./world.ts";

export interface RadarSpec {
  beamDeg: number;
  barSpacingDeg: number;
  /** Azimuth scan rate (deg/s) along a bar. */
  scanRateDegS: number;
  /** Gimbal limits (deg either side of the nose, and up/down). */
  gimbalAzDeg: number;
  gimbalElDeg: number;
  detectNm: number;
  azWidthsDeg: readonly number[];
  barOptions: readonly number[];
  rangeScalesNm: readonly number[];
}

export const HORNET_RADAR: RadarSpec = {
  beamDeg: 3.3,
  barSpacingDeg: 1.22,
  scanRateDegS: 70,
  gimbalAzDeg: 70,
  gimbalElDeg: 60,
  detectNm: 80,
  azWidthsDeg: [20, 40, 60, 80, 140],
  barOptions: [1, 2, 4, 6],
  rangeScalesNm: [10, 20, 40, 80, 160],
};

export interface RadarOptions {
  elevationCoverage: boolean;
  azimuthLimits: boolean;
  instantScan: boolean;
}

export interface RadarTrack {
  id: string;
  /** Position and heading when last painted. */
  pos: V3;
  hdgDeg: number;
  lastPaint: number;
}

export interface RadarState {
  spec: RadarSpec;
  /** Total azimuth width (deg) and its centre (deg off the nose). */
  azWidthDeg: number;
  azCenterDeg: number;
  bars: number;
  /** Antenna elevation (deg above the horizon) at the centre of the bar pattern. */
  elevDeg: number;
  rangeScaleNm: number;
  /** Sweep position: bar index (0 = top) and azimuth off the nose (deg). */
  bar: number;
  sweepAzDeg: number;
  sweepDir: 1 | -1;
  /** Radar clock (s); runs even when the world is frozen. */
  t: number;
  tracks: Map<string, RadarTrack>;
  /** Track designated as L&S, if any. */
  lsId: string | null;
}

export function makeRadar(spec: RadarSpec = HORNET_RADAR): RadarState {
  return {
    spec,
    azWidthDeg: 60,
    azCenterDeg: 0,
    bars: 4,
    elevDeg: 0,
    rangeScaleNm: 40,
    bar: 0,
    sweepAzDeg: -30,
    sweepDir: 1,
    t: 0,
    tracks: new Map(),
    lsId: null,
  };
}

/** Scan azimuth limits (deg off the nose), clamped to the gimbals. */
export function scanLimits(r: RadarState): [number, number] {
  const g = r.spec.gimbalAzDeg;
  const half = r.azWidthDeg / 2;
  const c = Math.max(-g + half, Math.min(g - half, r.azCenterDeg));
  return [Math.max(-g, c - half), Math.min(g, c + half)];
}

/** Total elevation coverage (deg) of the bar pattern. */
export const elevCoverageDeg = (r: RadarState): number =>
  (r.bars - 1) * r.spec.barSpacingDeg + r.spec.beamDeg;

/** Elevation (deg) of bar `i`'s centre (bar 0 on top). */
export const barElevDeg = (r: RadarState, i: number): number =>
  r.elevDeg + ((r.bars - 1) / 2 - i) * r.spec.barSpacingDeg;

/** Upper and lower altitude (ft) the scan covers at `rangeNm`, from ownship altitude (ft). */
export function altitudeCoverageFt(r: RadarState, ownAltFt: number, rangeNm: number): [number, number] {
  const half = elevCoverageDeg(r) / 2;
  const d = rangeNm * NM;
  const top = ownAltFt + (d * Math.tan((r.elevDeg + half) * DEG)) / FT;
  const bottom = ownAltFt + (d * Math.tan((r.elevDeg - half) * DEG)) / FT;
  return [top, bottom];
}

/** Time (s) for one full scan frame. */
export const frameTimeS = (r: RadarState): number => {
  const [a, b] = scanLimits(r);
  return ((b - a) * r.bars) / r.spec.scanRateDegS;
};

/** How long a track is kept after its last paint. */
export const trackMemoryS = (r: RadarState): number => 2 * frameTimeS(r) + 1;

/** Azimuth off the nose (deg), elevation angle (deg) and range (nm) of a point from ownship. */
export function lineOfSight(w: DrillWorld, p: V3): { azDeg: number; elDeg: number; rangeNm: number } {
  const own = w.own.jet;
  const pol = polarOf(own.pos, p);
  const horiz = pol.rangeNm * NM;
  return {
    azDeg: angleDiffDeg(pol.bearingDeg, hdgDeg(own)),
    elDeg: Math.atan2(p.z - own.pos.z, Math.max(horiz, 1)) / DEG,
    rangeNm: pol.rangeNm,
  };
}

/** Can the radar see this point at all (gimbals, range), and is it inside the elevation pattern? */
export function inVolume(r: RadarState, w: DrillWorld, p: V3, opts: RadarOptions): boolean {
  const los = lineOfSight(w, p);
  if (los.rangeNm > r.spec.detectNm) return false;
  const [a, b] = opts.azimuthLimits ? scanLimits(r) : [-r.spec.gimbalAzDeg, r.spec.gimbalAzDeg];
  if (los.azDeg < a || los.azDeg > b) return false;
  if (!opts.elevationCoverage) return true;
  const half = elevCoverageDeg(r) / 2;
  return los.elDeg >= r.elevDeg - half && los.elDeg <= r.elevDeg + half;
}

function paint(r: RadarState, id: string, p: V3, h: number) {
  r.tracks.set(id, { id, pos: { ...p }, hdgDeg: h, lastPaint: r.t });
}

/**
 * Advances the scan by `dt` seconds (radar time, independent of world time) and paints every
 * hostile or friendly contact the B-sweep passes inside the beam.
 */
export function stepRadar(r: RadarState, w: DrillWorld, dt: number, opts: RadarOptions): void {
  r.t += dt;
  const contacts = w.contacts;
  if (opts.instantScan) {
    for (const c of contacts) if (inVolume(r, w, c.jet.pos, opts)) paint(r, c.id, c.jet.pos, hdgDeg(c.jet));
  } else {
    const [lo, hi] = opts.azimuthLimits ? scanLimits(r) : [-r.spec.gimbalAzDeg, r.spec.gimbalAzDeg];
    let remaining = r.spec.scanRateDegS * dt;
    let guard = 0;
    while (remaining > 1e-9 && guard++ < 64) {
      const from = Math.max(lo, Math.min(hi, r.sweepAzDeg));
      const end = r.sweepDir > 0 ? hi : lo;
      const move = Math.min(remaining, Math.abs(end - from));
      const to = from + r.sweepDir * move;
      const a = Math.min(from, to);
      const b = Math.max(from, to);
      const barEl = barElevDeg(r, r.bar);
      for (const c of contacts) {
        const los = lineOfSight(w, c.jet.pos);
        if (los.rangeNm > r.spec.detectNm || los.azDeg < a || los.azDeg > b) continue;
        if (opts.elevationCoverage && Math.abs(los.elDeg - barEl) > r.spec.beamDeg / 2) continue;
        paint(r, c.id, c.jet.pos, hdgDeg(c.jet));
      }
      r.sweepAzDeg = to;
      remaining -= move;
      if (Math.abs(to - end) < 1e-9) {
        r.sweepDir = r.sweepDir > 0 ? -1 : 1;
        r.bar = (r.bar + 1) % r.bars;
      }
    }
  }
  const mem = trackMemoryS(r);
  for (const [id, tr] of r.tracks) if (r.t - tr.lastPaint > mem) r.tracks.delete(id);
  if (r.lsId && !r.tracks.has(r.lsId)) r.lsId = null;
}

/** Changing the scan pattern restarts the sweep at the top bar. */
export function setScan(
  r: RadarState,
  patch: Partial<Pick<RadarState, "azWidthDeg" | "azCenterDeg" | "bars" | "elevDeg">>,
) {
  Object.assign(r, patch);
  r.elevDeg = Math.max(-r.spec.gimbalElDeg, Math.min(r.spec.gimbalElDeg, r.elevDeg));
  if (r.bar >= r.bars) r.bar = 0;
  const [lo, hi] = scanLimits(r);
  r.sweepAzDeg = Math.max(lo, Math.min(hi, r.sweepAzDeg));
}
