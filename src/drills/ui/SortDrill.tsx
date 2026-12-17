/**
 * Drill 5, Sort: one melded group on the radar (expanded around it), your role in the section, and
 * sometimes a call from the other fighter. Click the contacts you shoot (none to hold), then pick
 * your call, inside the time limit.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { subtitle } from "../calls/script.ts";
import { Ddi } from "../cockpit/Ddi.tsx";
import { bScopeLayout, drawRadarAttack, pickTrack, type ScopeWindow } from "../cockpit/hornet/radarAttack.ts";
import { drawSaPage } from "../cockpit/hornet/saPage.ts";
import type { DisplayTrack } from "../cockpit/tracks.ts";
import {
  BASIC_COMMS,
  elementCallsign,
  gradeSort,
  makeSortItem,
  PARTNER_ID,
  SORT_CASES,
  SORT_COMMS,
  type SortComm,
  type SortGraded,
  type SortItem,
} from "../gen/sort.ts";
import { type Progress, recordItem, recordSet, saveProgress, subCaseWeights } from "../progress.ts";
import { type ItemResult, type SetSummary, summarize } from "../scoring.ts";
import type { SortDifficulty } from "../settings/difficulty.ts";
import { makeRadar, type RadarOptions, type RadarState } from "../world/radar.ts";
import { hdgDeg } from "../world/world.ts";
import { fitCanvas } from "./canvas.ts";
import type { DrillContext } from "./context.ts";
import { SetCounter } from "./SetCounter.tsx";
import { SetResults } from "./SetResults.tsx";
import { newSeed } from "./seed.ts";
import { type Replay, useRetry } from "./useRetry.ts";

export const SORTS_PER_SET = 12;
const RADAR_OPTS: RadarOptions = { elevationCoverage: false, azimuthLimits: false, instantScan: true };

/** brief: the rules card is up and the contacts are hidden, until Ready (rules-first setting). */
type Phase = "brief" | "answer" | "feedback" | "done";
type Step = "shoot" | "comm" | "none";

interface Run {
  index: number;
  /** Seed and weights, so a missed item can be retried exactly. */
  replay: Replay;
  item: SortItem;
  radar: RadarState;
  win: ScopeWindow;
  picks: string[];
  /** When the clock started: after Ready and after the other fighter's call; null until then. */
  startedAt: number | null;
}

export const sortSetKey = (s: SortDifficulty): string => `sort:${s.role}:${s.cases}:T${s.timerS}`;

const RULES_BASIC = ["priorities", "sides", "azimuth", "range"] as const;
const RULES_ALL = ["single", "strength3", "disagree"] as const;

/** Contacts on your radar: the group, less any your radar doesn't see. */
function tracksOf(run: Run): DisplayTrack[] {
  return run.item.world.contacts
    .filter((c) => c.role === "hostile" && !run.item.hiddenIds.includes(c.id))
    .map((c) => ({
      id: c.id,
      pos: { ...c.jet.pos },
      hdgDeg: hdgDeg(c.jet),
      source: "radar" as const,
      hostile: false,
      friendly: false,
    }));
}

/** The other fighter, for the SA page. */
function partnerTrack(run: Run): DisplayTrack[] {
  const p = run.item.world.contacts.find((c) => c.id === PARTNER_ID);
  return p
    ? [
        {
          id: p.id,
          pos: { ...p.jet.pos },
          hdgDeg: hdgDeg(p.jet),
          source: "datalink",
          hostile: false,
          friendly: true,
        },
      ]
    : [];
}

