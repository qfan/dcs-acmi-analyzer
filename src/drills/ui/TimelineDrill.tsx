/**
 * Drill 8, Timeline: quick cards against one hot group. Step cards ask the order of the BVR
 * timeline's steps and what each means; closure cards ask how many seconds lie between two steps at
 * a given closure; crank cards ask which way to crank after the shot. Closure and crank cards use
 * the player's SOP ranges and crank angle, so they follow an edited SOP.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { makeRng } from "../../game/sim/rng.ts";
import {
  type CrankCard,
  crankTurn,
  makeTimelineCard,
  TIMELINE_EVENTS,
  TIMELINE_SUBCASES,
  type TimelineCard,
  type TimelineEvent,
  targetSide,
  timelineCorrect,
} from "../gen/timeline.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { TimelineDifficulty } from "../settings/difficulty.ts";
import { angleDiffDeg } from "../world/geo.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { useRetry } from "./useRetry.ts";

const ITEMS = 10;

// "timeline2": sets from before the step cards had different cards, so their bests do not carry over.
export const timelineSetKey = (d: TimelineDifficulty): string => `timeline2:${d.cards}`;

type Choice = TimelineEvent | number;

const hdg3 = (h: number): string => String(h).padStart(3, "0");

/**
 * A small nose-up scope for a crank card: you at the bottom, the target as a filled dot, other
 * groups as squares. After the answer it draws the right heading (solid) and a wrong pick (dashed).
 */
