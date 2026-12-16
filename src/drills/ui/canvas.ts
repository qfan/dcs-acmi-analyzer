/** Sizes a canvas's backing store to its CSS size and device pixel ratio; returns a 2D context in CSS pixels. */
export function fitCanvas(c: HTMLCanvasElement): [CanvasRenderingContext2D | null, number, number] {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [ctx, w, h];
}
