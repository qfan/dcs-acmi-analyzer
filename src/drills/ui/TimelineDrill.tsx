/**
 * Drill 8, Timeline: quick cards against one hot group. Ladder cards ask which step of the BVR
 * timeline is due at a range; closure cards ask how many seconds until a step at a given closure.
 * The ranges are the player's SOP numbers, so the cards follow an edited SOP.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { makeRng } from "../../game/sim/rng.ts";
import {
  makeTimelineCard,
  TIMELINE_SUBCASES,
  type TimelineCard,
  type TimelineEvent,
  timelineCorrect,
  timelineLadder,
} from "../gen/timeline.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { TimelineDifficulty } from "../settings/difficulty.ts";
import type { SopProfile } from "../settings/sop.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";

const ITEMS = 10;

export const timelineSetKey = (d: TimelineDifficulty): string => `timeline:${d.cards}`;

type Choice = TimelineEvent | number;

/** The range at which each step starts, for the explanation after an answer. */
const stepRange = (sop: SopProfile, e: TimelineEvent): number =>
  timelineLadder(sop).find((s) => s.event === e)?.fromNm ?? 0;

export function TimelineDrill({
  ctx,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const cfg = ctx.difficulty.timeline;
  const rng = useMemo(() => makeRng(Math.floor(Math.random() * 1e9)), []);
  const draw = useCallback(
    () =>
      makeTimelineCard(
        rng,
        ctx.sop,
        cfg.cards,
        subCaseWeights(progress, "timeline", TIMELINE_SUBCASES.length),
      ),
    [rng, ctx.sop, cfg.cards, progress],
  );
  const [card, setCard] = useState<TimelineCard>(draw);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Choice | null>(null);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [shownAt, setShownAt] = useState(() => performance.now());

  const options: Choice[] = card.options;

  const choose = useCallback(
    (c: Choice) => {
      if (picked !== null) return;
      setPicked(c);
      const correct = timelineCorrect(card, c);
      const r: ItemResult = {
        score: correct ? 100 : 0,
        timeS: (performance.now() - shownAt) / 1000,
        subCase: card.subCase,
        correct,
      };
      recordItem(progress, "timeline", r);
      setResults((rs) => [...rs, r]);
    },
    [picked, card, progress, shownAt],
  );

  const next = useCallback(() => {
    if (index + 1 >= ITEMS) {
      const s = summarize(results);
      const best = recordSet(progress, timelineSetKey(cfg), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setCard(draw());
    setShownAt(performance.now());
  }, [index, results, progress, cfg, draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
      if (picked !== null && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      const n = Number.parseInt(e.key, 10);
      const o = options[n - 1];
      if (picked === null && o !== undefined) choose(o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, options, choose, next, onExit, summary]);

  if (summary)
    return (
      <div className="dr-results">
        <h2>{t("drills.results.title")}</h2>
        <p className="dr-big">{t("drills.results.score", { score: summary.s.score })}</p>
        <p>
          {t("drills.results.detail", {
            correct: summary.s.correct,
            items: summary.s.items,
            time: summary.s.avgTimeS.toFixed(1),
          })}
        </p>
        {summary.best && <p className="dr-best">{t("drills.results.newBest")}</p>}
        <div className="dr-actions">
          <button
            type="button"
            className="dr-primary"
            onClick={() => {
              setSummary(null);
              setResults([]);
              setIndex(0);
              setPicked(null);
              setCard(draw());
              setShownAt(performance.now());
            }}
          >
            {t("drills.results.again")}
          </button>
          <button type="button" onClick={onExit}>
            {t("drills.results.menu")}
          </button>
        </div>
      </div>
    );

  const label = (o: Choice): string =>
    typeof o === "number" ? t("drills.timeline.seconds", { s: o }) : t(`drills.timeline.events.${o}`);
  const isRight = (o: Choice) => timelineCorrect(card, o);

  let question: string;
  let explain: string;
  if (card.kind === "ladder") {
    question = t(card.spiked ? "drills.timeline.ladderSpiked" : "drills.timeline.ladder", {
      nm: card.rangeNm,
    });
    const e = card.answers[0] as TimelineEvent;
    explain = t(`drills.timeline.why.${e}`, {
      nm: stepRange(ctx.sop, e),
      ata: ctx.sop.crankAtaDeg,
    });
  } else {
    question = t("drills.timeline.closure", {
      nm: card.rangeNm,
      kt: card.closureKt.toLocaleString("en-US"),
      step: t(`drills.timeline.events.${card.target}`),
      stepNm: card.targetNm,
    });
    explain = t("drills.timeline.closureWhy", {
      kt: card.closureKt.toLocaleString("en-US"),
      perMin: card.nmPerMin,
      dist: card.rangeNm - card.targetNm,
      s: card.answerS,
    });
  }

  return (
    <div className="dr-brevity">
      <div className="dr-panel-head">
        <span>{t("drills.menu.timeline.title")}</span>
        <SetCounter index={index} of={ITEMS} scores={results.map((r) => r.score)} />
      </div>
      <p className="dr-question">{question}</p>
      <p className="dr-prompt">
        {card.kind === "ladder" ? t("drills.timeline.pickStep") : t("drills.timeline.pickTime")}
      </p>
      {picked !== null && (
        <div className="dr-verdict">
          {isRight(picked) ? t("drills.brevity.verdictRight") : t("drills.timeline.verdictWrong")}
          <p className="dr-why">{explain}</p>
        </div>
      )}
      <div className="dr-options">
        {options.map((o, i) => {
          // Marked by symbol, words and border style as well as colour, so it reads without colour.
          const isAnswer = picked !== null && isRight(o);
          const isPick = picked !== null && o === picked;
          const cls = isAnswer ? "right" : isPick ? "wrong" : picked !== null ? "other" : "";
          return (
            <button
              type="button"
              key={String(o)}
              className={cls}
              onClick={() => choose(o)}
              disabled={picked !== null}
            >
              <span className="dr-mark" aria-hidden="true">
                {isAnswer ? "✓" : isPick ? "✗" : ""}
              </span>
              <kbd>{i + 1}</kbd> <span className="dr-option-text">{label(o)}</span>
              {(isAnswer || isPick) && (
                <span className="dr-tag">
                  {isAnswer && isPick
                    ? t("drills.brevity.tagYoursRight")
                    : isAnswer
                      ? t("drills.brevity.tagAnswer")
                      : t("drills.brevity.tagYours")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="dr-panel-foot">
        {picked !== null && (
          <button type="button" className="dr-primary" onClick={next}>
            {index + 1 >= ITEMS ? t("drills.cockpit.finish") : t("drills.cockpit.next")}
          </button>
        )}
        <button type="button" onClick={onExit}>
          {t("drills.cockpit.quit")}
        </button>
      </div>
    </div>
  );
}
