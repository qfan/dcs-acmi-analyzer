/**
 * F/A-18C-style SA page on the AMPCD: ownship-centred and heading-up, compass rose, bullseye, the
 * radar's scan lines, tracks coloured by declaration, and the cursor. Readouts as in DCS: the
 * cursor's bullseye top-left, ownship's bullseye bottom-centre, the cursor's BRA from ownship
 * bottom-left; on a track, its Mach and altitude either side of the cursor and a trackfile block
 * bottom-right.
 * Training views (drill level 1–2) centre on the bullseye or turn north-up.
 *
 * Places marked "DCS-check" are our best guess at DCS's layout.
 */
import { FT, KT, NM, speedOfSoundMs } from "../../../game/sim/atmosphere.ts";
import type { V3 } from "../../../game/sim/vec.ts";
import { type GameView, toScreen, toWorld } from "../../../game/ui/camera.ts";
import { bearingText } from "../../world/geo.ts";
import { type RadarOptions, type RadarState, scanLimits } from "../../world/radar.ts";
import { type DrillWorld, hdgDeg } from "../../world/world.ts";
import type { DisplayTrack } from "../tracks.ts";
import { braText, bullsReadout, drawBullsSymbol } from "./readouts.ts";

export const SA = {
  bg: "#02060a",
  rose: "rgba(203, 213, 225, 0.55)",
  ring: "rgba(203, 213, 225, 0.22)",
  text: "#e2e8f0",
  own: "#e2e8f0",
  bulls: "#22d3ee",
  hostile: "#f43f5e",
  unknown: "#facc15",
  friend: "#4ade80",
  scan: "rgba(93, 255, 138, 0.45)",
  truth: "#38bdf8",
  answer: "#fbbf24",
};

export const SA_SCALES_NM = [10, 20, 40, 80, 160] as const;

export interface SaViewOpts {
  center: "own" | "bulls";
  orientation: "heading" | "north";
  /** Range (nm) from the centre to the edge of the display. */
  scaleNm: number;
  /** Training rings and spokes around the bullseye. */
  bullsRings: boolean;
  cursorReadout: boolean;
}

export interface SaMarker {
  pos: V3;
  kind: "truth" | "truthNow" | "answer";
  /** Number beside the marker; an answer and a truth with the same label are joined by a line. */
  label?: string;
}

export interface SaDrawInput {
  world: DrillWorld;
  radar: RadarState;
  radarOpts: RadarOptions;
  /** Radar silent (EMCON): no scan lines. */
  radarSilent?: boolean;
  tracks: DisplayTrack[];
  view: SaViewOpts;
  /** Cursor position (world, m), or null when it is off this display. */
  cursor: { x: number; y: number } | null;
  tdc: boolean;
  markers?: SaMarker[];
  /** Tracks to ring: highlighted target (reverse mode) or answer feedback. */
  highlightIds?: string[];
  answerId?: string | null;
  /** Extra line under the readouts (feedback). */
  note?: string;
}

export function saCamera(w: number, h: number, world: DrillWorld, view: SaViewOpts): GameView {
  const c = view.center === "own" ? world.own.jet.pos : world.bulls;
  return {
    cx: c.x,
    cy: c.y,
    w,
    h,
    scale: (Math.min(w, h) * 0.46) / (view.scaleNm * NM),
    rot: view.orientation === "heading" ? world.own.jet.hdg : 0,
  };
}

export const saToWorld = (cam: GameView, sx: number, sy: number) => {
  const [x, y] = toWorld(cam, sx, sy);
  return { x, y };
};

export function pickSaTrack(
  cam: GameView,
  tracks: DisplayTrack[],
  sx: number,
  sy: number,
  maxPx = 14,
): string | null {
  let best: string | null = null;
  let bd = maxPx;
  for (const t of tracks) {
    const [x, y] = toScreen(cam, t.pos.x, t.pos.y);
    const d = Math.hypot(x - sx, y - sy);
    if (d < bd) {
      bd = d;
      best = t.id;
    }
  }
  return best;
}

