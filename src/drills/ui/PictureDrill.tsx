/**
 * Drill 3, Picture: hear a Type 2 picture of 2–3 groups, place a numbered marker for each group on
 * the SA page in the order called, then answer one question about the picture. Either part can be
 * turned off. The world is frozen at the controller's picture.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { subtitle } from "../calls/script.ts";
import { Ddi } from "../cockpit/Ddi.tsx";
import { drawRadarAttack } from "../cockpit/hornet/radarAttack.ts";
import {
  drawSaPage,
  pickSaTrack,
  SA_SCALES_NM,
  type SaMarker,
  type SaViewOpts,
  saCamera,
  saToWorld,
} from "../cockpit/hornet/saPage.ts";
import { type DisplayTrack, displayTracks } from "../cockpit/tracks.ts";
import {
  FORMATIONS,
  gradePicture,
  makePictureItem,
  type PictureGraded,
  type PictureItem,
  type PictureMark,
} from "../gen/picture.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import { LEAD_IN_RANDOM_S, type PictureDifficulty } from "../settings/difficulty.ts";
import { groupMembers } from "../world/controller.ts";
import { bearingText, polarOf } from "../world/geo.ts";
import { makeRadar, type RadarOptions, type RadarState } from "../world/radar.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { newSeed } from "./seed.ts";
import { type Replay, useRetry } from "./useRetry.ts";

export const PICTURES_PER_SET = 8;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

type Phase = "lead" | "call" | "answer" | "feedback" | "done";
type Step = "place" | "question" | "none";

interface Run {
  index: number;
  /** Seed and weights, so a missed item can be retried exactly. */
  replay: Replay;
  item: PictureItem;
  radar: RadarState;
  saCursor: { x: number; y: number } | null;
  saScale: number;
  marks: PictureMark[];
  ownCallEndedAt: number | null;
  repeats: number;
  markers: SaMarker[];
}

export function pictureSetKey(p: PictureDifficulty): string {
  return `picture:${p.groups}:${p.place ? "P" : ""}${p.question ? "Q" : ""}:L${p.level}:${p.datalink ? "dl" : "nodl"}`;
}

const saView = (p: PictureDifficulty, scaleNm: number): SaViewOpts => ({
  center: "own",
  orientation: p.level <= 2 ? "north" : "heading",
  scaleNm,
  bullsRings: false,
  cursorReadout: p.level <= 3,
});

