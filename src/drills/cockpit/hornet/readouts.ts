/**
 * Bullseye and BRA readouts shared by the Hornet radar Attack format and the SA page.
 *
 * Placement follows DCS's Hornet as described by players and the Hoggit wiki (F/A-18C, sections
 * 8.2 and 8.4):
 * - The cursor's bullseye bearing/range sits top-left, behind a bullseye symbol.
 * - Ownship's bullseye bearing/range sits bottom-centre, behind a bullseye symbol.
 * - The bearing/range from ownship to the cursor has no symbol: bottom-left in the radar's
 *   tactical area.
 * Exact offsets are a DCS-check.
 */
import { bearingText, polarOf } from "../../world/geo.ts";

/** Bullseye: a circle with a north arrow, pointing north on the display (`rotRad` = display rotation). */
export function drawBullsSymbol(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  rotRad = 0,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.2, r / 4);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.stroke();
  const a = -rotRad;
  const tip = [x + Math.sin(a) * r * 2, y - Math.cos(a) * r * 2] as const;
  ctx.beginPath();
  ctx.moveTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
  ctx.lineTo(tip[0], tip[1]);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  const back = r * 0.8;
  for (const s of [-1, 1]) {
    const aa = a + Math.PI + s * 0.5;
    ctx.lineTo(tip[0] + Math.sin(aa) * back, tip[1] - Math.cos(aa) * back);
    ctx.moveTo(tip[0], tip[1]);
  }
  ctx.stroke();
  ctx.restore();
}

/** "bbb/rr" from `from` to `to`. */
export function braText(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const p = polarOf(from, to);
  return `${bearingText(p.bearingDeg)}/${Math.round(p.rangeNm)}`;
}

/**
 * A bullseye readout: the symbol, then "bbb/rr". `x` is the left edge, or the centre when
 * `centered`. Returns the right edge.
 */
export function bullsReadout(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  font: number,
  color: string,
  centered = false,
): number {
  const r = font * 0.32;
  const gap = font * 0.5;
  const tw = ctx.measureText(s).width;
  const total = r * 2 + gap + tw;
  const x0 = centered ? x - total / 2 : x;
  drawBullsSymbol(ctx, x0 + r, y + r * 0.4, r, color);
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(s, x0 + r * 2 + gap, y);
  return x0 + total;
}
