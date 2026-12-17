/** The end-of-set screen shared by every drill: score, what was missed, and what to do next. */
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { ItemResult, SetSummary } from "../scoring.ts";
import { setMisses, type WeakDrill } from "../weakSpots.ts";
import type { DrillContext } from "./context.ts";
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
  ctx,
  retry,
}: {
  /** The set's drill; Mixed passes "mixed" and each item names its own. */
  drill: WeakDrill | "mixed";
  summary: SetSummary;
  best: boolean;
  results: readonly ItemResult[];
  onAgain: () => void;
  onExit: () => void;
  ctx: Pick<DrillContext, "practise" | "session">;
  /** Card drills: whether this set was a retry, how many cards it missed, and how to retry them. */
  retry?: { active: boolean; missed: number; start: () => void };
}) {
  const { t } = useTranslation();
  const misses = setMisses(results, drill).slice(0, SHOWN);
  const top = misses[0];
  const session = ctx.session;
  const next = session?.next;
  const primary = next && session ? session.advance : onAgain;
  const canRetry = !!retry && retry.missed > 0;
  const startRetry = retry?.start;

  // Enter takes the main action and R retries the misses. A focused button handles its own Enter,
  // and a key held down from the last item doesn't carry over.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
      // R retries the misses, where the set offers it.
      if ((e.key === "r" || e.key === "R") && canRetry && startRetry) {
        e.preventDefault();
        startRetry();
        return;
      }
      if (e.key !== "Enter" || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      primary();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [primary, canRetry, startRetry]);
  return (
    <div className="dr-results">
      <h2>{t(retry?.active ? "drills.results.retryTitle" : "drills.results.title")}</h2>
      <p className="dr-big">{t("drills.results.score", { score: summary.score })}</p>
      <p>
        {t("drills.results.detail", {
          correct: summary.correct,
          items: summary.items,
          time: summary.avgTimeS.toFixed(1),
        })}
      </p>
      {best && <p className="dr-best">{t("drills.results.newBest")}</p>}
      {retry?.active && <p className="dr-session-note">{t("drills.results.retryNote")}</p>}
      {misses.length > 0 && (
        <div className="dr-misses">
          <h3>{t("drills.results.missed")}</h3>
          <ul>
            {misses.map((m) => (
              <li key={`${m.drill}:${m.subCase}`}>
                {m.drill !== drill && `${t(`drills.menu.${m.drill}.title`)}: `}
                <b>{subCaseName(t, m)}</b>
                {m.count > 1 && <span className="dr-misses-count"> ×{m.count}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {session && (
        <p className="dr-session-note">
          {next
            ? t("drills.session.step", { step: session.step, total: session.total })
            : t("drills.session.done", { n: session.total })}
        </p>
      )}
      <div className="dr-actions">
        {next && (
          <button type="button" className="dr-primary" onClick={session.advance}>
            {t("drills.session.next", {
              drill: t(`drills.menu.${next.drill}.title`),
              name: subCaseName(t, next),
            })}
          </button>
        )}
        <button type="button" className={next ? undefined : "dr-primary"} onClick={onAgain}>
          {t("drills.results.again")}
        </button>
        {canRetry && retry && (
          <button type="button" onClick={retry.start}>
            {t("drills.results.retry", { n: retry.missed })}
          </button>
        )}
        {top && (
          <button
            type="button"
            title={t("drills.weak.practiseTitle", { name: subCaseName(t, top) })}
            onClick={() => ctx.practise({ drill: top.drill, subCase: top.subCase })}
          >
            {t("drills.results.practise", { name: subCaseName(t, top) })}
          </button>
        )}
        <button type="button" onClick={onExit}>
          {t("drills.results.menu")}
        </button>
      </div>
      <p className="dr-keys">
        {t(
          next
            ? canRetry
              ? "drills.results.keysNextRetry"
              : "drills.results.keysNext"
            : canRetry
              ? "drills.results.keysAgainRetry"
              : "drills.results.keysAgain",
        )}
      </p>
    </div>
  );
}
