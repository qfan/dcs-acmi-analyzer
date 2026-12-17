/** A small line of recent set scores (0–100), oldest on the left, for the menu cards. */
import { useTranslation } from "react-i18next";

const W = 72;
const H = 18;

/** Points for the line: x evenly spaced, y from score 0 (bottom) to 100 (top), with a 2 px margin. */
export function trendPoints(scores: readonly number[]): string {
  const n = scores.length;
  return scores
    .map((s, i) => {
      const x = n === 1 ? W / 2 : 2 + (i * (W - 4)) / (n - 1);
      const y = H - 2 - (Math.max(0, Math.min(100, s)) / 100) * (H - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function Trend({ scores }: { scores?: readonly number[] }) {
  const { t } = useTranslation();
  if (!scores || scores.length < 2) return null;
  const label = t("drills.menu.trend", { n: scores.length, scores: scores.join(", ") });
  const pts = trendPoints(scores);
  const lastPt = pts.split(" ").at(-1)?.split(",") ?? ["0", "0"];
  return (
    <svg className="dr-trend" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
      <title>{label}</title>
      <line x1={0} y1={H - 2} x2={W} y2={H - 2} className="base" />
      <polyline points={pts} />
      <circle cx={lastPt[0]} cy={lastPt[1]} r={2.5} />
    </svg>
  );
}