function CrankScope({ card, picked, label }: { card: CrankCard; picked: number | null; label: string }) {
  const W = 240;
  const H = 170;
  const ox = W / 2;
  const oy = H - 14;
  const R = 140;
  const maxNm = Math.max(card.target.rangeNm, ...card.others.map((o) => o.rangeNm)) * 1.15;
  const at = (brg: number, frac: number) => {
    const a = (angleDiffDeg(brg, card.ownHdgDeg) * Math.PI) / 180;
    return { x: ox + Math.sin(a) * R * frac, y: oy - Math.cos(a) * R * frac };
  };
  const tgt = at(card.target.bearingDeg, card.target.rangeNm / maxNm);
  const ray = (h: number) => at(h, 0.75);
  const answer = picked !== null ? ray(card.answerHdgDeg) : null;
  const wrong = picked !== null && picked !== card.answerHdgDeg ? ray(picked) : null;
  return (
    <svg className="dr-crank-scope" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line x1={ox} y1={oy} x2={ox} y2={oy - R} className="nose" />
      {card.others.map((o) => {
        const p = at(o.bearingDeg, o.rangeNm / maxNm);
        return (
          <rect
            key={`${o.bearingDeg}-${o.rangeNm}`}
            x={p.x - 5}
            y={p.y - 5}
            width={10}
            height={10}
            className="other"
          />
        );
      })}
      <circle cx={tgt.x} cy={tgt.y} r={6} className="target" />
      {answer && <line x1={ox} y1={oy} x2={answer.x} y2={answer.y} className="answer" />}
      {wrong && <line x1={ox} y1={oy} x2={wrong.x} y2={wrong.y} className="wrong" />}
      <path d={`M ${ox} ${oy - 9} L ${ox - 6} ${oy + 6} L ${ox + 6} ${oy + 6} Z`} className="own" />
    </svg>
  );
}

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
        subCaseWeights(progress, "timeline", TIMELINE_SUBCASES.length, ctx.focus),
      ),
    [rng, ctx.sop, cfg.cards, progress, ctx.focus],
  );
  const [card, setCard] = useState<TimelineCard>(draw);
  const retry = useRetry<TimelineCard>();
  const items = retry.queue?.length ?? ITEMS;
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
      if (!correct) retry.miss(card);
      if (!retry.queue) recordItem(progress, "timeline", r);
      setResults((rs) => [...rs, r]);
    },
    [picked, card, progress, shownAt, retry.miss, retry.queue],
  );

  const next = useCallback(() => {
    if (index + 1 >= items) {
      const s = summarize(results);
      const best = !retry.queue && !ctx.focus && recordSet(progress, timelineSetKey(cfg), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setCard(retry.queue?.[index + 1] ?? draw());
    setShownAt(performance.now());
  }, [index, results, progress, cfg, draw, ctx.focus, retry.queue, items]);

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
      <SetResults
        drill="timeline"
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          setSummary(null);
          setResults([]);
          setIndex(0);
          setPicked(null);
          retry.stop();
          setCard(draw());
          setShownAt(performance.now());
        }}
        onExit={onExit}
        ctx={ctx}
        retry={{
          active: retry.queue !== null,
          missed: retry.missed(),
          start: () => {
            const q = retry.start();
            if (!q[0]) return;
            setSummary(null);
            setResults([]);
            setIndex(0);
            setPicked(null);
            setCard(q[0]);
            setShownAt(performance.now());
          },
        }}
      />
    );

  const label = (o: Choice): string => {
    if (card.kind === "crank")
      return t(`drills.timeline.crankOption.${crankTurn(card, o as number)}`, { hdg: hdg3(o as number) });
    if (typeof o === "number") return t("drills.timeline.seconds", { s: o });
    if (card.kind === "step" && card.ask === "meaning") return t(`drills.timeline.meanings.${o}`);
    return t(`drills.timeline.events.${o}`);
  };
  const isRight = (o: Choice) => timelineCorrect(card, o);

  let question: string;
  let explain: string;
  if (card.kind === "step") {
    const step = (e: TimelineEvent) => t(`drills.timeline.events.${e}`);
    question =
      card.ask === "which"
        ? t("drills.timeline.stepWhich", { meaning: t(`drills.timeline.meanings.${card.answer}`) })
        : t(
            `drills.timeline.${card.ask === "next" ? "stepNext" : card.ask === "before" ? "stepBefore" : "stepMeaning"}`,
            {
              step: step(card.given),
            },
          );
    explain = `${t("drills.timeline.order", { list: TIMELINE_EVENTS.map(step).join(" → ") })} ${t(
      "drills.timeline.stepWhy",
      { step: step(card.answer), meaning: t(`drills.timeline.meanings.${card.answer}`) },
    )}`;
  } else if (card.kind === "crank") {
    const others = card.others.length
      ? t("drills.timeline.crankOthers", {
          list: card.others
            .map((o) => t("drills.timeline.crankOther", { brg: hdg3(o.bearingDeg), nm: o.rangeNm }))
            .join("; "),
        })
      : t("drills.timeline.crankNone");
    question = `${t("drills.timeline.crank", {
      brg: hdg3(card.target.bearingDeg),
      nm: card.target.rangeNm,
      hdg: hdg3(card.ownHdgDeg),
    })} ${others}`;
    const dir = crankTurn(card, card.answerHdgDeg);
    const why =
      card.reason === "away"
        ? dir === "left"
          ? "awayLeft"
          : "awayRight"
        : targetSide(card) === "right"
          ? "shortLeft"
          : "shortRight";
    const key = `drills.timeline.crankWhy.${why}` as const;
    explain = t(key, { ata: ctx.sop.crankAtaDeg, hdg: hdg3(card.answerHdgDeg) });
  } else {
    const kt = card.closureKt.toLocaleString("en-US");
    const from = t(`drills.timeline.events.${card.from}`);
    const to = t(`drills.timeline.events.${card.to}`);
    question = t("drills.timeline.closure", { kt, from, fromNm: card.fromNm, to, toNm: card.toNm });
    explain = t("drills.timeline.closureWhy", {
      kt,
      perMin: card.nmPerMin,
      from,
      to,
      dist: card.fromNm - card.toNm,
      s: card.answerS,
    });
  }

  return (
    <div className="dr-brevity">
      <div className="dr-panel-head">
        <span>{t("drills.menu.timeline.title")}</span>
        <SetCounter index={index} of={items} scores={results.map((r) => r.score)} />
      </div>
      <p className="dr-question">{question}</p>
      {card.kind === "crank" && (
        <CrankScope
          card={card}
          picked={typeof picked === "number" ? picked : null}
          label={t("drills.timeline.scopeAria")}
        />
      )}
      <p className="dr-prompt">
        {card.kind === "step"
          ? t(card.ask === "meaning" ? "drills.timeline.pickMeaning" : "drills.timeline.pickStep")
          : card.kind === "crank"
            ? t("drills.timeline.pickCrank")
            : t("drills.timeline.pickTime")}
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
            {index + 1 >= items ? t("drills.cockpit.finish") : t("drills.cockpit.next")}
          </button>
        )}
        <button type="button" onClick={onExit}>
          {t("drills.cockpit.quit")}
        </button>
      </div>
    </div>
  );
}
