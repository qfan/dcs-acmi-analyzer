/**
 * F/A-18C-style radar attack format (B-scope) on the right DDI: azimuth across, range up, the
 * B-sweep, scan limits, elevation caret, TWS trackfiles with aspect vectors and altitude, the L&S
 * star, the acquisition cursor with its altitude-coverage numbers, and the bullseye: on the scope,
 * the cursor's bullseye top-left, ownship's bullseye bottom-centre and the cursor's BRA from
 * ownship bottom-left.
 *
 * Layout and meaning follow DCS's Hornet; places marked "DCS-check" are our best guess and should
 * be compared with the sim before they are called right.
 */
import { FT } from "../../../game/sim/atmosphere.ts";
import { angleDiffDeg, fromPolar, wrap360 } from "../../world/geo.ts";
import {
  altitudeCoverageFt,
  elevCoverageDeg,
  lineOfSight,
  type RadarOptions,
  type RadarState,
  scanLimits,
} from "../../world/radar.ts";
import { type DrillWorld, hdgDeg } from "../../world/world.ts";
import type { DisplayTrack } from "../tracks.ts";
import { braText, bullsReadout, drawBullsSymbol } from "./readouts.ts";

export const DDI = {
  bg: "#03110a",
  fg: "#5dff8a",
  dim: "rgba(93, 255, 138, 0.35)",
  faint: "rgba(93, 255, 138, 0.14)",
  truth: "#38bdf8",
  answer: "#fbbf24",
};

const ELEV_SCALE_DEG = 20;

/** EXP: the scope shows only this window of azimuth (deg off the nose) and range (nm). */
export interface ScopeWindow {
  azLo: number;
  azHi: number;
  rLo: number;
  rHi: number;
}

export interface BScopeLayout {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  win?: ScopeWindow;
}

export function bScopeLayout(w: number, h: number, win?: ScopeWindow): BScopeLayout {
  return { x0: w * 0.13, x1: w * 0.94, y0: h * 0.09, y1: h * 0.88, win };
}

export interface RadarDrawInput {
  world: DrillWorld;
  radar: RadarState;
  opts: RadarOptions;
  tracks: DisplayTrack[];
  /** Acquisition cursor (azimuth off the nose, range). */
  cursor: { azDeg: number; rangeNm: number };
  /** Radar silent (EMCON, "SIL"): no sweep, no own-radar tracks. */
  silent?: boolean;
  /** Show the cursor's bullseye and BRA readouts (off at the hardest drill levels). */
  readouts?: boolean;
  /** Cursor owns the TDC (drawn brighter). */
  tdc: boolean;
  /** Track ids ringed after an answer: the correct ones, and the one the player picked. */
  truthIds?: string[];
  answerId?: string | null;
  /** More picked tracks (boxed like answerId). */
  answerIds?: string[];
  /** EXP window, if expanded. */
  win?: ScopeWindow;
}

const azSpan = (L: BScopeLayout, r: RadarState): [number, number] =>
  L.win ? [L.win.azLo, L.win.azHi] : [-r.spec.gimbalAzDeg, r.spec.gimbalAzDeg];
const rangeSpan = (L: BScopeLayout, r: RadarState): [number, number] =>
  L.win ? [L.win.rLo, L.win.rHi] : [0, r.rangeScaleNm];

export function azToX(L: BScopeLayout, r: RadarState, azDeg: number): number {
  const [a, b] = azSpan(L, r);
  return L.x0 + ((azDeg - a) / (b - a)) * (L.x1 - L.x0);
}

export const rangeToY = (L: BScopeLayout, r: RadarState, nm: number): number => {
  const [a, b] = rangeSpan(L, r);
  return L.y1 - ((nm - a) / (b - a)) * (L.y1 - L.y0);
};

export function screenToBScope(L: BScopeLayout, r: RadarState, x: number, y: number) {
  const [a, b] = azSpan(L, r);
  const [ra, rb] = rangeSpan(L, r);
  return {
    azDeg: a + ((x - L.x0) / (L.x1 - L.x0)) * (b - a),
    rangeNm: ra + ((L.y1 - y) / (L.y1 - L.y0)) * (rb - ra),
  };
}

/** Where a track sits on the B-scope, or null when it is off the display. */
export function trackOnScope(L: BScopeLayout, w: DrillWorld, r: RadarState, t: DisplayTrack) {
  const los = lineOfSight(w, t.pos);
  const [a, b] = azSpan(L, r);
  const [ra, rb] = rangeSpan(L, r);
  if (los.azDeg < a || los.azDeg > b || los.rangeNm < ra || los.rangeNm > rb) return null;
  return { x: azToX(L, r, los.azDeg), y: rangeToY(L, r, los.rangeNm), los };
}

