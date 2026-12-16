/** The end-of-set screen shared by every drill: score, what was missed, and what to do next. */
import { useTranslation } from "react-i18next";
import type { Focus } from "../focus.ts";
import type { ItemResult, SetSummary } from "../scoring.ts";
import { setMisses, type WeakDrill } from "../weakSpots.ts";
import { subCaseName } from "./WeakSpots.tsx";

/** How many missed sub-cases the screen lists. */
const SHOWN = 4;

export function SetResults({
  drill,
  summary,
  best,
  results,
  onAgain,
  onExit,
  onPractise,
}: {
  /** The set's drill; Mixed passes "mixed" and each item names its own. */
  drill: WeakDrill | "mixed";
  summary: SetSummary;
  best: boolean;
  results: readonly ItemResult[];
  onAgain: () => void;
  onExit: () => void;
  onPractise: (f: Focus) => void;
}) {
  const { t } = useTranslation();
  const misses = setMisses(results, drill).slice(0, SHOWN);
  const top = misses[0];
  return (
    <div className="dr-results">
      <h2>{t("drills.results.title")}</h2>
      <p className="dr-big">{t("drills.results.score", { score: summary.score })}</p>
      <p>
        {t("drills.results.detail", {
          correct: summary.correct,
          items: summary.items,
          time: summary.avgTimeS.toFixed(1),
        })}
      </p>
      {best && <p className="dr-best">{t("drills.results.newBest")}</p>}
      {misses.length > 0 && (
        <div className="dr-misses">
          <h3>{t("drills.results.missed")}</h3>
          <ul>
            {misses.map((m) => (
              <li key={`${m.drill}:${m.subCase}`}>
                {m.drill !== drill && `${t(`drills.menu.${m.drill}.title`)}: `}
                <b>{subCaseName(t, { ...m, box: 1 })}</b>
                {m.count > 1 && <span className="dr-misses-count"> ×{m.count}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="dr-actions">
        <button type="button" className="dr-primary" onClick={onAgain}>
          {t("drills.results.again")}
        </button>
        {top && (
          <button
            type="button"
            title={t("drills.weak.practiseTitle", { name: subCaseName(t, { ...top, box: 1 }) })}
            onClick={() => onPractise({ drill: top.drill, subCase: top.subCase })}
          >
            {t("drills.results.practise", { name: subCaseName(t, { ...top, box: 1 }) })}
          </button>
        )}
        <button type="button" onClick={onExit}>
          {t("drills.results.menu")}
        </button>
      </div>
    </div>
  );
}
