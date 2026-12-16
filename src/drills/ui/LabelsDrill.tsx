/**
 * Drill 4, Labels (recognise): a picture of 2–3 groups shows on the SA page as datalink tracks.
 * Name its label as a Type 3 picture would: AZIMUTH or RANGE for two groups; WALL, LADDER, VIC or
 * CHAMPAGNE for three. No call is played: the skill is reading the shape against the threat axis.
 * After each answer the label is shown the way a Type 3 picture opens ("3 GROUPS VIC 12 DEEP,
 * 14 WIDE").
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Ddi } from "../cockpit/Ddi.tsx";
import { drawRadarAttack } from "../cockpit/hornet/radarAttack.ts";
import { drawSaPage, SA_SCALES_NM, type SaViewOpts, saCamera, saToWorld } from "../cockpit/hornet/saPage.ts";
import { displayTracks } from "../cockpit/tracks.ts";
import { LABEL_WORDS, type LabelItem, labelCall, makeLabelItem } from "../gen/labels.ts";
import { FORMATIONS, type Formation } from "../gen/picture.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { LabelsDifficulty } from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { makeRadar, type RadarOptions, type RadarState } from "../world/radar.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";

export const LABELS_PER_SET = 10;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

export function labelsSetKey(d: LabelsDifficulty): string {
  return `labels:${d.groups}:L${d.level}`;
}

const saView = (d: LabelsDifficulty, scaleNm: number): SaViewOpts => ({
  center: "own",
  orientation: d.level <= 2 ? "north" : "heading",
  scaleNm,
  bullsRings: false,
  cursorReadout: true,
});

interface Run {
  index: number;
  item: LabelItem;
  radar: RadarState;
  saCursor: { x: number; y: number } | null;
  saScale: number;
  shownAt: number;
}

export function LabelsDrill({
  ctx: dc,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const d = dc.difficulty.labels;
  const baseSeed = useMemo(() => Math.floor(Math.random() * 1e9), []);
  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const [picked, setPicked] = useState<Formation | null>(null);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [, setTick] = useState(0);

  const startItem = useCallback(
    (index: number) => {
      const item = makeLabelItem(
        baseSeed + index * 7919,
        d,
        dc.names,
        dc.sop,
        subCaseWeights(progress, "labels", FORMATIONS.length),
      );
      runRef.current = {
        index,
        item,
        radar: makeRadar(),
        saCursor: null,
        saScale: runRef.current?.saScale ?? 80,
        shownAt: performance.now(),
      };
      setPicked(null);
      setTick((x) => x + 1);
    },
    [baseSeed, d, dc, progress],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per mounted set
  useEffect(() => startItem(0), []);

  const choose = useCallback(
    (f: Formation) => {
      const run = runRef.current;
      if (!run || picked) return;
      const correct = f === run.item.label;
      const r: ItemResult = {
        score: correct ? 100 : 0,
        timeS: (performance.now() - run.shownAt) / 1000,
        subCase: run.item.subCase,
        correct,
      };
      recordItem(progress, "labels", r);
      setResults((rs) => [...rs, r]);
      setPicked(f);
    },
    [picked, progress],
  );

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= LABELS_PER_SET) {
      const s = summarize(results);
      const best = recordSet(progress, labelsSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    startItem(run.index + 1);
  }, [results, progress, d, startItem]);

  // ----- drawing -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const world = run.item.picture.world;
      const tracks = displayTracks(world, run.radar, true);
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world,
            radar: run.radar,
            radarOpts: RADAR_OPTS,
            radarSilent: true,
            tracks,
            view: saView(d, run.saScale),
            cursor: run.saCursor,
            tdc: true,
            highlightIds: picked ? run.item.picture.groups.flatMap((g) => groupMembers(world, g.gid)) : [],
          });
      }
      if (radRef.current) {
        const [c, w, h] = fitCanvas(radRef.current);
        if (c)
          drawRadarAttack(c, w, h, {
            world,
            radar: run.radar,
            opts: RADAR_OPTS,
            tracks,
            cursor: { azDeg: 0, rangeNm: 20 },
            tdc: false,
            silent: true,
            readouts: false,
          });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [d, picked]);

  const onSaMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.picture.world, saView(d, run.saScale));
    run.saCursor = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
  };
  const saStep = (dir: 1 | -1) => {
    const run = runRef.current;
    if (!run) return;
    const i = SA_SCALES_NM.indexOf(run.saScale as (typeof SA_SCALES_NM)[number]) + dir;
    run.saScale = SA_SCALES_NM[Math.max(0, Math.min(SA_SCALES_NM.length - 1, i))] ?? run.saScale;
    setTick((x) => x + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
      if (picked && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      const n = Number.parseInt(e.key, 10);
      const o = runRef.current?.item.options[n - 1];
      if (!picked && o) choose(o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, choose, next, onExit, summary]);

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
              startItem(0);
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

  const run = runRef.current;
  const item = run?.item;

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.labels.title")}</span>
            <SetCounter index={run?.index ?? 0} of={LABELS_PER_SET} scores={results.map((r) => r.score)} />
          </div>
          <p className="dr-prompt">{t("drills.labels.prompt")}</p>
          {picked && item && (
            <div className="dr-feedback">
              <p>
                {picked === item.label
                  ? t("drills.cockpit.correct", { score: 100 })
                  : t("drills.cockpit.wrong", { score: 0 })}
              </p>
              <p>
                <strong>{labelCall(item.label, item.dims)}</strong>
              </p>
              <p>{t(`drills.labels.why.${item.label}`)}</p>
            </div>
          )}
          <div className="dr-options">
            {item?.options.map((o, i) => {
              // Marked by symbol, words and border style as well as colour, so it reads without colour.
              const isAnswer = !!picked && o === item.label;
              const isPick = !!picked && o === picked;
              const cls = isAnswer ? "right" : isPick ? "wrong" : picked ? "other" : "";
              return (
                <button type="button" key={o} className={cls} onClick={() => choose(o)} disabled={!!picked}>
                  <span className="dr-mark" aria-hidden="true">
                    {isAnswer ? "✓" : isPick ? "✗" : ""}
                  </span>
                  <kbd>{i + 1}</kbd> <span className="dr-option-text">{LABEL_WORDS[o]}</span>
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
                {run && run.index + 1 >= LABELS_PER_SET
                  ? t("drills.cockpit.finish")
                  : t("drills.cockpit.next")}
              </button>
            )}
            <button type="button" onClick={onExit}>
              {t("drills.cockpit.quit")}
            </button>
          </div>
        </div>
      </Ddi>
      <Ddi name={t("drills.cockpit.rightDdi")} className="dr-right">
        <canvas ref={radRef} className="dr-canvas" />
      </Ddi>
      <Ddi
        name={t("drills.cockpit.ampcd")}
        className="dr-ampcd"
        left={[
          { label: "▲", title: t("drills.cockpit.osbScaleUp"), onClick: () => saStep(1) },
          { label: "▼", title: t("drills.cockpit.osbScaleDown"), onClick: () => saStep(-1) },
        ]}
      >
        <canvas ref={saRef} className="dr-canvas" onPointerMove={onSaMove} />
      </Ddi>
    </div>
  );
}
