import { useTranslation } from "react-i18next";

/**
 * The "7/12 · avg 64" in a drill panel's head: which item of the set you're on, and your average
 * score (0-100) over the items answered so far. The title spells it out on hover.
 */
export function SetCounter({ index, of, scores }: { index: number; of: number; scores?: readonly number[] }) {
  const { t } = useTranslation();
  const n = Math.min(of, index + 1);
  const done = scores?.length ?? 0;
  const avg = done > 0 && scores ? Math.round(scores.reduce((s, x) => s + x, 0) / done) : null;
  const title =
    avg === null
      ? t("drills.set.title", { n, of })
      : `${t("drills.set.title", { n, of })} ${t("drills.set.avgTitle", { score: avg, done })}`;
  return (
    <span className="dr-set-counter" title={title}>
      {n}/{of}
      {avg !== null && ` · ${t("drills.set.avg", { score: avg })}`}
    </span>
  );
}
