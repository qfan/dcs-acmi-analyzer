/**
 * Drill 6, Correlate: the controller makes a BRAA call while the radar shows a few contacts. If one
 * sits inside the SOP correlation tolerance (bearing and range), designate it; if none does, answer
 * CLEAN. The feedback shows each candidate's bearing and range against the call, so the player sees
 * why it was in or out.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
  makeCorrelateItem,
  nearestToCall,
  type Offset,
} from "../gen/correlate.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { CorrelateDifficulty } from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { bearingText } from "../world/geo.ts";
import { makeRadar, type RadarOptions, type RadarState, stepRadar } from "../world/radar.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";

export const CORRELATE_PER_SET = 10;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

export function correlateSetKey(d: CorrelateDifficulty): string {
  return `correlate:${d.readouts ? "ro" : "noro"}`;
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
  const baseSeed = useMemo(() => Math.floor(Math.random() * 1e9), []);
  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const tokenRef = useRef(0);
  const [picked, setPicked] = useState<CorrelateAnswer | null>(null);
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
    (index: number) => {
      const token = ++tokenRef.current;
      dc.voice.stopAll();
      const item = makeCorrelateItem(
        baseSeed + index * 7919,
        d,
        dc.names,
        dc.sop,
        subCaseWeights(progress, "correlate", CORRELATE_CASES.length),
      );
      const radar = makeRadar();
      radar.rangeScaleNm = runRef.current?.radar.rangeScaleNm ?? 80;
      runRef.current = {
        index,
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
      setTick((x) => x + 1);
      playCall(item, token);
    },
    [baseSeed, d, dc, progress, playCall],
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
      const r: ItemResult = {
        score: correct ? 100 : 0,
        timeS: (performance.now() - run.shownAt) / 1000,
        subCase: run.item.subCase,
        correct,
      };
      recordItem(progress, "correlate", r);
      setResults((rs) => [...rs, r]);
      setPicked(a);
    },
    [picked, progress],
  );

  const sayAgain = useCallback(() => {
    const run = runRef.current;
    if (!run || picked) return;
    run.repeats++;
    dc.voice.stopAll();
    playCall(run.item, tokenRef.current);
    setTick((x) => x + 1);
  }, [dc, picked, playCall]);

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= CORRELATE_PER_SET) {
      tokenRef.current++;
      dc.voice.stopAll();
      const s = summarize(results);
      const best = recordSet(progress, correlateSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      return;
    }
    startItem(run.index + 1);
  }, [results, progress, d, dc, startItem]);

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
      stepRadar(run.radar, world, dt, RADAR_OPTS);
      const tracks = tracksOf(run);
      const truth = picked && run.item.targetGid ? groupMembers(world, run.item.targetGid) : [];
      const answerId = picked && picked !== "clean" ? picked : null;
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world,
            radar: run.radar,
            radarOpts: RADAR_OPTS,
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
            opts: RADAR_OPTS,
            tracks,
            cursor: run.radCursor,
            tdc: true,
            silent: false,
            readouts: d.readouts,
            truthIds: picked ? truth : undefined,
            answerId,
          });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [d, picked]);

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
    if (!run || picked) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height);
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

  // ----- keyboard -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onExit();
      if (summary) return;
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
  }, [picked, choose, next, onExit, summary, sayAgain]);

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
  const sop = dc.sop;
  const where = (o: Offset) =>
    t("drills.correlate.where", {
      be: `${bearingText(o.bearingDeg)}/${Math.round(o.rangeNm)}`,
      db: signed(o.dBearingDeg),
      dr: signed(o.dRangeNm),
    });

  const feedback: string[] = [];
  if (picked && item) {
    const correct = correlateCorrect(item, picked);
    feedback.push(
      correct ? t("drills.cockpit.correct", { score: 100 }) : t("drills.cockpit.wrong", { score: 0 }),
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
  }

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.correlate.title")}</span>
            <SetCounter index={run?.index ?? 0} of={CORRELATE_PER_SET} scores={results.map((r) => r.score)} />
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
          {picked && (
            <div className="dr-feedback">
              {feedback.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          )}
          <div className="dr-panel-foot">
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
            {picked && (
              <button type="button" className="dr-primary" onClick={next}>
                {run && run.index + 1 >= CORRELATE_PER_SET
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
      <Ddi
        name={t("drills.cockpit.rightDdi")}
        className="dr-right"
        left={[
          { label: "▲", title: t("drills.correlate.osbRangeUp"), onClick: () => rangeStep(1) },
          { label: "▼", title: t("drills.correlate.osbRangeDown"), onClick: () => rangeStep(-1) },
        ]}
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
