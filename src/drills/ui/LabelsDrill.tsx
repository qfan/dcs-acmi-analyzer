/**
 * Drill 4, Labels. Recognise: a picture of 2–4 groups shows on the SA page as datalink tracks.
 * Name its label as a Type 3 picture would: AZIMUTH or RANGE for two groups; WALL, LADDER, VIC or
 * CHAMPAGNE for three; WALL, LADDER or BOX for four. No call is played: the skill is reading the shape against the threat axis.
 * After each answer the label is shown the way a Type 3 picture opens ("3 GROUPS VIC 12 DEEP,
 * 14 WIDE"). Build: the label call is shown with no tracks, and the player places each group on
 * the SA page; the placed picture is graded by the label it reads as from ownship and by the
 * dimensions the call gives.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Ddi } from "../cockpit/Ddi.tsx";
import { drawRadarAttack } from "../cockpit/hornet/radarAttack.ts";
import { drawSaPage, SA_SCALES_NM, type SaViewOpts, saCamera, saToWorld } from "../cockpit/hornet/saPage.ts";
import { displayTracks } from "../cockpit/tracks.ts";
import {
  type BuildGrade,
  gradeBuild,
  isBuildItem,
  LABEL_WORDS,
  type LabelItem,
  labelCall,
  makeLabelItem,
} from "../gen/labels.ts";
import { FORMATIONS, type Formation } from "../gen/picture.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { LabelsDifficulty } from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { makeRadar, type RadarOptions, type RadarState } from "../world/radar.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { newSeed } from "./seed.ts";
import { type Replay, useRetry } from "./useRetry.ts";

export const LABELS_PER_SET = 10;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

export function labelsSetKey(d: LabelsDifficulty): string {
  // Recognise keeps the key it had before the build mode, so its bests carry over.
  return `labels:${d.groups}:L${d.level}${d.mode === "recognise" ? "" : `:${d.mode}`}`;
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
  /** Seed and weights, so a missed item can be retried exactly. */
  replay: Replay;
  item: LabelItem;
  /** Build mode: place the groups from the label call. */
  build: boolean;
  /** Groups placed so far (build mode, world m). */
  marks: { x: number; y: number }[];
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
  // Each set draws from a new seed, so Again doesn't repeat the set just played.
  const baseSeed = useRef(newSeed());
  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const retry = useRetry<Replay>();
  const total = retry.queue?.length ?? LABELS_PER_SET;
  const [picked, setPicked] = useState<Formation | null>(null);
  const [built, setBuilt] = useState<BuildGrade | null>(null);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [, setTick] = useState(0);

  const startItem = useCallback(
    (index: number, replay?: Replay) => {
      const seed = replay?.seed ?? baseSeed.current + index * 7919;
      const weights = replay?.weights ?? subCaseWeights(progress, "labels", FORMATIONS.length, dc.focus);
      const item = makeLabelItem(seed, d, dc.names, dc.sop, weights);
      runRef.current = {
        index,
        replay: { seed, weights },
        item,
        build: isBuildItem(seed, d.mode),
        marks: [],
        radar: makeRadar(),
        saCursor: null,
        saScale: runRef.current?.saScale ?? 80,
        shownAt: performance.now(),
      };
      setPicked(null);
      setBuilt(null);
      setTick((x) => x + 1);
    },
    [d, dc, progress],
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
      if (!r.correct) retry.miss(run.replay);
      if (!retry.queue) recordItem(progress, "labels", r);
      setResults((rs) => [...rs, r]);
      setPicked(f);
    },
    [picked, progress, retry.queue, retry.miss],
  );

  const check = useCallback(() => {
    const run = runRef.current;
    if (!run?.build || built || run.marks.length !== run.item.picture.groups.length) return;
    const g = gradeBuild(run.item, run.marks);
    const r: ItemResult = {
      score: g.score,
      timeS: (performance.now() - run.shownAt) / 1000,
      subCase: run.item.subCase,
      correct: g.correct,
    };
    if (!r.correct) retry.miss(run.replay);
    if (!retry.queue) recordItem(progress, "labels", r);
    setResults((rs) => [...rs, r]);
    setBuilt(g);
  }, [built, progress, retry.queue, retry.miss]);

  const undo = useCallback(() => {
    const run = runRef.current;
    if (!run?.build || built) return;
    run.marks.pop();
    setTick((x) => x + 1);
  }, [built]);

  const answered = picked !== null || built !== null;

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= total) {
      const s = summarize(results);
      const best = !retry.queue && !dc.focus && recordSet(progress, labelsSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    startItem(run.index + 1, retry.queue?.[run.index + 1]);
  }, [results, progress, d, startItem, dc.focus, total, retry.queue]);

  // ----- drawing -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const world = run.item.picture.world;
      // Build mode hides the picture until it is graded.
      const hidden = run.build && !answered;
      const tracks = hidden ? [] : displayTracks(world, run.radar, true);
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
            highlightIds: answered ? run.item.picture.groups.flatMap((g) => groupMembers(world, g.gid)) : [],
            markers: run.marks.map((m, i) => ({
              pos: { ...m, z: 0 },
              kind: "answer" as const,
              label: String(i + 1),
            })),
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
  }, [d, answered]);

  const onSaMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.picture.world, saView(d, run.saScale));
    run.saCursor = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
  };
  const onSaClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run?.build || built || run.marks.length >= run.item.picture.groups.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.picture.world, saView(d, run.saScale));
    const p = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
    run.marks.push({ x: p.x, y: p.y });
    setTick((x) => x + 1);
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
      if (answered && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      if (runRef.current?.build) {
        if (e.key === "Enter") {
          e.preventDefault();
          check();
        } else if (e.key === "Backspace") {
          e.preventDefault();
          undo();
        }
        return;
      }
      const n = Number.parseInt(e.key, 10);
      const o = runRef.current?.item.options[n - 1];
      if (!picked && o) choose(o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, answered, choose, check, undo, next, onExit, summary]);

  if (summary)
    return (
      <SetResults
        drill="labels"
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          baseSeed.current = newSeed();
          setSummary(null);
          setResults([]);
          retry.stop();
          startItem(0);
        }}
        onExit={onExit}
        ctx={dc}
        retry={{
          active: retry.queue !== null,
          missed: retry.missed(),
          start: () => {
            const q = retry.start();
            if (!q[0]) return;
            setSummary(null);
            setResults([]);
            startItem(0, q[0]);
          },
        }}
      />
    );

  const run = runRef.current;
  const item = run?.item;
  const nGroups = item?.picture.groups.length ?? 0;
  const placed = run?.marks.length ?? 0;

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.labels.title")}</span>
            <SetCounter index={run?.index ?? 0} of={total} scores={results.map((r) => r.score)} />
          </div>
          {run?.build && item ? (
            <>
              <p className="dr-prompt">{t("drills.labels.buildPrompt")}</p>
              <p className="dr-label-call">{labelCall(item.label, item.dims, nGroups)}</p>
              {!built && (
                <p>
                  {placed < nGroups
                    ? t("drills.labels.buildPlace", { k: placed + 1, n: nGroups })
                    : t("drills.labels.buildReady")}
                </p>
              )}
              {built && <BuildFeedback item={item} g={built} />}
            </>
          ) : (
            <p className="dr-prompt">{t("drills.labels.prompt")}</p>
          )}
          {picked && item && (
            <div className="dr-feedback">
              <p>
                {picked === item.label
                  ? t("drills.cockpit.correct", { score: 100 })
                  : t("drills.cockpit.wrong", { score: 0 })}
              </p>
              <p>
                <strong>{labelCall(item.label, item.dims, item.picture.groups.length)}</strong>
              </p>
              <p>{t(`drills.labels.why.${item.label}`)}</p>
            </div>
          )}
          <div className="dr-options">
            {!run?.build &&
              item?.options.map((o, i) => {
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
            {run?.build && !built && (
              <>
                <button type="button" onClick={undo} disabled={placed === 0}>
                  {t("drills.labels.undo")}
                </button>
                <button type="button" className="dr-primary" onClick={check} disabled={placed !== nGroups}>
                  {t("drills.labels.check")}
                </button>
              </>
            )}
            {answered && (
              <button type="button" className="dr-primary" onClick={next}>
                {run && run.index + 1 >= total ? t("drills.cockpit.finish") : t("drills.cockpit.next")}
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
        <canvas
          ref={saRef}
          className="dr-canvas"
          onPointerMove={onSaMove}
          onPointerDown={onSaClick}
          aria-label={run?.build && !built ? t("drills.labels.buildCanvas") : undefined}
        />
      </Ddi>
    </div>
  );
}

/** What the placed picture reads as, next to what the call asked for. */
function BuildFeedback({ item, g }: { item: LabelItem; g: BuildGrade }) {
  const { t } = useTranslation();
  const dimLine = (dim: "deep" | "wide", ok: boolean | null, yours: number, called: number) =>
    ok === null ? null : (
      <li key={dim}>
        <span aria-hidden="true">{ok ? "✓ " : "✗ "}</span>
        {t(`drills.labels.buildDim.${dim}`, { yours: Math.round(yours), call: Math.round(called) })}
      </li>
    );
  return (
    <div className="dr-feedback">
      <p>
        {g.correct
          ? t("drills.cockpit.correct", { score: g.score })
          : t("drills.cockpit.wrong", { score: g.score })}
      </p>
      <p>
        {g.label
          ? t("drills.labels.buildReads", { call: labelCall(g.label, g.dims, item.picture.groups.length) })
          : t("drills.labels.buildNoLabel", { n: item.picture.groups.length })}
      </p>
      {g.labelOk ? (
        <ul className="dr-build-dims">
          {dimLine("deep", g.deepOk, g.dims.deepNm, item.dims.deepNm)}
          {dimLine("wide", g.wideOk, g.dims.wideNm, item.dims.wideNm)}
        </ul>
      ) : (
        <p>{t(`drills.labels.why.${item.label}`)}</p>
      )}
      <p>{t("drills.labels.buildShown")}</p>
    </div>
  );
}