export function SortDrill({
  ctx: dc,
  progress,
  onExit,
}: {
  ctx: DrillContext;
  progress: Progress;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const d = dc.difficulty.sort;
  const comms = d.cases === "basic" ? BASIC_COMMS : SORT_COMMS;
  // Each set draws from a new seed, so Again doesn't repeat the set just played.
  const baseSeed = useRef(newSeed());
  const radRef = useRef<HTMLCanvasElement>(null);
  const saRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const retry = useRetry<Replay>();
  const total = retry.queue?.length ?? SORTS_PER_SET;
  const phaseRef = useRef<Phase>("answer");

  const [phase, setPhase] = useState<Phase>("answer");
  phaseRef.current = phase;
  const [step, setStep] = useState<Step>("shoot");
  const [results, setResults] = useState<ItemResult[]>([]);
  const resultsRef = useRef<ItemResult[]>([]);
  resultsRef.current = results;
  const [graded, setGraded] = useState<{ g: SortGraded; comm: SortComm | null } | null>(null);
  const [summary, setSummary] = useState<{ s: SetSummary; best: boolean } | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [, setTick] = useState(0);

  /** Shows the contacts, plays the other fighter's call and starts the clock. */
  const go = useCallback(
    (run: Run) => {
      phaseRef.current = "answer";
      setPhase("answer");
      if (!run.item.partnerCall) {
        run.startedAt = performance.now();
        return;
      }
      // The clock waits for the other fighter's call: you can't sort before you've heard it.
      run.startedAt = null;
      const pb = dc.voice.play(run.item.partnerCall, {
        rate: dc.voiceSettings.rate,
        volume: dc.voiceSettings.volume,
        radioFx: dc.voiceSettings.radioFx,
      });
      void pb.ended.then(() => {
        if (runRef.current === run && run.startedAt === null) {
          run.startedAt = performance.now();
          setTick((x) => x + 1);
        }
      });
    },
    [dc],
  );

  const startItem = useCallback(
    (index: number, replay?: Replay) => {
      const seed = replay?.seed ?? baseSeed.current + index * 7919;
      const weights = replay?.weights ?? subCaseWeights(progress, "sort", SORT_CASES.length, dc.focus);
      dc.voice.stopAll();
      const item = makeSortItem(seed, d, dc.names, weights);
      const radar = makeRadar();
      radar.rangeScaleNm = 40;
      const { azDeg, rangeNm } = item.centre;
      const run: Run = {
        index,
        replay: { seed, weights },
        item,
        radar,
        win: { azLo: azDeg - 9, azHi: azDeg + 9, rLo: rangeNm - 7, rHi: rangeNm + 7 },
        picks: [],
        startedAt: null,
      };
      runRef.current = run;
      // The run lives in a ref: re-render even when no state below changes (first item, no timer).
      setTick((x) => x + 1);
      setGraded(null);
      setStep("shoot");
      if (d.briefing) {
        phaseRef.current = "brief";
        setPhase("brief");
      } else go(run);
    },
    [d, dc, progress, go],
  );

  const ready = () => {
    const run = runRef.current;
    if (run && phaseRef.current === "brief") go(run);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: start once per mounted set
  useEffect(() => {
    startItem(0);
    return () => dc.voice.stopAll();
  }, []);

  const finish = useCallback(
    (comm: SortComm | null, timedOut = false) => {
      const run = runRef.current;
      if (!run || phaseRef.current !== "answer") return;
      dc.voice.stopAll();
      const timeS = run.startedAt === null ? 0 : (performance.now() - run.startedAt) / 1000;
      const tooSlow = timedOut || (d.timerS > 0 && timeS > d.timerS);
      const g = gradeSort(run.item, run.picks, comm, tooSlow);
      const r: ItemResult = { score: g.score, timeS, subCase: run.item.subCase, correct: g.correct };
      if (!r.correct) retry.miss(run.replay);
      if (!retry.queue) recordItem(progress, "sort", r);
      setGraded({ g, comm });
      setResults((rs) => [...rs, r]);
      phaseRef.current = "feedback";
      setPhase("feedback");
      setStep("none");
    },
    [d.timerS, dc, progress, retry.miss, retry.queue],
  );

  const next = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.index + 1 >= total) {
      const s = summarize(resultsRef.current);
      const best = !retry.queue && !dc.focus && recordSet(progress, sortSetKey(d), s);
      saveProgress(progress);
      setSummary({ s, best });
      setPhase("done");
      return;
    }
    startItem(run.index + 1, retry.queue?.[run.index + 1]);
  }, [d, progress, startItem, dc.focus, total, retry.queue]);

  const toggle = useCallback((id: string) => {
    const run = runRef.current;
    if (!run || phaseRef.current !== "answer") return;
    run.picks = run.picks.includes(id) ? run.picks.filter((x) => x !== id) : [...run.picks, id];
    setTick((x) => x + 1);
  }, []);

  const confirmShots = useCallback(() => {
    if (phaseRef.current === "answer") setStep("comm");
  }, []);

  const hold = useCallback(() => {
    const run = runRef.current;
    if (!run || phaseRef.current !== "answer") return;
    run.picks = [];
    setStep("comm");
  }, []);

  // ----- drawing and the clock -----
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const run = runRef.current;
      if (!run) return;
      const tNow = performance.now();
      const ph = phaseRef.current;
      if (ph === "answer") {
        if (d.timerS > 0) setNow(tNow);
        if (d.timerS > 0 && run.startedAt !== null && (tNow - run.startedAt) / 1000 > d.timerS)
          finish(null, true);
      }
      // While the rules are up the scope stays empty, so reading them isn't free look time.
      const tracks = ph === "brief" ? [] : tracksOf(run);
      const fb = ph === "feedback";
      if (radRef.current) {
        const [c, w, h] = fitCanvas(radRef.current);
        if (c)
          drawRadarAttack(c, w, h, {
            world: run.item.world,
            radar: run.radar,
            opts: RADAR_OPTS,
            tracks,
            cursor: { azDeg: run.item.centre.azDeg, rangeNm: run.item.centre.rangeNm - 4 },
            tdc: true,
            readouts: false,
            win: run.win,
            answerIds: run.picks,
            truthIds: fb ? run.item.solution.shoot : undefined,
          });
      }
      if (saRef.current) {
        const [c, w, h] = fitCanvas(saRef.current);
        if (c)
          drawSaPage(c, w, h, {
            world: run.item.world,
            radar: run.radar,
            radarOpts: RADAR_OPTS,
            tracks: [...tracks, ...partnerTrack(run)],
            view: {
              center: "own",
              orientation: "heading",
              scaleNm: 40,
              bullsRings: false,
              cursorReadout: false,
            },
            cursor: null,
            tdc: false,
          });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [d.timerS, finish]);

  const onRadClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const run = runRef.current;
    if (!run || phaseRef.current !== "answer" || step !== "shoot") return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = bScopeLayout(r.width, r.height, run.win);
    const id = pickTrack(
      L,
      run.item.world,
      run.radar,
      tracksOf(run),
      e.clientX - r.left,
      e.clientY - r.top,
      22,
    );
    if (id) toggle(id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ph = phaseRef.current;
      if (e.key === "Escape") return onExit();
      if (ph === "brief" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return ready();
      }
      if (ph === "feedback" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        return next();
      }
      if (ph !== "answer") return;
      if (step === "shoot" && e.key === "Enter") return confirmShots();
      if (step === "shoot" && (e.key === "h" || e.key === "H")) return hold();
      const digit = Number.parseInt(e.key, 10);
      if (step === "comm" && digit >= 1 && digit <= comms.length) finish(comms[digit - 1] as SortComm);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (phase === "done" && summary) {
    return (
      <SetResults
        drill="sort"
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

  const run = runRef.current;
  const s = run?.item.situation;
  const left =
    run && d.timerS > 0
      ? run.startedAt === null
        ? d.timerS
        : Math.max(0, d.timerS - (now - run.startedAt) / 1000)
      : null;
  const commLabel = (c: SortComm) => (c === "NONE" ? t("drills.sort.noComm") : c);

  let feedback: string[] = [];
  if (phase === "feedback" && graded && run && s) {
    const sol = run.item.solution;
    const { g } = graded;
    feedback = [
      g.correct
        ? t("drills.cockpit.correct", { score: g.score })
        : t("drills.cockpit.wrong", { score: g.score }),
    ];
    if (g.tooSlow) feedback.push(`✗ ${t("drills.sort.tooSlow", { s: d.timerS })}`);
    feedback.push(
      `${g.shotsOk ? "✓" : "✗"} ${
        sol.shoot.length === 0
          ? t("drills.sort.shouldHold")
          : t("drills.sort.shouldShoot", { n: sol.shoot.length })
      }`,
    );
    feedback.push(`${g.commOk ? "✓" : "✗"} ${t("drills.sort.shouldSay", { comm: commLabel(sol.comm) })}`);
    feedback.push(t(`drills.sort.why.${s.sortCase}.${s.role}`));
    feedback.push(t("drills.sort.legend"));
  }

  return (
    <div className="dr-cockpit">
      <Ddi name={t("drills.cockpit.leftDdi")} className="dr-left">
        <div className="dr-panel">
          <div className="dr-panel-head">
            <span>{t("drills.menu.sort.title")}</span>
            <SetCounter index={run?.index ?? 0} of={total} scores={results.map((r) => r.score)} />
          </div>
          {s && run && (
            // The scenario, styled apart from radio lines so it never reads as someone talking.
            <div className="dr-situation">
              <div className="dr-box-label">
                <span>{t("drills.sort.situation")}</span>
                {left !== null && phase === "answer" && (
                  <span className={left < 2 ? "dr-timer low" : "dr-timer"}>{left.toFixed(1)} s</span>
                )}
              </div>
              <p>
                {t(`drills.sort.you.${s.role}`, { callsign: elementCallsign(dc.names.flight, s.role) })}{" "}
                {t(
                  `drills.sort.partner.${s.role === "lead" ? "wing" : "lead"}${
                    run.item.partner.side === "left" ? "Left" : "Right"
                  }` as const,
                  {
                    callsign: elementCallsign(dc.names.flight, s.role === "lead" ? "wing" : "lead"),
                    nm: run.item.partner.abeamNm,
                  },
                )}
              </p>
            </div>
          )}
          {phase === "brief" && (
            <div className="dr-rules">
              <p className="dr-prompt">{t("drills.sort.howTitle")}</p>
              <ol>
                <li>{t("drills.sort.how.situation")}</li>
                <li>{t("drills.sort.how.shoot")}</li>
                <li>{t("drills.sort.how.call")}</li>
                <li>{t("drills.sort.how.talk")}</li>
                {d.timerS > 0 && <li>{t("drills.sort.how.clock", { s: d.timerS })}</li>}
              </ol>
              <hr />
              <p className="dr-prompt">{t("drills.sort.rulesTitle")}</p>
              <ul>
                {RULES_BASIC.map((k) => (
                  <li key={k}>{t(`drills.sort.rules.${k}`)}</li>
                ))}
                {d.cases === "all" && RULES_ALL.map((k) => <li key={k}>{t(`drills.sort.rules.${k}`)}</li>)}
              </ul>
            </div>
          )}
          {phase === "answer" && run?.item.partnerCall && run.startedAt === null && (
            <p className="dr-status">{t("drills.cockpit.listening")}</p>
          )}
          {phase !== "brief" && run?.item.partnerCall && (
            <div className="dr-radio">
              <div className="dr-box-label">
                {t("drills.sort.radio", {
                  callsign: elementCallsign(dc.names.flight, s?.role === "lead" ? "wing" : "lead"),
                })}
              </div>
              <p>“{subtitle(run.item.partnerCall)}”</p>
            </div>
          )}
          {phase === "answer" && step === "shoot" && (
            <>
              <p className="dr-prompt">{t("drills.sort.promptShoot")}</p>
              <div className="dr-chips">
                <button type="button" className="dr-primary" onClick={confirmShots}>
                  <kbd>⏎</kbd> {t("drills.sort.shoot", { n: run?.picks.length ?? 0 })}
                </button>
                <button type="button" onClick={hold}>
                  <kbd>H</kbd> {t("drills.sort.hold")}
                </button>
              </div>
            </>
          )}
          {phase === "answer" && step === "comm" && (
            <>
              <p className="dr-prompt">{t("drills.sort.promptComm")}</p>
              <div className="dr-chips">
                {comms.map((c, i) => (
                  <button type="button" key={c} onClick={() => finish(c)}>
                    <kbd>{i + 1}</kbd> {commLabel(c)}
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
            {phase === "brief" && (
              <button type="button" className="dr-primary" onClick={ready}>
                {t("drills.cockpit.ready")}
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
        <canvas ref={radRef} className="dr-canvas" onPointerDown={onRadClick} />
      </Ddi>
      <Ddi name={t("drills.cockpit.ampcd")} className="dr-ampcd">
        <canvas ref={saRef} className="dr-canvas" />
      </Ddi>
    </div>
  );
}