function line(ctx: CanvasRenderingContext2D, a: [number, number], b: [number, number]) {
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
}

const ROSE_LABELS: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };

export function drawSaPage(ctx: CanvasRenderingContext2D, w: number, h: number, inp: SaDrawInput): void {
  const { world, view } = inp;
  const cam = saCamera(w, h, world, view);
  const pxPerNm = cam.scale * NM;
  const font = Math.max(10, Math.round(w / 38));
  ctx.fillStyle = SA.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.font = `${font}px ui-monospace, Consolas, monospace`;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  const own = world.own.jet;
  const [ox, oy] = toScreen(cam, own.pos.x, own.pos.y);
  const [bx, by] = toScreen(cam, world.bulls.x, world.bulls.y);

  // Training rings and spokes around the bullseye (levels 1–2).
  if (view.bullsRings) {
    ctx.strokeStyle = SA.ring;
    ctx.fillStyle = SA.ring;
    ctx.beginPath();
    for (let r = 10; r <= view.scaleNm * 1.6; r += 10) {
      ctx.moveTo(bx + r * pxPerNm, by);
      ctx.arc(bx, by, r * pxPerNm, 0, 2 * Math.PI);
    }
    for (let b = 0; b < 360; b += 30) {
      const end = toScreen(
        cam,
        world.bulls.x + Math.sin((b * Math.PI) / 180) * view.scaleNm * 1.6 * NM,
        world.bulls.y + Math.cos((b * Math.PI) / 180) * view.scaleNm * 1.6 * NM,
      );
      line(ctx, [bx, by], end);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(203, 213, 225, 0.6)";
    ctx.textAlign = "center";
    for (let r = 20; r <= view.scaleNm * 1.6; r += 20) {
      const [lx, ly] = toScreen(cam, world.bulls.x, world.bulls.y + r * NM);
      ctx.fillText(String(r), lx + 10, ly);
    }
    for (let b = 0; b < 360; b += 30) {
      const p = toScreen(
        cam,
        world.bulls.x + Math.sin((b * Math.PI) / 180) * 75 * NM,
        world.bulls.y + Math.cos((b * Math.PI) / 180) * 75 * NM,
      );
      ctx.fillText(bearingText(b), p[0], p[1]);
    }
  }

  // Compass rose around ownship (half scale), as on the SA page; left out of the bullseye-centred
  // training view, where the bullseye rings do that job. DCS-check: radius and labels.
  const roseR = 0.5 * view.scaleNm * pxPerNm;
  if (view.center === "own") {
    ctx.strokeStyle = SA.rose;
    ctx.fillStyle = SA.rose;
    ctx.beginPath();
    ctx.arc(ox, oy, roseR, 0, 2 * Math.PI);
    for (let d = 0; d < 360; d += 10) {
      const a = (d * Math.PI) / 180 - cam.rot;
      const len = d % 30 === 0 ? 9 : 5;
      line(
        ctx,
        [ox + Math.sin(a) * roseR, oy - Math.cos(a) * roseR],
        [ox + Math.sin(a) * (roseR - len), oy - Math.cos(a) * (roseR - len)],
      );
    }
    ctx.stroke();
    ctx.textAlign = "center";
    for (let d = 0; d < 360; d += 30) {
      const a = (d * Math.PI) / 180 - cam.rot;
      const lbl = ROSE_LABELS[d] ?? String(d / 10);
      ctx.fillText(
        lbl,
        ox + Math.sin(a) * (roseR - 9 - font * 0.8),
        oy - Math.cos(a) * (roseR - 9 - font * 0.8),
      );
    }
  }

  // Radar scan lines from ownship (none while the radar is silent).
  if (!inp.radarSilent) {
    const [lo, hi] = inp.radarOpts.azimuthLimits ? scanLimits(inp.radar) : [-70, 70];
    ctx.strokeStyle = SA.scan;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    for (const az of [lo, hi]) {
      const b = ((hdgDeg(own) + az) * Math.PI) / 180;
      const R = Math.min(inp.radar.rangeScaleNm, view.scaleNm * 1.5) * NM;
      line(ctx, [ox, oy], toScreen(cam, own.pos.x + Math.sin(b) * R, own.pos.y + Math.cos(b) * R));
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Bullseye: a circle with an arrow pointing north.
  drawBullsSymbol(ctx, bx, by, 6, SA.bulls, cam.rot);

  // Tracks.
  const sz = Math.max(6, w / 60);
  for (const t of inp.tracks) {
    const [x, y] = toScreen(cam, t.pos.x, t.pos.y);
    if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
    const col = t.friendly ? SA.friend : t.hostile ? SA.hostile : SA.unknown;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (t.friendly) ctx.arc(x, y, sz / 2, 0, 2 * Math.PI);
    else if (t.hostile) {
      ctx.moveTo(x, y - sz * 0.6);
      ctx.lineTo(x + sz * 0.6, y + sz * 0.45);
      ctx.lineTo(x - sz * 0.6, y + sz * 0.45);
      ctx.closePath();
    } else ctx.rect(x - sz / 2, y - sz / 2, sz, sz);
    ctx.stroke();
    const a = (t.hdgDeg * Math.PI) / 180 - cam.rot;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(a) * sz * 2.2, y - Math.cos(a) * sz * 2.2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.textAlign = "left";
    ctx.fillText(String(Math.round(t.pos.z / FT / 1000)), x + sz, y + sz * 0.9);
    if (inp.radar.lsId === t.id) {
      ctx.strokeStyle = SA.text;
      ctx.strokeRect(x - sz, y - sz, sz * 2, sz * 2);
    }
    if (inp.highlightIds?.includes(t.id)) {
      ctx.strokeStyle = SA.truth;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, sz * 1.8, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    if (inp.answerId === t.id) {
      ctx.strokeStyle = SA.answer;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - sz * 1.6, y - sz * 1.6, sz * 3.2, sz * 3.2);
      ctx.lineWidth = 1;
    }
  }

  // Ownship symbol.
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(own.hdg - cam.rot);
  ctx.strokeStyle = SA.own;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(0, 9);
  ctx.moveTo(-8, 0);
  ctx.lineTo(8, 0);
  ctx.moveTo(-4, 8);
  ctx.lineTo(4, 8);
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = 1;

  // Answer feedback markers.
  for (const m of inp.markers ?? []) {
    const [x, y] = toScreen(cam, m.pos.x, m.pos.y);
    ctx.lineWidth = 2;
    if (m.kind === "answer") {
      ctx.strokeStyle = SA.answer;
      ctx.beginPath();
      line(ctx, [x - 7, y - 7], [x + 7, y + 7]);
      line(ctx, [x - 7, y + 7], [x + 7, y - 7]);
      ctx.stroke();
    } else {
      ctx.strokeStyle = SA.truth;
      ctx.setLineDash(m.kind === "truthNow" ? [3, 3] : []);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1;
  }
  // Labels, and a line from each labelled answer to its truth.
  ctx.font = `bold ${font}px ui-monospace, Consolas, monospace`;
  for (const m of inp.markers ?? []) {
    if (!m.label) continue;
    const [x, y] = toScreen(cam, m.pos.x, m.pos.y);
    ctx.fillStyle = m.kind === "answer" ? SA.answer : SA.truth;
    ctx.textAlign = "left";
    ctx.fillText(m.label, x + 11, y - 11);
    const t = m.kind === "answer" && inp.markers?.find((k) => k.kind === "truth" && k.label === m.label);
    if (t) {
      ctx.strokeStyle = SA.answer;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      line(ctx, [x, y], toScreen(cam, t.pos.x, t.pos.y));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.font = `${font}px ui-monospace, Consolas, monospace`;
  const truth = inp.markers?.find((m) => m.kind === "truth" && !m.label);
  const ans = inp.markers?.find((m) => m.kind === "answer" && !m.label);
  if (truth && ans) {
    ctx.strokeStyle = SA.answer;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    line(ctx, toScreen(cam, ans.pos.x, ans.pos.y), toScreen(cam, truth.pos.x, truth.pos.y));
    ctx.stroke();
    ctx.setLineDash([]);
    // Reference line from the bullseye to the truth.
    ctx.strokeStyle = SA.bulls;
    ctx.beginPath();
    line(ctx, [bx, by], toScreen(cam, truth.pos.x, truth.pos.y));
    ctx.stroke();
  }

  // Cursor.
  if (inp.cursor) {
    const [cx, cy] = toScreen(cam, inp.cursor.x, inp.cursor.y);
    ctx.strokeStyle = inp.tdc ? SA.text : "rgba(226,232,240,0.5)";
    ctx.beginPath();
    line(ctx, [cx - 10, cy], [cx - 4, cy]);
    line(ctx, [cx + 4, cy], [cx + 10, cy]);
    line(ctx, [cx, cy - 10], [cx, cy - 4]);
    line(ctx, [cx, cy + 4], [cx, cy + 10]);
    ctx.stroke();
  }

  // Readouts. DCS-check: exact offsets.
  ctx.fillStyle = SA.text;
  ctx.textAlign = "left";
  // Range scale beside its arrows (left OSBs 1 and 2).
  ctx.fillText(String(view.scaleNm), 10, h * 0.2);
  ctx.textAlign = "right";
  ctx.fillText(view.orientation === "heading" ? "HDG UP" : "N UP", w - 10, font);
  // Ownship from the bullseye, bottom centre.
  bullsReadout(ctx, braText(world.bulls, own.pos), w / 2, h - font, font, SA.bulls, true);
  if (inp.cursor && view.cursorReadout) {
    // Cursor from the bullseye, top left; from ownship, bottom left.
    bullsReadout(ctx, braText(world.bulls, inp.cursor), 10, font, font, SA.bulls);
    ctx.fillStyle = SA.text;
    ctx.textAlign = "left";
    ctx.fillText(braText(own.pos, inp.cursor), 10, h - font);
    // A track under the cursor: Mach left and altitude right of the cursor, trackfile block bottom right.
    const [cx, cy] = toScreen(cam, inp.cursor.x, inp.cursor.y);
    const id = pickSaTrack(cam, inp.tracks, cx, cy, 10);
    const t = id ? inp.tracks.find((k) => k.id === id) : undefined;
    const jet = t ? world.contacts.find((k) => k.id === t.id)?.jet : undefined;
    if (t) {
      const mach = jet ? jet.speed / speedOfSoundMs(t.pos.z) : null;
      ctx.textAlign = "right";
      if (mach !== null) ctx.fillText(mach.toFixed(2).replace(/^0/, ""), cx - 14, cy);
      ctx.textAlign = "left";
      ctx.fillText(String(Math.round(t.pos.z / FT / 1000)), cx + 14, cy);
      const lines: [string, boolean][] = [
        [`${jet ? Math.round(jet.speed / KT) : "---"}G ${bearingText(t.hdgDeg)}T`, false],
        [braText(own.pos, t.pos), false],
        [braText(world.bulls, t.pos), true],
      ];
      const lh = font * 1.25;
      lines.forEach(([str, bulls], k) => {
        const y = h - font - (lines.length - 1 - k) * lh;
        const x = w - 10 - ctx.measureText(str).width - (bulls ? font * 1.15 : 0);
        if (bulls) bullsReadout(ctx, str, x, y, font, SA.bulls);
        else {
          ctx.fillStyle = SA.text;
          ctx.textAlign = "left";
          ctx.fillText(str, x, y);
        }
      });
    }
  }
  if (inp.note) {
    ctx.fillStyle = SA.answer;
    ctx.textAlign = "right";
    ctx.fillText(inp.note, w - 10, font * 2.3);
  }
}
