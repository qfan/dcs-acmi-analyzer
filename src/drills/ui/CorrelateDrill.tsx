/**
 * Drill 6, Correlate: the controller makes a BRAA call while the radar shows a few contacts. If one
 * sits inside the SOP correlation tolerance (bearing and range), designate it; if none does, answer
 * CLEAN. The feedback shows each candidate's bearing and range against the call, so the player sees
 * why it was in or out.
 *
 * With Meld on, a correct designation leads to a second step: the radar now has real elevation
 * coverage and azimuth limits, set wrong, and the player moves the antenna, the scan and the cursor
 * until the called group is in coverage.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { makeRng } from "../../game/sim/rng.ts";
import { subtitle } from "../calls/script.ts";
import { Ddi } from "../cockpit/Ddi.tsx";
import { bScopeLayout, drawRadarAttack, pickTrack, screenToBScope } from "../cockpit/hornet/radarAttack.ts";
import {
  drawSaPage,
  pickSaTrack,
  SA_SCALES_NM,
  type SaViewOpts,
  saCamera,
  saToWorld,
} from "../cockpit/hornet/saPage.ts";
import { type DisplayTrack, displayTracks } from "../cockpit/tracks.ts";
import {
  CORRELATE_CASES,
  type CorrelateAnswer,
  type CorrelateItem,
  contactOffset,
  correlateCorrect,
  gradeMeld,
  MELD_OPTS,
  type MeldGrade,
  makeCorrelateItem,
  misSetScan,
  nearestToCall,
  type Offset,
} from "../gen/correlate.ts";
import { sayAgainPenalty } from "../grade.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { CorrelateDifficulty } from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { bearingText } from "../world/geo.ts";
import { makeRadar, type RadarOptions, type RadarState, setScan, stepRadar } from "../world/radar.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { newSeed } from "./seed.ts";
import { type Replay, useRetry } from "./useRetry.ts";

export const CORRELATE_PER_SET = 10;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

export function correlateSetKey(d: CorrelateDifficulty): string {
  return `correlate:${d.readouts ? "ro" : "noro"}${d.meld ? ":meld" : ""}`;
}

const SA_VIEW = (scaleNm: number, readouts: boolean): SaViewOpts => ({
  center: "own",
  orientation: "heading",
  scaleNm,
  bullsRings: false,
  cursorReadout: readouts,
});

interface Run {
  index: number;
  /** Seed and weights, so a missed item can be retried exactly. */
  replay: Replay;
  item: CorrelateItem;
  radar: RadarState;
  radCursor: { azDeg: number; rangeNm: number };
  saCursor: { x: number; y: number } | null;
  saScale: number;
  repeats: number;
  shownAt: number;
  lastFrame: number;
}

/** Own-radar tracks only: correlating is about what your radar sees, so no datalink. */
const tracksOf = (run: Run): DisplayTrack[] => displayTracks(run.item.world, run.radar, false);

/** Azimuth off the nose as the scope reads it: "12L", "0", "30R". */
const azText = (deg: number): string => {
  const a = Math.round(deg);
  return a === 0 ? "0" : `${Math.abs(a)}${a < 0 ? "L" : "R"}`;
};

/** "+3°" / "−2 nm": signed and whole, with a real minus sign. */
const signed = (x: number): string => {
  const r = Math.round(x);
  return r === 0 ? "0" : `${r > 0 ? "+" : "−"}${Math.abs(r)}`;
};