/** Nearest displayed track to a screen point, within `maxPx`. */
export function pickTrack(
  L: BScopeLayout,
  w: DrillWorld,
  r: RadarState,
  tracks: DisplayTrack[],
  x: number,
  y: number,
  maxPx = 14,
): string | null {
  let best: string | null = null;
  let bd = maxPx;
  for (const t of tracks) {
    const p = trackOnScope(L, w, r, t);
    if (!p) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) {
      bd = d;
      best = t.id;
    }
  }
  return best;
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  align: CanvasTextAlign = "left",
) {
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.sin(a) * rr;
    const py = y - Math.cos(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

export function drawRadarAttack(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  inp: RadarDrawInput,
): void {
  const { world, radar: r, opts } = inp;
  const L = bScopeLayout(w, h, inp.win);
  const font = Math.max(10, Math.round(w / 34));
  ctx.fillStyle = DDI.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.font = `${font}px ui-monospace, Consolas, monospace`;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;

  // Frame, azimuth ticks (bottom) and range ticks (right).
  ctx.strokeStyle = DDI.dim;
  ctx.strokeRect(L.x0, L.y0, L.x1 - L.x0, L.y1 - L.y0);
  ctx.beginPath();
  for (const az of L.win ? [] : [-60, -30, 0, 30, 60]) {
    const x = azToX(L, r, az);
    ctx.moveTo(x, L.y1);
    ctx.lineTo(x, L.y1 + (az === 0 ? 8 : 5));
  }
  for (const f of [0.25, 0.5, 0.75]) {
    const y = L.y1 - f * (L.y1 - L.y0);
    ctx.moveTo(L.x1, y);
    ctx.lineTo(L.x1 - 6, y);
  }
  ctx.stroke();

  // Scan limits: ticks along the bottom edge and faint lines up the scope.
  const [lo, hi] = opts.azimuthLimits ? scanLimits(r) : [-r.spec.gimbalAzDeg, r.spec.gimbalAzDeg];
  ctx.strokeStyle = DDI.faint;
  ctx.beginPath();
  for (const az of [lo, hi]) {
    const x = azToX(L, r, az);
    ctx.moveTo(x, L.y0);
    ctx.lineTo(x, L.y1);
  }
  ctx.stroke();
  ctx.strokeStyle = DDI.fg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(azToX(L, r, lo), L.y1 + 12);
  ctx.lineTo(azToX(L, r, hi), L.y1 + 12);
  ctx.stroke();
  ctx.lineWidth = 1;

  // B-sweep.
  if (!opts.instantScan && !inp.silent) {
    const x = azToX(L, r, r.sweepAzDeg);
    ctx.strokeStyle = DDI.dim;
    ctx.beginPath();
    ctx.moveTo(x, L.y0 + 4);
    ctx.lineTo(x, L.y1 - 4);
    ctx.stroke();
  }

  // Elevation scale and caret (left). DCS-check: scale extent and position.
  const ex = L.x0 - w * 0.06;
  const elevToY = (deg: number) => (L.y0 + L.y1) / 2 - (deg / ELEV_SCALE_DEG) * ((L.y1 - L.y0) / 2) * 0.8;
  ctx.strokeStyle = DDI.dim;
  ctx.beginPath();
  ctx.moveTo(ex, elevToY(ELEV_SCALE_DEG));
  ctx.lineTo(ex, elevToY(-ELEV_SCALE_DEG));
  for (const d of [-20, -10, 0, 10, 20]) {
    ctx.moveTo(ex - (d === 0 ? 8 : 5), elevToY(d));
    ctx.lineTo(ex, elevToY(d));
  }
  ctx.stroke();
  if (opts.elevationCoverage) {
    const half = elevCoverageDeg(r) / 2;
    const clamp = (d: number) => Math.max(-ELEV_SCALE_DEG, Math.min(ELEV_SCALE_DEG, d));
    ctx.strokeStyle = DDI.fg;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ex + 3, elevToY(clamp(r.elevDeg + half)));
    ctx.lineTo(ex + 3, elevToY(clamp(r.elevDeg - half)));
    ctx.stroke();
    ctx.lineWidth = 1;
    const cy = elevToY(clamp(r.elevDeg));
    ctx.fillStyle = DDI.fg;
    ctx.beginPath();
    ctx.moveTo(ex + 6, cy);
    ctx.lineTo(ex + 14, cy - 5);
    ctx.lineTo(ex + 14, cy + 5);
    ctx.closePath();
    ctx.fill();
    text(
      ctx,
      `${r.elevDeg >= 0 ? "+" : ""}${r.elevDeg.toFixed(1)}`,
      ex - 4,
      elevToY(-ELEV_SCALE_DEG) + font * 1.3,
      "left",
    );
  }

  // Readouts. DCS-check: exact positions.
  ctx.fillStyle = DDI.fg;
  text(ctx, inp.silent ? "SIL" : L.win ? "TWS EXP" : "TWS", L.x0, L.y0 - font);
  text(ctx, String(r.rangeScaleNm), L.x1, L.y0 - font, "right");
  text(
    ctx,
    `${Math.round(hdgDeg(world.own.jet)).toString().padStart(3, "0")}`,
    (L.x0 + L.x1) / 2,
    L.y0 - font,
    "center",
  );
  text(ctx, `${r.bars}B`, L.x0, L.y1 + font * 2.1);
  text(ctx, `A${Math.round(hi - lo)}`, L.x0 + font * 3, L.y1 + font * 2.1);
  const ownAltFt = world.own.jet.pos.z / FT;
  text(ctx, `${Math.round(ownAltFt / 1000)}K`, L.x1, L.y1 + font * 2.1, "right");
  // Ownship from the bullseye, bottom centre.
  bullsReadout(
    ctx,
    braText(world.bulls, world.own.jet.pos),
    (L.x0 + L.x1) / 2,
    L.y1 + font * 2.1,
    font,
    DDI.fg,
    true,
  );

  // Bullseye on the scope: a circle with an arrow pointing north.
  const ownHdg = hdgDeg(world.own.jet);
  const bLos = lineOfSight(world, world.bulls);
  const bx = azToX(L, r, bLos.azDeg);
  const by = rangeToY(L, r, bLos.rangeNm);
  if (Math.abs(bLos.azDeg) <= r.spec.gimbalAzDeg && bx >= L.x0 && bx <= L.x1 && by >= L.y0 && by <= L.y1)
    drawBullsSymbol(ctx, bx, by, font * 0.4, DDI.fg, (ownHdg * Math.PI) / 180);

  // Tracks.
  ctx.save();
  ctx.beginPath();
  ctx.rect(L.x0, L.y0, L.x1 - L.x0, L.y1 - L.y0);
  ctx.clip();
  const sz = Math.max(5, w / 70);
  for (const t of inp.tracks) {
    const p = trackOnScope(L, world, r, t);
    if (!p) continue;
    // Aspect vector: target heading relative to the line of sight; hot points straight down.
    const rel = angleDiffDeg(t.hdgDeg, p.los.azDeg + hdgDeg(world.own.jet)) * (Math.PI / 180);
    ctx.strokeStyle = DDI.fg;
    ctx.fillStyle = DDI.fg;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.sin(rel) * sz * 3, p.y - Math.cos(rel) * sz * 3);
    ctx.stroke();
    // Own-radar trackfile: solid; datalink only: hollow. DCS-check: symbol shapes.
    if (t.source === "datalink") ctx.strokeRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    else ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    text(ctx, String(Math.round(t.pos.z / FT / 1000)), p.x, p.y + sz + font * 0.6, "center");
    if (r.lsId === t.id) star(ctx, p.x, p.y, sz * 1.7);
    if (inp.truthIds?.includes(t.id)) {
      ctx.strokeStyle = DDI.truth;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, sz * 2.4, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    if (inp.answerId === t.id || inp.answerIds?.includes(t.id)) {
      ctx.strokeStyle = DDI.answer;
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - sz * 2, p.y - sz * 2, sz * 4, sz * 4);
      ctx.lineWidth = 1;
    }
  }
  ctx.restore();

  // Acquisition cursor: two short bars, with the scan's upper and lower altitude at its range.
  const cx = azToX(L, r, inp.cursor.azDeg);
  const cy = rangeToY(L, r, inp.cursor.rangeNm);
  ctx.strokeStyle = inp.tdc ? DDI.fg : DDI.dim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy - 7);
  ctx.lineTo(cx - 4, cy + 7);
  ctx.moveTo(cx + 4, cy - 7);
  ctx.lineTo(cx + 4, cy + 7);
  ctx.stroke();
  ctx.lineWidth = 1;
  if (opts.elevationCoverage) {
    const [top, bottom] = altitudeCoverageFt(r, ownAltFt, Math.max(0.5, inp.cursor.rangeNm));
    ctx.fillStyle = inp.tdc ? DDI.fg : DDI.dim;
    const k = (ft: number) => String(Math.round(ft / 1000));
    text(ctx, k(top), cx + 9, cy - font * 0.7);
    text(ctx, k(bottom), cx + 9, cy + font * 0.7);
  }

  // Cursor readouts: bullseye top-left, BRA from ownship bottom-left (both inside the scope).
  if (inp.readouts !== false) {
    const cPos = fromPolar(world.own.jet.pos, wrap360(ownHdg + inp.cursor.azDeg), inp.cursor.rangeNm);
    const col = inp.tdc ? DDI.fg : DDI.dim;
    bullsReadout(ctx, braText(world.bulls, cPos), L.x0 + 4, L.y0 + font * 0.9, font, col);
    ctx.fillStyle = col;
    text(ctx, braText(world.own.jet.pos, cPos), L.x0 + 4, L.y1 - font * 0.8);
  }
}
