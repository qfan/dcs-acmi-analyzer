/** Drill 9 "Brevity": term ↔ meaning cards, four choices, weighted toward the words you miss. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { makeRng, type Rng } from "../../game/sim/rng.ts";
import { BREVITY, type BrevityTerm, termsForTier } from "../content/brevity.ts";
import { focusWeights } from "../focus.ts";
import { weightedIndex } from "../gen/common.ts";
import { type Progress, recordItem, recordSet, saveProgress } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { useRetry } from "./useRetry.ts";

const ITEMS = 10;

interface Card {
  term: BrevityTerm;
  /** Index of the term in BREVITY: the adaptive sub-case. */
  subCase: number;
  askTerm: boolean;
  options: BrevityTerm[];
}

function makeCard(
  rng: Rng,
  pool: BrevityTerm[],
  progress: Progress,
  direction: DrillContext["difficulty"]["brevity"]["direction"],
  focus: DrillContext["focus"] = null,
): Card {
  const base = pool.map((b) => 2 ** (3 - (progress.boxes[`brevity:${BREVITY.indexOf(b)}`] ?? 3)));
  const focused = focus?.drill === "brevity" ? pool.indexOf(BREVITY[focus.subCase] as BrevityTerm) : -1;
  const weights = focused >= 0 ? focusWeights(base, focused) : base;
  const term = pool[weightedIndex(rng, weights)] as BrevityTerm;
  const others = pool.filter((b) => b !== term);
  const options = [term];
  while (options.length < 4 && others.length > 0)
    options.push(others.splice(Math.floor(rng() * others.length), 1)[0] as BrevityTerm);
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j] as BrevityTerm, options[i] as BrevityTerm];
  }
  const askTerm = direction === "meaningToTerm" || (direction === "mixed" && rng() < 0.5);
  return { term, subCase: BREVITY.indexOf(term), askTerm, options };
}

export function BrevityDrill({
  ctx,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const cfg = ctx.difficulty.brevity;
  const pool = useMemo(() => termsForTier(cfg.tier), [cfg.tier]);
  const rng = useMemo(() => makeRng(Math.floor(Math.random() * 1e9)), []);
  const [card, setCard] = useState<Card>(() => makeCard(rng, pool, progress, cfg.direction, ctx.focus));
  const retry = useRetry<Card>();
  const items = retry.queue?.length ?? ITEMS;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<BrevityTerm | null>(null);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const shownAt = useRef(performance.now());

  useEffect(() => {
    shownAt.current = performance.now();
    if (cfg.speak && !card.askTerm)
      ctx.voice.play(
        {
          id: `brev-${index}`,
          speaker: "aic",
          forOwnFlight: true,
          segments: [{ kind: "word", text: card.term.term }],
        },
        { rate: ctx.voiceSettings.rate, volume: ctx.voiceSettings.volume, radioFx: false },
      );
    return () => ctx.voice.stopAll();
  }, [card, cfg.speak, ctx, index]);

  const choose = useCallback(
    (b: BrevityTerm) => {
      if (picked) return;
      setPicked(b);
      const correct = b === card.term;
      const r: ItemResult = {
        score: correct ? 100 : 0,
        timeS: (performance.now() - shownAt.current) / 1000,
        subCase: card.subCase,
        correct,
      };
      if (!correct) retry.miss(card);
      if (!retry.queue) recordItem(progress, "brevity", r);
      setResults((rs) => [...rs, r]);
    },
    [picked, card, progress, retry.miss, retry.queue],
  );

  const next = useCallback(() => {
    if (index + 1 >= items) {
      const s = summarize(results);
      const best =
        !retry.queue && !ctx.focus && recordSet(progress, `brevity:T${cfg.tier}:${cfg.direction}`, s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setCard(retry.queue?.[index + 1] ?? makeCard(rng, pool, progress, cfg.direction, ctx.focus));
  }, [index, results, progress, cfg, rng, pool, ctx.focus, retry.queue, items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
      if (picked && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      const n = Number.parseInt(e.key, 10);
      const o = card.options[n - 1];
      if (!picked && o) choose(o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, card, choose, next, onExit, summary]);

  if (summary)
    return (
      <SetResults
        drill="brevity"
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          setSummary(null);
          setResults([]);
          setIndex(0);
          setPicked(null);
          retry.stop();
          setCard(makeCard(rng, pool, progress, cfg.direction, ctx.focus));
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
          },
        }}
      />
    );

  return (
    <div className="dr-brevity">
      <div className="dr-panel-head">
        <span>{t("drills.menu.brevity.title")}</span>
        <SetCounter index={index} of={items} />
      </div>
      <p className="dr-question">{card.askTerm ? card.term.meaning : card.term.term}</p>
      <p className="dr-prompt">
        {card.askTerm ? t("drills.brevity.pickTerm") : t("drills.brevity.pickMeaning")}
      </p>
      {picked && (
        <p className="dr-verdict">
          {picked === card.term
            ? t("drills.brevity.verdictRight")
            : t("drills.brevity.verdictWrong", {
                n: card.options.indexOf(card.term) + 1,
              })}
        </p>
      )}
      <div className="dr-options">
        {card.options.map((o, i) => {
          // Marked by symbol, words and border style as well as colour, so it reads without colour.
          const isAnswer = !!picked && o === card.term;
          const isPick = !!picked && o === picked;
          const cls = isAnswer ? "right" : isPick ? "wrong" : picked ? "other" : "";
          return (
            <button type="button" key={o.term} className={cls} onClick={() => choose(o)} disabled={!!picked}>
              <span className="dr-mark" aria-hidden="true">
                {isAnswer ? "✓" : isPick ? "✗" : ""}
              </span>
              <kbd>{i + 1}</kbd> <span className="dr-option-text">{card.askTerm ? o.term : o.meaning}</span>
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
        {picked && (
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