export function CorrelateDrill({
  ctx: dc,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const d = dc.difficulty.correlate;
  // Each set draws from a new seed, so Again doesn't repeat the set just played.
  const baseSeed = useRef(newSeed());
  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const retry = useRetry<Replay>();
  const total = retry.queue?.length ?? CORRELATE_PER_SET;
  const tokenRef = useRef(0);
  const [picked, setPicked] = useState<CorrelateAnswer | null>(null);
  /** The meld step: null when there is none, "set" while the player sets the scan, then the grade. */
  const [meld, setMeld] = useState<null | "set" | MeldGrade>(null);
  const done = picked !== null && meld !== "set";
  const [results, setResults] = useState<ItemResult[]>([]);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [, setTick] = useState(0);
  const showSubs = dc.voiceSettings.subtitles || !dc.voice.available;

  const playCall = useCallback(
    (item: CorrelateItem, token: number) => {
      void (async () => {
        await dc.voice.ready();
        if (tokenRef.current !== token) return;
        dc.voice.play(item.call, {
          rate: dc.voiceSettings.rate,
          volume: dc.voiceSettings.volume,
          radioFx: dc.voiceSettings.radioFx,
        });
      })();
    },
    [dc],
  );

  const startItem = useCallback(
    (index: number, replay?: Replay) => {
      const seed = replay?.seed ?? baseSeed.current + index * 7919;
      const weights =
        replay?.weights ?? subCaseWeights(progress, "correlate", CORRELATE_CASES.length, dc.focus);
      const token = ++tokenRef.current;
      dc.voice.stopAll();
      const item = makeCorrelateItem(seed, d, dc.names, dc.sop, weights);
      const radar = makeRadar();
      radar.rangeScaleNm = runRef.current?.radar.rangeScaleNm ?? 80;
      runRef.current = {
        index,
        replay: { seed, weights },
        item,
        radar,
        radCursor: { azDeg: 0, rangeNm: 30 },
        saCursor: null,
        saScale: runRef.current?.saScale ?? 80,
        repeats: 0,
        shownAt: performance.now(),
        lastFrame: performance.now(),
      };
      setPicked(null);
      setMeld(null);
      setTick((x) => x + 1);
      playCall(item, token);
    },
    [d, dc, progress, playCall],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per mounted set
  useEffect(() => {
    startItem(0);
    return () => {
      tokenRef.current++;
      dc.voice.stopAll();
    };
  }, []);

  const choose = useCallback(
    (a: CorrelateAnswer) => {
      const run = runRef.current;
      if (!run || picked) return;
      const correct = correlateCorrect(run.item, a);
      if (d.meld && correct && run.item.targetGid) {
        // Right group: now meld on it. The result is recorded once the scan is set.
        misSetScan(makeRng(run.item.seed + 1), run.item, run.radar);
        run.radCursor = { azDeg: 0, rangeNm: Math.min(run.radar.rangeScaleNm, 10) };
        setPicked(a);
        setMeld("set");
        return;
      }
      const r: ItemResult = {
        score: correct ? Math.max(0, 100 - sayAgainPenalty(run.repeats)) : 0,
        timeS: (performance.now() - run.shownAt) / 1000,
        subCase: run.item.subCase,
        correct,
      };
      if (!r.correct) retry.miss(run.replay);
      if (!retry.queue) recordItem(progress, "correlate", r);
      setResults((rs) => [...rs, r]);
      setPicked(a);
    },
    [picked, progress, d.meld, retry.queue, retry.miss],
  );

  const finishMeld = useCallback(() => {
    const run = runRef.current;
    if (!run || meld !== "set") return;
    const g = gradeMeld(run.item, run.radar, run.radCursor.rangeNm);
    // Half for the correlation (already right), half for the meld.
    const r: ItemResult = {
      score: Math.max(0, Math.round(50 + g.score / 2) - sayAgainPenalty(run.repeats)),
      timeS: (performance.now() - run.shownAt) / 1000,
      subCase: run.item.subCase,
      correct: g.members > 0 && g.inside === g.members,
    };
    if (!r.correct) retry.miss(run.replay);
    if (!retry.queue) recordItem(progress, "correlate", r);
    setResults((rs) => [...rs, r]);
    setMeld(g);
  }, [meld, progress, retry.queue, retry.miss]);

  const sayAgain = useCallback(() => {
    const run = runRef.current;
    if (!run || (picked && meld !== "set")) return;
    run.repeats++;
    dc.voice.stopAll();
    playCall(run.item, tokenRef.current);
    setTick((x) => x + 1);
  }, [dc, picked, meld, playCall]);

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= total) {
      tokenRef.current++;
      dc.voice.stopAll();
      const s = summarize(results);
      const best = !retry.queue && !dc.focus && recordSet(progress, correlateSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    startItem(run.index + 1, retry.queue?.[run.index + 1]);
  }, [results, progress, d, dc, startItem, total, retry.queue]);

  // ----- drawing -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - run.lastFrame) / 1000);
      run.lastFrame = now;
      const world = run.item.world;
      const ropts = meld ? MELD_OPTS : RADAR_OPTS;
      stepRadar(run.radar, world, dt, ropts);
      const tracks = tracksOf(run);
      const truth = done && run.item.targetGid ? groupMembers(world, run.item.targetGid) : [];
      const answerId = done && picked !== "clean" ? picked : null;
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world,
            radar: run.radar,
            radarOpts: ropts,
            radarSilent: false,
            tracks,
            view: SA_VIEW(run.saScale, d.readouts),
            cursor: run.saCursor,
            tdc: false,
            highlightIds: truth,
            answerId,
          });
      }
      if (radRef.current) {
        const [c, w, h] = fitCanvas(radRef.current);
        if (c)
          drawRadarAttack(c, w, h, {
            world,
            radar: run.radar,
            opts: ropts,
            tracks,
            cursor: run.radCursor,
            tdc: true,
            silent: false,
            readouts: d.readouts,
            truthIds: done ? truth : undefined,
            answerId,
          });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [d, picked, meld, done]);

  // ----- pointer input -----
  const onRadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height);
    const p = screenToBScope(L, run.radar, e.clientX - r.left, e.clientY - r.top);
    run.radCursor = {
      azDeg: Math.max(-70, Math.min(70, p.azDeg)),
      rangeNm: Math.max(0, Math.min(run.radar.rangeScaleNm, p.rangeNm)),
    };
  };
  const onRadClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height);
    if (meld === "set") {
      // Meld: a click moves the scan centre to the cursor's azimuth.
      onRadMove(e);
      setScan(run.radar, { azCenterDeg: Math.round(run.radCursor.azDeg) });
      setTick((x) => x + 1);
      return;
    }
    if (picked) return;
    const id = pickTrack(L, run.item.world, run.radar, tracksOf(run), e.clientX - r.left, e.clientY - r.top);
    if (id) choose(id);
  };
  const onSaMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.world, SA_VIEW(run.saScale, d.readouts));
    run.saCursor = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
  };
  const onSaClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run || picked) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.world, SA_VIEW(run.saScale, d.readouts));
    const id = pickSaTrack(cam, tracksOf(run), e.clientX - r.left, e.clientY - r.top);
    if (id) choose(id);
  };
  const saStep = (dir: 1 | -1) => {
    const run = runRef.current;
    if (!run) return;
    const i = SA_SCALES_NM.indexOf(run.saScale as (typeof SA_SCALES_NM)[number]) + dir;
    run.saScale = SA_SCALES_NM[Math.max(0, Math.min(SA_SCALES_NM.length - 1, i))] ?? run.saScale;
    setTick((x) => x + 1);
  };
  const rangeStep = (dir: 1 | -1) => {
    const run = runRef.current;
    if (!run) return;
    const scales = run.radar.spec.rangeScalesNm;
    const i = scales.indexOf(run.radar.rangeScaleNm) + dir;
    run.radar.rangeScaleNm = scales[Math.max(0, Math.min(scales.length - 1, i))] ?? run.radar.rangeScaleNm;
    setTick((x) => x + 1);
  };

  const scanBump = (fn: (r: RadarState) => void) => {
    const run = runRef.current;
    if (!run) return;
    fn(run.radar);
    setTick((x) => x + 1);
  };
  const cycle = <T,>(xs: readonly T[], v: T): T => xs[(xs.indexOf(v) + 1) % xs.length] as T;
  const elevStep = (deg: number) =>
    scanBump((r) => setScan(r, { elevDeg: Math.round((r.elevDeg + deg) * 2) / 2 }));

  // ----- keyboard -----
  // biome-ignore lint/correctness/useExhaustiveDependencies: elevStep only touches the run ref
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
      if (meld === "set") {
        const fine = e.shiftKey ? 2 : 0.5;
        if (e.key === "Enter") {
          e.preventDefault();
          return finishMeld();
        }
        if (e.key === "w" || e.key === "W" || e.key === "PageUp") return elevStep(fine);
        if (e.key === "s" || e.key === "S" || e.key === "PageDown") return elevStep(-fine);
        if (e.key === "r" || e.key === "R") return sayAgain();
        return;
      }
      if (picked && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      if (picked) return;
      if (e.key === "c" || e.key === "C") return choose("clean");
      if (e.key === "r" || e.key === "R") return sayAgain();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, choose, next, onExit, summary, sayAgain, meld, finishMeld]);

  if (summary)
    return (
      <SetResults
        drill="correlate"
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
  const sop = dc.sop;
  const where = (o: Offset) =>
    t("drills.correlate.where", {
      be: `${bearingText(o.bearingDeg)}/${Math.round(o.rangeNm)}`,
      db: signed(o.dBearingDeg),
      dr: signed(o.dRangeNm),
    });

  const feedback: string[] = [];
  if (done && item && picked) {
    const correct = correlateCorrect(item, picked);
    const grade = meld !== null && typeof meld === "object" ? meld : null;
    const score = grade ? Math.round(50 + grade.score / 2) : correct ? 100 : 0;
    feedback.push(
      correct && (!grade || grade.score === 100)
        ? t("drills.cockpit.correct", { score })
        : t("drills.cockpit.wrong", { score }),
    );
    feedback.push(
      t("drills.correlate.called", {
        be: `${bearingText(item.calledBearingDeg)}/${item.calledRangeNm}`,
        deg: sop.correlationDeg,
        nm: sop.correlationNm,
      }),
    );
    if (item.targetGid) {
      const id = groupMembers(item.world, item.targetGid)[0];
      const off = id ? contactOffset(item, id, sop) : null;
      if (off) feedback.push(t("drills.correlate.match", { where: where(off) }));
    } else {
      const n = nearestToCall(item, sop);
      feedback.push(
        n ? t("drills.correlate.cleanNearest", { where: where(n.off) }) : t("drills.correlate.clean"),
      );
    }
    if (picked !== "clean" && !correct) {
      const off = contactOffset(item, picked, sop);
      if (off) feedback.push(t("drills.correlate.yourPick", { where: where(off) }));
    }
    if (picked === "clean" && !correct) feedback.push(t("drills.correlate.notClean"));
    if (grade) {
      feedback.push(
        grade.inside === grade.members
          ? t("drills.correlate.meldIn")
          : grade.inside === 0
            ? t("drills.correlate.meldOut")
            : t("drills.correlate.meldSome", { n: grade.inside, m: grade.members }),
      );
      feedback.push(
        t("drills.correlate.meldCoverage", {
          top: Math.round(grade.topFt / 1000),
          bottom: Math.round(grade.bottomFt / 1000),
          nm: item.calledRangeNm,
          alt: Math.round(item.calledAltFt / 1000),
        }),
      );
      feedback.push(
        t("drills.correlate.meldAz", {
          lo: azText(grade.azLimitsDeg[0]),
          hi: azText(grade.azLimitsDeg[1]),
          az: azText(grade.groupAzDeg),
        }),
      );
      const c = run?.radCursor.rangeNm ?? 0;
      feedback.push(
        grade.cursorOk
          ? t("drills.correlate.meldCursorOk", { c: Math.round(c), nm: item.calledRangeNm })
          : t("drills.correlate.meldCursorOff", { c: Math.round(c), nm: item.calledRangeNm }),
      );
    }
  }

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.correlate.title")}</span>
            <SetCounter index={run?.index ?? 0} of={total} scores={results.map((r) => r.score)} />
          </div>
          {item && (showSubs || picked) && (
            <div className="dr-subs">
              <p className="own">{subtitle(item.call)}</p>
            </div>
          )}
          {!picked && (
            <p className="dr-prompt">
              {t("drills.correlate.prompt", { deg: sop.correlationDeg, nm: sop.correlationNm })}
            </p>
          )}
          {meld === "set" && item && (
            <p className="dr-prompt">
              {t("drills.correlate.meldPrompt", {
                alt: Math.round(item.calledAltFt / 1000),
                nm: item.calledRangeNm,
              })}
            </p>
          )}
          {done && (
            <div className="dr-feedback">
              {feedback.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          )}
          <div className="dr-panel-foot">
            {meld === "set" && (
              <button type="button" onClick={sayAgain} title={t("drills.cockpit.sayAgainHint")}>
                {t("drills.cockpit.sayAgain")}
                {run && run.repeats > 0 && ` (${run.repeats})`}
              </button>
            )}
            {!picked && (
              <>
                <button type="button" onClick={sayAgain} title={t("drills.cockpit.sayAgainHint")}>
                  {t("drills.cockpit.sayAgain")}
                  {run && run.repeats > 0 && ` (${run.repeats})`}
                </button>
                <button type="button" onClick={() => choose("clean")} title={t("drills.correlate.cleanHint")}>
                  <kbd>C</kbd> {t("drills.correlate.cleanButton")}
                </button>
              </>
            )}
            {meld === "set" && (
              <button type="button" className="dr-primary" onClick={finishMeld}>
                <kbd>Enter</kbd> {t("drills.correlate.meldSet")}
              </button>
            )}
            {done && (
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
      <Ddi
        name={t("drills.cockpit.rightDdi")}
        className="dr-right"
        left={[
          { label: "▲", title: t("drills.correlate.osbRangeUp"), onClick: () => rangeStep(1) },
          { label: "▼", title: t("drills.correlate.osbRangeDown"), onClick: () => rangeStep(-1) },
          null,
          ...(meld === "set"
            ? [
                { label: "EL▲", title: t("drills.cockpit.osbElevUp"), onClick: () => elevStep(0.5) },
                { label: "EL▼", title: t("drills.cockpit.osbElevDown"), onClick: () => elevStep(-0.5) },
              ]
            : []),
        ]}
        bottom={
          meld === "set" && run
            ? [
                {
                  label: `AZ ${run.radar.azWidthDeg}`,
                  title: t("drills.cockpit.osbAz"),
                  onClick: () =>
                    scanBump((r) => setScan(r, { azWidthDeg: cycle(r.spec.azWidthsDeg, r.azWidthDeg) })),
                },
                {
                  label: `${run.radar.bars}B`,
                  title: t("drills.cockpit.osbBars"),
                  onClick: () => scanBump((r) => setScan(r, { bars: cycle(r.spec.barOptions, r.bars) })),
                },
                {
                  label: "CTR",
                  title: t("drills.cockpit.osbCenter"),
                  onClick: () => scanBump((r) => setScan(r, { azCenterDeg: 0 })),
                },
              ]
            : undefined
        }
      >
        <canvas ref={radRef} className="dr-canvas" onPointerMove={onRadMove} onPointerDown={onRadClick} />
      </Ddi>
      <Ddi
        name={t("drills.cockpit.ampcd")}
        className="dr-ampcd"
        left={[
          { label: "▲", title: t("drills.cockpit.osbScaleUp"), onClick: () => saStep(1) },
          { label: "▼", title: t("drills.cockpit.osbScaleDown"), onClick: () => saStep(-1) },
        ]}
      >
        <canvas ref={saRef} className="dr-canvas" onPointerMove={onSaMove} onPointerDown={onSaClick} />
      </Ddi>
    </div>
  );
}
