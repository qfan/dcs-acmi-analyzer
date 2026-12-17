/**
 * Menu panel: every sub-case of every drill as a square coloured by its Leitner box, so the player
 * can see what is known, what is shaky and what hasn't come up yet. Each square starts a focused set.
 */
import { useTranslation } from "react-i18next";
import type { Focus } from "../focus.ts";
import type { Progress } from "../progress.ts";
import { caseMap } from "../weakSpots.ts";
import { subCaseName } from "./WeakSpots.tsx";

const STATES = ["1", "2", "3", "4", "5", "unseen"] as const;

export function CaseMap({ progress, onPractise }: { progress: Progress; onPractise: (f: Focus) => void }) {
  const { t } = useTranslation();
  const rows = caseMap(progress);
  if (!rows.length) return null;
  return (
    <details className="dr-card dr-map">
      <summary>{t("drills.map.title")}</summary>
      <p>{t("drills.map.desc")}</p>
      <ul className="dr-map-legend">
        {STATES.map((s) => (
          <li key={s}>
            <span className={`dr-map-swatch b${s}`} aria-hidden="true" />
            {t(`drills.map.states.${s}`)}
          </li>
        ))}
      </ul>
      {rows.map(({ drill, boxes }) => (
        <div className="dr-map-row" key={drill}>
          <h3>{t(`drills.menu.${drill}.title`)}</h3>
          <div className="dr-map-cases">
            {boxes.map((box, subCase) => {
              const name = subCaseName(t, { drill, subCase });
              const key = (box === null ? "unseen" : String(box)) as (typeof STATES)[number];
              const state = t(`drills.map.states.${key}`);
              return (
                <button
                  type="button"
                  // biome-ignore lint/suspicious/noArrayIndexKey: the index is the sub-case, a fixed identity
                  key={subCase}
                  className={`dr-map-case b${box ?? "unseen"}`}
                  title={`${state}. ${t("drills.weak.practiseTitle", { name })}`}
                  aria-label={`${name}: ${state}`}
                  onClick={() => onPractise({ drill, subCase })}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </details>
  );
}