export function PictureDrill({
  ctx: dc,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const d = dc.difficulty.picture;
  // Each set draws from a new seed, so Again doesn't repeat the set just played.
  const baseSeed = useRef(newSeed());
  const saRef = useRef<HTMLCanvasElement>(null);
  const radRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const retry = useRetry<Replay>();
  const total = retry.queue?.length ?? PICTURES_PER_SET;
  const tokenRef = useRef(0);
  const phaseRef = useRef<Phase>("call");
  const beginRef = useRef<(() => void) | null>(null);

  const [phase, setPhase] = useState<Phase>("call");
  phaseRef.current = phase;
  const [step, setStep] = useState<Step>("none");
  const [results, setResults] = useState<ItemResult[]>([]);
  const resultsRef = useRef<ItemResult[]>([]);
  resultsRef.current = results;
  const [graded, setGraded] = useState<PictureGraded | null>(null);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [, setTick] = useState(0);
  const showSubsLive = dc.voiceSettings.subtitles || !dc.voice.available;

  const tracksOf = useCallback(
    (run: Run): DisplayTrack[] => (d.datalink ? displayTracks(run.item.world, run.radar, true) : []),
    [d.datalink],
  );

  const startItem = useCallback(
    (index: number, replay?: Replay) => {
      const seed = replay?.seed ?? baseSeed.current + index * 7919;
      const weights = replay?.weights ?? subCaseWeights(progress, "picture", FORMATIONS.length, dc.focus);
      const token = ++tokenRef.current;
      dc.voice.stopAll();
      const item = makePictureItem(seed, d, dc.names, dc.sop, weights);
      const prev = runRef.current;
      const run: Run = {
        index,
        replay: { seed, weights },
        item,
        radar: makeRadar(),
        saCursor: null,
        saScale: prev?.saScale ?? 80,
        marks: [],
        ownCallEndedAt: null,
        repeats: 0,
        markers: [],
      };
      runRef.current = run;
      setGraded(null);
      setStep(d.place ? "place" : "question");
      const begin = () => {
        if (tokenRef.current !== token || phaseRef.current !== "lead") return;
        beginRef.current = null;
        phaseRef.current = "call";
        setPhase("call");
        void (async () => {
          await dc.voice.ready();
          if (tokenRef.current !== token) return;
          await dc.voice.play(item.call, {
            rate: dc.voiceSettings.rate,
            volume: dc.voiceSettings.volume,
            radioFx: dc.voiceSettings.radioFx,
          }).ended;
          if (tokenRef.current !== token) return;
          run.ownCallEndedAt = performance.now();
          if (phaseRef.current === "call") setPhase("answer");
        })();
      };
      phaseRef.current = "lead";
      setPhase("lead");
      beginRef.current = null;
      if (d.leadIn === "none") begin();
      else if (d.leadIn === "ready") beginRef.current = begin;
      else {
        const [lo, hi] = LEAD_IN_RANDOM_S;
        window.setTimeout(begin, (lo + Math.random() * (hi - lo)) * 1000);
      }
    },
    [d, dc, progress],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per mounted set
  useEffect(() => {
    startItem(0);
    return () => {
      tokenRef.current++;
      dc.voice.stopAll();
    };
  }, []);

  const finish = useCallback(
    (answer: number | null) => {
      const run = runRef.current;
      if (!run || phaseRef.current === "feedback" || phaseRef.current === "done") return;
      tokenRef.current++;
      dc.voice.stopAll();
      const g = gradePicture(run.item, d.place ? run.marks : null, answer, run.repeats);
      const timeS = run.ownCallEndedAt === null ? 0 : (performance.now() - run.ownCallEndedAt) / 1000;
      const r: ItemResult = { score: g.score, timeS, subCase: run.item.subCase, correct: g.correct };
      if (!r.correct) retry.miss(run.replay);
      if (!retry.queue) recordItem(progress, "picture", r);
      run.markers = [
        ...run.item.groups.map((gr, i) => ({ pos: gr.pos, kind: "truth" as const, label: String(i + 1) })),
        ...run.marks.map((m, i) => ({ pos: m.point, kind: "answer" as const, label: String(i + 1) })),
      ];
      setGraded(g);
      setResults((rs) => [...rs, r]);
      phaseRef.current = "feedback";
      setPhase("feedback");
      setStep("none");
    },
    [d.place, dc, progress, retry.miss, retry.queue],
  );

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= total) {
      const s = summarize(resultsRef.current);
      const best = !retry.queue && !dc.focus && recordSet(progress, pictureSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      setPhase("done");
      return;
    }
    startItem(run.index + 1, retry.queue?.[run.index + 1]);
  }, [d, progress, startItem, dc.focus, total, retry.queue]);

  const answering = phase === "call" || phase === "answer";

  const place = useCallback(
    (m: PictureMark) => {
      const run = runRef.current;
      if (!run || run.marks.length >= run.item.groups.length) return;
      run.marks.push(m);
      if (run.marks.length === run.item.groups.length) {
        if (d.question && run.item.question) setStep("question");
        else finish(null);
      }
      setTick((x) => x + 1);
    },
    [d.question, finish],
  );

  const undo = useCallback(() => {
    const run = runRef.current;
    if (!run || !d.place || run.marks.length === 0) return;
    run.marks.pop();
    setStep("place");
    setTick((x) => x + 1);
  }, [d.place]);

  const choose = useCallback(
    (i: number) => {
      const run = runRef.current;
      if (!run || i < 0 || i >= run.item.groups.length) return;
      finish(i);
    },
    [finish],
  );

  const sayAgain = useCallback(() => {
    const run = runRef.current;
    if (!run || phaseRef.current !== "answer") return;
    run.repeats++;
    setTick((x) => x + 1);
    dc.voice.stopAll();
    dc.voice.play(run.item.call, {
      rate: dc.voiceSettings.rate,
      volume: dc.voiceSettings.volume,
      radioFx: dc.voiceSettings.radioFx,
    });
  }, [dc]);

  const skip = useCallback(() => finish(null), [finish]);

  // ----- drawing -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const ph = phaseRef.current;
      const tracks = tracksOf(run);
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world: run.item.world,
            radar: run.radar,
            radarOpts: RADAR_OPTS,
            radarSilent: true,
            tracks,
            view: saView(d, run.saScale),
            cursor: run.saCursor,
            tdc: true,
            markers:
              ph === "feedback"
                ? run.markers
                : run.marks.map((m, i) => ({ pos: m.point, kind: "answer" as const, label: String(i + 1) })),
            highlightIds:
              ph === "feedback" ? run.item.groups.flatMap((g) => groupMembers(run.item.world, g.gid)) : [],
          });
      }
      if (radRef.current) {
        const [c, w, h] = fitCanvas(radRef.current);
        if (c)
          drawRadarAttack(c, w, h, {
            world: run.item.world,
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
  }, [d, tracksOf]);

  const onSaMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cam = saCamera(r.width, r.height, run.item.world, saView(d, run.saScale));
    run.saCursor = saToWorld(cam, e.clientX - r.left, e.clientY - r.top);
  };
  const onSaClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run || !answering || step !== "place") return;
    const r = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const cam = saCamera(r.width, r.height, run.item.world, saView(d, run.saScale));
    const tracks = tracksOf(run);
    const id = pickSaTrack(cam, tracks, sx, sy);
    const tr = id ? tracks.find((x) => x.id === id) : undefined;
    const p = saToWorld(cam, sx, sy);
    place({ point: tr ? { ...tr.pos } : { x: p.x, y: p.y, z: 0 }, trackId: id });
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
      const ph = phaseRef.current;
      if (e.key === "Escape") return onExit();
      if (ph === "lead" && (e.key === "Enter" || e.key === " ") && beginRef.current) {
        e.preventDefault();
        return beginRef.current();
      }
      if (ph === "feedback" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      if (ph !== "call" && ph !== "answer") return;
      if (e.key === "r" || e.key === "R") return sayAgain();
      if (e.key === "Backspace") return undo();
      const digit = Number.parseInt(e.key, 10);
      if (step === "question" && digit >= 1) choose(digit - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const run = runRef.current;

  if (phase === "done" && summary) {
    return (
      <SetResults
        drill="picture"
        summary={summary.s}
        best={summary.best}
        results={results}
        onAgain={() => {
          baseSeed.current = newSeed();
          setResults([]);
          setSummary(null);
          runRef.current = null;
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
            setResults([]);
            setSummary(null);
            runRef.current = null;
            startItem(0, q[0]);
          },
        }}
      />
    );
  }

  const groups = run?.item.groups ?? [];
  const placed = run?.marks.length ?? 0;
  let feedback: string[] = [];
  if (phase === "feedback" && graded && run) {
    feedback = [
      graded.correct
        ? t("drills.cockpit.correct", { score: graded.score })
        : t("drills.cockpit.wrong", { score: graded.score }),
    ];
    if (d.place)
      groups.forEach((g, i) => {
        const pg = graded.perGroup[i];
        const be = `${bearingText(g.bullsBearingDeg)}/${g.bullsRangeNm}`;
        const ok = (pg?.score ?? 0) >= 70;
        feedback.push(
          `${ok ? "✓" : "✗"} ${i + 1} ${g.facts.name}: ${be}` +
            (pg?.errNm !== undefined ? ` · ${t("drills.cockpit.missBy", { nm: pg.errNm.toFixed(1) })}` : ""),
        );
      });
    if (run.item.question && run.item.answerIndex !== null) {
      const right = groups[run.item.answerIndex]?.facts.name ?? "";
      feedback.push(
        `${graded.questionOk ? "✓" : "✗"} ${t(`drills.picture.answer.${run.item.question}`, { group: right })}`,
      );
    }
    const own = polarOf(run.item.world.bulls, run.item.world.own.jet.pos);
    feedback.push(
      t("drills.cockpit.ownWas", { be: `${bearingText(own.bearingDeg)}/${Math.round(own.rangeNm)}` }),
    );
    if (d.place) feedback.push(t("drills.picture.legend"));
  }

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.picture.title")}</span>
            <SetCounter index={run?.index ?? 0} of={total} scores={results.map((r) => r.score)} />
          </div>
          {phase === "lead" && (
            <p className="dr-status">
              {t(d.leadIn === "ready" ? "drills.cockpit.standByReady" : "drills.cockpit.standBy")}
            </p>
          )}
          {phase === "call" && <p className="dr-status">{t("drills.cockpit.listening")}</p>}
          {run && (showSubsLive || phase === "feedback") && (
            <div className="dr-subs">
              <p className="own">{subtitle(run.item.call)}</p>
            </div>
          )}
          {answering && step === "place" && (
            <p className="dr-prompt">
              {t("drills.picture.promptPlace", { k: placed + 1, n: groups.length })}
            </p>
          )}
          {answering && step === "question" && run?.item.question && (
            <>
              <p className="dr-prompt">{t(`drills.picture.question.${run.item.question}`)}</p>
              <div className="dr-chips dr-chips-wide">
                {groups.map((g, i) => (
                  <button type="button" key={g.gid} onClick={() => choose(i)}>
                    <kbd>{i + 1}</kbd> {g.facts.name}
                  </button>
                ))}
              </div>
            </>
          )}
          {phase === "feedback" && (
            <div className="dr-feedback">
              {feedback.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          )}
          <div className="dr-panel-foot">
            {answering && (
              <button
                type="button"
                onClick={sayAgain}
                disabled={phase !== "answer"}
                title={t("drills.cockpit.sayAgainHint")}
              >
                {t("drills.cockpit.sayAgain")}
                {run && run.repeats > 0 && ` (${run.repeats})`}
              </button>
            )}
            {answering && d.place && placed > 0 && (
              <button type="button" onClick={undo} title={t("drills.picture.undoHint")}>
                {t("drills.picture.undo")}
              </button>
            )}
            {phase === "lead" && d.leadIn === "ready" && (
              <button type="button" className="dr-primary" onClick={() => beginRef.current?.()}>
                {t("drills.cockpit.ready")}
              </button>
            )}
            {answering && (
              <button type="button" onClick={skip}>
                {t("drills.cockpit.skip")}
              </button>
            )}
            {phase === "feedback" && (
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
        <canvas ref={saRef} className="dr-canvas" onPointerMove={onSaMove} onPointerDown={onSaClick} />
      </Ddi>
    </div>
  );
}
