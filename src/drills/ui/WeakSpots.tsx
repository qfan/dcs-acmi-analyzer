/** Menu panel: the sub-cases missed most recently, each with a button to start its drill. */
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { BREVITY } from "../content/brevity.ts";
import { LABEL_WORDS } from "../gen/labels.ts";
import { FORMATIONS } from "../gen/picture.ts";
import { SORT_CASES } from "../gen/sort.ts";
import { THREAT_ASKS } from "../gen/threat.ts";
import { TIMELINE_EVENTS, TIMELINE_SUBCASES } from "../gen/timeline.ts";
import type { Progress } from "../progress.ts";
import { OCTANTS, sessionPlan, type WeakSpot, weakSpots } from "../weakSpots.ts";
import { ASPECTS } from "../world/geo.ts";

/** What a sub-case stands for, in the player's words. */
export function subCaseName(t: TFunction, s: Pick<WeakSpot, "drill" | "subCase">): string {
  const i = s.subCase;
  switch (s.drill) {
    case "bullseye":
      return t("drills.weak.octant", { dir: OCTANTS[i] ?? "" });
    case "braa":
      return ASPECTS[i] ?? "";
    case "picture":
    case "labels": {
      const f = FORMATIONS[i];
      return f ? LABEL_WORDS[f] : "";
    }
    case "sort":
      return t(`drills.weak.sort.${SORT_CASES[i] ?? "azimuth"}`);
    case "timeline": {
      const sc = TIMELINE_SUBCASES[i];
      if (sc === "closure") return t("drills.menu.timeline.cardKinds.closure");
      if (sc === "crankDir") return t("drills.menu.timeline.cardKinds.crank");
      return t(`drills.timeline.events.${TIMELINE_EVENTS[i] ?? "commit"}`);
    }
    case "correlate":
      return t(`drills.weak.correlate.${(["match", "nearMiss", "clean"] as const)[i] ?? "match"}`);
    case "threat":
      return t(`drills.weak.threat.${THREAT_ASKS[i] ?? "braa"}`);
    case "brevity":
      return BREVITY[i]?.term ?? "";
  }
}

export function WeakSpots({
  progress,
  onPractise,
  onSession,
}: {
  progress: Progress;
  onPractise: (spot: WeakSpot) => void;
  onSession: () => void;
}) {
  const { t } = useTranslation();
  const spots = weakSpots(progress);
  if (!spots.length) return null;
  const sets = sessionPlan(progress).length;
  return (
    <section className="dr-card dr-weak">
      <h2>{t("drills.weak.title")}</h2>
      <p>{t("drills.weak.desc")}</p>
      <ul>
        {spots.map((s) => {
          const name = subCaseName(t, s);
          return (
            <li key={`${s.drill}:${s.subCase}`}>
              <span className="dr-weak-name">
                {t(`drills.menu.${s.drill}.title`)}: <b>{name}</b>
              </span>
              <span className="dr-weak-box">
                {s.box === 1 ? t("drills.weak.missed") : t("drills.weak.once")}
              </span>
              <button
                type="button"
                title={t("drills.weak.practiseTitle", { name })}
                onClick={() => onPractise(s)}
              >
                {t("drills.weak.practise")}
              </button>
            </li>
          );
        })}
      </ul>
      {sets > 1 && (
        <div className="dr-actions dr-weak-session">
          <button type="button" className="dr-primary" onClick={onSession}>
            {t("drills.session.start", { n: sets })}
          </button>
          <span className="dr-weak-box">{t("drills.session.desc")}</span>
        </div>
      )}
    </section>
  );
}
